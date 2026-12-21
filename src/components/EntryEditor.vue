<template lang="pug">
b-modal(
  v-model="open"
  centered
  hide-footer
  :title="$t(form.id === undefined ? 'entries.add' : 'entries.edit')"
  @hidden="error = null"
)
  form.entry-editor(@submit.prevent="save")
    label
      span {{ $t('entries.name') }}
      input.form-control(v-model="form.name" type="text" list="entry-tickets" required data-testid="entry-name")
      datalist#entry-tickets
        option(v-for="ticket in tickets" :key="ticket.id" :value="ticket.title")
    div.entry-editor__times
      label
        span {{ $t('ui.eventEditor.start') }}
        input.form-control(v-model="form.start" type="datetime-local" step="1" required data-testid="entry-start")
      label(v-if="!form.running")
        span {{ $t('ui.eventEditor.end') }}
        input.form-control(v-model="form.end" type="datetime-local" step="1" required data-testid="entry-end")
    p.entry-editor__problem(v-if="error || problem" role="alert") {{ error || problem }}
    div.entry-editor__actions
      b-button(v-if="form.id !== undefined" variant="link" :disabled="busy" @click="remove") {{ $t('common.delete') }}
      b-button.ml-auto(variant="light" :disabled="busy" @click="open = false") {{ $t('common.cancel') }}
      b-button(type="submit" variant="primary" :disabled="busy || !!problem") {{ $t('common.save') }}
</template>

<script lang="ts">
import moment from 'moment';
import { useTicketsStore } from '~/stores/tickets';
import { getClient } from '~/util/awclient';
import { saveEntry, STOPWATCH_BUCKET } from '~/util/stopwatch';
import { entryName } from '~/util/tickets';

// The value format of <input type="datetime-local">, in local time.
const LOCAL = 'YYYY-MM-DDTHH:mm:ss';

export default {
  name: 'EntryEditor',
  data() {
    return {
      open: false,
      busy: false,
      error: null as string | null,
      original: null,
      form: { id: undefined, name: '', start: '', end: '', running: false },
    };
  },
  computed: {
    tickets() {
      return useTicketsStore().tickets;
    },
    problem(): string | null {
      const { start, end, running } = this.form;
      if (!start) return null;
      if (moment(start).isAfter(moment())) return this.$t('entries.inFuture');
      if (!running && end && !moment(end).isAfter(start)) return this.$t('entries.endFirst');
      return null;
    },
  },
  methods: {
    /** Opens for an existing entry, or for a new one covering the half hour before `until`. */
    show(event = null, until = Date.now()) {
      this.original = event;
      const start = event ? moment(event.timestamp) : moment(until).subtract(30, 'minutes');
      const end = event ? moment(start).add(event.duration, 'seconds') : moment(until);
      this.form = {
        id: event?.id,
        name: event ? entryName(event, this.tickets) : '',
        start: start.format(LOCAL),
        end: end.format(LOCAL),
        running: !!event?.data.running,
      };
      this.error = null;
      this.open = true;
    },
    save() {
      if (this.problem) return;
      return this.commit(async () => {
        const { id, name, start, end, running } = this.form;
        const ticket = await useTicketsStore().add(name, '', 'doing');
        await saveEntry(getClient(), {
          id,
          start: moment(start).toDate(),
          end: running ? null : moment(end).toDate(),
          data: {
            tags: [],
            ...this.original?.data,
            running,
            // A running timer goes on being measured, whatever its start was changed to.
            manual: !running,
            label: ticket.title,
            ticket: ticket.id,
          },
        });
      });
    },
    remove() {
      return this.commit(() => getClient().deleteEvent(STOPWATCH_BUCKET, this.form.id));
    },
    async commit(action: () => Promise<void>) {
      this.busy = true;
      this.error = null;
      try {
        await action();
        this.open = false;
        this.$root.$emit('aw-timers-changed');
      } catch {
        this.error = this.$t('ui.runningTimer.failed');
      } finally {
        this.busy = false;
      }
    },
  },
};
</script>

<style lang="scss" scoped>
.entry-editor {
  display: grid;
  gap: 1rem;

  label {
    margin: 0;

    > span {
      color: var(--aw-text-muted);
      display: block;
      font-size: 0.875rem;
      margin-bottom: 0.3rem;
    }
  }
}

.entry-editor__times {
  display: grid;
  gap: 1rem;
  grid-template-columns: repeat(auto-fit, minmax(13rem, 1fr));
}

.entry-editor__problem {
  color: var(--aw-danger);
  margin: 0;
}

.entry-editor__actions {
  display: flex;
  gap: 0.5rem;

  .btn-link {
    color: var(--aw-danger);
    padding-inline-start: 0;
  }
}
</style>
