<template lang="pug">
div.goal-meter
  div.goal-meter__track(role="progressbar" :aria-label="$t('goal.daily')" aria-valuemin="0" aria-valuemax="100" :aria-valuenow="percent")
    div.goal-meter__fill(:class="{ 'is-reached': seconds >= goal }" :style="{ width: percent + '%' }")
  div.goal-meter__text
    span {{ $t('goal.daily') }}: {{ short(goal) }}
    b(v-if="seconds >= goal") {{ $t('goal.reached') }}
    span(v-else) {{ short(goal - seconds) }} {{ $t('goal.left') }}
</template>

<script lang="ts">
import { compact_duration } from '~/util/time';

export default {
  name: 'GoalMeter',
  props: {
    seconds: { type: Number, required: true },
    goal: { type: Number, required: true },
  },
  computed: {
    percent(): number {
      return Math.floor(Math.min(1, this.seconds / this.goal) * 100);
    },
  },
  methods: { short: compact_duration },
};
</script>

<style lang="scss" scoped>
.goal-meter {
  max-width: 30rem;
}

.goal-meter__track {
  background: var(--aw-fill-strong);
  border-radius: 4px;
  height: 8px;
  overflow: hidden;
}

.goal-meter__fill {
  background: var(--aw-accent);
  border-radius: 4px;
  height: 100%;
  transition: width 400ms var(--aw-ease);

  &.is-reached {
    background: var(--aw-live);
  }
}

.goal-meter__text {
  color: var(--aw-text-muted);
  display: flex;
  font-size: 0.875rem;
  justify-content: space-between;
  margin-top: 0.4rem;

  b {
    color: var(--aw-text);
  }
}
</style>
