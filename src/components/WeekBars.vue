<template lang="pug">
figure.week-bars
  div.week-bars__plot
    div.week-bars__line(v-for="tick in ticks" :key="tick" :style="{ bottom: percent(tick) }")
      span {{ tick / 3600 }}{{ $t('common.durationHours') }}
    div.week-bars__line.week-bars__line--goal(v-if="goal" :style="{ bottom: percent(goal) }" data-testid="goal-line")
    ol
      li(v-for="(day, i) in days" :key="i" :title="describe(day)" :aria-label="describe(day)")
        span.week-bars__bar(:style="{ height: percent(day.tracked) }")
        span.week-bars__bar.week-bars__bar--active(v-if="day.active !== null" :style="{ height: percent(day.active) }")
  ol.week-bars__days(aria-hidden="true")
    li(v-for="(day, i) in days" :key="i")
      b {{ day.name }}
      span {{ day.tracked >= 60 ? short(day.tracked) : '–' }}
  figcaption
    span #[i.week-bars__key] {{ $t('today.timed') }}
    span(v-if="days.some(d => d.active !== null)") #[i.week-bars__key.week-bars__bar--active] {{ $t('today.atComputer') }}
    span(v-if="goal") #[i.week-bars__key.week-bars__key--goal] {{ $t('goal.goal') }} {{ short(goal) }}
</template>

<script lang="ts">
import { compact_duration } from '~/util/time';

const HOUR = 3600;

export default {
  name: 'WeekBars',
  props: {
    // { name, tracked, active } in seconds; active is null when it does not apply
    days: { type: Array, required: true },
    // Seconds, or 0 for no goal line
    goal: { type: Number, required: true },
  },
  computed: {
    ticks(): number[] {
      const highest = Math.max(
        this.goal,
        ...this.days.map(d => Math.max(d.tracked, d.active || 0))
      );
      // Two-hour steps suit a normal workday; the wider ones keep at most six lines.
      const step = [1, 2, 4].find(h => highest <= h * HOUR * 5) || 6;
      const count = Math.max(1, Math.ceil(highest / HOUR / step));
      return Array.from({ length: count + 1 }, (_, i) => i * step * HOUR);
    },
  },
  methods: {
    short: compact_duration,
    percent(seconds: number): string {
      return `${(seconds / this.ticks[this.ticks.length - 1]) * 100}%`;
    },
    describe(day): string {
      const lines = [day.name, `${this.$t('today.timed')}: ${this.short(day.tracked)}`];
      if (day.active !== null) {
        lines.push(`${this.$t('today.atComputer')}: ${this.short(day.active)}`);
      }
      return lines.join('\n');
    },
  },
};
</script>

<style lang="scss" scoped>
.week-bars {
  // Room for the hour labels, shared by the bars and the day names below them
  --axis: 2.5rem;
  margin: 0;

  ol {
    display: grid;
    grid-template-columns: repeat(7, 1fr);
    list-style: none;
    margin: 0;
    padding: 0 0 0 var(--axis);
  }
}

.week-bars__plot {
  height: 13rem;
  position: relative;

  ol {
    height: 100%;
    position: relative;
  }

  li {
    align-items: flex-end;
    display: flex;
    gap: 2px;
    height: 100%;
    justify-content: center;

    &:hover {
      background: linear-gradient(var(--aw-fill), var(--aw-fill)) center / 85% 100% no-repeat;
    }
  }
}

.week-bars__line {
  border-top: 1px solid var(--aw-line);
  inset-inline: 0;
  position: absolute;

  span {
    color: var(--aw-text-muted);
    font-size: 0.75rem;
    line-height: 1;
    position: absolute;
    top: 3px;
  }
}

.week-bars__line--goal {
  border-top: 2px dashed var(--aw-text-muted);
  inset-inline-start: var(--axis);
  // Above the bars, so the goal stays visible on days that passed it
  z-index: 1;
}

.week-bars__bar {
  background: var(--aw-series-1);
  border-radius: 4px 4px 0 0;
  width: min(1.5rem, 32%);
}

.week-bars__bar--active {
  background: var(--aw-series-rest);
}

.week-bars__days {
  border-top: 1px solid var(--aw-line);

  li {
    font-variant-numeric: tabular-nums;
    padding-top: 0.45rem;
    text-align: center;
  }

  b {
    display: block;
    font-weight: 500;
  }

  span {
    color: var(--aw-text-muted);
    font-size: 0.8125rem;
  }
}

figcaption {
  color: var(--aw-text-muted);
  display: flex;
  flex-wrap: wrap;
  font-size: 0.8125rem;
  gap: 0.25rem 1.25rem;
  margin-top: 0.9rem;
  padding-inline-start: 2.5rem;
}

.week-bars__key {
  background: var(--aw-series-1);
  border-radius: 3px;
  display: inline-block;
  height: 0.7rem;
  margin-inline-end: 0.35rem;
  width: 0.7rem;

  &.week-bars__bar--active {
    background: var(--aw-series-rest);
  }
}

.week-bars__key--goal {
  background: none;
  border-radius: 0;
  border-top: 2px dashed var(--aw-text-muted);
  height: 0.2rem;
  width: 1.1rem;
}
</style>
