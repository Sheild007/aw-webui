import { mount } from '@vue/test-utils';
import { createPinia, setActivePinia } from 'pinia';
import { useSettingsStore } from '~/stores/settings';
import { useTicketsStore } from '~/stores/tickets';
import { getClient } from '~/util/awclient';
import { getTicketSeconds, startTimer } from '~/util/stopwatch';
import { cleanTickets, entryName, findByTitle } from '~/util/tickets';
import Tickets from '~/views/Tickets.vue';
import { createFakeServer } from './fakeServer';

jest.mock('~/util/awclient', () => ({ getClient: jest.fn() }));

const flushPromises = () => new Promise(resolve => setTimeout(resolve));
const ticket = (id, title, extra = {}): any => ({
  id,
  title,
  project: '',
  notes: '',
  status: 'todo',
  created: '',
  ...extra,
});

function serve(options = {}): any {
  const server = createFakeServer(options);
  (getClient as jest.Mock).mockReturnValue(server);
  return server;
}

beforeEach(() => {
  setActivePinia(createPinia());
  jest.spyOn(console, 'log').mockImplementation(() => undefined);
});
afterEach(() => jest.restoreAllMocks());

describe('ticket data', () => {
  test('drops unusable tickets and repairs the rest', () => {
    const stored = [
      null,
      { id: 'a' },
      ticket('b', ' Fix '),
      ticket('b', 'Again'),
      { id: 'c', title: 'C', status: 'x' },
    ];
    expect(cleanTickets(stored).map(t => [t.id, t.title, t.status])).toEqual([
      ['b', 'Fix', 'todo'],
      ['c', 'C', 'todo'],
    ]);
    expect(cleanTickets('nonsense')).toEqual([]);
  });

  test('finds titles regardless of case and spacing', () => {
    expect(findByTitle([ticket('a', 'Fix login')], ' fix LOGIN ')?.id).toBe('a');
  });

  test('renaming a ticket renames its history; deleting it keeps the label', () => {
    const event: any = { data: { label: 'Old name', ticket: 'a' } };
    expect(entryName(event, [ticket('a', 'New name')])).toBe('New name');
    expect(entryName(event, [])).toBe('Old name');
  });
});

describe('tickets store', () => {
  test('keeps a ticket another tab added meanwhile', async () => {
    const server = serve({ settings: { tickets: [ticket('a', 'Mine')] } });
    await useSettingsStore().ensureLoaded();
    server.store.settings.tickets.push(ticket('b', 'Other tab'));
    await useTicketsStore().add('Third');
    expect(server.store.settings.tickets.map(t => t.title)).toEqual(['Mine', 'Other tab', 'Third']);
  });

  test('adding an existing title returns that ticket', async () => {
    const server = serve({ settings: { tickets: [ticket('a', 'Fix login')] } });
    expect((await useTicketsStore().add('fix login')).id).toBe('a');
    expect(server.store.settings.tickets).toHaveLength(1);
  });
});

describe('timers on tickets', () => {
  test('starting one timer stops every other, keeping their data', async () => {
    const hourAgo = new Date(Date.now() - 3600 * 1000).toISOString();
    const running = label => ({ timestamp: hourAgo, data: { label, running: true, tags: ['x'] } });
    const server = serve({ events: [running('A'), running('B')] });
    await startTimer(server, { label: 'C', ticket: 'c' });
    const [a, b, c] = server.store.events;
    for (const stopped of [a, b]) {
      expect(stopped.data).toMatchObject({ running: false, tags: ['x'] });
      expect(stopped.duration).toBeCloseTo(3600, -1);
    }
    expect(c.data).toEqual({ label: 'C', ticket: 'c', running: true, tags: [] });
  });

  test('sums finished time per ticket', async () => {
    const entry = (id, duration) => ({ timestamp: '', duration, data: { ticket: id } });
    const server = serve({ events: [entry('a', 60), entry('b', 5), entry('a', 30)] });
    expect(await getTicketSeconds(server)).toEqual({ a: 90, b: 5 });
  });
});

describe('Tickets page', () => {
  let wrapper;
  afterEach(() => wrapper?.destroy());

  async function mountPage() {
    wrapper = mount(Tickets, {
      stubs: {
        icon: true,
        'router-link': { props: ['to'], template: '<a><slot /></a>' },
        'b-button': {
          template: '<button :type="$attrs.type" @click="$emit(\'click\')"><slot /></button>',
        },
      },
    });
    await flushPromises();
    await flushPromises();
  }

  test('adds a ticket and starts it, which moves it to Doing', async () => {
    const server = serve();
    await mountPage();
    await wrapper.find('[data-testid="ticket-title"]').setValue('Write report');
    await wrapper.find('form').trigger('submit');
    await flushPromises();
    expect(wrapper.find('.tickets__title').text()).toBe('Write report');

    await wrapper.find('.tickets__toggle').trigger('click');
    await flushPromises();
    await flushPromises();
    const [saved] = server.store.settings.tickets;
    expect(saved.status).toBe('doing');
    expect(server.store.events[0].data.ticket).toBe(saved.id);
    expect(wrapper.find('li').classes()).toContain('is-running');
  });

  test('shows this week and this month, and links each time to its report', async () => {
    // Only the clock is faked: the tests wait on real timeouts.
    jest.useFakeTimers({
      now: new Date('2026-04-15T15:00:00'), // a Wednesday
      doNotFake: [
        'setTimeout',
        'clearTimeout',
        'setInterval',
        'clearInterval',
        'nextTick',
        'setImmediate',
        'queueMicrotask',
      ],
    });
    const at = (start, hours, extra = {}) => ({
      timestamp: new Date(start).toISOString(),
      duration: hours * 3600,
      data: { ticket: 'a', label: 'Report', running: false, ...extra },
    });
    serve({
      settings: { tickets: [ticket('a', 'Report', { status: 'doing' })] },
      events: [
        at('2026-04-14T09:00:00', 2), // this week
        at('2026-04-02T09:00:00', 3), // this month, an earlier week
        at('2026-03-30T10:00:00', 1), // Monday of the week before: neither
        { ...at('2026-04-15T14:00:00', 0), data: { ticket: 'a', label: 'Report', running: true } },
      ],
    });
    try {
      await mountPage();
      expect(wrapper.find('[data-testid="week-total"]').text()).toBe('3h 0m this week');
      expect(wrapper.find('[data-testid="month-total"]').text()).toBe('6h 0m this month');
      expect(wrapper.find('.tickets__time').props('to')).toEqual({
        path: '/reports',
        query: { ticket: 'a', range: 'all' },
      });
    } finally {
      jest.useRealTimers();
    }
  });

  test('deleting needs a second click and leaves the logged time', async () => {
    const entry = { timestamp: '', duration: 60, data: { ticket: 'a', label: 'Old' } };
    const server = serve({ settings: { tickets: [ticket('a', 'Old')] }, events: [entry] });
    await mountPage();
    await wrapper.find('.tickets__title').trigger('click');
    await wrapper.find('.tickets__delete').trigger('click');
    await flushPromises();
    expect(server.store.settings.tickets).toHaveLength(1);
    await wrapper.find('.tickets__delete').trigger('click');
    await flushPromises();
    expect(server.store.settings.tickets).toHaveLength(0);
    expect(server.store.events).toHaveLength(1);
  });
});
