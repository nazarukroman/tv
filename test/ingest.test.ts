import { describe, expect, test } from 'bun:test';

import { CHANNELS, sourceIndex } from '../src/config/channels.ts';
import { MIN_PROGRAMMES, SOURCE_NAMES, SOURCES } from '../src/config/sources.ts';
import { openDatabase } from '../src/db/schema.ts';
import { countProgrammes } from '../src/db/store.ts';
import { assertChannels, ingestFrom } from '../src/ingest.ts';

import type { Source, SourceName } from '../src/config/sources.ts';

/**
 * The guard on the weakest part of the whole arrangement.
 *
 * Neither feed promises us its ids. If one renumbers, the only two outcomes are
 * a loud failure and a silently empty column, and this is what decides which.
 * It was also the piece that made the fallback unreachable: while there was one
 * global id map, this assertion checked epg.one's integers against whichever
 * feed was being read, so against the secondary it reported all twenty channels
 * missing and took the run down every time.
 */

/** The aliases a healthy feed would carry for `source`, straight from the pins. */
function healthyAliases(source: (typeof SOURCE_NAMES)[number]): Map<string, readonly string[]> {
  return new Map(CHANNELS.map((channel) => [channel.sourceIds[source], [channel.expectName]]));
}

describe('assertChannels', () => {
  test.each([...SOURCE_NAMES])('passes against a healthy %s feed', (source) => {
    expect(() => assertChannels(source, healthyAliases(source))).not.toThrow();
  });

  test('rejects the other feed’s ids, which is exactly what used to happen', () => {
    // Hand epg.one's integers to the iptvx.one check and every channel is
    // missing. This is the shape of the bug, pinned so it cannot come back by
    // way of a single shared map.
    const [primary, fallback] = SOURCE_NAMES;
    expect(() => assertChannels(fallback, healthyAliases(primary))).toThrow(/channel mapping is stale for iptvx\.one/);
  });

  test('names every channel it could not resolve, not just the first', () => {
    // The message is the whole diagnostic — an operator reads it and nothing
    // else. Reporting one line at a time turns one renumbering into twenty runs.
    const aliases = healthyAliases('epg.one');
    aliases.delete(CHANNELS[0]!.sourceIds['epg.one']);
    aliases.delete(CHANNELS[1]!.sourceIds['epg.one']);

    expect(() => assertChannels('epg.one', aliases)).toThrow(
      new RegExp(`${CHANNELS[0]!.slug}[\\s\\S]*${CHANNELS[1]!.slug}`),
    );
  });

  test('rejects an id that now carries a different channel', () => {
    // The dangerous case: the id resolves, so nothing looks broken, but the
    // column would quietly fill with another broadcaster's schedule.
    const aliases = healthyAliases('epg.one');
    aliases.set(CHANNELS[0]!.sourceIds['epg.one'], ['Совсем другой канал']);

    expect(() => assertChannels('epg.one', aliases)).toThrow(/no longer looks like/);
  });

  test('accepts a decorated alias, since a plain name is often absent', () => {
    // Measured on the live feed: id 146 went from nine aliases led by «Первый
    // канал» to seven led by «Первый FHD», with no bare name at all.
    const aliases = new Map(
      CHANNELS.map((channel) => [channel.sourceIds['epg.one'], [`${channel.expectName} HD`, 'Что-то ещё']]),
    );
    expect(() => assertChannels('epg.one', aliases)).not.toThrow();
  });
});

describe('source configuration', () => {
  test('every configured source has a floor and a distinct url', () => {
    for (const source of SOURCES) {
      expect(MIN_PROGRAMMES[source.name]).toBeGreaterThan(0);
      expect(source.url.startsWith('https://')).toBe(true);
    }
    expect(new Set(SOURCES.map((source) => source.url)).size).toBe(SOURCES.length);
  });

  test('SOURCES covers exactly the names the channel pins are typed against', () => {
    // The type makes an unfilled id a build error; this makes a source declared
    // in the union but never listed — which would be a fallback nothing ever
    // tries — a test failure.
    expect(SOURCES.map((source) => source.name).sort()).toEqual([...SOURCE_NAMES].sort());
  });

  test('each feed resolves every channel through its own id map', () => {
    for (const source of SOURCE_NAMES) {
      const index = sourceIndex(source);
      expect(new Set(index.values())).toEqual(new Set(CHANNELS.map((channel) => channel.slug)));
    }
  });
});

function guide(source: SourceName, count: number): Source {
  const channels = CHANNELS.map(
    ({ sourceIds, expectName }) =>
      `<channel id="${sourceIds[source]}"><display-name>${expectName}</display-name></channel>`,
  );
  const first = Date.now();
  const time = (slot: number) => new Date(first + slot * 3_600_000).toISOString().slice(0, 19).replace(/\D/g, '');
  const rows = Array.from({ length: count }, (_, index) => {
    const channel = CHANNELS[index % CHANNELS.length]!.sourceIds[source];
    const slot = Math.floor(index / CHANNELS.length);
    return `<programme channel="${channel}" start="${time(slot)}" stop="${time(slot + 1)}"><title>Эфир</title></programme>`;
  });
  const xml = `<tv>${channels.join('')}${rows.join('')}</tv>`;
  return { name: source, url: `data:text/xml,${encodeURIComponent(xml)}` };
}

describe('short fallback schedules', () => {
  test.each([1000, 1425])('imports %i programmes for all channels', async (count) => {
    const db = openDatabase(':memory:');
    try {
      await ingestFrom(db, guide('iptvx.one', count));
      expect(countProgrammes(db)).toBe(count);
    } finally {
      db.close();
    }
  });

  test('keeps the last good schedule when either source falls below its own floor', async () => {
    const db = openDatabase(':memory:');
    try {
      await ingestFrom(db, guide('iptvx.one', 1425));
      await expect(ingestFrom(db, guide('iptvx.one', 999))).rejects.toThrow(/expected at least 1000/);
      await expect(ingestFrom(db, guide('epg.one', 2499))).rejects.toThrow(/expected at least 2500/);
      expect(countProgrammes(db)).toBe(1425);
    } finally {
      db.close();
    }
  });
});
