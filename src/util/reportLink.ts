/** Filter and range from a report link, e.g. ?ticket=<id>&range=all. */
export function queryState(query: Record<string, any>): { filter: string; range: string } {
  const filter = query.ticket
    ? `ticket:${query.ticket}`
    : query.project
    ? `project:${query.project}`
    : '';
  const range = ['day', 'week', 'all'].includes(query.range) ? query.range : 'week';
  return { filter, range: range === 'all' && !filter ? 'week' : range };
}
