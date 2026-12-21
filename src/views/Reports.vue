<template lang="pug">
div.reports
  header.reports__header
    h1 {{ $t('nav.reports') }}
    div.reports__filters
      segmented-control(v-model="range" :options="ranges" :label="$t('reports.period')")
      div.reports__pager(v-if="range !== 'all'")
        button(type="button" :aria-label="$t('reports.previous')" @click="move(-1)") #[icon(name="chevron-left" scale="0.8")]
        span {{ title }}
        button(type="button" :aria-label="$t('reports.next')" :disabled="isCurrent" @click="move(1)") #[icon(name="chevron-right" scale="0.8")]
      select.custom-select.reports__work(v-model="filter" :aria-label="$t('reports.filter')")
        option(value="") {{ $t('reports.everything') }}
        optgroup(v-if="store.projects.length" :label="$t('tickets.project')")
          option(v-for="project in store.projects" :key="project" :value="'project:' + project") {{ project }}
        optgroup(v-if="store.tickets.length" :label="$t('nav.tickets')")
          option(v-for="ticket in store.tickets" :key="ticket.id" :value="'ticket:' + ticket.id") {{ ticket.title }}

  p.reports__failed(v-if="failed" role="alert")
    | {{ $t('today.loadFailed') }}
    b-button.ml-2(size="sm" variant="primary" @click="load") {{ $t('common.retry') }}
  p.text-muted(v-else-if="!loaded") {{ $t('common.loading') }}

  div(v-else :class="{ 'is-loading': loading }")
    div.aw-totals
      p.aw-total
        strong(data-testid="tracked-total") {{ short(trackedSeconds) }}
        span {{ $t('today.timed') }}
      p.aw-total.aw-total--quiet
        strong(data-testid="active-total") {{ short(activeSeconds) }}
        span {{ filter ? $t('reports.activeOnThis') : $t('today.atComputer') }}
      p.aw-total.aw-total--quiet(v-if="range === 'all'")
        strong(data-testid="days-worked") {{ daysWorked }}
        span {{ $t('reports.daysWorked') }}
      p.aw-total.aw-total--quiet(v-if="range === 'week' && goal")
        strong(data-testid="days-met") {{ daysMet }}
        span {{ $t('reports.daysMet') }}

    week-bars.reports__chart(v-if="range === 'week'" :days="week" :goal="goal")
    day-ribbon.reports__chart(v-else-if="range === 'day' && (timers.length || active.length)" :timers="timers" :active="active" :colors="colors" :now="lastMoment" :live="isCurrent" :summary="title")

    div.aw-columns
      section
        div.aw-section-heading
          h2 {{ $t('reports.where') }}
          segmented-control(v-model="groupBy" :options="groupings" :label="$t('reports.where')")
        time-list(v-if="rows.length" :rows="rows")
        p.aw-section-empty(v-else) {{ $t('reports.noTimers') }}
      most-used(:apps="usage.apps" :sites="usage.sites" :has-browser-bucket="hasBrowserBucket")

    entry-list.reports__entries(v-if="range === 'day'" :events="events" :now="now" :until="lastMoment")
</template>

<script lang="ts">
import 'vue-awesome/icons/chevron-left';
import 'vue-awesome/icons/chevron-right';
import moment from 'moment';
import DayRibbon from '~/components/DayRibbon.vue';
import EntryList from '~/components/EntryList.vue';
import MostUsed from '~/components/MostUsed.vue';
import SegmentedControl from '~/components/SegmentedControl.vue';
import TimeList from '~/components/TimeList.vue';
import WeekBars from '~/components/WeekBars.vue';
import { useBucketsStore } from '~/stores/buckets';
import { useServerStore } from '~/stores/server';
import { useSettingsStore } from '~/stores/settings';
import { useTicketsStore } from '~/stores/tickets';
import { getClient } from '~/util/awclient';
import { dayPeriods, isWorkDay, weekPeriods } from '~/util/goal';
import { getTimerEvents } from '~/util/stopwatch';
import { entryName } from '~/util/tickets';
import { compact_duration, get_today_with_offset } from '~/util/time';
import {
  coveredSeconds,
  eventSpans,
  joinSpans,
  mergeSpans,
  timerSpans,
  timerTotals,
} from '~/util/today';
import { queryState } from '~/util/reportLink';
import { getUsage } from '~/util/workday';

