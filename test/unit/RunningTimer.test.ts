import { shallowMount } from '@vue/test-utils';
import { createPinia, setActivePinia } from 'pinia';
import RunningTimer from '~/components/RunningTimer.vue';
import { useSettingsStore } from '~/stores/settings';
import { getClient } from '~/util/awclient';
import { formatElapsed } from '~/util/stopwatch';
import { createFakeServer } from './fakeServer';

jest.mock('~/util/awclient', () => ({ getClient: jest.fn() }));

const flushPromises = () => new Promise(resolve => setTimeout(resolve));
const running = (timestamp, label) => ({
  timestamp,
  data: { running: true, label, tags: ['work'] },
});

function serve(options = {}): any {
  const server = createFakeServer(options);
  (getClient as jest.Mock).mockReturnValue(server);
  return server;
}

describe('RunningTimer', () => {
  let wrapper;
  beforeEach(() => {
    setActivePinia(createPinia());
    jest.spyOn(console, 'log').mockImplementation(() => undefined);
  });
  afterEach(() => {
    wrapper?.destroy();
    jest.restoreAllMocks();
  });

  async function mountTimer() {
    wrapper = shallowMount(RunningTimer, { stubs: { icon: true } });
    await flushPromises();
  }

  async function start(text: string) {
    await wrapper.find('input').setValue(text);
    await wrapper.find('form').trigger('submit');
    await flushPromises();
    await flushPromises();
  }

  test('shows the most recently started of several running timers', async () => {
    serve({
      events: [running('2026-01-01T09:00:00Z', 'Old'), running('2026-01-02T09:00:00Z', 'New')],
    });
    await mountTimer();
    expect(wrapper.find('.running-timer__label').text()).toBe('New');
  });

  test('new work becomes a ticket in progress, and open lists are told', async () => {
    const server = serve();
    await mountTimer();
    const changed = jest.fn();
    wrapper.vm.$root.$on('aw-timers-changed', changed);
    await start('  Write report ');
    const [ticket] = server.store.settings.tickets;
    expect(ticket).toMatchObject({ title: 'Write report', status: 'doing' });
    expect(server.store.events[0].data).toMatchObject({ ticket: ticket.id, running: true });
    expect(changed).toHaveBeenCalledTimes(1);
  });

  test('a known title continues its ticket, reopening it when done', async () => {
    const done = { id: 'a', title: 'Report', project: 'P', notes: '', status: 'done', created: '' };
    const server = serve({ settings: { tickets: [done] } });
    await mountTimer();
    await start('report');
    expect(server.store.settings.tickets).toEqual([{ ...done, status: 'doing' }]);
    expect(server.store.events[0].data.ticket).toBe('a');
  });

  test('stopping keeps the entry and its tags, and records the elapsed time', async () => {
    const started = new Date(Date.now() - 90 * 1000).toISOString();
    const server = serve({ events: [running(started, 'Report')] });
    await mountTimer();
    await wrapper.find('.running-timer__button:not(.running-timer__switch)').trigger('click');
    await flushPromises();
    const [saved] = server.store.events;
    expect(saved.data).toEqual({ running: false, label: 'Report', tags: ['work'] });
    expect(saved.duration).toBeGreaterThanOrEqual(90);
    expect(saved.duration).toBeLessThan(95);
  });

  test('switching ends one entry and starts the next at the same moment', async () => {
    const report = {
      id: 'r',
      title: 'Report',
      project: '',
      notes: '',
      status: 'doing',
      created: '',
    };
    const review = { ...report, id: 'v', title: 'Review' };
    const started = new Date(Date.now() - 600 * 1000).toISOString();
    const server = serve({
      settings: { tickets: [report, review] },
      events: [
        { ...running(started, 'Report'), data: { running: true, label: 'Report', ticket: 'r' } },
      ],
    });
    // The app loads settings, and with them the tickets, when it starts.
    await useSettingsStore().load();
    await mountTimer();
    await wrapper.find('.running-timer__switch').trigger('click');
    // The running ticket is not offered: switching to it would only split its entry.
    expect(wrapper.findAll('option').wrappers.map(o => o.element.value)).toEqual(['Review']);
    await start('Review');

    const [old, next] = server.store.events;
    expect(old.data).toMatchObject({ ticket: 'r', running: false });
    expect(next.data).toMatchObject({ ticket: 'v', running: true });
    const oldEnd = new Date(old.timestamp).getTime() + old.duration * 1000;
    expect(new Date(next.timestamp).getTime()).toBe(oldEnd);
    expect(server.store.events.filter(e => e.data.running)).toHaveLength(1);
    expect(wrapper.find('.running-timer__label').text()).toBe('Review');
  });

  test('cancelling a switch leaves the timer running', async () => {
    const server = serve({ events: [running(new Date().toISOString(), 'Report')] });
    await mountTimer();
    await wrapper.find('.running-timer__switch').trigger('click');
    await wrapper.find('form').trigger('keydown.esc');
    expect(wrapper.find('.running-timer__label').text()).toBe('Report');
    expect(server.insertEvent).not.toHaveBeenCalled();
    expect(server.replaceEvent).not.toHaveBeenCalled();
  });

  test('a failed start keeps what was typed and says so', async () => {
    const server = serve();
    server.insertEvent.mockRejectedValue(new Error('offline'));
    await mountTimer();
    await start('Report');
    expect(wrapper.find('[role="alert"]').exists()).toBe(true);
    expect(wrapper.find('input').element.value).toBe('Report');
  });

  test('formats elapsed time like a clock', () => {
    expect(formatElapsed(2530)).toBe('0:42:10');
    expect(formatElapsed(36000)).toBe('10:00:00');
    expect(formatElapsed(-5)).toBe('0:00:00');
  });
});
