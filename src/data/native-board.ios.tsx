import { HStack, Image, Spacer, Text, VStack } from '@expo/ui/swift-ui';
import { font, foregroundStyle, lineLimit, padding } from '@expo/ui/swift-ui/modifiers';
import { requireOptionalNativeModule } from 'expo';
import { createLiveActivity, type LiveActivityComponent } from 'expo-widgets';
import type { BoardActivity } from './live-board';

const Layout: LiveActivityComponent<BoardActivity> = (props, environment) => {
  'widget';
  const now = Math.floor(Date.now() / 1000);
  const finished = now >= props.endsAt;
  const accent = environment.colorScheme === 'light' ? '#923455' : '#FFA3BC';
  const rows = props.rows.map((row) => {
    const upcoming = row.departures.filter((item) => item.time >= now).slice(0, 3);
    const timing = upcoming.map((item) => item.label + (item.live ? now < props.liveUntil ? ' ↻' : ' ≈' : '')).join(' · ');
    return <VStack key={row.line} alignment="leading" spacing={2}>
      <HStack spacing={6}>
        <Text modifiers={[font({ size: 20, weight: 'heavy' }), foregroundStyle(accent)]}>{row.line}</Text>
        <Spacer />
        <Text modifiers={[font({ size: 17, weight: 'semibold' }), lineLimit(1)]}>{timing || (row.covered ? 'Aucun départ prévu' : 'Horaires indisponibles')}</Text>
      </HStack>
      <Text modifiers={[font({ size: 12 }), lineLimit(1)]}>{`${row.stop} → ${row.direction}`}</Text>
    </VStack>;
  });
  const icon = <Image systemName="tram.fill" color={accent} />;
  const title = <Text modifiers={[font({ size: 14, weight: 'semibold' }), lineLimit(1)]}>{props.title}</Text>;
  return {
    banner: <VStack alignment="leading" spacing={6} modifiers={[padding({ all: 15 })]}>
      <HStack spacing={6}>{icon}{title}<Spacer /></HStack>
      {finished ? <Text>Créneau terminé</Text> : rows}
    </VStack>,
    compactLeading: icon,
    compactTrailing: <Text>{props.rows.map((row) => row.line).join('/')}</Text>,
    minimal: icon,
    expandedLeading: title,
    expandedBottom: <VStack alignment="leading" spacing={5}>{finished ? <Text>Créneau terminé</Text> : rows}</VStack>,
  };
};

const widgets = requireOptionalNativeModule<{
  syncMaineBoards?: (payload: string, foreground: boolean) => Promise<string[]>;
}>('ExpoWidgets');
let factory: ReturnType<typeof createLiveActivity<BoardActivity>> | undefined;

export async function syncNativeBoards(plan: BoardActivity[], foreground: boolean): Promise<string[]> {
  if (!widgets?.syncMaineBoards) return [];
  factory ??= createLiveActivity('MaineBoard', Layout);
  return widgets.syncMaineBoards(JSON.stringify(plan), foreground);
}

export const exactBoardAlarms = async () => false;
export const openBoardAlarmSettings = async () => false;
