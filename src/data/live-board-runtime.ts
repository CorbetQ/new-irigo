import * as BackgroundTask from 'expo-background-task';
import * as Notifications from 'expo-notifications';
import * as TaskManager from 'expo-task-manager';
import { AppState, Platform } from 'react-native';
import { boardActivity, boardWindows, type BoardActivity, type LiveBoard } from './live-board';
import { syncNativeBoards } from './native-board';
import { notificationsAllowed } from './notifications';
import { readLiveBoards } from './personal-store';
import { fetchFeed, type Feed } from './realtime';
import { transitForFollow, type LocalNetwork } from './storage';
import { nowSeconds, zone } from './time';

const task = 'maine-tableaux-live-v1';
export const boardChannel = 'maine-board';
export const reminderOnly = Platform.OS === 'ios' && Number.parseInt(String(Platform.Version), 10) < 26;

export async function boardNoticesAllowed() {
  if (Platform.OS === 'web' || !await notificationsAllowed()) return false;
  return Platform.OS !== 'android' || (await Notifications.getNotificationChannelAsync(boardChannel))?.importance !== Notifications.AndroidImportance.NONE;
}

export async function allowBoardNotices() {
  if (Platform.OS === 'web') return false;
  if (Platform.OS === 'android') await Notifications.setNotificationChannelAsync(boardChannel, {
    name: 'Tableaux Live', importance: Notifications.AndroidImportance.LOW,
  });
  if (!await notificationsAllowed()) await Notifications.requestPermissionsAsync();
  return boardNoticesAllowed();
}

async function reminders(boards: LiveBoard[], plan: BoardActivity[], scheduled: Set<string>, now: number) {
  const allowed = await boardNoticesAllowed();
  const desired: { title: string; key: string; trigger: Notifications.CalendarTriggerInput | Notifications.DateTriggerInput }[] = [];
  if (allowed && reminderOnly) {
    for (const board of boards) {
      const [hour, minute] = board.time.split(':').map(Number);
      for (const day of board.days.length === 7 ? [0] : board.days) desired.push({
        title: board.title, key: `${board.id}-repeat-${day}-${board.time}`,
        trigger: { type: Notifications.SchedulableTriggerInputTypes.CALENDAR, repeats: true,
          timezone: zone, weekday: day ? day % 7 + 1 : undefined, hour, minute },
      });
    }
  } else if (allowed) {
    for (const item of plan) if (item.startsAt > now && !scheduled.has(item.key)) desired.push({
      key: item.key, title: item.title, trigger: { type: Notifications.SchedulableTriggerInputTypes.DATE, date: item.startsAt * 1000 },
    });
  }
  const pending = desired.slice(0, 56);
  const signature = JSON.stringify(pending.map(({ key, title }) => [key, title]));
  if (signature === reminderSignature) return;
  const current = (await Notifications.getAllScheduledNotificationsAsync()).filter(({ content }) => content.data?.kind === 'board');
  const keys = new Map(pending.map((item) => [item.key, item.title]));
  const kept = new Set<string>();
  for (const { identifier, content } of current) {
    const key = content.data?.window;
    if (typeof key === 'string' && keys.get(key) === content.title && !kept.has(key)) kept.add(key);
    else await Notifications.cancelScheduledNotificationAsync(identifier);
  }
  for (const item of pending) {
    if (kept.has(item.key)) continue;
    if (item.trigger.type === Notifications.SchedulableTriggerInputTypes.DATE && Number(item.trigger.date) <= Date.now()) continue;
    await Notifications.scheduleNotificationAsync({
      identifier: `maine-board-${item.key}`,
      content: { title: item.title, body: 'Ouvre ton Tableau Live pour voir les prochains départs.', data: { kind: 'board', window: item.key } },
      trigger: item.trigger,
    });
  }
  reminderSignature = signature;
}

let reminderSignature: string | undefined;
let futureCards = new Map<string, BoardActivity>();
let futureSignature = '';
let tail = Promise.resolve<unknown>(undefined);

async function recentBoardFeed() {
  const request = new AbortController();
  const timeout = setTimeout(() => request.abort(), 6_000);
  try { return await fetchFeed('trip', request.signal); }
  catch { return undefined; }
  finally { clearTimeout(timeout); }
}

async function setBoardRefresh(enabled: boolean) {
  if (!await TaskManager.isAvailableAsync()) return;
  const running = await TaskManager.isTaskRegisteredAsync(task);
  if (!enabled && running) await BackgroundTask.unregisterTaskAsync(task);
  if (enabled && !running && await BackgroundTask.getStatusAsync() === BackgroundTask.BackgroundTaskStatus.Available) {
    await BackgroundTask.registerTaskAsync(task, { minimumInterval: 15 });
  }
}

export function syncLiveBoards(options: { foreground: boolean; feed?: Feed; network?: LocalNetwork; refreshTask?: boolean }) {
  const result = tail.then(async () => {
    const boards = (await readLiveBoards()).filter(({ enabled }) => enabled);
    const now = nowSeconds();
    const stillForeground = options.foreground && AppState.currentState !== 'background' && AppState.currentState !== 'inactive';
    const windows = boards.flatMap((board) => boardWindows(board, now).map((window) => ({ board, window })))
      .sort((a, b) => a.window.startsAt - b.window.startsAt);
    const network = windows.length ? options.network ?? await transitForFollow() : undefined;
    const feed = options.foreground ? options.feed : windows.some(({ window }) => window.startsAt <= now) ? await recentBoardFeed() : undefined;
    const signature = JSON.stringify([network?.name, boards.map(({ id, updatedAt }) => [id, updatedAt])]);
    if (signature !== futureSignature) { futureCards.clear(); futureSignature = signature; }
    const future = new Map<string, BoardActivity>();
    const plan: BoardActivity[] = [];
    if (network) {
      for (const { board, window } of windows) {
        const active = window.startsAt <= now;
        const cached = futureCards.get(window.key);
        const card = !active && cached ? cached
          : await boardActivity(network.reader, network.info, board, window, now, active ? feed : undefined);
        if (!active) future.set(card.key, card);
        plan.push(card);
      }
    }
    futureCards = future;
    if (Platform.OS !== 'web') {
      const keys = await syncNativeBoards(plan, stillForeground);
      if (Platform.OS === 'ios') await reminders(boards, plan, new Set(keys), now);
      if (options.refreshTask) await setBoardRefresh(boards.length > 0);
    }
    return plan;
  });
  tail = result.catch(() => {});
  return result;
}

export async function activeBoards(boards: LiveBoard[], network: LocalNetwork, now: number, feed?: Feed) {
  return Promise.all(boards.flatMap((board) => boardWindows(board, now, 1)
    .filter((window) => window.startsAt <= now)
    .map((window) => boardActivity(network.reader, network.info, board, window, now, feed))));
}

if (Platform.OS !== 'web') TaskManager.defineTask(task, async () => {
  try {
    await syncLiveBoards({ foreground: false });
    return BackgroundTask.BackgroundTaskResult.Success;
  } catch { return BackgroundTask.BackgroundTaskResult.Failed; }
});
