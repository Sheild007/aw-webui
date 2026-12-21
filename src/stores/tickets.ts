import { defineStore } from 'pinia';
import { useSettingsStore } from '~/stores/settings';
import { cleanTickets, findByTitle, Ticket, TicketStatus } from '~/util/tickets';

// Tickets live in the server's settings, which every ActivityWatch server
// already has, so they need no server change and follow the user across browsers.
export const useTicketsStore = defineStore('tickets', {
  getters: {
    tickets(): Ticket[] {
      return useSettingsStore().tickets;
    },
    projects(): string[] {
      return [...new Set<string>(this.tickets.map((t: Ticket) => t.project))]
        .filter(Boolean)
        .sort();
    },
  },

  actions: {
    /** The list is saved as a whole, so start from the server's copy to keep other tabs' changes. */
    async change(edit: (tickets: Ticket[]) => Ticket[]) {
      const settings = useSettingsStore();
      await settings.load();
      await settings.update({ tickets: cleanTickets(edit([...settings.tickets])) });
    },

    /** Adds a ticket, or returns the existing one with the same title. */
    async add(title: string, project = '', initial: TicketStatus = 'todo'): Promise<Ticket> {
      const ticket: Ticket = {
        // Not crypto.randomUUID(): it is missing on plain-http pages other than localhost.
        id: Date.now().toString(36) + Math.random().toString(36).slice(2, 8),
        title: title.trim(),
        project: project.trim(),
        notes: '',
        status: initial,
        created: new Date().toISOString(),
      };
      let result = ticket;
      await this.change(tickets => {
        const existing = findByTitle(tickets, title);
        if (existing) {
          result = existing;
          return tickets;
        }
        return [...tickets, ticket];
      });
      return result;
    },

    async edit(id: string, fields: Partial<Omit<Ticket, 'id' | 'created'>>) {
      await this.change(tickets => tickets.map(t => (t.id === id ? { ...t, ...fields } : t)));
    },

    /** Time already logged keeps its label and stays in every total. */
    async remove(id: string) {
      await this.change(tickets => tickets.filter(t => t.id !== id));
    },
  },
});
