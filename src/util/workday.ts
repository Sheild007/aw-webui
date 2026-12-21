import type { AWClient, IEvent } from 'aw-client';
import {
  canonicalEvents,
  DesktopQueryParams,
  fullDesktopQuery,
  querystr_to_array,
} from '~/queries';
import { useBucketsStore } from '~/stores/buckets';
import { useSettingsStore } from '~/stores/settings';
import type { Span } from '~/util/today';

export interface Usage {
  active: IEvent[];
  apps: IEvent[];
  sites: IEvent[];
}

const NO_USAGE: Usage = { active: [], apps: [], sites: [] };

const toPeriod = ({ start, end }: Span) =>
  `${new Date(start).toISOString()}/${new Date(end).toISOString()}`;

function desktopParams(host: string): DesktopQueryParams | null {
  const buckets = useBucketsStore();
  if (!buckets.available(host).window) return null;
  return {
    ...buckets.desktopBucketIds(host),
    bid_browsers: buckets.bucketsBrowser(host),
    filter_afk: true,
    always_active_pattern: useSettingsStore().always_active_pattern,
    categories: [],
    filter_categories: null,
  };
}

/** Totals of events that mean the same thing, longest first. */
function sumBy(events: IEvent[], key: string): IEvent[] {
  const sums = new Map<string, IEvent>();
  for (const event of events) {
    const name = String(event.data[key] ?? '');
    const sum = sums.get(name);
    if (sum) sum.duration += event.duration;
    else sums.set(name, { ...event });
  }
  return [...sums.values()].sort((a, b) => b.duration - a.duration);
}

/** What was used while not idle, over one or more spans that do not overlap. */
export async function getUsage(client: AWClient, host: string, spans: Span[]): Promise<Usage> {
  const params = desktopParams(host);
  if (!params || !spans.length) return NO_USAGE;
  const results = await client.query(spans.map(toPeriod), fullDesktopQuery(params), {
    name: 'usage',
  });
  return {
    active: results.flatMap(r => r.window.active_events),
    apps: sumBy(
      results.flatMap(r => r.window.app_events),
      'app'
    ),
    sites: sumBy(
      results.flatMap(r => r.browser.domains),
      '$domain'
    ),
  };
}

/** Only the time the user was active, which is much lighter than getUsage. */
export async function getActiveEvents(
  client: AWClient,
  host: string,
  span: Span
): Promise<IEvent[]> {
  const params = desktopParams(host);
  if (!params) return [];
  const query = querystr_to_array(
    `${canonicalEvents({ ...params, bid_browsers: undefined })} RETURN = not_afk;`
  );
  const [events] = await client.query([toPeriod(span)], query, { name: 'active' });
  return events;
}
