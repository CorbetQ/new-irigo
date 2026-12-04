import type { Journey, Place } from './journey';
import type { JourneyMapLeg } from './journey-map';

export type SavedMap = { packId: string; style: string; zoom: number; bytes: number };
export type Reminder = { notification: string; at: number; margin: number; cancelled?: boolean };

export type TripPlan = {
  id: string; createdAt: number; origin: Place; destination: Place; journey: Journey;
  tracks?: JourneyMapLeg[]; map?: SavedMap; reminder?: Reminder;
};
