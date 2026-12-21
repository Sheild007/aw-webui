import { discardGap, idleGaps, keepGap } from '~/util/idleGaps';
import { createFakeServer } from './fakeServer';

const at = (time: string) => new Date(`2026-03-10T${time}:00Z`).getTime();
const span = (from: string, to: string) => ({ start: at(from), end: at(to) });
const entry = (from: string, to: string | null, data = {}): any => ({
  id: 1,
  timestamp: new Date(at(from)).toISOString(),
  duration: to ? (at(to) - at(from)) / 1000 : 0,
  data: { label: 'Work', ticket: 'a', tags: [], running: !to, ...data },
});
const times = gaps => gaps.map(g => [g.start, g.end]);

describe('finding gaps', () => {
  const now = at('18:00');

  test('finds a break between activity and ignores short pauses', () => {
    const active = [span('09:00', '10:00'), span('10:04', '12:00'), span('12:30', '13:00')];
    expect(times(idleGaps(entry('09:10', '13:00'), active, now))).toEqual([
      [at('12:00'), at('12:30')],
    ]);
  });

  test('overlapping reports from the idle watcher are not gaps', () => {
    const active = [span('09:00', '11:00'), span('09:30', '10:00'), span('11:02', '12:00')];
    expect(idleGaps(entry('09:00', '12:00'), active, now)).toEqual([]);
  });

  test('a timer left on overnight has one gap, once the user is back', () => {
    const evening = span('01:00', '02:00');
    const running = entry('01:30', null);
    expect(idleGaps(running, [evening], at('09:00'))).toEqual([]);
    expect(times(idleGaps(running, [evening, span('08:59', '09:00')], at('09:00')))).toEqual([
      [at('02:00'), at('08:59')],
    ]);
  });

  test('a stopped watcher is not mistaken for idling', () => {
    expect(idleGaps(entry('09:00', '12:00'), [], now)).toEqual([]);
    expect(idleGaps(entry('09:00', '12:00'), [span('09:00', '10:00')], now)).toEqual([]);
  });

  test('activity after the entry ended does not count as coming back', () => {
    const active = [span('09:00', '10:00'), span('13:00', '14:00')];
    expect(idleGaps(entry('09:00', '12:00'), active, now)).toEqual([]);
  });

  test('entries made by hand are left alone', () => {
    const active = [span('08:00', '09:00'), span('10:00', '10:05')];
    expect(idleGaps(entry('09:00', '10:05', { manual: true }), active, now)).toEqual([]);
  });
});

describe('answering', () => {
  const active = [span('09:00', '10:00'), span('10:30', '11:00'), span('11:20', '12:00')];

  test('keeping one gap leaves the time alone and still asks about the other', async () => {
    const server: any = createFakeServer({ events: [entry('09:00', '12:00')] });
    const [first] = idleGaps(server.store.events[0], active, at('12:00'));
    await keepGap(server, first);
    const [saved] = server.store.events;
    expect(saved.duration).toBe(3 * 3600);
    expect(times(idleGaps(saved, active, at('12:00')))).toEqual([[at('11:00'), at('11:20')]]);
  });

  test('removing a gap splits the entry around it', async () => {
    const server: any = createFakeServer({ events: [entry('09:00', '12:00')] });
    await discardGap(server, idleGaps(server.store.events[0], active, at('12:00'))[0]);
    const [before, after] = server.store.events;
    expect([before.timestamp, before.duration]).toEqual(['2026-03-10T09:00:00.000Z', 3600]);
    expect([after.timestamp, after.duration]).toEqual(['2026-03-10T10:30:00.000Z', 90 * 60]);
    expect(after.data).toEqual(before.data);
    expect(idleGaps(before, active, at('12:00'))).toEqual([]);
  });

  test('a running timer keeps running after its gap is removed', async () => {
    const server: any = createFakeServer({ events: [entry('09:00', null)] });
    await discardGap(server, idleGaps(server.store.events[0], active, at('12:00'))[0]);
    expect(server.store.events.map(e => [e.data.running, e.duration])).toEqual([
      [false, 3600],
      [true, 0],
    ]);
  });

  test('a gap at the very start only moves the start', async () => {
    const server: any = createFakeServer({ events: [entry('08:00', '10:00')] });
    await discardGap(server, idleGaps(server.store.events[0], active, at('12:00'))[0]);
    expect(server.store.events).toHaveLength(1);
    expect(server.store.events[0]).toMatchObject({
      timestamp: '2026-03-10T09:00:00.000Z',
      duration: 3600,
    });
  });

  test('a failure halfway loses no time', async () => {
    const server: any = createFakeServer({ events: [entry('09:00', '12:00')] });
    server.replaceEvent.mockRejectedValueOnce(new Error('offline'));
    const [gap] = idleGaps(server.store.events[0], active, at('12:00'));
    await expect(discardGap(server, gap)).rejects.toThrow('offline');
    expect(server.store.events[0].duration).toBe(3 * 3600);
  });
});
