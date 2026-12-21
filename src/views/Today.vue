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
    div.today__totals
      p.today__total
        strong(data-testid="tracked-total") {{ short(trackedSeconds) }}
        span {{ $t('today.timed') }}
      p.today__total.today__total--quiet
        strong(data-testid="active-total") {{ short(activeSeconds) }}
        span {{ $t('today.atComputer') }}

    aw-day-ribbon.today__ribbon(:timers="timers" :active="active" :colors="colors" :now="now" :summary="summary")

    div.today__columns
      section
        div.today__heading
          h2 {{ $t('today.byTimer') }}
          router-link(to="/tickets") {{ $t('today.allTickets') }}
        ul.today__list(v-if="totals.length")
          li(v-for="row in totals" :key="row.label")
            i.today__swatch(:style="{ backgroundColor: row.color }")
            span.today__name {{ row.label || $t('ui.stopwatchEntry.noLabel') }}
            span.today__time {{ short(row.seconds) }}
        p.today__empty(v-else) {{ $t('today.noTimers') }}

      section
        div.today__heading
          h2 {{ $t('today.mostUsed') }}
          div.today__switch(role="group" :aria-label="$t('today.mostUsed')")
            button(v-for="kind in ['apps', 'sites']" :key="kind" type="button" :aria-pressed="used === kind ? 'true' : 'false'" @click="used = kind") {{ kind === 'apps' ? $t('today.apps') : $t('today.sites') }}
        ul.today__list.today__list--bars(v-if="usage.length")
          li(v-for="row in usage" :key="row.name")
            span.today__name(:title="row.name") {{ row.name }}
            span.today__time {{ short(row.seconds) }}
            span.today__bar(:style="{ width: (row.seconds / usage[0].seconds) * 100 + '%' }")
        p.today__empty(v-else-if="used === 'sites' && !hasBrowserBucket")
          | {{ $t('today.noExtension') }}
          |  #[a(href="https://docs.activitywatch.net/en/latest/watchers.html#web-browsers" target="_blank" rel="noopener") {{ $t('today.getExtension') }}]
        p.today__empty(v-else) {{ $t('today.noUsage') }}

    aw-entry-list.today__entries(:events="timerEvents" :now="now")
</template>

<script lang="ts">
import 'vue-awesome/icons/exclamation-triangle';
import moment from 'moment';
import { useBucketsStore } from '~/stores/buckets';
import { useServerStore } from '~/stores/server';
import { useSettingsStore } from '~/stores/settings';
import { useTicketsStore } from '~/stores/tickets';
import { entryName } from '~/util/tickets';
import { fullDesktopQuery } from '~/queries';
import { getClient } from '~/util/awclient';
import { getRunningTimers, STOPWATCH_BUCKET } from '~/util/stopwatch';
import { get_day_period, get_today_with_offset, seconds_to_duration } from '~/util/time';
import {
  appDisplayName,
  coveredSeconds,
  eventSpans,
  mergeSpans,
  timerSpans,
  timerTotals,
} from '~/util/today';

const REFRESH_MS = 60 * 1000;
// The idle watcher reports every few seconds, also while the user is away. Ten
// silent minutes therefore means it stopped; the margin covers waking from sleep.
const STOPPED_AFTER_MS = 10 * 60 * 1000;
const ROWS = 7;

