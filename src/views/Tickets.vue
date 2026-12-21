<template lang="pug">
div.tickets
  header.tickets__header
    h1 {{ $t('nav.tickets') }}
    p.tickets__totals(v-if="totals")
      span(data-testid="week-total") #[strong {{ short(totals.week) }}] {{ $t('tickets.thisWeek') }}
      span(data-testid="month-total") #[strong {{ short(totals.month) }}] {{ $t('tickets.thisMonth') }}

  form.tickets__add(@submit.prevent="add")
    input.form-control(v-model="title" type="text" :placeholder="$t('tickets.titlePlaceholder')" :aria-label="$t('tickets.title')" data-testid="ticket-title")
    input.form-control.tickets__project(v-model="project" type="text" list="ticket-projects" :placeholder="$t('tickets.project')" :aria-label="$t('tickets.project')")
    b-button(type="submit" variant="primary" :disabled="busy || !title.trim()") {{ $t('tickets.add') }}
  datalist#ticket-projects
    option(v-for="name in store.projects" :key="name" :value="name")
  p.tickets__error(v-if="failed" role="alert") {{ $t('tickets.failed') }}

  p.tickets__empty(v-if="!store.tickets.length") {{ $t('tickets.empty') }}
  section(v-for="group in groups" :key="group.status")
    h2
      | {{ statusName(group.status) }}
      span.tickets__count {{ group.tickets.length }}
      button.tickets__link(v-if="group.status === 'done'" type="button" :aria-expanded="showDone ? 'true' : 'false'" @click="showDone = !showDone") {{ showDone ? $t('tickets.hide') : $t('tickets.show') }}
    ul(v-if="group.status !== 'done' || showDone")
      li(v-for="ticket in group.tickets" :key="ticket.id" :class="{ 'is-running': runningTicket === ticket.id }")
        div.tickets__row
          button.tickets__toggle(type="button" :aria-label="runningTicket === ticket.id ? $t('ui.runningTimer.stop') : $t('stopwatch.start')" :disabled="busy" @click="toggle(ticket)")
            icon(:name="runningTicket === ticket.id ? 'stop' : 'play'" scale="0.8")
          button.tickets__title(type="button" :aria-expanded="editing === ticket.id ? 'true' : 'false'" @click="edit(ticket)")
            span {{ ticket.title }}
            small(v-if="ticket.project") {{ ticket.project }}
          router-link.tickets__time(v-if="time(ticket)" :to="{ path: '/reports', query: { ticket: ticket.id, range: 'all' } }" :title="$t('tickets.stats')" :aria-label="time(ticket) + ', ' + $t('tickets.stats')")
            | {{ time(ticket) }}
            icon(name="chevron-right" scale="0.6")
        form.tickets__editor(v-if="editing === ticket.id" @submit.prevent="save")
          label
            span {{ $t('tickets.title') }}
            input.form-control(v-model="draft.title" type="text" required)
          label
            span {{ $t('tickets.project') }}
            input.form-control(v-model="draft.project" type="text" list="ticket-projects")
          label
            span {{ $t('tickets.status') }}
            select.custom-select(v-model="draft.status")
              option(v-for="status in statuses" :key="status" :value="status") {{ statusName(status) }}
          label.tickets__notes
            span {{ $t('tickets.notes') }}
            textarea.form-control(v-model="draft.notes" rows="3")
          p.tickets__error.tickets__notes(v-if="duplicate" role="alert") {{ $t('tickets.duplicate') }}
          div.tickets__actions
            b-button.tickets__delete(variant="link" :disabled="busy" @click="remove(ticket)") {{ confirming ? $t('tickets.confirmDelete') : $t('common.delete') }}
            b-button.ml-auto(variant="light" @click="editing = null") {{ $t('common.cancel') }}
            b-button(type="submit" variant="primary" :disabled="busy || duplicate") {{ $t('common.save') }}
</template>

<script lang="ts">
import 'vue-awesome/icons/chevron-right';
import 'vue-awesome/icons/play';
import 'vue-awesome/icons/stop';
import { useSettingsStore } from '~/stores/settings';
import { useTicketsStore } from '~/stores/tickets';
import { getClient } from '~/util/awclient';
import { dayPeriods, weekPeriods } from '~/util/goal';
import {
  getRunningTimers,
  getTicketSeconds,
  getTimerEvents,
  startTimer,
  stopTimer,
} from '~/util/stopwatch';
import { findByTitle, TICKET_STATUSES, Ticket } from '~/util/tickets';
import { compact_duration, get_today_with_offset } from '~/util/time';
import { coveredSeconds, timerSpans } from '~/util/today';

