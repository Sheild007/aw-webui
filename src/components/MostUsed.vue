<template lang="pug">
section
  div.aw-section-heading
    h2 {{ $t('today.mostUsed') }}
    segmented-control(v-model="kind" :options="kinds" :label="$t('today.mostUsed')")
  time-list(v-if="rows.length" :rows="rows" bars)
  p.aw-section-empty(v-else-if="kind === 'sites' && !hasBrowserBucket")
    | {{ $t('today.noExtension') }}
    |  #[a(href="https://docs.activitywatch.net/en/latest/watchers.html#web-browsers" target="_blank" rel="noopener") {{ $t('today.getExtension') }}]
  p.aw-section-empty(v-else) {{ $t('today.noUsage') }}
</template>

<script lang="ts">
import { appDisplayName } from '~/util/today';
import SegmentedControl from './SegmentedControl.vue';
import TimeList from './TimeList.vue';

const ROWS = 7;

export default {
  name: 'MostUsed',
  components: { 'segmented-control': SegmentedControl, 'time-list': TimeList },
  props: {
    apps: { type: Array, required: true },
    sites: { type: Array, required: true },
    hasBrowserBucket: { type: Boolean, required: true },
  },
  data() {
    return { kind: 'apps' };
  },
  computed: {
    kinds() {
      return [
        { value: 'apps', text: this.$t('today.apps') },
        { value: 'sites', text: this.$t('today.sites') },
      ];
    },
    rows() {
      const rows =
        this.kind === 'apps'
          ? this.apps.map(e => ({ name: appDisplayName(e.data.app), seconds: e.duration }))
          : this.sites.map(e => ({ name: e.data.$domain, seconds: e.duration }));
      return rows.filter(r => r.name && r.seconds >= 1).slice(0, ROWS);
    },
  },
};
</script>
