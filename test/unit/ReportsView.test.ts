import { shallowMount } from '@vue/test-utils';
import { createPinia, setActivePinia } from 'pinia';
import Reports from '~/views/Reports.vue';
import { queryState } from '~/util/reportLink';
import { useServerStore } from '~/stores/server';
import { getClient } from '~/util/awclient';

jest.mock('~/util/awclient', () => ({ getClient: jest.fn() }));

const flushPromises = () => new Promise(resolve => setTimeout(resolve));
// A Wednesday
const NOW = new Date('2026-03-11T15:00:00').getTime();
const HOUR = 3600;
const entry = (id, start, hours, ticket): any => ({
  id,
  timestamp: new Date(start).toISOString(),
  duration: hours * HOUR,
  data: { label: ticket, ticket, running: false },
});
const ticket = (id, title, project) => ({ id, title, project, status: 'doing' });

describe('Reports', () => {
  let wrapper;
  let client;

  beforeEach(async () => {
    setActivePinia(createPinia());
    useServerStore().$patch({
      info: { hostname: 'pc', device_id: '', version: '', testing: true },
    });
    jest.spyOn(Date, 'now').mockReturnValue(NOW);
    jest.spyOn(console, 'log').mockImplementation(() => undefined);
    const bucket = (id, type, hostname) => ({ id, type, hostname, last_updated: '' });
    const buckets = [
      bucket('aw-watcher-window_pc', 'currentwindow', 'pc'),
      bucket('aw-watcher-afk_pc', 'afkstatus', 'pc'),
      bucket('aw-stopwatch', 'general.stopwatch', 'unknown'),
    ];
    const events = [
      entry(1, '2026-03-09T09:00:00', 6, 'a'),
      entry(2, '2026-03-10T09:00:00', 2, 'b'),
      entry(3, '2026-03-10T13:00:00', 1, 'c'),
      // Last month: outside every week shown here, but part of the ticket's whole time.
      entry(4, '2026-02-02T10:00:00', 2, 'a'),
    ];
    client = {
      getBuckets: jest.fn().mockResolvedValue(Object.fromEntries(buckets.map(b => [b.id, b]))),
      get_settings: jest.fn().mockResolvedValue({
        tickets: [ticket('a', 'Login', 'Shop'), ticket('b', 'Cart', 'Shop'), ticket('c', 'CV', '')],
      }),
      getEvents: jest.fn(async () => events),
      query: jest.fn(async (periods: string[]) =>
        periods.map(() => ({
          window: {
            active_events: [{ timestamp: events[0].timestamp, duration: HOUR, data: {} }],
            app_events: [{ duration: HOUR, data: { app: 'code' } }],
          },
          browser: { domains: [] },
        }))
      ),
      req: { defaults: {}, post: jest.fn().mockResolvedValue({ data: [[]] }) },
    };
    (getClient as jest.Mock).mockReturnValue(client);
    wrapper = shallowMount(Reports, {
      stubs: { icon: true, 'b-button': true },
      mocks: {
        $route: { query: {} },
        $router: { replace: jest.fn().mockResolvedValue(undefined) },
      },
    });
    await flushPromises();
    await flushPromises();
  });
  afterEach(() => {
    wrapper.destroy();
    jest.restoreAllMocks();
  });

  const rows = () => wrapper.vm.rows.map(r => [r.name, r.seconds / HOUR]);

  test('shows the current week from Monday, with its goal days', () => {
    expect(wrapper.vm.week.map(d => d.tracked / HOUR)).toEqual([6, 3, 0, 0, 0, 0, 0]);
    expect(wrapper.find('[data-testid="tracked-total"]').text()).toBe('9h 0m');
    expect(wrapper.find('[data-testid="days-met"]').text()).toBe('1/5');
    expect(wrapper.vm.isCurrent).toBe(true);
  });

  test('groups the same time by ticket or by project', async () => {
    expect(rows()).toEqual([
      ['Login', 6],
      ['Cart', 2],
      ['CV', 1],
    ]);
    await wrapper.setData({ groupBy: 'project' });
    expect(rows()).toEqual([
      ['Shop', 8],
      ['No project', 1],
    ]);
  });

  test('a project filter asks only about its own time and hides the goal', async () => {
    client.query.mockClear();
    await wrapper.setData({ filter: 'project:Shop' });
    await flushPromises();
    await flushPromises();
    const iso = time => new Date(time).toISOString();
    expect(client.query.mock.calls[0][0]).toEqual([
      `${iso('2026-03-09T09:00:00')}/${iso('2026-03-09T15:00:00')}`,
      `${iso('2026-03-10T09:00:00')}/${iso('2026-03-10T11:00:00')}`,
    ]);
    expect(wrapper.vm.usage.apps).toHaveLength(1);
    expect(wrapper.vm.usage.apps[0].duration).toBe(2 * HOUR);
    expect(wrapper.find('[data-testid="days-met"]').exists()).toBe(false);
  });

  test('paging moves by whole periods and never past the present', async () => {
    wrapper.vm.move(-1);
    await flushPromises();
    expect(new Date(wrapper.vm.period.start).getDate()).toBe(2);
    expect(wrapper.vm.isCurrent).toBe(false);
  });

  test('all time for one ticket adds up every entry and counts the days worked', async () => {
    await wrapper.setData({ filter: 'ticket:a', range: 'all' });
    await flushPromises();
    await flushPromises();
    expect(wrapper.find('[data-testid="tracked-total"]').text()).toBe('8h 0m');
    expect(wrapper.find('[data-testid="days-worked"]').text()).toBe('2');
    expect(wrapper.vm.$router.replace).toHaveBeenLastCalledWith({
      query: { ticket: 'a', range: 'all' },
    });

    // Without a ticket or project, all time would be everything ever: back to the week.
    await wrapper.setData({ filter: '' });
    expect(wrapper.vm.range).toBe('week');
  });

  test('reads the ticket, project and period from a link', () => {
    expect(queryState({ ticket: 'a', range: 'all' })).toEqual({ filter: 'ticket:a', range: 'all' });
    expect(queryState({ project: 'Shop', range: 'day' })).toEqual({
      filter: 'project:Shop',
      range: 'day',
    });
    expect(queryState({ range: 'all' })).toEqual({ filter: '', range: 'week' });
    expect(queryState({ range: 'year' })).toEqual({ filter: '', range: 'week' });
  });
});