export default {
  name: 'Tickets',
  data() {
    return {
      store: useTicketsStore(),
      statuses: TICKET_STATUSES,
      title: '',
      project: '',
      busy: false,
      failed: false,
      showDone: false,
      editing: null as string | null,
      confirming: false,
      draft: null,
      running: [],
      seconds: {} as Record<string, number>,
      // Timer entries of this week and month, for the totals at the top
      recent: null,
      now: Date.now(),
    };
  },
  computed: {
    groups() {
      return TICKET_STATUSES.map(stage => ({
        status: stage,
        tickets: this.store.tickets.filter(t => t.status === stage),
      })).filter(g => g.tickets.length);
    },
    runningTicket(): string | undefined {
      return this.running[0]?.data.ticket;
    },
    totals() {
      if (!this.recent) return null;
      const { startOfDay, startOfWeek } = useSettingsStore();
      const today = get_today_with_offset(startOfDay);
      const week = weekPeriods(today, startOfDay, startOfWeek);
      const month = dayPeriods(today, Number(today.slice(8)), startOfDay);
      const span = (days: { start: number; end: number }[]) => ({
        start: days[0].start,
        end: days[days.length - 1].end,
      });
      const seconds = days => coveredSeconds(timerSpans(this.recent, span(days), this.now));
      return { week: seconds(week), month: seconds(month) };
    },
    duplicate(): boolean {
      const other = findByTitle(this.store.tickets, this.draft.title);
      return !!other && other.id !== this.editing;
    },
  },
  mounted() {
    this.clock = setInterval(() => (this.now = Date.now()), 10 * 1000);
    this.$root.$on('aw-timers-changed', this.refresh);
    this.refresh();
  },
  beforeDestroy() {
    clearInterval(this.clock);
    this.$root.$off('aw-timers-changed', this.refresh);
  },
  methods: {
    short: compact_duration,
    statusName(stage: string): string {
      if (stage === 'doing') return this.$t('tickets.doing');
      return stage === 'done' ? this.$t('tickets.done') : this.$t('tickets.todo');
    },
    time(ticket: Ticket): string {
      let seconds = this.seconds[ticket.id] || 0;
      if (this.runningTicket === ticket.id) {
        seconds += Math.max(0, (this.now - this.running[0].timestamp.getTime()) / 1000);
      }
      // Minutes are enough here, and an untouched ticket says nothing at all.
      return seconds < 60 ? '' : compact_duration(seconds);
    },
    async refresh() {
      await useSettingsStore().ensureLoaded();
      try {
        const client = getClient();
        [this.running, this.seconds] = await Promise.all([
          getRunningTimers(client),
          getTicketSeconds(client),
        ]);
        this.now = Date.now();
      } catch {
        // No stopwatch bucket before the first timer: there are no times to show yet.
      }
      try {
        // The week can start in the previous month, so ask from whichever starts first.
        const { startOfDay, startOfWeek } = useSettingsStore();
        const today = get_today_with_offset(startOfDay);
        const from = Math.min(
          weekPeriods(today, startOfDay, startOfWeek)[0].start,
          dayPeriods(today, Number(today.slice(8)), startOfDay)[0].start
        );
        this.recent = await getTimerEvents(getClient(), { start: from, end: Date.now() });
      } catch {
        // The totals are extra; the tickets stay usable without them.
        this.recent = null;
      }
    },
    async run(action: () => Promise<void>) {
      this.busy = true;
      this.failed = false;
      try {
        await action();
      } catch {
        this.failed = true;
      } finally {
        this.busy = false;
      }
    },
    add() {
      return this.run(async () => {
        await this.store.add(this.title, this.project);
        this.title = '';
      });
    },
    toggle(ticket: Ticket) {
      return this.run(async () => {
        if (this.runningTicket === ticket.id) {
          await stopTimer(getClient(), this.running[0]);
        } else {
          await startTimer(getClient(), { label: ticket.title, ticket: ticket.id });
          if (ticket.status !== 'doing') await this.store.edit(ticket.id, { status: 'doing' });
        }
        this.$root.$emit('aw-timers-changed');
      });
    },
    edit(ticket: Ticket) {
      this.confirming = false;
      this.editing = this.editing === ticket.id ? null : ticket.id;
      this.draft = { ...ticket };
    },
    save() {
      return this.run(async () => {
        await this.store.edit(this.editing, this.draft);
        this.editing = null;
      });
    },
    remove(ticket: Ticket) {
      if (!this.confirming) {
        this.confirming = true;
        return;
      }
      return this.run(async () => {
        await this.store.remove(ticket.id);
        this.editing = null;
      });
    },
  },
};
</script>

