<template lang="pug">
div
  div.d-flex.justify-content-between.align-items-center.mb-3
    div
      h5.mb-1 {{ $t('settings.notifications.activityTitle') }}
      small.text-muted {{ $t('settings.notifications.activityHelp') }}
    b-btn(@click="save" size="sm" variant="primary" :disabled="saving || loading || loadFailed")
      | {{ saving ? $t('settings.notifications.saving') : $t('common.save') }}

  b-alert(v-if="error" show variant="danger")
    | {{ error }}
    b-btn.ml-2(
      v-if="loadFailed"
      size="sm"
      variant="outline-danger"
      :disabled="loading"
      @click="load"
    ) {{ $t('common.retry') }}
  b-alert(v-if="success" show variant="success" dismissible @dismissed="success = false") {{ $t('settings.notifications.saved') }}

  div(v-if="loading")
    b-spinner(small) {{ $t('common.loading') }}

  //- Hidden after a failed load: edits there could not be saved, and a
  //- successful Retry would replace them.
  div(v-else-if="!loadFailed")
    b-form-group.mb-3
      b-form-checkbox(v-model="enabled" switch)
        | {{ $t('extraViews.notifications.enabled') }}
        small.text-muted.ml-2 {{ $t('extraViews.notifications.enabledHelp') }}

    template(v-if="enabled")
      section.mb-4
        h6 {{ $t('nudges.title') }}
        b-form-checkbox(v-model="nudges.timer_reminders" switch data-testid="timer-reminders")
          | {{ $t('nudges.timer') }}
          small.text-muted.d-block {{ $t('nudges.timerHelp') }}
        div.nudge-options(v-if="nudges.timer_reminders")
          label
            span {{ $t('nudges.workStart') }}
            input.form-control.form-control-sm(type="time" v-model="nudges.work_start" required)
          label
            span {{ $t('nudges.workEnd') }}
            input.form-control.form-control-sm(type="time" v-model="nudges.work_end" required)
          small.text-muted {{ $t('nudges.daysHelp') }} #[router-link(to="/settings/general") {{ $t('settings.groups.general') }}]
        b-form-checkbox.mt-2(v-model="nudges.drift_reminders" switch data-testid="drift-reminders")
          | {{ $t('nudges.drift') }}
          small.text-muted.d-block {{ $t('nudges.driftHelp') }}
        div.nudge-options(v-if="nudges.drift_reminders")
          div.flex-fill
            span {{ $t('nudges.categories') }}
            select-categories(v-model="driftCategories")
        small.text-muted {{ $t('nudges.restart') }}

      p.text-muted.small.mb-3
        | {{ $t('settings.notifications.alertsHelp') }}

      div(v-if="alerts.length === 0")
        p.text-muted.font-italic {{ $t('settings.notifications.noAlerts') }}

      b-card.mb-2(v-for="(alert, idx) in alerts" :key="idx")
        div.d-flex.align-items-start
          div.flex-grow-1
            b-form-group(:label="$t('settings.notifications.label')" label-cols-sm="3" label-size="sm")
              b-input(v-model="alert.label" size="sm" :placeholder="$t('settings.notifications.labelPlaceholder')")
            b-form-group(:label="$t('settings.notifications.category')" label-cols-sm="3" label-size="sm")
              b-input(
                v-model="alert.category"
                size="sm"
                :placeholder="$t('settings.notifications.all')"
              )
              small.form-text.text-muted
                | {{ $t('settings.notifications.categoryHelp') }}
            b-form-group(
              :label="$t('settings.notifications.thresholds')"
              label-cols-sm="3"
              label-size="sm"
              :invalid-feedback="thresholdError(alert.thresholdStr)"
              :state="thresholdState(alert.thresholdStr)"
            )
              b-input(
                v-model="alert.thresholdStr"
                size="sm"
                :placeholder="$t('settings.notifications.thresholdsPlaceholder')"
                :state="thresholdState(alert.thresholdStr)"
              )
              small.form-text.text-muted {{ $t('settings.notifications.thresholdsHelp') }}
            b-form-group(:label="$t('settings.notifications.type')" label-cols-sm="3" label-size="sm")
              b-form-radio-group(v-model="alert.positive" :options="goalOptions" size="sm")
          b-btn.ml-2(@click="removeAlert(idx)" variant="outline-danger" size="sm" :title="$t('settings.notifications.removeAlert')")
            icon(name="trash")

      b-btn.mt-1(@click="addAlert" variant="outline-secondary" size="sm")
        icon(name="plus")
        |  {{ $t('settings.notifications.addAlert') }}
