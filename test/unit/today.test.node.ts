import {
  appDisplayName,
  coveredSeconds,
  dayRange,
  eventSpans,
  hourTicks,
  mergeSpans,
  timerSpans,
  timerTotals,
} from '~/util/today';

const at = (time: string) => new Date(`2026-03-10T${time}:00Z`).getTime();
const span = (from: string, to: string) => ({ start: at(from), end: at(to) });
const timer = (from: string, minutes: number, label: string, running = false): any => ({
  timestamp: new Date(at(from)),
  duration: minutes * 60,
  data: { label, running },
});
const day = { start: at('04:00'), end: at('04:00') + 24 * 3600 * 1000 };

describe('spans', () => {
  test('overlapping time counts once', () => {
    const spans = [span('10:00', '11:00'), span('09:00', '10:30'), span('12:00', '12:10')];
    expect(mergeSpans(spans)).toEqual([span('09:00', '11:00'), span('12:00', '12:10')]);
    expect(coveredSeconds(spans)).toBe(130 * 60);
  });

  test('merging leaves its input alone', () => {
    const spans = [span('09:00', '10:00'), span('09:30', '11:00')];
    mergeSpans(spans);
    expect(spans[0]).toEqual(span('09:00', '10:00'));
  });

  test('an entry crossing the day boundary counts only its part of the day', () => {
    expect(coveredSeconds(eventSpans([timer('03:30', 60, 'Late')], day))).toBe(30 * 60);
    expect(eventSpans([timer('02:00', 60, 'Yesterday')], day)).toEqual([]);
  });
});

describe('timers', () => {
  test('a running timer lasts until now, from the start of the day at most', () => {
    const spans = timerSpans([timer('02:00', 0, 'Overnight', true)], day, at('05:00'));
    expect(spans).toEqual([{ ...span('04:00', '05:00'), label: 'Overnight', running: true }]);
  });

  test('totals are ranked, but colors follow the order work started', () => {
    const events = [timer('09:00', 10, 'A'), timer('10:00', 60, 'B'), timer('12:00', 5, 'A')];
    const totals = timerTotals(timerSpans(events, day, at('13:00')));
    expect(totals).toEqual([
      { label: 'B', seconds: 3600, color: 'var(--aw-series-2)' },
      { label: 'A', seconds: 900, color: 'var(--aw-series-1)' },
    ]);
  });

  test('a ninth label is neutral instead of repeating a color', () => {
    const events = Array.from({ length: 9 }, (_, i) => timer(`${10 + i}:00`, 5, `T${i}`));
    const colors = timerTotals(timerSpans(events, day, at('23:00'))).map(t => t.color);
    expect(new Set(colors).size).toBe(9);
    expect(colors).toContain('var(--aw-series-rest)');
  });
});

describe('day axis', () => {
  test('covers whole hours and at least eight of them', () => {
    const range = dayRange([span('09:20', '09:40')], at('09:45'));
    expect((range.end - range.start) / 3600000).toBe(8);
    expect(range.start).toBeLessThanOrEqual(at('09:20'));
  });

  test('works without any data', () => {
    const range = dayRange([], at('09:45'));
    expect(range.start).toBeLessThanOrEqual(at('09:45'));
    expect(range.end).toBeGreaterThan(at('09:45'));
  });

  test('thins the labels of a long day', () => {
    expect(hourTicks({ start: at('00:00'), end: at('00:00') + 24 * 3600 * 1000 })).toHaveLength(12);
  });
});

test.each([
  ['com.mitchellh.ghostty', 'Ghostty'],
  ['google-chrome', 'Google Chrome'],
  ['org.gnome.Nautilus', 'Nautilus'],
  ['Code.exe', 'Code'],
  ['VLC', 'VLC'],
  ['', ''],
])('shows the app id %s as %s', (id, name) => {
  expect(appDisplayName(id)).toBe(name);
});
