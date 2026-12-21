<template lang="pug">
div.today
  header.today__header
    h1 {{ $t('nav.today') }}
    time.today__date {{ dateLabel }}

  div.today__notice(v-if="stoppedSince" role="status" data-testid="tracking-stopped")
    icon(name="exclamation-triangle")
    div
      b {{ $t('today.stopped.title') }}
      div {{ $t('today.stopped.body') }} {{ $t('today.stopped.last') }} {{ stoppedSince }}.
        |  #[a(href="https://docs.activitywatch.net/en/latest/troubleshooting.html" target="_blank" rel="noopener") {{ $t('today.stopped.fix') }}]

  div.today__notice(v-if="failed" role="alert")
    icon(name="exclamation-triangle")
    div.flex-fill {{ $t('today.loadFailed') }}
    b-button(size="sm" variant="primary" @click="load") {{ $t('common.retry') }}

  div.aw-loading.text-muted(v-if="loading") {{ $t('common.loading') }}

  template(v-else-if="!failed")
    aw-idle-review(v-if="host" :host="host")

    div.aw-totals
      p.aw-total
        strong(data-testid="tracked-total") {{ short(trackedSeconds) }}
        span {{ $t('today.timed') }}
      p.aw-total.aw-total--quiet
        strong(data-testid="active-total") {{ short(activeSeconds) }}
        span {{ $t('today.atComputer') }}
      p.aw-total.aw-total--quiet(v-if="goal && streak")
        strong(data-testid="streak") {{ streak }}
        span {{ $t('goal.streak') }}

    goal-meter.today__goal(v-if="goal && isWorkDay" :seconds="trackedSeconds" :goal="goal")

    aw-day-ribbon.today__ribbon(:timers="timers" :active="active" :colors="colors" :now="now" :summary="summary")

    div.aw-columns
      section
        div.aw-section-heading
          h2 {{ $t('today.byTimer') }}
          router-link(to="/tickets") {{ $t('today.allTickets') }}
        time-list(v-if="totals.length" :rows="totals")
        p.aw-section-empty(v-else) {{ $t('today.noTimers') }}

      most-used(:apps="apps" :sites="sites" :has-browser-bucket="hasBrowserBucket")

    aw-entry-list.today__entries(:events="timerEvents" :now="now")
</template>

<script lang="ts">
import 'vue-awesome/icons/exclamation-triangle';
import moment from 'moment';
import { useBucketsStore } from '~/stores/buckets';
import { useServerStore } from '~/stores/server';
import { useSettingsStore } from '~/stores/settings';
import { useTicketsStore } from '~/stores/tickets';
import { entryName, findByTitle } from '~/util/tickets';
import DayRibbon from '~/components/DayRibbon.vue';
import EntryList from '~/components/EntryList.vue';
import IdleReview from '~/components/IdleReview.vue';
import GoalMeter from '~/components/GoalMeter.vue';
import MostUsed from '~/components/MostUsed.vue';
import TimeList from '~/components/TimeList.vue';
import { dayPeriods, goalStreak, isWorkDay, secondsPerDay } from '~/util/goal';
import { getClient } from '~/util/awclient';
import { getTimerEvents } from '~/util/stopwatch';
import { get_day_period, get_today_with_offset, compact_duration } from '~/util/time';
import { coveredSeconds, eventSpans, joinSpans, timerSpans, timerTotals } from '~/util/today';
import { getUsage } from '~/util/workday';

const REFRESH_MS = 60 * 1000;
// The idle watcher reports every few seconds, also while the user is away. Ten
// silent minutes therefore means it stopped; the margin covers waking from sleep.
const STOPPED_AFTER_MS = 10 * 60 * 1000;
// A year. Only the current streak is shown, so a longer look back changes nothing sooner.
const STREAK_DAYS = 366;

