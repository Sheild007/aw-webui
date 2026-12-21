import type { AWClient, IEvent } from 'aw-client';
import { useBucketsStore } from '~/stores/buckets';

export const STOPWATCH_BUCKET = 'aw-stopwatch';

/** What a stopwatch event stores. aw-client's EventData type only allows text and numbers. */
export interface TimerData {
  running: boolean;
  label: string;
  tags?: string[];
  /** Id of the ticket the time is logged on. Absent on plain stopwatch entries. */
  ticket?: string;
  /** Entered or corrected by hand, so idle detection has nothing to add. */
  manual?: boolean;
}

const asEventData = (data: TimerData) => data as unknown as IEvent['data'];
const timerData = (event: IEvent) => event.data as unknown as TimerData;

// Same bounds as Stopwatch.vue: older Rust servers reject wider timestamps.
const ALL_TIME = '1677-09-22T00:00:00Z/2262-04-11T00:00:00Z';

async function queryStopwatch(client: AWClient, transform: string): Promise<IEvent[]> {
  const response = await client.req.post('/0/query/', {
    timeperiods: [ALL_TIME],
    query: [`events = query_bucket(${JSON.stringify(STOPWATCH_BUCKET)}); RETURN = ${transform};`],
  });
  return response.data[0].map(e => ({ ...e, timestamp: new Date(e.timestamp) }));
}

/** Running timers, newest first. */
export async function getRunningTimers(client: AWClient): Promise<IEvent[]> {
  // Filter on the server: a timer left running for weeks is not among the newest events.
  const events = await queryStopwatch(
    client,
    'limit_events(filter_keyvals(events, "running", [true]), 100)'
  );
  return events.sort((a, b) => b.timestamp.getTime() - a.timestamp.getTime());
}

/** Everything on timers within the period, including those that started before it. */
export async function getTimerEvents(
  client: AWClient,
  period: { start: number; end: number }
): Promise<IEvent[]> {
  const buckets = useBucketsStore();
  await buckets.ensureLoaded();
  if (!buckets.getBucket(STOPWATCH_BUCKET)) return [];
  const [events, running] = await Promise.all([
    client.getEvents(STOPWATCH_BUCKET, {
      start: new Date(period.start),
      end: new Date(period.end),
      limit: -1,
    }),
    // A running timer is stored with zero length at its start, so a period that
    // begins later does not include it.
    getRunningTimers(client),
  ]);
  return [...events, ...running.filter(r => !events.some(e => e.id === r.id))];
}

/** Finished seconds per ticket id, over all time. */
export async function getTicketSeconds(client: AWClient): Promise<Record<string, number>> {
  const events = await queryStopwatch(client, 'merge_events_by_keys(events, ["ticket"])');
  return Object.fromEntries(events.map(e => [String(e.data.ticket), e.duration]));
}

/** Starts a timer. Work happens on one thing at a time, so whatever was running stops. */
export async function startTimer(
  client: AWClient,
  timer: Pick<TimerData, 'label' | 'ticket' | 'tags'>
): Promise<void> {
  await client.ensureBucket(STOPWATCH_BUCKET, 'general.stopwatch', 'unknown');
  const now = new Date();
  for (const running of await getRunningTimers(client)) await stopTimer(client, running, now);
  // Not a heartbeat: that would merge with an identical entry ending just now.
  await client.insertEvent(STOPWATCH_BUCKET, {
    timestamp: now,
    duration: 0,
    data: asEventData({ tags: [], ...timer, running: true }),
  });
}

export async function stopTimer(client: AWClient, event: IEvent, now = new Date()): Promise<void> {
  await client.replaceEvent(STOPWATCH_BUCKET, {
    ...event,
    duration: Math.max(0, (now.getTime() - new Date(event.timestamp).getTime()) / 1000),
    data: asEventData({ ...timerData(event), running: false }),
  });
}

/** Saves a manual or edited entry. Without an id it is added. */
export async function saveEntry(
  client: AWClient,
  entry: { id?: number; start: Date; end: Date | null; data: TimerData }
): Promise<void> {
  const event: IEvent = {
    timestamp: entry.start,
    duration: entry.end ? (entry.end.getTime() - entry.start.getTime()) / 1000 : 0,
    data: asEventData(entry.data),
  };
  if (entry.id !== undefined) {
    await client.replaceEvent(STOPWATCH_BUCKET, { ...event, id: entry.id });
  } else {
    await client.ensureBucket(STOPWATCH_BUCKET, 'general.stopwatch', 'unknown');
    await client.insertEvent(STOPWATCH_BUCKET, event);
  }
}

/** Clock-style elapsed time, e.g. 0:42:10. */
export function formatElapsed(seconds: number): string {
  const total = Math.max(0, Math.floor(seconds));
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${Math.floor(total / 3600)}:${pad(Math.floor(total / 60) % 60)}:${pad(total % 60)}`;
}
