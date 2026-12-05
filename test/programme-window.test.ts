import { describe, expect, test } from 'bun:test';

import { liveIndex, progressPercent, remainingLabel, scheduleSlice } from '../src/lib/schedule.ts';

import type { Span } from '../src/lib/schedule.ts';

/** `count` half-hour spans back to back, starting at `startAt`. */
function spansOf(count: number, startAt = 0, length = 1800): Span[] {
  return Array.from({ length: count }, (_, index) => ({
    startUtc: startAt + index * length,
    stopUtc: startAt + (index + 1) * length,
  }));
}

describe('liveIndex', () => {
  test('finds the span that covers the instant', () => {
    const spans = spansOf(5);
    expect(liveIndex(spans, 1800)).toBe(1);
    expect(liveIndex(spans, 900)).toBe(0);
  });

  test('the start boundary belongs to the span starting there, not the one before', () => {
    const spans = spansOf(3); // boundaries at 0, 1800, 3600, 5400
    expect(liveIndex(spans, 1800)).toBe(1);
    expect(liveIndex(spans, 1799)).toBe(0);
  });

  test('returns -1 in a gap between spans', () => {
    const spans: Span[] = [
      { startUtc: 0, stopUtc: 100 },
      { startUtc: 200, stopUtc: 300 },
    ];
    expect(liveIndex(spans, 150)).toBe(-1);
  });

  test('returns -1 before the first span, and at or after the last stop', () => {
    const spans = spansOf(3);
    expect(liveIndex(spans, -1)).toBe(-1);
    expect(liveIndex(spans, 5400)).toBe(-1); // stop of the last span is exclusive
  });
});

describe('scheduleSlice', () => {
  test('selects the current and next broadcast at an exact start boundary', () => {
    expect(scheduleSlice(spansOf(3), 1800)).toEqual({ current: 1, next: 2 });
  });

  test('shows the next broadcast separately when the selected minute falls in a gap', () => {
    const schedule = [
      { startUtc: 0, stopUtc: 100 },
      { startUtc: 200, stopUtc: 300 },
    ];
    expect(scheduleSlice(schedule, 150)).toEqual({ current: -1, next: 1 });
  });

  test('keeps the next broadcast after midnight and handles an exhausted schedule', () => {
    const schedule = spansOf(2, 23 * 3600, 3600);
    expect(scheduleSlice(schedule, 86_399)).toEqual({ current: 0, next: 1 });
    expect(scheduleSlice(schedule, 90_000)).toEqual({ current: -1, next: -1 });
  });
});

describe('progressPercent', () => {
  test('clamps to 0 before the span starts and 100 after it ends', () => {
    const span: Span = { startUtc: 1000, stopUtc: 2000 };
    expect(progressPercent(span, 500)).toBe(0);
    expect(progressPercent(span, 2500)).toBe(100);
  });

  test('reports the fraction elapsed in between', () => {
    expect(progressPercent({ startUtc: 0, stopUtc: 100 }, 25)).toBe(25);
  });

  test('a zero-length span does not divide by zero', () => {
    expect(progressPercent({ startUtc: 1000, stopUtc: 1000 }, 1000)).toBe(0);
  });
});

describe('remainingLabel', () => {
  const HOUR: Span = { startUtc: 0, stopUtc: 3600 };

  test('minutes only, under an hour', () => {
    expect(remainingLabel(HOUR, 3600 - 25 * 60)).toBe('ещё 25 мин');
  });

  test('a whole hour with no remainder', () => {
    expect(remainingLabel(HOUR, 0)).toBe('ещё 1 ч');
  });

  test('hours and minutes together', () => {
    // stop - now = 3900s = 65 minutes.
    expect(remainingLabel(HOUR, -300)).toBe('ещё 1 ч 5 мин');
  });

  test('clamps to zero once the span is over, rather than going negative', () => {
    expect(remainingLabel(HOUR, 4000)).toBe('ещё 0 мин');
  });
});
