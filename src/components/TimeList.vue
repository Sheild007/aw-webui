<template lang="pug">
ul.time-list(:class="{ 'time-list--bars': bars }")
  li(v-for="(row, i) in rows" :key="i")
    i.time-list__swatch(v-if="row.color" :style="{ backgroundColor: row.color }")
    router-link.time-list__name(v-if="row.to" :to="row.to" :title="row.name") {{ row.name }}
    span.time-list__name(v-else :title="row.name") {{ row.name }}
    span.time-list__time {{ row.seconds | shortduration }}
    span.time-list__bar(v-if="bars" :style="{ width: (row.seconds / rows[0].seconds) * 100 + '%' }")
</template>

<script lang="ts">
import { compact_duration } from '~/util/time';

export default {
  name: 'TimeList',
  filters: { shortduration: compact_duration },
  props: {
    // { name, seconds, color?, to? }, longest first; `to` links the name
    rows: { type: Array, required: true },
    bars: { type: Boolean, default: false },
  },
};
</script>

<style lang="scss" scoped>
.time-list {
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

.time-list--bars li {
  display: grid;
  gap: 0.4rem 0.7rem;
  grid-template-columns: 1fr auto;
}

.time-list__swatch {
  border-radius: 3px;
  flex: none;
  height: 0.8rem;
  width: 0.8rem;
}

a.time-list__name {
  color: inherit;

  &:hover {
    color: var(--aw-accent);
  }
}

.time-list__name {
  flex: 1;
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.time-list__time {
  color: var(--aw-text-muted);
  font-variant-numeric: tabular-nums;
}

.time-list__bar {
  background: var(--aw-series-1);
  border-radius: 2px;
  grid-column: 1 / -1;
  height: 4px;
}
</style>
