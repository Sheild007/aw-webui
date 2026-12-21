<template lang="pug">
div
  div.d-sm-flex.justify-content-between
    h5.mt-1.mb-2.mb-sm-0 {{ $t('goal.daily') }}
    b-input-group.goal-settings__hours(size="sm" :append="$t('goal.hours')")
      b-form-input(type="number" min="0" max="24" step="0.5" size="sm" number lazy :value="settings.dailyGoalHours" :aria-label="$t('goal.daily')" @change="setHours")
  small.text-muted {{ $t('goal.help') }}

  div.mt-3.d-sm-flex.justify-content-between
    h5.mt-1.mb-2.mb-sm-0 {{ $t('goal.workDays') }}
    b-form-checkbox-group(size="sm" buttons button-variant="outline-primary" :checked="settings.workDays" :options="dayOptions" :aria-label="$t('goal.workDays')" @change="save({ workDays: $event })")
  small.text-muted {{ $t('goal.workDaysHelp') }}
  p.small.text-danger.mt-1.mb-0(v-if="error" role="alert") {{ $t('settings.notifications.saveFailed', { error }) }}
</template>

<script lang="ts">
import moment from 'moment';
import { useSettingsStore } from '~/stores/settings';

export default {
  name: 'GoalSettings',
  data() {
    return { settings: useSettingsStore(), error: '' };
  },
  computed: {
    dayOptions() {
      return [1, 2, 3, 4, 5, 6, 0].map(value => ({ value, text: moment.weekdaysShort(value) }));
    },
  },
  methods: {
    setHours(value: number | string) {
      // An emptied field arrives as '' and turns the goal off, like 0.
      const hours = Number(value);
      if (hours >= 0 && hours <= 24) return this.save({ dailyGoalHours: hours });
    },
    async save(change) {
      this.error = '';
      try {
        await this.settings.update(change);
      } catch (error) {
        this.error = error instanceof Error ? error.message : String(error);
      }
    },
  },
};
</script>

<style lang="scss" scoped>
.goal-settings__hours {
  max-width: 9rem;
}
</style>
