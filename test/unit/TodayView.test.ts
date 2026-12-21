import { shallowMount } from '@vue/test-utils';
import { createPinia, setActivePinia } from 'pinia';
import Today from '~/views/Today.vue';
import { useServerStore } from '~/stores/server';
import { useSettingsStore } from '~/stores/settings';
import { getClient } from '~/util/awclient';
import GoalMeter from '~/components/GoalMeter.vue';
import MostUsed from '~/components/MostUsed.vue';
import SegmentedControl from '~/components/SegmentedControl.vue';
import TimeList from '~/components/TimeList.vue';

jest.mock('~/util/awclient', () => ({ getClient: jest.fn() }));

const flushPromises = () => new Promise(resolve => setTimeout(resolve));
const NOW = new Date('2026-03-10T15:00:00').getTime();
const minutesAgo = (n: number) => new Date(NOW - n * 60 * 1000).toISOString();

function mockServer({ reported = 0, web = false, running = [] } = {}) {
  const bucket = (id, type, hostname, last_updated) => ({ id, type, hostname, last_updated });
  const buckets = [
    bucket('aw-watcher-window_pc', 'currentwindow', 'pc', minutesAgo(reported)),
    bucket('aw-watcher-afk_pc', 'afkstatus', 'pc', minutesAgo(reported)),
    bucket('aw-stopwatch', 'general.stopwatch', 'unknown', minutesAgo(1)),
    ...(web ? [bucket('aw-watcher-web_pc', 'web.tab.current', 'pc', minutesAgo(1))] : []),
  ];
  const client = {
    getBuckets: jest.fn().mockResolvedValue(Object.fromEntries(buckets.map(b => [b.id, b]))),
    getEvents: jest.fn().mockResolvedValue([
      {
        id: 1,
        timestamp: minutesAgo(180),
        duration: 3600,
        data: { label: 'Report', running: false },
      },
    ]),
    query: jest.fn().mockResolvedValue([
      {
        window: {
          active_events: [{ timestamp: minutesAgo(200), duration: 7200, data: {} }],
          app_events: [{ duration: 5400, data: { app: 'org.gnome.Nautilus' } }],
        },
        browser: { domains: [] },
      },
    ]),
    req: { post: jest.fn().mockResolvedValue({ data: [running] }) },
  };
  (getClient as jest.Mock).mockReturnValue(client);
  return client;
}

describe('Today', () => {
  let wrapper;

  beforeEach(() => {
    setActivePinia(createPinia());
    useServerStore().$patch({
      info: { hostname: 'pc', device_id: '', version: '', testing: true },
    });
    jest.spyOn(Date, 'now').mockReturnValue(NOW);
  });
  afterEach(() => {
    wrapper?.destroy();
    jest.restoreAllMocks();
  });

  async function mountToday() {
    wrapper = shallowMount(Today, {
      stubs: {
        icon: true,
        'router-link': true,
        'b-button': true,
        'aw-idle-review': true,
        'aw-day-ribbon': true,
        'aw-entry-list': true,
        'goal-meter': GoalMeter,
        'most-used': MostUsed,
        'segmented-control': SegmentedControl,
        'time-list': TimeList,
      },
    });
    await flushPromises();
    return wrapper;
  }

  test('shows timed and active totals and readable app names', async () => {
    mockServer();
    await mountToday();
    expect(wrapper.find('[data-testid="tracked-total"]').text()).toBe('1h 0m');
    expect(wrapper.find('[data-testid="active-total"]').text()).toBe('2h 0m');
    expect(wrapper.text()).toContain('Nautilus');
    expect(wrapper.find('[data-testid="tracking-stopped"]').exists()).toBe(false);
  });

  test('says so when every watcher has gone silent', async () => {
    // The Activity banner needs one live watcher, so a total stop went unnoticed.
    mockServer({ reported: 60 });
    await mountToday();
    expect(wrapper.find('[data-testid="tracking-stopped"]').text()).toContain('an hour ago');
  });

  test('counts a timer left running since yesterday from the start of today', async () => {
    mockServer({
      running: [
        {
          id: 9,
          timestamp: minutesAgo(24 * 60),
          duration: 0,
          data: { label: 'Old', running: true },
        },
      ],
    });
    await mountToday();
    // The day starts at 04:00 by default, so 11 hours at 15:00
    expect(wrapper.find('[data-testid="tracked-total"]').text()).toBe('11h 0m');
  });

  test('explains missing sites by the missing extension', async () => {
    mockServer();
    await mountToday();
    await wrapper.findAll('[aria-pressed]').at(1).trigger('click');
    expect(wrapper.text()).toContain('browser extension');

    wrapper.destroy();
    mockServer({ web: true });
    await mountToday();
    await wrapper.findAll('[aria-pressed]').at(1).trigger('click');
    expect(wrapper.text()).not.toContain('browser extension');
  });

  test('shows progress to the goal on a working day only', async () => {
    mockServer();
    await mountToday();
    // NOW is a Tuesday. One of the default six hours is done.
    expect(wrapper.find('[role="progressbar"]').attributes('aria-valuenow')).toBe('16');
    expect(wrapper.text()).toContain('5h 0m to go');
    useSettingsStore().$patch({ workDays: [1] });
    await flushPromises();
    expect(wrapper.find('[role="progressbar"]').exists()).toBe(false);
  });

  test('offers a retry instead of zeros when loading fails', async () => {
    jest.spyOn(console, 'error').mockImplementation(() => undefined);
    const client = mockServer();
    client.query.mockRejectedValue(new Error('offline'));
    await mountToday();
    expect(wrapper.find('[role="alert"]').exists()).toBe(true);
    expect(wrapper.find('[data-testid="tracked-total"]').exists()).toBe(false);
  });
});
