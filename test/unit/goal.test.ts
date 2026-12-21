import { createPinia, setActivePinia } from 'pinia';
import { execFileSync } from 'child_process';
import path from 'path';
import moment from 'moment';
import { dayPeriods, goalStreak, secondsPerDay } from '~/util/goal';

const HOUR = 3600;
const WEEKDAYS = [1, 2, 3, 4, 5];
const entry = (start: string, hours: number, data = {}): any => ({
  timestamp: new Date(start).toISOString(),
  duration: hours * HOUR,
  data: { label: 'Work', running: false, ...data },
});

beforeEach(() => setActivePinia(createPinia()));

describe('days', () => {
  test('are consecutive and end with the given day', () => {
    const days = dayPeriods('2026-03-02', 3, '04:00');
    expect(days.map(d => moment(d.start).format('MM-DD HH:mm'))).toEqual([
      '02-28 04:00',
      '03-01 04:00',
      '03-02 04:00',
    ]);
    expect(days[0].end).toBe(days[1].start);
  });

  test('work past midnight counts to the evening before, and is split at the day start', () => {
    const days = dayPeriods('2026-03-11', 2, '04:00');
    const now = new Date('2026-03-11T12:00:00').getTime();
    expect(secondsPerDay([entry('2026-03-10T23:00:00', 4)], days, now)).toEqual([4 * HOUR, 0]);
    expect(secondsPerDay([entry('2026-03-11T02:00:00', 4)], days, now)).toEqual([
      2 * HOUR,
      2 * HOUR,
    ]);
  });

  test('two timers at once count once, and a running one counts up to now', () => {
    const days = dayPeriods('2026-03-10', 1, '04:00');
    const now = new Date('2026-03-10T12:00:00').getTime();
    const events = [
      entry('2026-03-10T09:00:00', 2),
      entry('2026-03-10T10:00:00', 0, { running: true }),
    ];
    expect(secondsPerDay(events, days, now)).toEqual([3 * HOUR]);
  });
});

// Node reads TZ at startup, so replay this file in a child to cover clock changes.
if (process.env.TZ !== 'Europe/Berlin') {
  test('days with a clock change replay under TZ=Europe/Berlin', () => {
    const jestBin = require.resolve('jest/bin/jest');
    const options = ['--selectProjects', 'jsdom', '--runInBand', '--coverage=false'];
    const replay = () =>
      execFileSync(process.execPath, [jestBin, ...options, '--runTestsByPath', __filename], {
        cwd: path.resolve(__dirname, '../..'),
        env: { ...process.env, TZ: 'Europe/Berlin' },
        stdio: 'pipe',
        timeout: 90000,
      });
    expect(replay).not.toThrow();
  }, 95000);
} else {
  test('days with a clock change are 23 and 25 hours long and leave no hole', () => {
    const hours = day => (day.end - day.start) / HOUR / 1000;
    const spring = dayPeriods('2026-03-30', 3, '00:00');
    const autumn = dayPeriods('2026-10-26', 3, '00:00');
    expect(spring.map(hours)).toEqual([24, 23, 24]);
    expect(autumn.map(hours)).toEqual([24, 25, 24]);
    expect([spring[0].end, spring[1].end]).toEqual([spring[1].start, spring[2].start]);
  });
}

describe('streak', () => {
  // Ends on Monday 2026-03-09: Thu Fri Sat Sun Mon
  const days = dayPeriods('2026-03-09', 5, '04:00');
  const streak = (...hours: number[]) =>
    goalStreak(
      days,
      hours.map(h => h * HOUR),
      6 * HOUR,
      WEEKDAYS
    );

  test('a free weekend does not break it', () => {
    expect(streak(6, 7, 0, 0, 6)).toBe(3);
  });
  test('reaching the goal on a day off extends it', () => {
    expect(streak(6, 6, 6, 0, 6)).toBe(4);
  });
  test('today is not a miss while it is still running', () => {
    expect(streak(6, 6, 0, 0, 2)).toBe(2);
  });
  test('a missed working day ends it', () => {
    expect(streak(6, 5.9, 0, 0, 6)).toBe(1);
  });
  test('is zero without any history', () => {
    expect(goalStreak([], [], 6 * HOUR, WEEKDAYS)).toBe(0);
  });
});
