import { describe, expect, test } from 'bun:test';

import { todayTabCss } from '../src/client/day-tabs.ts';
import { CHANNELS, DEFAULT_FAVOURITES, sourceIndex } from '../src/config/channels.ts';
import { SOURCE_NAMES } from '../src/config/sources.ts';
import { durationLabel } from '../src/lib/labels.ts';
import { mskDayStartUtc } from '../src/lib/time.ts';
import { escapeHtml, renderDayPage } from '../src/render/page.ts';

import type { DayPageInput } from '../src/render/page.ts';
import type { Programme } from '../src/lib/types.ts';

const DAY = '2026-08-26';
const NEXT = '2026-08-27';
const DAYS: readonly string[] = [DAY];
const SLUG = CHANNELS[0]!.slug;

function prog(channelSlug: string, startUtc: number, stopUtc: number, title: string, day: string = DAY): Programme {
  return { channelSlug, startUtc, stopUtc, day, title, description: undefined };
}

/** One day's markup, with only the field a test actually cares about spelled out. */
function page(programmes: readonly Programme[], overrides: Partial<DayPageInput> = {}): string {
  return renderDayPage({
    day: DAY,
    days: DAYS,
    programmes,
    updatedUtc: 1000,
    source: 'epg.one',
    staleNote: undefined,
    ...overrides,
  });
}

function rowFor(html: string, startUtc: number): string {
  const row = new RegExp(`<li class="p" id="${SLUG}-${startUtc}"[^>]*>`).exec(html)?.[0];
  if (row === undefined) {
    throw new Error(`no row found for ${startUtc}`);
  }
  return row;
}

describe('escapeHtml', () => {
  test('escapes the four HTML metacharacters', () => {
    expect(escapeHtml('<script>')).toBe('&lt;script&gt;');
    expect(escapeHtml('Tom & Jerry')).toBe('Tom &amp; Jerry');
    expect(escapeHtml('"quoted"')).toBe('&quot;quoted&quot;');
  });

  test('leaves plain text untouched', () => {
    expect(escapeHtml('Новости')).toBe('Новости');
  });
});

describe('durationLabel', () => {
  test('renders minutes, a whole hour and hours with minutes', () => {
    expect(durationLabel(25 * 60)).toBe('25 мин');
    expect(durationLabel(60 * 60)).toBe('1 ч');
    expect(durationLabel(90 * 60)).toBe('1 ч 30 мин');
  });
});