// Same bounds as the stopwatch's all-time query: older Rust servers reject wider timestamps.
// Fixed, not "until now": the period is watched, and a moving end would reload endlessly.
const ALL_TIME = {
  start: Date.parse('1677-09-22T00:00:00Z'),
  end: Date.parse('2262-04-11T00:00:00Z'),
};

export default {
  name: 'Reports',
  components: {
    'day-ribbon': DayRibbon,
    'entry-list': EntryList,
    'most-used': MostUsed,
    'segmented-control': SegmentedControl,
    'time-list': TimeList,
    'week-bars': WeekBars,
  },
  data() {
    return {
      store: useTicketsStore(),
      // Links from Tickets and Today name the ticket or project and the period.
      ...queryState(this.$route?.query || {}),
      // Any day inside the period shown, as YYYY-MM-DD
      date: get_today_with_offset(),
      groupBy: 'ticket',
      loaded: false,
      loading: false,
      failed: false,
      now: Date.now(),
      allEvents: [],
      usage: { active: [], apps: [], sites: [] },
      hasBrowserBucket: false,
    };
  },
  computed: {
    ranges() {
      return [
        { value: 'day', text: this.$t('reports.day') },
        { value: 'week', text: this.$t('reports.week') },
        // Everything only makes sense for one piece of work, not for all of it.
        ...(this.filter ? [{ value: 'all', text: this.$t('reports.all') }] : []),
      ];
    },
    groupings() {
      return [
        { value: 'ticket', text: this.$t('entries.name') },
        { value: 'project', text: this.$t('tickets.project') },
      ];
    },
    days() {
      const { startOfDay, startOfWeek } = useSettingsStore();
      if (this.range === 'day') return dayPeriods(this.date, 1, startOfDay);
      return weekPeriods(this.date, startOfDay, startOfWeek);
    },
    period() {
      if (this.range === 'all') return ALL_TIME;
      return { start: this.days[0].start, end: this.days[this.days.length - 1].end };
    },
    query() {
      const [kind, id] = this.filter ? this.filter.split(/:(.*)/) : [];
      return { ...(kind ? { [kind]: id } : {}), range: this.range };
    },
    isCurrent(): boolean {
      return this.now < this.period.end;
    },
    title(): string {
      const start = moment(this.period.start);
      if (this.range === 'all') return this.$t('reports.all');
      if (this.range === 'day') return start.format('ddd, ll');
      return `${start.format('D MMM')} – ${moment(this.days[6].start).format('D MMM YYYY')}`;
    },
    events() {
      const [kind, id] = [
        this.filter.split(':')[0],
        this.filter.slice(this.filter.indexOf(':') + 1),
      ];
      if (!this.filter) return this.allEvents;
      return this.allEvents.filter(e =>
        kind === 'ticket' ? e.data.ticket === id : this.projectOf(e) === id
      );
    },
    timers() {
      return timerSpans(this.events, this.period, this.now, this.nameOf);
    },
    active() {
      return joinSpans(eventSpans(this.usage.active, this.period));
    },
    lastMoment(): number {
      if (this.isCurrent) return this.now;
      const ends = [...this.timers, ...this.active].map(s => s.end);
      // An empty past day has no last moment, so suggest eight hours into it, around noon.
      return ends.length ? Math.max(...ends) : this.period.start + 8 * 3600 * 1000;
    },
    trackedSeconds(): number {
      return coveredSeconds(this.timers);
    },
    activeSeconds(): number {
      return coveredSeconds(eventSpans(this.usage.active, this.period));
    },
    // The goal is about the whole day, so it says nothing about a single ticket.
    goal(): number {
      return this.filter ? 0 : useSettingsStore().dailyGoalHours * 3600;
    },
    week() {
      return this.days.map(day => ({
        name: moment(day.start).format('ddd'),
        tracked: coveredSeconds(timerSpans(this.events, day, this.now)),
        active: this.filter ? null : coveredSeconds(eventSpans(this.usage.active, day)),
      }));
    },
    daysWorked(): number {
      // A day is counted where its timers start; one past midnight counts once.
      const offset = moment.duration(useSettingsStore().startOfDay).asMilliseconds();
      return new Set(this.timers.map(s => moment(s.start - offset).format('YYYY-MM-DD'))).size;
    },
    daysMet(): string {
      const { workDays } = useSettingsStore();
      const met = this.week.filter(d => d.tracked >= this.goal).length;
      return `${met}/${this.days.filter(d => isWorkDay(d, workDays)).length}`;
    },
    colors() {
      return Object.fromEntries(timerTotals(this.timers).map(t => [t.label, t.color]));
    },
    rows() {
      const spans =
        this.groupBy === 'ticket'
          ? this.timers
          : timerSpans(this.events, this.period, this.now, this.projectOf);
      const unnamed =
        this.groupBy === 'ticket'
          ? this.$t('ui.stopwatchEntry.noLabel')
          : this.$t('reports.noProject');
      return timerTotals(spans).map(t => ({ ...t, name: t.label || unnamed }));
    },
  },
  watch: {
    period: 'load',
    filter(value: string) {
      if (!value && this.range === 'all') this.range = 'week';
      this.load();
    },
    query: 'showInUrl',
    '$route.query'(query) {
      Object.assign(this, queryState(query));
    },
  },
  mounted() {
    this.$root.$on('aw-timers-changed', this.load);
    this.load();
  },
  beforeDestroy() {
    this.$root.$off('aw-timers-changed', this.load);
  },
  methods: {
    short: compact_duration,
    showInUrl(query) {
      if (!this.$router || JSON.stringify(query) === JSON.stringify(this.$route.query)) return;
      // replace, not push: changing a filter should not add a step to Back.
      this.$router.replace({ query }).catch(() => undefined);
    },
    nameOf(event): string {
      return entryName(event, this.store.tickets);
    },
    projectOf(event): string {
      return this.store.tickets.find(t => t.id === event.data.ticket)?.project || '';
    },
    move(step: number) {
      this.date = moment(this.date)
        .add(step * this.days.length, 'days')
        .format('YYYY-MM-DD');
    },
    async load() {
      // Paging quickly starts several loads; only the newest may show its result.
      const request = (this.request = (this.request || 0) + 1);
      this.loading = true;
      try {
        const buckets = useBucketsStore();
        const server = useServerStore();
        await Promise.all([
          useSettingsStore().ensureLoaded(),
          buckets.loadBuckets(),
          server.info ? null : server.getInfo(),
        ]);
        const client = getClient();
        const host = server.info?.hostname;
        const events = await getTimerEvents(client, this.period);
        if (request !== this.request) return;
        this.allEvents = events;
        this.now = Date.now();
        // For one ticket, ask only about the moments its timer ran.
        const spans = this.filter ? mergeSpans(this.timers) : [this.period];
        const usage = await getUsage(client, host, spans);
        if (request !== this.request) return;
        this.usage = usage;
        this.hasBrowserBucket = buckets.bucketsBrowser(host).length > 0;
        this.failed = false;
        this.loaded = true;
      } catch (error) {
        if (request !== this.request) return;
        console.error('Unable to load the report', error);
        this.failed = true;
      } finally {
        if (request === this.request) this.loading = false;
      }
    },
  },
};
</script>

