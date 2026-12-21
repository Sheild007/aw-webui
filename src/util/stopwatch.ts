import { AWClient, IEvent } from 'aw-client';

export const STOPWATCH_BUCKET = 'aw-stopwatch';

/** What a stopwatch event stores. aw-client's EventData type only allows text and numbers. */
export interface TimerData {
  running: boolean;
  label: string;
  tags?: string[];
}

const asEventData = (data: TimerData) => data as unknown as IEvent['data'];

type Client = Pick<AWClient, 'req' | 'ensureBucket' | 'heartbeat' | 'replaceEvent'>;

/** The most recently started running timer, or null when nothing is running. */
export async function getRunningTimer(client: Client): Promise<IEvent | null> {
  // Filter on the server: a timer left running for weeks is not among the newest events.
  const query = `events = query_bucket(${JSON.stringify(STOPWATCH_BUCKET)});
    RETURN = limit_events(sort_by_timestamp(filter_keyvals(events, "running", [true])), 100);`;
  // Same bounds as Stopwatch.vue: older Rust servers reject wider timestamps.
  const response = await client.req.post('/0/query/', {
    timeperiods: ['1677-09-22T00:00:00Z/2262-04-11T00:00:00Z'],
    query: [query],
  });
  const events: IEvent[] = response.data[0];
  if (!events.length) return null;
  const latest = events.reduce((a, b) =>
    new Date(b.timestamp).getTime() > new Date(a.timestamp).getTime() ? b : a
  );
  return { ...latest, timestamp: new Date(latest.timestamp) };
}

export async function startTimer(client: Client, label: string): Promise<void> {
  await client.ensureBucket(STOPWATCH_BUCKET, 'general.stopwatch', 'unknown');
  await client.heartbeat(STOPWATCH_BUCKET, 1, {
    timestamp: new Date(),
    data: asEventData({ running: true, label, tags: [] }),
  });
}

export async function stopTimer(client: Client, event: IEvent, now = new Date()): Promise<void> {
  await client.replaceEvent(STOPWATCH_BUCKET, {
    ...event,
    duration: (now.getTime() - new Date(event.timestamp).getTime()) / 1000,
    data: asEventData({ ...(event.data as unknown as TimerData), running: false }),
  });
}

/** Clock-style elapsed time, e.g. 0:42:10. */
export function formatElapsed(seconds: number): string {
  const total = Math.max(0, Math.floor(seconds));
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${Math.floor(total / 3600)}:${pad(Math.floor(total / 60) % 60)}:${pad(total % 60)}`;
}
