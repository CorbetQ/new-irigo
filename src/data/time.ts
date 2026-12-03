import { Temporal } from '@js-temporal/polyfill';

export const zone = 'Europe/Paris';
const dateFormat = new Intl.DateTimeFormat('fr-FR', { timeZone: zone, day: 'numeric', month: 'long', year: 'numeric' });
const clockFormat = new Intl.DateTimeFormat('fr-FR', { timeZone: zone, hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });

export const displayDate = (epochSeconds: number) => dateFormat.format(epochSeconds * 1000);
export const clock = (epochSeconds: number) => clockFormat.format(epochSeconds * 1000);
export const nowSeconds = () => Math.floor(Date.now() / 1000);
export const compactDate = (date: Temporal.PlainDate) => date.toString().replaceAll('-', '');
const parisInstant = (seconds: number) => Temporal.Instant.fromEpochMilliseconds(seconds * 1000).toZonedDateTimeISO(zone);
export const parisDate = (seconds: number) => parisInstant(seconds).toPlainDate();
export const parisHour = (seconds: number) => parisInstant(seconds).hour;

export function changeDeparturePart(previous: number, picked: number, part: 'date' | 'time') {
  const before = parisInstant(previous);
  const selection = parisInstant(picked);
  const day = part === 'date' ? selection.toPlainDate() : before.toPlainDate();
  const time = part === 'time' ? selection.toPlainTime() : before.toPlainTime();
  return day.toPlainDateTime({ hour: time.hour, minute: time.minute }).toZonedDateTime(zone).epochMilliseconds / 1000;
}

export function serviceDays(start: number, end: number, maxTime: number) {
  const dates: { date: string; weekday: number; epoch: number }[] = [];
  const first = parisDate(start).subtract({ days: Math.floor(maxTime / 86400) });
  const last = parisDate(end);
  for (let day = first; Temporal.PlainDate.compare(day, last) <= 0; day = day.add({ days: 1 })) {
    const noon = day.toZonedDateTime({ timeZone: zone, plainTime: '12:00' });
    dates.push({ date: compactDate(day), weekday: day.dayOfWeek, epoch: noon.subtract({ hours: 12 }).epochMilliseconds / 1000 });
  }
  return dates;
}

export function localDeparture(date: string, time: string) {
  const plainDate = Temporal.PlainDate.from(date);
  const plainTime = Temporal.PlainTime.from(time);
  return plainDate.toPlainDateTime(plainTime).toZonedDateTime(zone, { disambiguation: 'reject' }).epochMilliseconds / 1000;
}
