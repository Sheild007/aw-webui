<template lang="pug">
section.entries
  div.entries__heading
    h2 {{ $t('entries.title') }}
    b-button(size="sm" variant="light" data-testid="add-entry" @click="$refs.editor.show(null, until)")
      icon(name="plus" scale="0.8")
      | {{ $t('entries.add') }}
  ul.entries__list(v-if="rows.length")
    li(v-for="row in rows" :key="row.event.id")
      span.entries__when
        | {{ row.start | shorttime }} – {{ row.event.data.running ? $t('entries.now') : '' }}
        template(v-if="!row.event.data.running") {{ row.end | shorttime }}
      span.entries__name {{ row.name || $t('ui.stopwatchEntry.noLabel') }}
      span.entries__time {{ row.seconds | friendlyduration }}
      button.entries__edit(type="button" :aria-label="$t('entries.editNamed') + ' ' + row.name" @click="$refs.editor.show(row.event)") {{ $t('ui.stopwatchEntry.edit') }}
  p.entries__empty(v-else) {{ $t('entries.empty') }}
  entry-editor(ref="editor")
</template>

<script lang="ts">
import 'vue-awesome/icons/plus';
import { useTicketsStore } from '~/stores/tickets';
import { entryName } from '~/util/tickets';
import EntryEditor from './EntryEditor.vue';

export default {
  name: 'EntryList',
  components: { 'entry-editor': EntryEditor },
  props: {
    events: { type: Array, required: true },
    now: { type: Number, required: true },
    // Where a new entry is suggested to end, so adding one to a past day starts there
    until: { type: Number, default: undefined },
  },
  computed: {
    rows() {
      const { tickets } = useTicketsStore();
      return this.events
        .map(event => {
          const start = new Date(event.timestamp).getTime();
          const end = event.data.running ? this.now : start + event.duration * 1000;
          return {
            event,
            start,
            end,
            seconds: (end - start) / 1000,
            name: entryName(event, tickets),
          };
        })
        .sort((a, b) => b.start - a.start);
    },
  },
};
</script>

<style lang="scss" scoped>
.entries__heading {
  align-items: center;
  display: flex;
  justify-content: space-between;
  margin-bottom: 0.6rem;

  h2 {
    font-size: 1.0625rem;
    margin: 0;
  }
}

.entries__list {
  list-style: none;
  margin: 0;
  padding: 0;

  li {
    align-items: baseline;
    border-top: 1px solid var(--aw-line);
    display: flex;
    gap: 1rem;
    padding: 0.55rem 0;
  }
}

.entries__when,
.entries__time {
  color: var(--aw-text-muted);
  font-variant-numeric: tabular-nums;
  white-space: nowrap;
}

.entries__when {
  min-width: 7rem;
}

.entries__name {
  flex: 1;
  min-width: 0;
  overflow-wrap: anywhere;
}

.entries__edit {
  background: none;
  border: 0;
  color: var(--aw-accent);
  padding: 0;
}

.entries__empty {
  border-top: 1px solid var(--aw-line);
  color: var(--aw-text-muted);
  padding-top: 0.75rem;
}

@media (max-width: 575px) {
  .entries__list li {
    flex-wrap: wrap;
    gap: 0 1rem;
  }

  .entries__name {
    flex-basis: 100%;
    order: -1;
  }

  .entries__edit {
    margin-inline-start: auto;
  }
}
</style>
