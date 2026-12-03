import { requireOptionalNativeModule } from 'expo';
import { Platform } from 'react-native';
import type { JourneyLiveCard } from './journey-live-card';

const android = Platform.OS === 'android' ? requireOptionalNativeModule<{
  update: (payload: string, start: boolean) => Promise<boolean>;
  end: () => Promise<void>;
}>('IrigoLive') : null;

export const presentLiveJourney = async (card: JourneyLiveCard, start: boolean) => android?.update(JSON.stringify(card), start) ?? false;
export const dismissLiveJourney = async () => { await android?.end(); };
