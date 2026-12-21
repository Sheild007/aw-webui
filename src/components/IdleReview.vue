<template lang="pug">
section.idle-review(v-if="gaps.length" :aria-label="$t('idle.title')")
  h2 {{ $t('idle.title') }}
  p {{ $t('idle.help') }}
  ul
    li(v-for="gap in gaps" :key="gap.event.id + '-' + gap.start" data-testid="idle-gap")
      div.idle-review__what
        b {{ range(gap) }}
        |  ({{ short((gap.end - gap.start) / 1000) }})
        div {{ name(gap) }}
      b-button(size="sm" variant="light" :disabled="busy" @click="keep(gap)") {{ $t('idle.keep') }}
      b-button(size="sm" variant="light" :disabled="busy" @click="discard(gap)") {{ $t('idle.discard') }}
  p.idle-review__error(v-if="failed" role="alert") {{ $t('ui.runningTimer.failed') }}
</template>

<script lang="ts">
import moment from 'moment';
import { useBucketsStore } from '~/stores/buckets';
import { useTicketsStore } from '~/stores/tickets';
import { getClient } from '~/util/awclient';
import { discardGap, idleGaps, keepGap, MIN_GAP_MS } from '~/util/idleGaps';
import { getRunningTimers, STOPWATCH_BUCKET } from '~/util/stopwatch';
import { entryName } from '~/util/tickets';
import { compact_duration } from '~/util/time';
import { getActiveEvents } from '~/util/workday';

// Old breaks are hard to remember, so unanswered ones stay counted after a week.
const REVIEW_DAYS = 7;
const REFRESH_MS = 60 * 1000;

export default {
  name: 'IdleReview',
  props: {
    host: { type: String, required: true },
  },
  data() {
    return { gaps: [], busy: false, failed: false };
  },
  mounted() {
    this.poll = setInterval(() => this.refresh(), REFRESH_MS);
    this.$root.$on('aw-timers-changed', this.refresh);
    this.refresh();
  },
  beforeDestroy() {
    clearInterval(this.poll);
    this.$root.$off('aw-timers-changed', this.refresh);
  },
  methods: {
    short: compact_duration,
    name(gap): string {
      return (
        entryName(gap.event, useTicketsStore().tickets) || this.$t('ui.stopwatchEntry.noLabel')
      );
    },
    range(gap): string {
      const [start, end] = [moment(gap.start), moment(gap.end)];
      const today = start.isSame(moment(), 'day') && end.isSame(start, 'day');
      const day = today ? 'HH:mm' : 'ddd HH:mm';
      return `${start.format(day)} – ${end.format(end.isSame(start, 'day') ? 'HH:mm' : day)}`;
    },
    async refresh() {
      if (!useBucketsStore().getBucket(STOPWATCH_BUCKET)) return;
      try {
        const client = getClient();
        const now = Date.now();
        const since = moment(now).subtract(REVIEW_DAYS, 'days').toDate();
        const [recent, running] = await Promise.all([
          client.getEvents(STOPWATCH_BUCKET, { start: since, limit: -1 }),
          getRunningTimers(client),
        ]);
        const entries = [
          ...recent.filter(e => !e.data.running && e.duration * 1000 >= MIN_GAP_MS),
          ...running,
        ];
        if (!entries.length) {
          this.gaps = [];
          return;
        }
        const start = Math.min(...entries.map(e => new Date(e.timestamp).getTime()));
        const events = await getActiveEvents(client, this.host, { start, end: now });
        const active = events.map(e => {
          const from = new Date(e.timestamp).getTime();
          return { start: from, end: from + e.duration * 1000 };
        });
        this.gaps = entries
          .flatMap(e => idleGaps(e, active, now))
          .sort((a, b) => b.start - a.start);
      } catch (error) {
        // The page itself reports connection problems. Nothing here is urgent.
        console.error('Unable to look for idle time', error);
      }
    },
    keep(gap) {
      return this.answer(() => keepGap(getClient(), gap));
    },
    discard(gap) {
      return this.answer(() => discardGap(getClient(), gap));
    },
    async answer(action: () => Promise<void>) {
      this.busy = true;
      this.failed = false;
      try {
        await action();
        // Wait for the new list: its events differ from the ones shown now, and
        // answering a second gap with an outdated event would undo the first.
        await this.refresh();
        this.$root.$emit('aw-timers-changed');
      } catch {
        this.failed = true;
      } finally {
        this.busy = false;
      }
    },
  },
};
</script>

<style lang="scss" scoped>
.idle-review {
  background: var(--aw-accent-soft);
  border-radius: var(--aw-radius-lg);
  margin-bottom: 1.75rem;
  padding: 1rem 1.15rem 0.6rem;

  h2 {
    font-size: 1.0625rem;
    margin: 0 0 0.15rem;
  }

  > p {
    color: var(--aw-text-muted);
    margin-bottom: 0.5rem;
  }

  ul {
    list-style: none;
    margin: 0;
    max-height: 15rem;
    overflow-y: auto;
    padding: 0;
  }

  li {
    align-items: center;
    display: flex;
    flex-wrap: wrap;
    gap: 0.5rem;
    padding: 0.4rem 0;
  }
}

.idle-review__what {
  flex: 1 1 14rem;
}

.idle-review .idle-review__error {
  color: var(--aw-danger);
}
</style>
