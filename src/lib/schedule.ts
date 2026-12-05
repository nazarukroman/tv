export interface Span {
  readonly startUtc: number;
  readonly stopUtc: number;
}

export const TAIL_SIZE = 1;
export const EVENING = '20:00';

/** Index of the span covering `nowUtc`, or `-1`. Spans must be in start order. */
export function liveIndex(spans: readonly Span[], nowUtc: number): number {
  return spans.findIndex((span) => span.startUtc <= nowUtc && nowUtc < span.stopUtc);
}

export function scheduleSlice(spans: readonly Span[], at: number): { current: number; next: number } {
  return { current: liveIndex(spans, at), next: spans.findIndex((span) => span.startUtc > at) };
}

/** How far through a span `nowUtc` is, as a percentage clamped to 0…100. */
export function progressPercent(span: Span, nowUtc: number): number {
  const length = span.stopUtc - span.startUtc;
  if (length <= 0) {
    return 0;
  }
  const done = ((nowUtc - span.startUtc) / length) * 100;
  return Math.min(100, Math.max(0, Math.round(done)));
}

/** `ещё 25 мин`, `ещё 1 ч 5 мин`. Rounded up, so it never reads as finished. */
export function remainingLabel(span: Span, nowUtc: number): string {
  const minutes = Math.max(0, Math.ceil((span.stopUtc - nowUtc) / 60));
  if (minutes < 60) {
    return `ещё ${minutes} мин`;
  }
  const hours = Math.floor(minutes / 60);
  const rest = minutes % 60;
  return rest === 0 ? `ещё ${hours} ч` : `ещё ${hours} ч ${rest} мин`;
}