export default {
  name: 'Today',
  components: {
    'goal-meter': GoalMeter,
    'most-used': MostUsed,
    'time-list': TimeList,
    'aw-day-ribbon': DayRibbon,
    'aw-idle-review': IdleReview,
    'aw-entry-list': EntryList,
  },
  data() {
    return {
      loading: true,
      host: '',
      failed: false,
      now: Date.now(),
      timerEvents: [],
      activeEvents: [],
      apps: [],
      sites: [],
      history: { days: [], seconds: [] },
      lastReport: null as number | null,
      hasBrowserBucket: false,
    };
  },
  computed: {
    period() {
      const { startOfDay } = useSettingsStore();
      // Depends on `now`, so a page left open overnight moves on to the new day.
      void this.now;
      const [start, end] = get_day_period(get_today_with_offset(startOfDay), startOfDay).split('/');
      return { start: new Date(start).getTime(), end: new Date(end).getTime() };
    },
    dateLabel(): string {
      return moment(this.period.start).format('dddd, LL');
    },
    timers() {
      const { tickets } = useTicketsStore();
      return timerSpans(this.timerEvents, this.period, this.now, e => entryName(e, tickets));
    },
    active() {
      return joinSpans(eventSpans(this.activeEvents, this.period));
    },
    trackedSeconds(): number {
      return coveredSeconds(this.timers);
    },
    activeSeconds(): number {
      return coveredSeconds(eventSpans(this.activeEvents, this.period));
    },
    totals() {
      const { tickets } = useTicketsStore();
      return timerTotals(this.timers).map(t => {
        // Rows are named after tickets, so the title leads back to the ticket.
        const ticket = t.label && findByTitle(tickets, t.label);
        return {
          ...t,
          name: t.label || this.$t('ui.stopwatchEntry.noLabel'),
          to: ticket ? { path: '/reports', query: { ticket: ticket.id, range: 'day' } } : null,
        };
      });
    },
    colors() {
      return Object.fromEntries(this.totals.map(t => [t.label, t.color]));
    },
    goal(): number {
      return useSettingsStore().dailyGoalHours * 3600;
    },
    isWorkDay(): boolean {
      return isWorkDay(this.period, useSettingsStore().workDays);
    },
    streak(): number {
      const { days, seconds } = this.history;
      const live = [...seconds.slice(0, -1), this.trackedSeconds];
      return goalStreak(days, live, this.goal, useSettingsStore().workDays);
    },
    summary(): string {
      return [
        `${this.$t('today.timed')}: ${this.short(this.trackedSeconds)}`,
        `${this.$t('today.atComputer')}: ${this.short(this.activeSeconds)}`,
      ].join('. ');
    },
    stoppedSince(): string | null {
      if (!this.lastReport || this.now - this.lastReport < STOPPED_AFTER_MS) return null;
      return moment(this.lastReport).from(this.now);
    },
  },
  watch: {
    'period.start': 'loadHistory',
  },
  mounted() {
    this.clock = setInterval(() => (this.now = Date.now()), 10 * 1000);
    this.poll = setInterval(() => this.load(), REFRESH_MS);
    this.$root.$on('aw-timers-changed', this.reload);
    this.reload();
  },
  beforeDestroy() {
    clearInterval(this.clock);
    clearInterval(this.poll);
    this.$root.$off('aw-timers-changed', this.reload);
  },
  methods: {
    short: compact_duration,
    reload() {
      this.load();
      this.loadHistory();
    },
    async load() {
      try {
        this.now = Date.now();
        const buckets = useBucketsStore();
        const server = useServerStore();
        await Promise.all([buckets.loadBuckets(), server.info ? null : server.getInfo()]);
        const host = server.info?.hostname;
        this.host = host;
        const reports = buckets
          .bucketsAFK(host)
          .map(id => new Date(buckets.getBucket(id).last_updated).getTime())
          .filter(time => time > 0);
        this.lastReport = reports.length ? Math.max(...reports) : null;
        this.hasBrowserBucket = buckets.bucketsBrowser(host).length > 0;
        await Promise.all([this.loadTimers(), this.loadActivity(host)]);
        this.now = Date.now();
        this.failed = false;
      } catch (error) {
        console.error('Unable to load today', error);
        this.failed = true;
      } finally {
        this.loading = false;
      }
    },
    async loadTimers() {
      this.timerEvents = await getTimerEvents(getClient(), this.period);
    },
    async loadHistory() {
      try {
        const { startOfDay } = useSettingsStore();
        const days = dayPeriods(get_today_with_offset(startOfDay), STREAK_DAYS, startOfDay);
        const period = { start: days[0].start, end: days[days.length - 1].end };
        const events = await getTimerEvents(getClient(), period);
        this.history = { days, seconds: secondsPerDay(events, days, Date.now()) };
      } catch (error) {
        // load() already reports connection problems for the page.
        console.error('Unable to load the streak', error);
      }
    },
    async loadActivity(host: string) {
      const usage = await getUsage(getClient(), host, [this.period]);
      this.activeEvents = usage.active;
      this.apps = usage.apps;
      this.sites = usage.sites;
    },
  },
};
</script>

<style lang="scss" scoped>
.today__header {
  align-items: baseline;
  display: flex;
  flex-wrap: wrap;
  gap: 0 0.9rem;
  margin-bottom: 1.5rem;

  h1 {
    margin: 0;
  }
}

.today__date {
  color: var(--aw-text-muted);
}

.today__notice {
  align-items: center;
  background: var(--aw-warning-soft);
  border-radius: var(--aw-radius);
  color: var(--aw-warning-text);
  display: flex;
  gap: 0.75rem;
  margin-bottom: 1.5rem;
  padding: 0.8rem 1rem;

  .fa-icon {
    flex: none;
  }

  a {
    color: inherit;
    text-decoration: underline;
  }
}

.today__goal {
  margin: -0.25rem 0 2rem;
}

.today__ribbon {
  margin-bottom: 2.75rem;
}

.today__entries {
  margin-top: 2.75rem;
}
</style>