describe('renderDayPage', () => {
  test('escapes a hostile title everywhere it appears', () => {
    // A title is feed-controlled text landing straight into markup; unescaped
    // it is a stored XSS against every visitor who opens this day.
    const hostile = '<script>alert(1)</script> & "boom"';
    const html = page([prog(SLUG, 1000, 2000, hostile)]);

    expect(html).not.toContain('<script>alert(1)</script>');
    expect(html).toContain('&lt;script&gt;alert(1)&lt;/script&gt; &amp; &quot;boom&quot;');
  });

  test('gives every configured channel a column, even with no programmes that day', () => {
    const html = page([prog(SLUG, 1000, 2000, 'Что-то')]);

    expect((html.match(/class="channel"/g) ?? []).length).toBe(CHANNELS.length);
    for (const channel of CHANNELS.slice(1)) {
      expect(html).toContain(`data-ch="${channel.slug}"`);
    }
    expect(html).toContain('Нет данных за этот день');
  });

  test('keeps the exact start and duration and renders a deep-link target', () => {
    const start = mskDayStartUtc(DAY) + 10 * 3600;
    const html = page([prog(SLUG, start, start + 1505, 'Утренняя передача')]);

    expect(rowFor(html, start)).toContain('data-d="1505"');
    expect(html).toContain('<a>Утренняя передача</a>');
  });

  test('marks the evening slice while retaining the complete day in the document', () => {
    const start = mskDayStartUtc(DAY);
    const hourly = Array.from({ length: 24 }, (_, hour) =>
      prog(SLUG, start + hour * 3600, start + (hour + 1) * 3600, `Час ${hour}`),
    );
    const html = page(hourly);

    expect(rowFor(html, start + 20 * 3600)).toContain(' data-on');
    expect(rowFor(html, start + 21 * 3600)).toContain(' data-next');
    expect(rowFor(html, start + 19 * 3600)).not.toMatch(/data-(on|next)/);
    expect(html.match(/<li class="p"/g)).toHaveLength(24);
  });

  test('links the next broadcast after midnight to its own day', () => {
    const start = mskDayStartUtc(DAY);
    const night = start + 86_400;
    const html = page([
      prog(SLUG, start + 19 * 3600, night, 'Вечер'),
      prog(SLUG, night, night + 3600, 'Ночной эфир', NEXT),
    ]);

    expect(rowFor(html, night)).toContain(' data-next data-tail');
    expect(html).toContain(`href="/day/${NEXT}#${SLUG}-${night}"`);
  });

  test('shows an empty channel when only tomorrow has data', () => {
    const tomorrow = mskDayStartUtc(NEXT);
    const html = page([prog(SLUG, tomorrow, tomorrow + 3600, 'Подкаст', NEXT)]);

    expect(html).toContain('Нет данных за этот день');
    expect(html).not.toContain('Подкаст');
  });

  test('gives the date tab a readable date and both relative labels', () => {
    const html = page([], { days: [DAY, NEXT] });
    expect(html).toContain(
      `<a href="/day/${NEXT}" data-day="${NEXT}"><span class="now">Сегодня · </span><span class="tomorrow">Завтра · </span>27 авг</a>`,
    );
    expect(todayTabCss(NEXT)).toContain(`.days a[data-day="${NEXT}"] .now{display:inline}`);
  });

  test('renders a programme carried over from the previous day at the top of the column', () => {
    // The store hands these over so the column is not blank at 00:20. They are
    // ordinary rows here — the point is only that the renderer does not assume
    // every row starts inside the day it is rendering, which it would if it
    // derived anything at all from `input.day` per row.
    const dayStart = mskDayStartUtc(DAY);
    const carried = prog(SLUG, dayStart - 20 * 60, dayStart + 75 * 60, 'Ночной эфир', '2026-08-25');
    const html = page([carried, prog(SLUG, dayStart + 75 * 60, dayStart + 2 * 3600, 'Утро')]);

    expect(rowFor(html, carried.startUtc)).toContain(`id="${SLUG}-${carried.startUtc}"`);
    expect(html).toContain('Ночной эфир');
    // 23:40 of the previous evening, rendered as the clock reads, not as 00:00.
    expect(html).toContain('<time>23:40</time>');
  });

  test('renders a system theme option first and includes both manual overrides', () => {
    const html = page([]);
    expect(html).toContain('<meta name="color-scheme" content="light dark">');
    expect(html).toContain('<button type="button" value="system" aria-pressed="true" disabled>Системная тема</button>');
    expect(html).toContain('<summary aria-label="Тема оформления"');
    expect(html).toContain('value="light" aria-pressed="false" disabled>Светлая тема</button>');
    expect(html).toContain('value="dark" aria-pressed="false" disabled>Тёмная тема</button>');
  });

  test('gives every column a star, and starts them all unpressed', () => {
    // The star is the only channel control there is now, so it has to be on
    // every column — including one with no programmes, which is still a channel
    // the visitor may want at the top tomorrow.
    const html = page([prog(SLUG, 1000, 2000, 'Что-то')]);

    expect((html.match(/class="star"/g) ?? []).length).toBe(CHANNELS.length);
    // The server cannot know who is reading, so the markup is neutral and the
    // boot script settles it. Rendering any star pressed would be a lie for
    // every visitor but one.
    expect((html.match(/class="star" disabled aria-pressed="false"/g) ?? []).length).toBe(CHANNELS.length);
  });

  test('carries a canonical link the boot script can read the day out of', () => {
    // Boot decides `html.today` from this, not from the URL, because `/` serves
    // the newest stored day when there is no today. It also has to be parsed
    // before the boot script runs, so its position in <head> is load-bearing.
    const html = page([prog(SLUG, 1000, 2000, 'Что-то')]);

    expect(html).toContain(`<link rel="canonical" href="/day/${DAY}">`);
    expect(html.indexOf('rel="canonical"')).toBeLessThan(html.indexOf('<script>'));
  });

  test('reports the feed and the time the run log actually recorded', () => {
    // Both were previously invented by the renderer: the source was hardcoded to
    // the primary, the time was whenever the page cache happened to be built.
    expect(page([], { updatedUtc: mskDayStartUtc(DAY) + 9 * 3600 + 14 * 60, source: 'iptvx.one' })).toContain(
      'Обновлено 09:14 МСК · источник iptvx.one',
    );
  });

  test('claims no freshness at all when nothing has ever been ingested', () => {
    // The empty database case. Printing the current time here is the one thing
    // the footer must never do — it is the only staleness signal a visitor gets.
    const html = page([], { updatedUtc: undefined, source: undefined });

    expect(html).toContain('Расписание ещё ни разу не загружалось');
    expect(html).not.toContain('Обновлено');
  });

  test('shows a banner when the guide came from the fallback feed', () => {
    const html = page([], { staleNote: 'Данные из резервного источника iptvx.one' });

    expect(html).toContain('<p class="stale">Данные из резервного источника iptvx.one</p>');
  });
});

describe('DEFAULT_FAVOURITES', () => {
  test('names only channels that exist', () => {
    // Substituted into the client bundle and validated there against the same
    // list, so a typo here does not fail loudly — it silently produces a
    // default of nothing, and every visitor gets plain broadcast order.
    const slugs = new Set(CHANNELS.map((channel) => channel.slug));
    for (const slug of DEFAULT_FAVOURITES) {
      expect(slugs.has(slug)).toBe(true);
    }
    expect(DEFAULT_FAVOURITES.length).toBeGreaterThan(0);
  });
});

describe('CHANNELS', () => {
  test('has a distinct slug per channel', () => {
    expect(new Set(CHANNELS.map((channel) => channel.slug)).size).toBe(CHANNELS.length);
  });

  test('pins a distinct, non-empty id for every channel in every feed', () => {
    // Two channels sharing an id would silently drop one of them: the id map is
    // built id -> slug, so the second entry overwrites the first and that
    // channel's column comes up empty with nothing reported anywhere.
    for (const source of SOURCE_NAMES) {
      const ids = CHANNELS.map((channel) => channel.sourceIds[source]);
      expect(ids.every((id) => id.length > 0)).toBe(true);
      expect(new Set(ids).size).toBe(CHANNELS.length);
    }
  });

  test('builds a different id map per feed, each covering every channel', () => {
    // The bug this pins down: one global map, built from the primary's ids and
    // handed to whichever feed was being read. It made the fallback incapable of
    // resolving a single channel, and it type-checked perfectly.
    const [primary, fallback] = SOURCE_NAMES;
    const first = sourceIndex(primary);
    const second = sourceIndex(fallback);

    expect(first.size).toBe(CHANNELS.length);
    expect(second.size).toBe(CHANNELS.length);
    expect([...first.keys()]).not.toEqual([...second.keys()]);
    expect(new Set(first.values())).toEqual(new Set(second.values()));
  });
});
