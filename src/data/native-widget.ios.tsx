import { HStack, Spacer, Text, VStack } from '@expo/ui/swift-ui';
import { containerBackground, font, foregroundStyle, lineLimit, widgetURL } from '@expo/ui/swift-ui/modifiers';
import { createWidget } from 'expo-widgets';
import { emptyWidget, widgetTimeline, type DepartureWidget } from './widget-departures';

const widget = createWidget<DepartureWidget>('MaineDepartures', (props, environment) => {
  'widget';
  const compact = environment.widgetFamily === 'systemSmall';
  const dark = environment.colorScheme === 'dark';
  const ink = dark ? '#FFF8F0' : '#261337';
  const accent = dark ? '#E5FF45' : '#6424B9';
  return <VStack alignment="leading" spacing={5} modifiers={[
    containerBackground(dark ? '#281A3A' : '#F3E9FD', 'widget'), widgetURL(props.url || 'maineenroute://widget-settings'),
  ]}>
    <Text modifiers={[font({ size: 15, weight: 'heavy' }), foregroundStyle(ink), lineLimit(1)]}>{props.name || 'Prochains départs'}</Text>
    {props.rows?.length ? props.rows.slice(0, compact ? 3 : 4).map((row, i) => <HStack key={i} spacing={5}>
      <Text modifiers={[font({ size: 13, weight: 'heavy' }), foregroundStyle(accent), lineLimit(1)]}>{row.line}</Text>
      {!compact ? <Text modifiers={[font({ size: 12 }), foregroundStyle(ink), lineLimit(1)]}>{row.destination}</Text> : null}
      <Spacer />
      <Text modifiers={[font({ size: 13, weight: 'bold' }), foregroundStyle(ink), lineLimit(1)]}>{`${row.live ? '● ' : ''}${row.time}`}</Text>
    </HStack>) : <Text modifiers={[font({ size: 13 }), foregroundStyle(ink), lineLimit(3)]}>
      {props.stop ? 'Aucun départ en cache. Ouvre l’app pour actualiser.' : 'Choisis un arrêt dans l’app.'}
    </Text>}
    <Spacer />
  </VStack>;
}, emptyWidget);

export async function publishDepartures(data: DepartureWidget, now: number) {
  widget.updateTimeline(widgetTimeline(data, now));
}