<style lang="scss" scoped>
.tickets {
  max-width: 52rem;

  h2 {
    align-items: baseline;
    display: flex;
    font-size: 1.0625rem;
    gap: 0.5rem;
    margin: 2rem 0 0.6rem;
  }

  ul {
    list-style: none;
    margin: 0;
    padding: 0;
  }

  li {
    border-top: 1px solid var(--aw-line);
  }
}

.tickets__add {
  display: flex;
  flex-wrap: wrap;
  gap: 0.6rem;

  .form-control {
    flex: 3 1 14rem;
  }

  .tickets__project {
    flex: 1 1 9rem;
  }
}

.tickets__row {
  align-items: center;
  display: flex;
  gap: 0.75rem;
  padding: 0.5rem 0;
}

.tickets__toggle {
  align-items: center;
  background: var(--aw-fill);
  border: 0;
  border-radius: 50%;
  color: var(--aw-accent);
  display: flex;
  flex: none;
  height: 2.1rem;
  justify-content: center;
  transition: transform 100ms ease-out, background-color 120ms ease;
  width: 2.1rem;

  &:hover {
    background: var(--aw-accent-soft);
  }

  &:active:not(:disabled) {
    transform: scale(0.92);
  }

  .is-running & {
    background: var(--aw-live);
    color: #fff;
  }

  .fa-icon {
    margin: 0;
  }
}

.tickets__title {
  background: none;
  border: 0;
  flex: 1;
  min-width: 0;
  overflow-wrap: anywhere;
  padding: 0.2rem 0;
  text-align: start;

  small {
    color: var(--aw-text-muted);
    display: block;
    font-size: 0.8125rem;
  }

  .is-running & span {
    font-weight: 600;
  }
}

.tickets__header {
  align-items: baseline;
  display: flex;
  flex-wrap: wrap;
  gap: 0.5rem 1.5rem;
  justify-content: space-between;
  margin-bottom: 1.25rem;

  h1 {
    margin: 0;
  }
}

.tickets__totals {
  color: var(--aw-text-muted);
  display: flex;
  font-size: 0.875rem;
  gap: 1.25rem;
  margin: 0;

  strong {
    color: var(--aw-text);
    font-size: 1.0625rem;
    font-variant-numeric: tabular-nums;
    font-weight: 600;
    margin-right: 0.2rem;
  }
}

.tickets__time {
  align-items: center;
  border-radius: var(--aw-radius-sm);
  display: flex;
  gap: 0.35rem;
  padding: 0.2rem 0.4rem;
  text-decoration: none;

  &:hover {
    background: var(--aw-fill);
    color: var(--aw-text);
    text-decoration: none;
  }

  .fa-icon {
    margin: 0;
    opacity: 0.6;
  }
}

.tickets__count,
.tickets__time {
  color: var(--aw-text-muted);
  font-variant-numeric: tabular-nums;
  font-weight: 400;
}

.tickets__time:focus-visible,
.tickets__toggle:focus-visible,
.tickets__title:focus-visible,
.tickets__link:focus-visible {
  border-radius: var(--aw-radius-sm);
  outline: 2px solid var(--aw-accent);
}

.tickets__link {
  background: none;
  border: 0;
  color: var(--aw-accent);
  font-size: 0.875rem;
  padding: 0;
}

.tickets__editor {
  display: grid;
  gap: 0.9rem;
  grid-template-columns: repeat(auto-fit, minmax(12rem, 1fr));
  padding: 0.25rem 0 1.25rem 2.85rem;

  label {
    margin: 0;

    > span {
      color: var(--aw-text-muted);
      display: block;
      font-size: 0.8125rem;
      margin-bottom: 0.25rem;
    }
  }
}

.tickets__notes,
.tickets__actions {
  grid-column: 1 / -1;
}

.tickets__actions {
  display: flex;
  gap: 0.5rem;
}

.tickets__delete {
  padding-inline-start: 0;
}

.tickets__delete,
.tickets__error {
  color: var(--aw-danger);
}

.tickets__error {
  margin: 0.6rem 0 0;
}

.tickets__empty {
  color: var(--aw-text-muted);
  margin-top: 1.5rem;
}
</style>
