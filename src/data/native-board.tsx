import { requireOptionalNativeModule } from 'expo';
import { Platform } from 'react-native';
import type { BoardActivity } from './live-board';

const android = Platform.OS === 'android' ? requireOptionalNativeModule<{
  sync: (payload: string) => Promise<boolean>;
  hasExactAlarmAccess: () => Promise<boolean>;
  openExactAlarmSettings: () => Promise<boolean>;
}>('IrigoLiveBoards') : null;

export async function syncNativeBoards(plan: BoardActivity[], _foreground: boolean): Promise<string[]> {
  return await android?.sync(JSON.stringify(plan)) ? plan.map(({ key }) => key) : [];
}

export const exactBoardAlarms = async () => await android?.hasExactAlarmAccess() ?? false;
export const openBoardAlarmSettings = async () => await android?.openExactAlarmSettings() ?? false;
