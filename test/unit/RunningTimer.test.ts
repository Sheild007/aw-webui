import { shallowMount } from '@vue/test-utils';
import RunningTimer from '~/components/RunningTimer.vue';
import { getClient } from '~/util/awclient';
import { formatElapsed, getRunningTimer, STOPWATCH_BUCKET } from '~/util/stopwatch';

jest.mock('~/util/awclient', () => ({ getClient: jest.fn() }));

const flushPromises = () => new Promise(resolve => setTimeout(resolve));
const event = (id, timestamp, label) => ({
  id,
  timestamp,
  duration: 0,
  data: { running: true, label, tags: ['work'] },
});

function mockClient(running = []) {
  const client = {
    req: { post: jest.fn().mockResolvedValue({ data: [running] }) },
    ensureBucket: jest.fn().mockResolvedValue(undefined),
    heartbeat: jest.fn().mockResolvedValue(undefined),
    replaceEvent: jest.fn().mockResolvedValue(undefined),
  };
  (getClient as jest.Mock).mockReturnValue(client);
  return client;
}

const mountTimer = () => shallowMount(RunningTimer, { stubs: { icon: true } });

describe('RunningTimer', () => {
  let wrapper;
  afterEach(() => wrapper?.destroy());

  test('shows the most recently started of several running timers', async () => {
    const client = mockClient([
      event(1, '2026-01-01T09:00:00Z', 'Old'),
      event(2, '2026-01-02T09:00:00Z', 'New'),
    ]);
    expect((await getRunningTimer(client as any)).data.label).toBe('New');
    wrapper = mountTimer();
    await flushPromises();
    expect(wrapper.find('.running-timer__label').text()).toBe('New');
  });

  test('starts a trimmed label and tells open timer lists', async () => {
    const client = mockClient();
    wrapper = mountTimer();
    const changed = jest.fn();
    wrapper.vm.$root.$on('aw-timers-changed', changed);
    await wrapper.find('input').setValue('  Write report ');
    await wrapper.find('form').trigger('submit');
    await flushPromises();
    expect(client.ensureBucket).toHaveBeenCalledWith(
      STOPWATCH_BUCKET,
      'general.stopwatch',
      'unknown'
    );
    expect(client.heartbeat.mock.calls[0][2].data).toEqual({
      running: true,
      label: 'Write report',
      tags: [],
    });
    expect(changed).toHaveBeenCalledTimes(1);
  });

  test('stopping keeps the entry and its tags, and records the elapsed time', async () => {
    const started = new Date(Date.now() - 90 * 1000).toISOString();
    const client = mockClient([event(7, started, 'Report')]);
    wrapper = mountTimer();
    await flushPromises();
    await wrapper.find('button').trigger('click');
    await flushPromises();
    const saved = client.replaceEvent.mock.calls[0][1];
    expect(saved).toMatchObject({
      id: 7,
      data: { running: false, label: 'Report', tags: ['work'] },
    });
    expect(saved.duration).toBeGreaterThanOrEqual(90);
    expect(saved.duration).toBeLessThan(95);
  });

  test('a failed start keeps what was typed and says so', async () => {
    const client = mockClient();
    client.heartbeat.mockRejectedValue(new Error('offline'));
    wrapper = mountTimer();
    await wrapper.find('input').setValue('Report');
    await wrapper.find('form').trigger('submit');
    await flushPromises();
    expect(wrapper.find('[role="alert"]').exists()).toBe(true);
    expect(wrapper.find('input').element.value).toBe('Report');
  });

  test('formats elapsed time like a clock', () => {
    expect(formatElapsed(2530)).toBe('0:42:10');
    expect(formatElapsed(36000)).toBe('10:00:00');
    expect(formatElapsed(-5)).toBe('0:00:00');
  });
});