export default {
  name: 'Today',
  components: {
    'aw-day-ribbon': () => import('~/components/DayRibbon.vue'),
    'aw-entry-list': () => import('~/components/EntryList.vue'),
  },
  data() {
    return {
      loading: true,
      failed: false,
      now: Date.now(),
      timerEvents: [],
      activeEvents: [],
      apps: [],
      sites: [],
      used: 'apps',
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
      // Idle detection splits activity at every short pause. Joining gaps under a
      // minute keeps the drawing readable; the total below uses the exact spans.
      const minute = 60 * 1000;
      const spans = eventSpans(this.activeEvents, this.period);
      return mergeSpans(spans.map(s => ({ start: s.start, end: s.end + minute }))).map(s => ({
        start: s.start,
        end: Math.min(s.end - minute, this.now),
      }));
    },
    trackedSeconds(): number {
      return coveredSeconds(this.timers);
    },
    activeSeconds(): number {
      return coveredSeconds(eventSpans(this.activeEvents, this.period));
    },
    totals() {
      return timerTotals(this.timers);
    },
    colors() {
      return Object.fromEntries(this.totals.map(t => [t.label, t.color]));
    },
    usage() {
      const rows =
        this.used === 'apps'
          ? this.apps.map(e => ({ name: appDisplayName(e.data.app), seconds: e.duration }))
          : this.sites.map(e => ({ name: e.data.$domain, seconds: e.duration }));
      return rows.filter(r => r.name && r.seconds >= 1).slice(0, ROWS);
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
  mounted() {
    this.clock = setInterval(() => (this.now = Date.now()), 10 * 1000);
    this.poll = setInterval(() => this.load(), REFRESH_MS);
    this.$root.$on('aw-timers-changed', this.load);
    this.load();
  },
  beforeDestroy() {
    clearInterval(this.clock);
    clearInterval(this.poll);
    this.$root.$off('aw-timers-changed', this.load);
  },
  methods: {
    short(seconds: number): string {
      // Seconds are noise at the scale of a day, except when there is nothing else.
      return seconds < 60
        ? seconds_to_duration(seconds)
        : seconds_to_duration(seconds).split(' ').slice(0, -1).join(' ');
    },
    async load() {
      try {
        this.now = Date.now();
        const buckets = useBucketsStore();
        const server = useServerStore();
        await Promise.all([buckets.loadBuckets(), server.info ? null : server.getInfo()]);
        const host = server.info?.hostname;
        const reports = buckets
          .bucketsAFK(host)
          .map(id => new Date(buckets.getBucket(id).last_updated).getTime())
          .filter(time => time > 0);
        this.lastReport = reports.length ? Math.max(...reports) : null;
        this.hasBrowserBucket = buckets.bucketsBrowser(host).length > 0;
        await Promise.all([this.loadTimers(buckets), this.loadActivity(buckets, host)]);
        this.now = Date.now();
        this.failed = false;
      } catch (error) {
        console.error('Unable to load today', error);
        this.failed = true;
      } finally {
        this.loading = false;
      }
    },
    async loadTimers(buckets) {
      if (!buckets.getBucket(STOPWATCH_BUCKET)) {
        this.timerEvents = [];
        return;
      }
      const client = getClient();
      const [events, running] = await Promise.all([
        client.getEvents(STOPWATCH_BUCKET, {
          start: new Date(this.period.start),
          end: new Date(this.period.end),
          limit: -1,
        }),
        // A timer left running since yesterday is stored with zero length at its
        // start, so the day's own events do not include it.
        getRunningTimers(client),
      ]);
      const missing = running.filter(r => !events.some(e => e.id === r.id));
      this.timerEvents = [...events, ...missing];
    },
    async loadActivity(buckets, host: string) {
      if (!buckets.available(host).window) return;
      const query = fullDesktopQuery({
        ...buckets.desktopBucketIds(host),
        bid_browsers: buckets.bucketsBrowser(host),
        filter_afk: true,
        always_active_pattern: useSettingsStore().always_active_pattern,
        categories: [],
        filter_categories: null,
      });
      const period = `${new Date(this.period.start).toISOString()}/${new Date(
        this.period.end
      ).toISOString()}`;
      const [result] = await getClient().query([period], query, { name: 'today' });
      this.activeEvents = result.window.active_events;
      this.apps = result.window.app_events;
      this.sites = result.browser.domains;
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

.today__totals {
  display: flex;
  flex-wrap: wrap;
  gap: 0.5rem 2.75rem;
  margin-bottom: 1.25rem;
}

.today__total {
  margin: 0;

  strong {
    display: block;
    font-size: 2.75rem;
    font-variant-numeric: tabular-nums;
    font-weight: 650;
    letter-spacing: -0.035em;
    line-height: 1.1;
  }

  span {
    color: var(--aw-text-muted);
  }
}

.today__total--quiet strong {
  color: var(--aw-text-muted);
  font-weight: 400;
}

.today__ribbon {
  margin-bottom: 2.75rem;
}

.today__columns {
  display: grid;
  gap: 2.5rem 4rem;
  grid-template-columns: repeat(auto-fit, minmax(min(100%, 19rem), 1fr));
}

.today__entries {
  margin-top: 2.75rem;
}

.today__heading {
  align-items: center;
  display: flex;
  justify-content: space-between;
  margin-bottom: 0.6rem;
  min-height: 2rem;

  h2 {
    font-size: 1.0625rem;
    margin: 0;
  }

  a {
    font-size: 0.875rem;
  }
}

.today__list {
  list-style: none;
  margin: 0;
  padding: 0;

  li {
    align-items: center;
    border-top: 1px solid var(--aw-line);
    display: flex;
    gap: 0.7rem;
    padding: 0.6rem 0;
  }
}

.today__list--bars li {
  display: grid;
  gap: 0.4rem 0.7rem;
  grid-template-columns: 1fr auto;
}

.today__swatch {
  border-radius: 3px;
  flex: none;
  height: 0.8rem;
  width: 0.8rem;
}

.today__name {
  flex: 1;
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.today__time {
  color: var(--aw-text-muted);
  font-variant-numeric: tabular-nums;
}

.today__bar {
  background: var(--aw-series-1);
  border-radius: 2px;
  grid-column: 1 / -1;
  height: 4px;
}

.today__empty {
  border-top: 1px solid var(--aw-line);
  color: var(--aw-text-muted);
  margin: 0;
  padding-top: 0.75rem;
}

.today__switch {
  background: var(--aw-fill);
  border-radius: var(--aw-radius);
  display: flex;
  padding: 2px;

  button {
    background: none;
    border: 0;
    border-radius: 7px;
    color: var(--aw-text-muted);
    font-size: 0.8125rem;
    padding: 0.2rem 0.75rem;
    transition: background-color 120ms ease;

    &[aria-pressed='true'] {
      background: var(--aw-raised);
      box-shadow: 0 1px 2px rgba(20, 26, 40, 0.16);
      color: var(--aw-text);
      font-weight: 500;
    }

    &:focus-visible {
      outline: 2px solid var(--aw-accent);
    }
  }
}
</style>
