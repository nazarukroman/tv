import { CHANNELS, channelHue } from '../config/channels.ts';
import { durationLabel, humanDay } from '../lib/labels.ts';
import { EVENING, scheduleSlice } from '../lib/schedule.ts';
import { mskClock, mskDayStartUtc, mskTimeOnDay } from '../lib/time.ts';
import { APP_ASSET, BOOT_SCRIPT, STYLES } from './bundle.ts';

import type { Programme } from '../lib/types.ts';

const ESCAPES: Readonly<Record<string, string>> = {
  '&': '&amp;',
  '<': '&lt;',
  '>': '&gt;',
  '"': '&quot;',
};

export function escapeHtml(raw: string): string {
  return raw.replace(/[&<>"]/g, (char) => ESCAPES[char] ?? char);
}

const FAVICON =
  "data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 16 16'%3E" +
  "%3Crect width='16' height='16' rx='4' fill='%23183a2b'/%3E" +
  "%3Cpath d='M3 7v2m3-5v8m3-9v10m3-7v4' stroke='%23d0ee88' stroke-width='1.4' stroke-linecap='round'/%3E%3C/svg%3E";

export interface DayPageInput {
  readonly day: string;
  readonly days: readonly string[];
  readonly programmes: readonly Programme[];
  readonly updatedUtc: number | undefined;
  readonly source: string | undefined;
  readonly staleNote: string | undefined;
}

function renderDayNav(days: readonly string[], active: string): string {
  const links = days
    .map((day) => {
      const mark = day === active ? ' aria-current="date"' : '';
      return (
        `<a href="/day/${day}" data-day="${day}"${mark}>` +
        `<span class="now">Сегодня · </span><span class="tomorrow">Завтра · </span>${humanDay(day)}</a>`
      );
    })
    .join('');
  return `<nav class="days" aria-label="Дата программы">${links}</nav>`;
}

function groupByChannel(programmes: readonly Programme[]): Map<string, Programme[]> {
  const groups = new Map<string, Programme[]>();
  for (const programme of programmes) {
    const group = groups.get(programme.channelSlug);
    if (group === undefined) {
      groups.set(programme.channelSlug, [programme]);
    } else {
      group.push(programme);
    }
  }
  for (const group of groups.values()) {
    group.sort((a, b) => a.startUtc - b.startUtc);
  }
  return groups;
}

function renderProgramme(programme: Programme, flag: string, dayEnd: number): string {
  const duration = programme.stopUtc - programme.startUtc;
  const id = `${programme.channelSlug}-${programme.startUtc}`;
  const tomorrow = programme.startUtc >= dayEnd;
  const href = flag === '' ? '' : ` href="${tomorrow ? `/day/${programme.day}` : ''}#${id}"`;

  return (
    `<li class="p" id="${id}" data-d="${duration}"${flag}${tomorrow ? ' data-tail' : ''}>` +
    `<time>${mskClock(programme.startUtc)}</time><a${href}>${escapeHtml(programme.title)}</a>` +
    `<small>${durationLabel(duration)}</small></li>`
  );
}

function renderChannel(index: number, programmes: readonly Programme[], dayEnd: number, at: number): string {
  const channel = CHANNELS[index]!;
  const name = escapeHtml(channel.name);
  const hasData = programmes.some((programme) => programme.startUtc < dayEnd);
  const { current, next } = scheduleSlice(programmes, at);
  const rows = hasData
    ? programmes
        .map((programme, row) =>
          renderProgramme(programme, row === current ? ' data-on' : row === next ? ' data-next' : '', dayEnd),
        )
        .join('')
    : '';
  const status = hasData ? (current === -1 ? ' data-gap' : '') : ' data-empty';

  return (
    `<section id="${channel.slug}" class="channel" data-ch="${channel.slug}" style="--h:${channelHue(index)}"${status}>` +
    `<div class="channel-head"><h3 class="col-name">` +
    `<a href="#${channel.slug}"><span class="number" aria-hidden="true">${String(index + 1).padStart(2, '0')}</span>` +
    `<span class="channel-name">${name}</span><span class="arrow" aria-hidden="true">›</span></a></h3>` +
    `<button type="button" class="star" disabled aria-pressed="false" aria-label="${name} — в избранное">☆</button></div>` +
    `<p class="no-data">${hasData ? 'Нет передачи в это время' : 'Нет данных за этот день'}</p>` +
    (hasData ? `<ol class="progs">${rows}</ol>` : '') +
    '</section>'
  );
}

function footerNote(updatedUtc: number | undefined, source: string | undefined): string {
  const parts: string[] = [];
  if (updatedUtc !== undefined) {
    parts.push(`Обновлено ${mskClock(updatedUtc)} МСК`);
  }
  if (source !== undefined) {
    parts.push(`источник ${escapeHtml(source)}`);
  }
  return parts.length === 0 ? 'Расписание ещё ни разу не загружалось' : parts.join(' · ');
}

export function renderDayPage(input: DayPageInput): string {
  const groups = groupByChannel(input.programmes);
  const dayEnd = mskDayStartUtc(input.day) + 86_400;
  const at = mskTimeOnDay(input.day, EVENING);
  const channels = CHANNELS.map((channel, index) =>
    renderChannel(index, groups.get(channel.slug) ?? [], dayEnd, at),
  ).join('');
  const date = humanDay(input.day);
  const banner = input.staleNote === undefined ? '' : `<p class="stale">${escapeHtml(input.staleNote)}</p>`;

  return `<!doctype html>
<html lang="ru">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover">
<meta name="color-scheme" content="light dark">
<link rel="icon" href="${FAVICON}">
<link rel="canonical" href="/day/${input.day}">
<link rel="modulepreload" href="${APP_ASSET.path}">
<title>Телепрограмма — ${date}</title>
<style>${STYLES}</style>
<script>${BOOT_SCRIPT}</script>
</head>
<body data-day="${input.day}">
<header class="top"><div class="shell top-inner">
<a class="brand" href="/" aria-label="Эфир — телепрограмма"><span class="signal" aria-hidden="true"></span>эфир.</a>
<div class="search-box enhancements"><input id="q" type="search" maxlength="100" disabled placeholder="Поиск" aria-label="Поиск передачи" autocomplete="off" enterkeyhint="search"><kbd aria-hidden="true">/</kbd></div>
<button id="favourites" class="control enhancements" type="button" aria-label="Избранное" aria-pressed="false" title="Избранное" disabled><span class="favourites-icon" aria-hidden="true">☆</span><span class="favourites-label">Избранное</span></button>
<details id="theme-picker" class="theme-picker enhancements">
<summary aria-label="Тема оформления" title="Тема оформления">
<svg aria-hidden="true" width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round">
<path d="M15.7 14.6a6.4 6.4 0 0 1-7.8-7.7 7 7 0 1 0 7.8 7.7Z"/>
<path d="M11.9 7.3a4.1 4.1 0 0 1 4.8 4.5m-4.6-7.9V2.5m5.5 3.4 1.1-1.1m.8 5.8H21"/>
</svg></summary>
<div class="theme-options" role="group" aria-label="Тема оформления">
<button type="button" value="system" aria-pressed="true" disabled>Системная тема</button>
<button type="button" value="light" aria-pressed="false" disabled>Светлая тема</button>
<button type="button" value="dark" aria-pressed="false" disabled>Тёмная тема</button>
</div></details>
</div></header>
<main class="shell">
${banner}<div class="page-head"><h1 id="page-title" tabindex="-1">Телепрограмма</h1><span id="clock" class="meta">МСК</span></div>
<section class="feature enhancements" aria-labelledby="feature-title">
<div class="feature-top"><span id="feature-badge" class="badge">Эфир</span><span id="feature-channel"></span></div>
<h2 id="feature-title">Телепрограмма на ${date}</h2>
<div class="feature-bottom"><div class="feature-footer"><time id="feature-time">${EVENING} МСК</time><progress id="feature-progress" max="100" hidden></progress><span id="feature-left"></span></div>
<a id="feature-link" href="#guide" aria-label="Программа канала на весь день" hidden>Весь день <span aria-hidden="true">→</span></a>
</div>
</section>
<div class="schedule-bar">
<div id="detail-nav" class="detail-nav" hidden>
<a id="back" class="back" href="#guide">← Назад</a><span id="detail-name"></span>
</div>
${renderDayNav(input.days, input.day)}
<div class="time-controls enhancements" role="group" aria-label="Время эфира">
<button id="now" class="control" disabled type="button" aria-pressed="false">◉ Сейчас</button>
<button id="evening" class="control" disabled type="button" aria-pressed="true">Вечер · ${EVENING}</button>
<label class="time-picker"><span>Ко времени</span><input id="at" type="time" value="${EVENING}" aria-label="Ко времени, МСК" disabled></label>
</div>
</div>
<section id="found" class="found" hidden aria-label="Результаты поиска"></section>
<p id="found-n" class="vh" role="status"></p>
<section class="schedule" aria-labelledby="slice-title">
<div class="schedule-head"><div><h2 id="slice-title">Эфир в ${EVENING}</h2><p class="meta" id="slice-meta">${date} · МСК</p></div><span class="meta" id="channel-count">${CHANNELS.length} каналов</span></div>
<div class="legend" aria-hidden="true"><span>Канал</span><span id="legend-time">${EVENING}</span><span>Следующая передача</span></div>
<p id="no-favourites" class="no-favourites" hidden>Добавьте каналы в избранное с помощью звезды рядом с названием.</p>
<div id="guide" class="guide">${channels}</div>
</section>
<footer>${footerNote(input.updatedUtc, input.source)}</footer>
</main>
<script type="module" src="${APP_ASSET.path}"></script>
</body>
</html>`;
}
