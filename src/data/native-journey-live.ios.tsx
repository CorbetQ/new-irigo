import { HStack, Image, Spacer, Text, VStack } from '@expo/ui/swift-ui';
import { font, foregroundStyle, lineLimit, padding } from '@expo/ui/swift-ui/modifiers';
import { createLiveActivity, type LiveActivityComponent } from 'expo-widgets';
import type { JourneyLiveCard } from './journey-live-card';

const Layout: LiveActivityComponent<JourneyLiveCard> = (props, environment) => {
  'widget';
  const icon = props.phase === 'walk' ? 'figure.walk' : props.phase === 'platform' ? 'clock.fill' : 'tram.fill';
  const accent = environment.isLuminanceReduced ? '#F3E9FD' : '#BC93FF';
  const timing = props.countdownAt > props.updatedAt
    ? <Text timerInterval={{ lower: new Date(props.updatedAt * 1000), upper: new Date(props.countdownAt * 1000) }} countsDown />
    : <Text>{`Étape ${props.step}/${props.total}`}</Text>;
  return {
    banner: <VStack alignment="leading" spacing={4} modifiers={[padding({ all: 15 })]}>
      <HStack spacing={6}>
        <Image systemName={icon} color={accent} />
        <Text modifiers={[font({ size: 14, weight: 'semibold' })]}>{props.heading}</Text>
        <Spacer />
        {timing}
      </HStack>
      <Text modifiers={[font({ size: 21, weight: 'heavy' }), lineLimit(2)]}>{props.target}</Text>
      <Text modifiers={[lineLimit(2)]}>{props.detail}</Text>
    </VStack>,
    compactLeading: <Image systemName={icon} color={accent} />,
    compactTrailing: <Text>{props.line || `Étape ${props.step}`}</Text>,
    minimal: <Image systemName={icon} color={accent} />,
    expandedLeading: <Text modifiers={[foregroundStyle(accent), lineLimit(1)]}>{props.heading}</Text>,
    expandedTrailing: timing,
    expandedBottom: <VStack alignment="leading" spacing={4}>
      <Text modifiers={[font({ weight: 'heavy' }), lineLimit(1)]}>{props.target}</Text>
      <Text modifiers={[lineLimit(1)]}>{props.detail}</Text>
    </VStack>,
  };
};

let factory: ReturnType<typeof createLiveActivity<JourneyLiveCard>> | undefined;
const activity = () => factory ??= createLiveActivity('MaineJourney', Layout);

export async function presentLiveJourney(card: JourneyLiveCard, start: boolean) {
  const [instance] = activity().getInstances();
  const staleDate = new Date(Math.min(card.updatedAt + 90, card.expiresAt) * 1000);
  if (instance) await instance.update(card, staleDate);
  else if (start) activity().start(card, 'maineenroute://suivi', staleDate);
  else return false;
  return true;
}

export async function dismissLiveJourney() {
  if (process.env.EXPO_OS === 'ios') await Promise.all(activity().getInstances().map((instance) => instance.end('immediate')));
}
