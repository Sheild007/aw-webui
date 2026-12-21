<template lang="pug">
section.running-timer(:class="{ 'is-running': timer && !switching }" :aria-label="$t('ui.runningTimer.title')")
  template(v-if="timer && !switching")
    div.running-timer__text
      div.running-timer__label(:title="label") {{ label }}
      div.running-timer__clock(role="timer") {{ elapsed }}
    button.running-timer__button.running-timer__switch(type="button" :disabled="busy" :aria-label="$t('ui.runningTimer.switch')" :title="$t('ui.runningTimer.switch')" @click="startSwitch")
      icon(name="exchange-alt" scale="0.75")
    button.running-timer__button(type="button" :disabled="busy" :aria-label="$t('ui.runningTimer.stop')" :title="$t('ui.stopwatchEntry.stop')" @click="stop")
      icon(name="stop" scale="0.8")
  form.running-timer__form(v-else @submit.prevent="start" @keydown.esc="switching = false")
    input.running-timer__input(ref="input" v-model="draft" type="text" :list="listId" :placeholder="placeholder" :aria-label="placeholder")
    datalist(:id="listId")
      option(v-for="ticket in openTickets" :key="ticket.id" :value="ticket.title")
    button.running-timer__button(type="submit" :disabled="busy || !draft.trim()" :aria-label="$t('stopwatch.start')" :title="$t('stopwatch.start')")
      icon(name="play" scale="0.8")
    button.running-timer__cancel(v-if="switching" type="button" :aria-label="$t('common.cancel')" :title="$t('common.cancel')" @click="switching = false")
      icon(name="times" scale="0.7")
  p.running-timer__error(v-if="failed" role="alert") {{ $t('ui.runningTimer.failed') }}
</template>

<script lang="ts">
import 'vue-awesome/icons/exchange-alt';
import 'vue-awesome/icons/play';
import 'vue-awesome/icons/stop';
import 'vue-awesome/icons/times';
import { getClient } from '~/util/awclient';
import { formatElapsed, getRunningTimers, startTimer, stopTimer } from '~/util/stopwatch';
import { useTicketsStore } from '~/stores/tickets';
import { entryName } from '~/util/tickets';

// Timers can also change from another tab or device; half a minute of lag is
// unnoticeable there, while changes in this tab arrive through the root event.
const REFRESH_MS = 30 * 1000;

export default {
  name: 'RunningTimer',
  data() {
    return {
      timer: null,
      draft: '',
      now: Date.now(),
      busy: false,
      failed: false,
      switching: false,
    };
  },
  computed: {
    // Rendered in both the sidebar and the drawer, and ids must be unique.
    listId(): string {
      return `running-timer-tickets-${this._uid}`;
    },
    openTickets() {
      // Switching to the ticket that already runs would only split its entry.
      const current = this.switching ? this.timer?.data.ticket : undefined;
      return useTicketsStore().tickets.filter(t => t.status !== 'done' && t.id !== current);
    },
    placeholder(): string {
      return this.switching
        ? this.$t('ui.runningTimer.switchTo')
        : this.$t('ui.runningTimer.placeholder');
    },
    label(): string {
      return (
        entryName(this.timer, useTicketsStore().tickets) || this.$t('ui.stopwatchEntry.noLabel')
      );
    },
    elapsed(): string {
      return formatElapsed((this.now - this.timer.timestamp.getTime()) / 1000);
    },
  },
  mounted() {
    this.clock = setInterval(() => (this.now = Date.now()), 1000);
    this.poll = setInterval(() => this.refresh(), REFRESH_MS);
    this.$root.$on('aw-timers-changed', this.refresh);
    this.refresh();
  },
  beforeDestroy() {
    clearInterval(this.clock);
    clearInterval(this.poll);
    this.$root.$off('aw-timers-changed', this.refresh);
  },
  methods: {
    async refresh() {
      try {
        this.timer = (await getRunningTimers(getClient()))[0] || null;
        this.now = Date.now();
      } catch {
        // Expected before the first timer: the bucket does not exist yet. Other
        // failures keep the last known timer, which is still running server-side.
      }
    },
    async startSwitch() {
      this.switching = true;
      this.draft = '';
      await this.$nextTick();
      this.$refs.input.focus();
    },
    start() {
      const label = this.draft.trim();
      return this.change(async () => {
        // Every timer gets a ticket, so new work does not have to be filed first.
        const tickets = useTicketsStore();
        const ticket = await tickets.add(label, '', 'doing');
        if (ticket.status !== 'doing') await tickets.edit(ticket.id, { status: 'doing' });
        // startTimer stops the running timer at the same moment, so a switch leaves no gap.
        if (ticket.id !== this.timer?.data.ticket) {
          await startTimer(getClient(), { label: ticket.title, ticket: ticket.id });
        }
        this.draft = '';
        this.switching = false;
      });
    },
    stop() {
      return this.change(() => stopTimer(getClient(), this.timer));
    },
    async change(action: () => Promise<void>) {
      this.busy = true;
      this.failed = false;
      try {
        await action();
        // Reaches this component's own refresh as well as any open timer list.
        this.$root.$emit('aw-timers-changed');
      } catch {
        this.failed = true;
      } finally {
        this.busy = false;
      }
    },
  },
};
</script>

<style lang="scss" scoped>
.running-timer {
  background: var(--aw-fill);
  border-radius: var(--aw-radius);
  padding: 0.35rem 0.35rem 0.35rem 0.6rem;

  &.is-running {
    align-items: center;
    background: var(--aw-live);
    color: #fff;
    display: flex;
    flex-wrap: wrap;
    padding: 0.6rem 0.6rem 0.6rem 0.75rem;
  }
}

.running-timer__text {
  flex: 1;
  min-width: 0;
}

.running-timer__label {
  font-size: 0.85rem;
  font-weight: 500;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.running-timer__clock {
  // Equal-width digits, so the clock does not jitter every second.
  font-variant-numeric: tabular-nums;
  font-size: 1.35rem;
  font-weight: 600;
  letter-spacing: -0.02em;
  line-height: 1.2;
}

.running-timer__form {
  align-items: center;
  display: flex;
}

.running-timer__input {
  background: none;
  border: 0;
  color: var(--aw-text);
  flex: 1;
  font-size: 0.8125rem;
  min-width: 0;
  outline: 0;

  &::placeholder {
    color: var(--aw-text-muted);
  }
}

.running-timer:focus-within:not(.is-running) {
  box-shadow: 0 0 0 2px var(--aw-accent);
}

.running-timer__button {
  align-items: center;
  background: var(--aw-accent);
  border: 0;
  border-radius: 50%;
  color: var(--aw-on-accent);
  display: flex;
  flex: none;
  height: 1.75rem;
  justify-content: center;
  transition: transform 100ms ease-out, opacity 120ms ease;
  width: 1.75rem;

  .is-running & {
    background: #fff;
    color: var(--aw-live);
  }

  &:active:not(:disabled) {
    transform: scale(0.92);
  }

  &:disabled {
    opacity: 0.35;
  }

  .fa-icon {
    margin: 0;
  }
}

.running-timer__switch {
  margin-right: 0.4rem;
}

.running-timer__cancel {
  background: none;
  border: 0;
  color: var(--aw-text-muted);
  flex: none;
  margin-left: 0.25rem;
  padding: 0.25rem;

  .fa-icon {
    margin: 0;
  }
}

.running-timer__error {
  flex-basis: 100%;
  font-size: 0.8rem;
  margin: 0.4rem 0 0;
}
</style>
