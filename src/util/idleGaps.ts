import type { AWClient, IEvent } from 'aw-client';
import { saveEntry, STOPWATCH_BUCKET, TimerData } from '~/util/stopwatch';
import { mergeSpans, Span } from '~/util/today';

/** Shorter breaks are part of working. Also well above the watcher's own three-minute idle limit. */
export const MIN_GAP_MS = 5 * 60 * 1000;

export interface IdleGap extends Span {
  event: IEvent;
}

interface ReviewableData extends TimerData {
  /** Spans the user chose to keep, as "start/end". */
  idle_kept?: string[];
}

const dataOf = (event: IEvent) => event.data as unknown as ReviewableData;

function keptSpans(event: IEvent): Span[] {
  const kept = dataOf(event).idle_kept;
  if (!Array.isArray(kept)) return [];
  return kept
    .map(text => String(text).split('/').map(Date.parse))
    .filter(([start, end]) => end > start)
    .map(([start, end]) => ({ start, end }));
}

/**
 * Stretches of a timer without activity that the user has not judged yet.
 *
 * A gap counts only once activity follows it inside the entry. That is what tells
 * "was away and came back" (including sleep and shutdown, which leave no events at
 * all) from "is still away" and from a watcher that has stopped working.
 */
export function idleGaps(event: IEvent, active: Span[], now: number): IdleGap[] {
  if (dataOf(event).manual) return [];
  const start = new Date(event.timestamp).getTime();
  const end = event.data.running ? now : start + event.duration * 1000;
  const accounted = mergeSpans([...active, ...keptSpans(event)]);
  const gaps: IdleGap[] = [];
  let from = start;
  for (const span of accounted) {
    if (span.end <= from) continue;
    if (span.start >= end) break;
    if (span.start - from >= MIN_GAP_MS) gaps.push({ event, start: from, end: span.start });
    from = span.end;
  }
  return gaps;
}

/** Counts the gap as work and stops asking about it. */
export async function keepGap(client: AWClient, { event, start, end }: IdleGap): Promise<void> {
  const span = [start, end].map(t => new Date(t).toISOString()).join('/');
  const data = { ...dataOf(event), idle_kept: [...(dataOf(event).idle_kept || []), span] };
  await client.replaceEvent(STOPWATCH_BUCKET, {
    ...event,
    data: data as unknown as IEvent['data'],
  });
}

/** Cuts the gap out, leaving the work before and after it as two entries. */
export async function discardGap(client: AWClient, { event, start, end }: IdleGap): Promise<void> {
  const entryStart = new Date(event.timestamp);
  const data = dataOf(event);
  const entryEnd = data.running
    ? null
    : new Date(entryStart.getTime() + (event.duration || 0) * 1000);
  const rest = { start: new Date(end), end: entryEnd, data };

  if (start <= entryStart.getTime()) {
    await saveEntry(client, { id: event.id, ...rest });
    return;
  }
  // Add the second part first: if the next request fails, time overlaps, which
  // totals count once, instead of being lost.
  await saveEntry(client, rest);
  await saveEntry(client, {
    id: event.id,
    start: entryStart,
    end: new Date(start),
    data: { ...data, running: false },
  });
}