<style lang="scss" scoped>
.reports__header {
  align-items: center;
  display: flex;
  flex-wrap: wrap;
  gap: 0.75rem 1.5rem;
  justify-content: space-between;
  margin-bottom: 1.75rem;

  h1 {
    margin: 0;
  }
}

.reports__filters {
  align-items: center;
  display: flex;
  flex-wrap: wrap;
  gap: 0.6rem 1rem;
}

.reports__pager {
  align-items: center;
  display: flex;
  font-variant-numeric: tabular-nums;
  gap: 0.25rem;

  span {
    min-width: 10.5rem;
    text-align: center;
  }

  button {
    background: none;
    border: 0;
    border-radius: var(--aw-radius-sm);
    color: var(--aw-text-muted);
    height: 2rem;
    width: 2rem;

    &:hover:not(:disabled) {
      background: var(--aw-fill);
    }

    &:disabled {
      opacity: 0.35;
    }

    &:focus-visible {
      outline: 2px solid var(--aw-accent);
    }
  }
}

.reports__work {
  width: 13rem;
}

.reports__chart {
  margin-bottom: 2.75rem;
}

.reports__entries {
  margin-top: 2.75rem;
}

.is-loading {
  opacity: 0.6;
  transition: opacity 150ms ease 150ms;
}
</style>
