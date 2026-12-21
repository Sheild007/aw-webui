import type { IEvent } from 'aw-client';

export const TICKET_STATUSES = ['doing', 'todo', 'done'] as const;
export type TicketStatus = (typeof TICKET_STATUSES)[number];

export interface Ticket {
  id: string;
  title: string;
  project: string;
  notes: string;
  status: TicketStatus;
  created: string;
}

/** Drops anything unusable from stored tickets, so one bad entry cannot break every page. */
export function cleanTickets(value: unknown): Ticket[] {
  if (!Array.isArray(value)) return [];
  const text = (v: unknown) => (typeof v === 'string' ? v : '');
  const seen = new Set<string>();
  return value.flatMap(raw => {
    if (typeof raw !== 'object' || raw === null) return [];
    const { id, title, project, notes, created, status: stage } = raw as Record<string, unknown>;
    if (!text(id) || !text(title).trim() || seen.has(text(id))) return [];
    seen.add(text(id));
    return [
      {
        id: text(id),
        title: text(title).trim(),
        project: text(project).trim(),
        notes: text(notes),
        status: TICKET_STATUSES.includes(stage as TicketStatus) ? (stage as TicketStatus) : 'todo',
        created: text(created),
      },
    ];
  });
}

/** Titles are compared like this everywhere, so "fix login" finds "Fix login ". */
export function findByTitle(tickets: Ticket[], title: string): Ticket | undefined {
  const wanted = title.trim().toLowerCase();
  return tickets.find(t => t.title.toLowerCase() === wanted);
}

/**
 * The name to show for a time entry. The ticket's current title wins, so renaming
 * a ticket renames its history. The label keeps entries readable without it.
 */
export function entryName(event: IEvent, tickets: Ticket[]): string {
  const ticket = tickets.find(t => t.id === event.data.ticket);
  return ticket ? ticket.title : String(event.data.label || '');
}
