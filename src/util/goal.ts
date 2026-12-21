import moment from 'moment';
import type { IEvent } from 'aw-client';
import { get_day_period } from '~/util/time';
import { coveredSeconds, Span, timerSpans } from '~/util/today';

/** The logical days ending with `last` (YYYY-MM-DD), oldest first. */
export function dayPeriods(last: string, count: number, startOfDay: string): Span[] {
  return Array.from({ length: count }, (_, i) => {
    // Count back in calendar days: with clock changes a day is not always 24 hours.
    const day = moment(last).subtract(count - 1 - i, 'days');
    const [start, end] = get_day_period(day.format('YYYY-MM-DD'), startOfDay).split('/');
    return { start: new Date(start).getTime(), end: new Date(end).getTime() };
  });
}

/** The seven logical days of the week that contains `date` (YYYY-MM-DD). */
export function weekPeriods(date: string, startOfDay: string, startOfWeek: string): Span[] {
  const first = { Saturday: 6, Sunday: 0, Monday: 1 }[startOfWeek] ?? 1;
  const day = moment(date);
  const last = day.add(6 - ((day.day() - first + 7) % 7), 'days');
  return dayPeriods(last.format('YYYY-MM-DD'), 7, startOfDay);
}

/** Tracked seconds in each of the days. */
export function secondsPerDay(events: IEvent[], days: Span[], now: number): number[] {
  return days.map(day => coveredSeconds(timerSpans(events, day, now)));
}

/** @param workDays Weekdays counted like Date.getDay(), where Sunday is 0. */
export function isWorkDay(day: Span, workDays: number[]): boolean {
  return workDays.includes(new Date(day.start).getDay());
}

/**
 * How many days in a row reached the goal. A day off never breaks the streak, but
 * extends it when the goal was reached anyway. The last day is still in progress,
 * so it counts as soon as it reaches the goal and is not a miss before that.
 */
export function goalStreak(
  days: Span[],
  seconds: number[],
  goalSeconds: number,
  workDays: number[]
): number {
  let streak = 0;
  for (let i = days.length - 1; i >= 0; i--) {
    if (seconds[i] >= goalSeconds) streak++;
    else if (i < days.length - 1 && isWorkDay(days[i], workDays)) break;
  }
  return streak;
}