</template>

<script lang="ts">
import 'vue-awesome/icons/plus';
import 'vue-awesome/icons/trash';

import SelectCategories from '~/components/SelectCategories.vue';
import { getClient } from '~/util/awclient';
import {
  AwNotifyAlert,
  AwNotifyConfig,
  parseAwNotifyConfig,
  parseThresholds,
} from '~/util/aw-notify';

const SETTINGS_KEY = 'aw-notify';
const SEPARATOR = ' > ';

// Mirrors NotificationConfig::default() in aw-notify, like defaultAlerts below.
const DEFAULT_NUDGES = {
  timer_reminders: false,
  drift_reminders: false,
  drift_categories: ['Media > Games', 'Media > Video', 'Media > Social Media'],
  work_start: '09:00',
  work_end: '18:00',
};

interface AlertRow {
  label: string;
  category: string;
  thresholdStr: string;
  positive: boolean;
}

function dtoToRow(dto: AwNotifyAlert): AlertRow {
  return {
    label: dto.label ?? '',
    category: dto.category,
    thresholdStr: dto.thresholds_minutes.join(', '),
    positive: dto.positive,
  };
}

function rowToDto(row: AlertRow): AwNotifyAlert {
  const thresholds = parseThresholds(row.thresholdStr);
  if (!thresholds) {
    throw new Error('Thresholds must be comma-separated positive whole minutes.');
  }
  return {
    label: row.label.trim() || null,
    category: row.category.trim() || 'All',
    thresholds_minutes: thresholds,
    positive: row.positive,
  };
}

