<template lang="pug">
figure.day-ribbon(:aria-label="summary" role="img")
  div.day-ribbon__plot
    div.day-ribbon__tick(v-for="(tick, i) in ticks" :key="tick" :class="{ 'is-minor': i % 2 }" :style="{ insetInlineStart: percent(tick) }")
      span {{ tick | shorttime }}
    div.day-ribbon__lane.day-ribbon__lane--timers
      div.day-ribbon__timer(
        v-for="(span, i) in timers"
        :key="'t' + i"
        :class="{ 'is-running': span.running }"
        :style="{ ...position(span), backgroundColor: colors[span.label] }"
        :title="describe(span)"
      )
    div.day-ribbon__lane.day-ribbon__lane--active
      div.day-ribbon__active(v-for="(span, i) in active" :key="'a' + i" :style="position(span)" :title="describe(span)")
    div.day-ribbon__now(v-if="live" :style="{ insetInlineStart: percent(now) }")
  figcaption.day-ribbon__legend
    span #[i.day-ribbon__key.day-ribbon__key--timer] {{ $t('today.timed') }}
    span #[i.day-ribbon__key] {{ $t('today.atComputer') }}
</template>

<script lang="ts">
import moment from 'moment';
import { seconds_to_duration } from '~/util/time';
import { dayRange, hourTicks } from '~/util/today';

export default {
  name: 'DayRibbon',
  props: {
    timers: { type: Array, required: true },
    active: { type: Array, required: true },
    // Label -> CSS color, shared with the list below so both read as one.
    colors: { type: Object, required: true },
    // The latest moment to show. Marked as the present unless `live` is off.
    now: { type: Number, required: true },
    live: { type: Boolean, default: true },
    summary: { type: String, required: true },
  },
  computed: {
    range() {
      return dayRange([...this.timers, ...this.active], this.now);
    },
    ticks() {
      return hourTicks(this.range);
    },
  },
  methods: {
    percent(time: number): string {
      const { start, end } = this.range;
      return `${((time - start) / (end - start)) * 100}%`;
    },
    position(span) {
      const { start, end } = this.range;
      return {
        insetInlineStart: this.percent(span.start),
        width: `${((span.end - span.start) / (end - start)) * 100}%`,
      };
    },
    describe(span): string {
      const name = 'label' in span ? span.label || this.$t('ui.stopwatchEntry.noLabel') : null;
      const time = `${moment(span.start).format('HH:mm')} – ${moment(span.end).format('HH:mm')}`;
      const duration = seconds_to_duration((span.end - span.start) / 1000);
      return [name || this.$t('today.atComputer'), `${time} (${duration})`].join('\n');
    },
  },
};
</script>

<style lang="scss" scoped>
.day-ribbon__plot {
  // Room for the hour labels above the lanes
  padding-top: 1.6rem;
  position: relative;
}

.day-ribbon__tick {
  border-inline-start: 1px solid var(--aw-line);
  bottom: 0;
  color: var(--aw-text-muted);
  font-size: 0.75rem;
  font-variant-numeric: tabular-nums;
  line-height: 1;
  position: absolute;
  top: 0;

  span {
    padding-inline-start: 0.35rem;
  }

  @media (max-width: 767px) {
    &.is-minor span {
      display: none;
    }
  }
}

.day-ribbon__lane {
  position: relative;
}

.day-ribbon__lane--timers {
  height: 3.25rem;
}

.day-ribbon__lane--active {
  height: 0.6rem;
  margin-top: 4px;
}

.day-ribbon__timer,
.day-ribbon__active {
  height: 100%;
  min-width: 2px;
  position: absolute;
}

.day-ribbon__timer {
  border-radius: 5px;
  // Separates back-to-back entries without changing where they start
  box-shadow: inset -2px 0 0 var(--aw-bg);
  transition: filter 120ms ease;

  &:hover {
    filter: brightness(1.12);
  }

  &.is-running {
    border-end-end-radius: 0;
    border-start-end-radius: 0;
    box-shadow: none;
  }
}

.day-ribbon__active {
  background-color: var(--aw-series-rest);
  border-radius: 3px;
}

.day-ribbon__now {
  background-color: var(--aw-text);
  bottom: -4px;
  position: absolute;
  top: 1.35rem;
  width: 2px;
}

.day-ribbon__legend {
  color: var(--aw-text-muted);
  display: flex;
  font-size: 0.8125rem;
  gap: 1.25rem;
  margin-top: 0.85rem;
}

.day-ribbon__key {
  background-color: var(--aw-series-rest);
  border-radius: 2px;
  display: inline-block;
  height: 0.35rem;
  margin-inline-end: 0.4rem;
  vertical-align: middle;
  width: 1rem;
}

// Several colors, so the key does not read as one particular timer
.day-ribbon__key--timer {
  background: linear-gradient(
    90deg,
    var(--aw-series-1) 33%,
    var(--aw-series-2) 33% 66%,
    var(--aw-series-3) 66%
  );
  height: 0.8rem;
}
</style>
