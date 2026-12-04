import { requireOptionalNativeModule } from 'expo';
import { Platform } from 'react-native';
import type { DepartureWidget } from './widget-departures';

const module = Platform.OS === 'android' ? requireOptionalNativeModule<{
  sync: (payload: string) => Promise<void>;
}>('MaineDepartures') : undefined;

export async function publishDepartures(widget: DepartureWidget, _now: number) {
  await module?.sync(JSON.stringify(widget));
}
