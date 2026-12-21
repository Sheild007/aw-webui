// The parts of an ActivityWatch server that timers and tickets use, in memory.
export function createFakeServer({ settings = {}, events = [] } = {}) {
  let nextId = 1;
  const store = {
    settings: { ...settings } as Record<string, any>,
    events: events.map(e => ({ id: nextId++, duration: 0, ...e })) as any[],
  };
  const copy = value => JSON.parse(JSON.stringify(value));
  const client = {
    store,
    get_settings: jest.fn(async () => copy(store.settings)),
    ensureBucket: jest.fn(async () => undefined),
    getBuckets: jest.fn(async () => ({
      'aw-stopwatch': { id: 'aw-stopwatch', type: 'general.stopwatch', hostname: 'unknown' },
    })),
    // Events overlapping the period, as the server returns them.
    getEvents: jest.fn(async (_bucket, { start, end }) =>
      copy(store.events).filter(e => {
        const from = new Date(e.timestamp).getTime();
        return from < end.getTime() && from + e.duration * 1000 > start.getTime();
      })
    ),
    insertEvent: jest.fn(async (_bucket, event) => {
      if (event.id !== undefined) throw Error("Can't insert event with ID assigned");
      store.events.push({ id: nextId++, ...copy(event) });
    }),
    replaceEvent: jest.fn(async (_bucket, event) => {
      store.events = store.events.map(e => (e.id === event.id ? copy(event) : e));
    }),
    deleteEvent: jest.fn(async (_bucket, id) => {
      store.events = store.events.filter(e => e.id !== id);
    }),
    req: {
      defaults: {},
      post: jest.fn(async (url: string, body) => {
        if (url.startsWith('/0/settings/')) {
          store.settings[url.slice('/0/settings/'.length)] = copy(body);
          return { data: null };
        }
        if (body.query[0].includes('merge_events_by_keys')) {
          const totals = {};
          for (const e of store.events.filter(x => x.data.ticket)) {
            totals[e.data.ticket] = (totals[e.data.ticket] || 0) + e.duration;
          }
          const merged = Object.entries(totals).map(([ticket, duration]) => ({
            timestamp: '2026-01-01T00:00:00Z',
            duration,
            data: { ticket },
          }));
          return { data: [merged] };
        }
        return { data: [copy(store.events.filter(e => e.data.running))] };
      }),
    },
  };
  return client;
}
