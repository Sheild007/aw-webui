import type { IEvent } from 'aw-client';

export interface Span {
  start: number; // ms since epoch
  end: number;
}

export interface TimerSpan extends Span {
  label: string;
  running: boolean;
}

/** Overlapping or touching spans joined, in order. */
export function mergeSpans(spans: Span[]): Span[] {
  const merged: Span[] = [];
  for (const { start, end } of [...spans].sort((a, b) => a.start - b.start)) {
    const last = merged[merged.length - 1];
    if (last && start <= last.end) last.end = Math.max(last.end, end);
    else merged.push({ start, end });
  }
  return merged;
}

/**
 * Spans for drawing. Idle detection splits activity at every short pause; joining
 * gaps under a minute keeps the picture readable. Not for totals.
 */
export function joinSpans(spans: Span[]): Span[] {
  const minute = 60 * 1000;
  return mergeSpans(spans.map(s => ({ start: s.start, end: s.end + minute }))).map(s => ({
    start: s.start,
    end: s.end - minute,
  }));
}

/** Time covered by the spans in seconds, counting overlaps once. */
export function coveredSeconds(spans: Span[]): number {
  return mergeSpans(spans).reduce((sum, s) => sum + (s.end - s.start) / 1000, 0);
}

/** Events as spans cut to the period, so an entry crossing midnight counts only this day's part. */
export function eventSpans(events: IEvent[], period: Span): (Span & { event: IEvent })[] {
  return events
    .map(event => {
      const start = new Date(event.timestamp).getTime();
      return {
        event,
        start: Math.max(start, period.start),
        end: Math.min(start + (event.duration || 0) * 1000, period.end),
      };
    })
    .filter(s => s.end > s.start);
}

/** Stopwatch events as labelled spans. A running timer has no stored duration, so it ends now. */
export function timerSpans(
  events: IEvent[],
  period: Span,
  now: number,
  nameOf = (event: IEvent) => String(event.data.label || '')
): TimerSpan[] {
  const upToNow = events.map(e =>
    e.data.running ? { ...e, duration: (now - new Date(e.timestamp).getTime()) / 1000 } : e
  );
  return eventSpans(upToNow, period)
    .map(({ event, start, end }) => ({
      start,
      end,
      label: nameOf(event),
      running: !!event.data.running,
    }))
    .sort((a, b) => a.start - b.start);
}

export interface TimerTotal {
  label: string;
  seconds: number;
  color: string;
}

const SERIES_COLORS = 8;

/**
 * Totals per label, longest first. Colors follow the order in which work started,
 * not the ranking, so a bar never changes color when another one overtakes it.
 */
export function timerTotals(spans: TimerSpan[]): TimerTotal[] {
  const labels = [...new Set(spans.map(s => s.label))];
  return labels
    .map((label, i) => ({
      label,
      seconds: coveredSeconds(spans.filter(s => s.label === label)),
      color: i < SERIES_COLORS ? `var(--aw-series-${i + 1})` : 'var(--aw-series-rest)',
    }))
    .sort((a, b) => b.seconds - a.seconds);
}

/** Whole local hours enclosing the spans. At least `minHours` long, so a day's first minutes are not stretched. */
export function dayRange(spans: Span[], now: number, minHours = 8): Span {
  const from = new Date(Math.min(now, ...spans.map(s => s.start)));
  from.setMinutes(0, 0, 0);
  const to = new Date(Math.max(now, ...spans.map(s => s.end)));
  to.setMinutes(60, 0, 0);
  const start = from.getTime();
  return { start, end: Math.max(to.getTime(), start + minHours * 3600 * 1000) };
}

/** Hour marks inside the range, thinned out so at most `max` labels are shown. */
export function hourTicks(range: Span, max = 12): number[] {
  const hour = 3600 * 1000;
  const step = Math.ceil((range.end - range.start) / hour / max) * hour;
  const ticks = [];
  for (let t = range.start; t < range.end; t += step) ticks.push(t);
  return ticks;
}

/** A readable name for a window's app id: 'com.mitchellh.ghostty' -> 'Ghostty'. */
export function appDisplayName(app: string): string {
  const reverseDomain = /^(com|org|net|io|dev|app|de|me)\.[\w-]+\.(.+)$/i.exec(app);
  const name = (reverseDomain ? reverseDomain[2].split('.').pop() : app).replace(/\.exe$/i, '');
  // Mixed case is already a chosen name (VLC, LibreOffice), so only fix all-lowercase ids.
  return name === name.toLowerCase()
    ? name.replace(/[-_]+/g, ' ').replace(/(^|\s)\S/g, c => c.toUpperCase())
    : name;
}