export default {
  name: 'AwNotifySettings',
  components: { 'select-categories': SelectCategories },
  data() {
    return {
      enabled: false,
      alerts: [] as AlertRow[],
      nudges: { ...DEFAULT_NUDGES },
      config: {} as AwNotifyConfig,
      loading: false,
      // Set when the saved config could not be read: the form then holds empty
      // defaults, and saving it would overwrite the stored alerts.
      loadFailed: false,
      saving: false,
      error: '',
      success: false,
      goalOptions: [
        { text: this.$t('settings.notifications.goalWarning'), value: false },
        { text: this.$t('settings.notifications.goalReached'), value: true },
      ],
    };
  },
  computed: {
    driftCategories: {
      get(): string[][] {
        return this.nudges.drift_categories.map(c => c.split(SEPARATOR));
      },
      set(paths: string[][]) {
        this.nudges.drift_categories = paths.map(p => p.join(SEPARATOR));
      },
    },
  },
  async mounted() {
    await this.load();
  },
  methods: {
    async load() {
      this.loading = true;
      this.loadFailed = false;
      this.error = '';
      try {
        const client = getClient();
        const resp = await client.req.get(`/0/settings/${SETTINGS_KEY}`);
        // aw-server-rust answers 200 with an empty body (null) for a key that was
        // never set, rather than 404; treat both the same.
        if (resp.data === null || resp.data === undefined || resp.data === '') {
          this.useDefaults();
          return;
        }
        const config = parseAwNotifyConfig(resp.data);
        if (!config) {
          throw new Error('The saved aw-notify setting has an unsupported format.');
        }
        this.config = config;
        this.enabled = config.enabled ?? false;
        this.nudges = this.nudgesFrom(config);
        this.alerts = config.alerts?.map(dtoToRow) ?? this.defaultAlerts();
      } catch (e: any) {
        if (e?.response?.status === 404) {
          this.useDefaults();
        } else {
          this.loadFailed = true;
          this.error = this.$t('settings.notifications.loadFailed', { error: e?.message ?? e });
        }
      } finally {
        this.loading = false;
      }
    },
    useDefaults() {
      this.config = {};
      this.nudges = this.nudgesFrom({});
      this.enabled = false;
      this.alerts = this.defaultAlerts();
    },
    nudgesFrom(config: AwNotifyConfig) {
      const keys = Object.keys(DEFAULT_NUDGES);
      return Object.fromEntries(keys.map(key => [key, config[key] ?? DEFAULT_NUDGES[key]]));
    },
    async save() {
      if (this.loadFailed) {
        // Keep the load error visible; there is nothing safe to save.
        return;
      }
      this.error = '';
      this.success = false;
      // Spread config first to preserve unknown keys (e.g. http_port, future fields).
      const payload: AwNotifyConfig = { ...this.config, enabled: this.enabled };
      // When disabling, skip form validation and leave the last-saved alerts as they
      // are, so a pending invalid edit in a hidden field cannot block the toggle. If
      // none were saved, none are written and aw-notify keeps its built-in alerts.
      if (this.enabled) {
        if (this.alerts.some(row => parseThresholds(row.thresholdStr) === null)) {
          this.error = 'Thresholds must be comma-separated positive whole minutes.';
          return;
        }
        payload.alerts = this.alerts.map(rowToDto);
        // Leave the settings of people who never used the reminders as they were.
        const { timer_reminders, drift_reminders } = this.nudges;
        if (timer_reminders || drift_reminders || 'timer_reminders' in this.config) {
          Object.assign(payload, this.nudges);
        }
      }
      this.saving = true;
      try {
        const client = getClient();
        await client.req.post(`/0/settings/${SETTINGS_KEY}`, payload, {
          headers: { 'Content-Type': 'application/json' },
        });
        // Keep this.config in sync so a subsequent disabled save uses the
        // latest saved alerts, not the stale snapshot from page load.
        this.config = payload;
        this.success = true;
      } catch (e: any) {
        this.error = `Failed to save settings: ${e?.message ?? e}`;
      } finally {
        this.saving = false;
      }
    },
    thresholdError(value: string): string {
      return parseThresholds(value) === null ? 'Use comma-separated positive whole minutes.' : '';
    },
    thresholdState(value: string): boolean | null {
      return parseThresholds(value) === null ? false : null;
    },
    addAlert() {
      this.alerts.push({
        label: '',
        category: 'All',
        thresholdStr: '60, 120',
        positive: false,
      });
    },
    removeAlert(idx: number) {
      this.alerts.splice(idx, 1);
    },
    // Mirrors NotificationConfig::default() in aw-notify (src/main.rs), which is what
    // actually fires while the setting has no `alerts` key. Keep the two in sync:
    // test/unit/AwNotifySettings.test.ts pins this list.
    defaultAlerts(): AlertRow[] {
      return [
        { label: 'All', category: 'All', thresholdStr: '60, 120, 240, 360, 480', positive: false },
        {
          label: '🐦 Social Media',
          category: 'Media > Social Media',
          thresholdStr: '15, 30, 60',
          positive: false,
        },
        { label: '📺 Media', category: 'Media', thresholdStr: '30, 60, 120, 240', positive: false },
        {
          label: '💼 Work',
          category: 'Work',
          thresholdStr: '15, 30, 60, 120, 240',
          positive: true,
        },
      ];
    },
  },
};
</script>

<style lang="scss" scoped>
.nudge-options {
  align-items: flex-end;
  display: flex;
  flex-wrap: wrap;
  font-size: 0.875rem;
  gap: 0.5rem 1rem;
  // Lines up with the label of the switch above
  padding: 0.5rem 0 0.75rem 2.25rem;

  label {
    margin: 0;
  }

  small {
    flex-basis: 100%;
  }
}
</style>
