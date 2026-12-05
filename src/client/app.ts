import { durationLabel, plural } from '../lib/labels.ts';
import { EVENING, progressPercent, remainingLabel, scheduleSlice } from '../lib/schedule.ts';
import { isClock, mskClock, mskDay, mskTimeOnDay } from '../lib/time.ts';
import { setFlag } from './dom.ts';
import { favouritesFirst, toggleFavourite } from './favourites.ts';
import { attachSearch } from './search.ts';
import { currentFavourites, writeFavourites } from './storage.ts';
import { attachTheme } from './theme.ts';

function start(guide: HTMLElement, day: string): void {
  const search = document.querySelector<HTMLInputElement>('#q')!;
  const time = document.querySelector<HTMLInputElement>('#at')!;
  const nowButton = document.querySelector<HTMLButtonElement>('#now')!;
  const eveningButton = document.querySelector<HTMLButtonElement>('#evening')!;
  const favouritesButton = document.querySelector<HTMLButtonElement>('#favourites')!;
  const theme = document.querySelector<HTMLDetailsElement>('#theme-picker');
  const back = document.querySelector<HTMLAnchorElement>('#back')!;
  const detailNav = document.querySelector<HTMLElement>('#detail-nav')!;
  const detailName = document.querySelector<HTMLElement>('#detail-name')!;
  const title = document.querySelector<HTMLElement>('#page-title')!;
  const clock = document.querySelector<HTMLElement>('#clock')!;
  const sliceTitle = document.querySelector<HTMLElement>('#slice-title')!;
  const sliceMeta = document.querySelector<HTMLElement>('#slice-meta')!;
  const count = document.querySelector<HTMLElement>('#channel-count')!;
  const noFavourites = document.querySelector<HTMLElement>('#no-favourites')!;
  const legend = document.querySelector<HTMLElement>('#legend-time')!;
  const dates = [...document.querySelectorAll<HTMLAnchorElement>('.days a')];
  const featureTitle = document.querySelector<HTMLElement>('#feature-title')!;
  const featureChannel = document.querySelector<HTMLElement>('#feature-channel')!;
  const featureBadge = document.querySelector<HTMLElement>('#feature-badge')!;
  const featureTime = document.querySelector<HTMLElement>('#feature-time')!;
  const featureLeft = document.querySelector<HTMLElement>('#feature-left')!;
  const featureProgress = document.querySelector<HTMLProgressElement>('#feature-progress')!;
  const featureLink = document.querySelector<HTMLAnchorElement>('#feature-link')!;
  const dateLabel = dates.find((date) => date.dataset.day === day)?.lastChild?.textContent ?? day;
  const rootPath = (date: string): string => (date === mskDay(Date.now() / 1000) ? '/' : `/day/${date}`);

  interface Slot {
    readonly row: HTMLLIElement;
    readonly startUtc: number;
    readonly stopUtc: number;
    readonly link: HTMLAnchorElement;
    readonly caption: HTMLElement;
    readonly tail: boolean;
  }

  const channels = [...guide.querySelectorAll<HTMLElement>('[data-ch]')].map((root) => {
    const slug = root.dataset.ch!;
    const link = root.querySelector<HTMLAnchorElement>('.col-name a')!;
    const slots = [...root.querySelectorAll<HTMLLIElement>('.p')].map((row): Slot => {
      const startUtc = Number(row.id.slice(slug.length + 1));
      return {
        row,
        startUtc,
        stopUtc: startUtc + Number(row.dataset.d),
        link: row.children[1] as HTMLAnchorElement,
        caption: row.children[2] as HTMLElement,
        tail: row.hasAttribute('data-tail'),
      };
    });
    return {
      root,
      slug,
      link,
      name: link.querySelector('.channel-name')!.textContent!,
      star: root.querySelector<HTMLButtonElement>('.star')!,
      slots,
      current: slots.find((slot) => slot.row.hasAttribute('data-on')),
      next: slots.find((slot) => slot.row.hasAttribute('data-next')),
    };
  });

  const channelBySlug = new Map(channels.map((channel) => [channel.slug, channel]));
  let favourites = currentFavourites();
  let ordered = favouritesFirst(channels, favourites);
  let detail: (typeof channels)[number] | undefined;
  let selected: Slot | undefined;

  function reorder(): void {
    ordered = favouritesFirst(channels, favourites);
    for (const channel of ordered) {
      const starred = favourites.includes(channel.slug);
      channel.star.textContent = starred ? '★' : '☆';
      channel.star.setAttribute('aria-pressed', String(starred));
      channel.star.setAttribute('aria-label', `${channel.name} — ${starred ? 'убрать из избранного' : 'в избранное'}`);
    }
    guide.replaceChildren(...ordered.map((channel) => channel.root));
  }

  function readSelection(): void {
    const hash = location.hash.slice(1);
    const match = /^(.*)-(\d+)$/.exec(hash);
    detail = channelBySlug.get(match?.[1] ?? hash);
    selected = detail?.slots.find((slot) => slot.row.id === hash && !slot.tail);
  }

  function updateFeature(at: number, live: boolean, onlyFavourites: boolean): void {
    const channel = ordered.find(
      (item) => item.current !== undefined && (!onlyFavourites || favourites.includes(item.slug)),
    );
    const slot = channel?.current;

    featureBadge.textContent = slot === undefined ? 'Эфир' : live ? '● В эфире' : 'По расписанию';
    featureTitle.textContent = slot?.link.textContent ?? 'Нет передачи в это время';
    featureChannel.textContent = channel?.name ?? '';
    featureTime.textContent =
      slot === undefined ? `${mskClock(at)} МСК` : `${mskClock(slot.startUtc)} — ${mskClock(slot.stopUtc)}`;
    featureProgress.hidden = slot === undefined || !live;
    featureLeft.textContent = slot === undefined || !live ? '' : remainingLabel(slot, at);
    featureLink.hidden = slot === undefined;
    if (slot !== undefined) {
      featureProgress.value = progressPercent(slot, at);
      featureLink.href = `#${channel!.slug}`;
    }
  }

  function refresh(): void {
    const url = new URL(location.href);
    const now = Math.floor(Date.now() / 1000);
    const today = mskDay(now);
    const chosen = url.searchParams.get('at');
    const live = chosen === null && day === today && selected === undefined;
    const displayTime =
      selected !== undefined ? mskClock(selected.startUtc) : isClock(chosen) ? chosen : live ? mskClock(now) : EVENING;
    const at = live ? now : (selected?.startUtc ?? mskTimeOnDay(day, displayTime));
    const onlyFavourites = url.searchParams.get('view') === 'favourites';
    const countValue = onlyFavourites ? favourites.length : channels.length;

    clock.textContent = `${mskClock(now)} МСК`;
    title.textContent = detail?.name ?? 'Телепрограмма';
    sliceTitle.textContent =
      detail === undefined ? (live ? 'Сейчас в эфире' : `Эфир в ${displayTime}`) : 'Программа на день';
    sliceMeta.textContent = `${dateLabel} · ${displayTime} МСК`;
    legend.textContent = live ? `Сейчас · ${displayTime}` : `В эфире в ${displayTime}`;
    count.textContent = `${countValue} ${plural(countValue, 'канал', 'канала', 'каналов')}`;
    count.hidden = detail !== undefined;
    noFavourites.hidden = !onlyFavourites || countValue !== 0 || detail !== undefined;
    detailNav.hidden = detail === undefined;
    detailName.textContent = detail?.name ?? '';
    setFlag(document.body, 'data-detail', detail !== undefined);

    nowButton.disabled = !dates.some((date) => date.dataset.day === today);
    nowButton.setAttribute('aria-pressed', String(live));
    eveningButton.setAttribute('aria-pressed', String(!live && displayTime === EVENING));
    favouritesButton.setAttribute('aria-pressed', String(onlyFavourites));
    if (document.activeElement !== time) {
      time.value = displayTime;
    }
    for (const date of dates) {
      const next = new URL(date.dataset.day === today ? '/' : `/day/${date.dataset.day}`, location.origin);
      if (isClock(chosen) || selected !== undefined) {
        next.searchParams.set('at', displayTime);
      }
      if (onlyFavourites) {
        next.searchParams.set('view', 'favourites');
      }
      if (detail !== undefined) {
        next.hash = detail.slug;
      }
      if (date.href !== next.href) {
        date.href = next.href;
      }
    }

    for (const channel of channels) {
      const { current, next } = scheduleSlice(channel.slots, at);
      const on = (detail === channel ? selected : undefined) ?? channel.slots[current];
      const upcoming = channel.slots[next];
      const previous = channel.current;
      if (previous !== on || channel.next !== upcoming) {
        previous?.row.removeAttribute('data-on');
        previous?.link.removeAttribute('href');
        if (previous !== undefined) {
          previous.caption.textContent = durationLabel(previous.stopUtc - previous.startUtc);
        }
        channel.next?.row.removeAttribute('data-next');
        channel.next?.link.removeAttribute('href');
        on?.row.setAttribute('data-on', '');
        if (on !== undefined) {
          on.link.href = `#${on.row.id}`;
        }
        upcoming?.row.setAttribute('data-next', '');
        if (upcoming !== undefined) {
          upcoming.link.href = `${upcoming.tail ? rootPath(mskDay(upcoming.startUtc)) : ''}#${upcoming.row.id}`;
        }
        channel.current = on;
        channel.next = upcoming;
      }
      if (on !== undefined) {
        const label = live && detail === undefined ? remainingLabel(on, at) : durationLabel(on.stopUtc - on.startUtc);
        if (on.caption.textContent !== label) {
          on.caption.textContent = label;
        }
      }
      setFlag(channel.root, 'data-gap', on === undefined);
      channel.root.hidden =
        detail === undefined ? onlyFavourites && !favourites.includes(channel.slug) : detail !== channel;
    }
    if (detail === undefined) {
      updateFeature(at, live, onlyFavourites);
    }
  }

  function scrollToSelection(): void {
    const slot = selected ?? detail?.current ?? detail?.next;
    if (slot !== undefined && !slot.tail) {
      slot.row.scrollIntoView({ block: 'center' });
    } else {
      window.scrollTo(0, 0);
    }
  }

  function updateRoute(): void {
    readSelection();
    const query = detail === undefined ? (new URL(location.href).searchParams.get('q') ?? '') : '';
    if (search.value !== query || (query !== '' && document.querySelector('#found')?.hasAttribute('hidden'))) {
      search.value = query;
      search.dispatchEvent(new Event('input'));
    }
    refresh();
  }

  function setTime(chosen: string | null): void {
    const url = new URL(location.href);
    if (chosen === null) {
      url.searchParams.delete('at');
      if (rootPath(day) !== '/') {
        url.pathname = '/';
      }
    } else {
      url.searchParams.set('at', chosen);
    }
    url.searchParams.delete('q');
    url.hash = detail?.slug ?? '';
    if (url.pathname !== location.pathname) {
      location.assign(url);
      return;
    }
    history.replaceState(history.state, '', url);
    time.value = chosen ?? mskClock(Date.now() / 1000);
    updateRoute();
    if (detail !== undefined) {
      scrollToSelection();
    }
  }

  if (theme !== null) {
    attachTheme(theme);
  }
  attachSearch({
    input: search,
    panel: document.querySelector<HTMLElement>('#found')!,
    status: document.querySelector<HTMLElement>('#found-n')!,
    names: new Map(channels.map((channel) => [channel.slug, channel.name])),
    hues: new Map(channels.map((channel) => [channel.slug, channel.root.style.getPropertyValue('--h')])),
  });

  time.disabled = eveningButton.disabled = favouritesButton.disabled = search.disabled = false;
  for (const channel of channels) {
    channel.star.disabled = false;
    channel.star.addEventListener('click', () => {
      favourites = toggleFavourite(favourites, channel.slug);
      writeFavourites(favourites);
      reorder();
      refresh();
      (channel.root.hidden ? favouritesButton : channel.star).focus({ preventScroll: true });
    });
  }
  reorder();
  document.querySelector('#fav-order')?.remove();
  nowButton.addEventListener('click', () => setTime(null));
  eveningButton.addEventListener('click', () => setTime(EVENING));
  time.addEventListener('change', () => {
    if (isClock(time.value)) {
      setTime(time.value);
    }
  });
  favouritesButton.addEventListener('click', () => {
    const url = new URL(location.href);
    if (url.searchParams.has('view') && detail === undefined) {
      url.searchParams.delete('view');
    } else {
      url.searchParams.set('view', 'favourites');
    }
    url.searchParams.delete('q');
    url.hash = '';
    history.replaceState(null, '', url);
    updateRoute();
    window.scrollTo(0, 0);
  });

  search.addEventListener('input', () => {
    if (detail !== undefined) {
      return;
    }
    const url = new URL(location.href);
    const query = search.value.trim().slice(0, 100);
    if (query === '') {
      url.searchParams.delete('q');
    } else {
      url.searchParams.set('q', query);
    }
    if (url.href !== location.href) {
      history.replaceState(history.state, '', url);
    }
  });
  document.addEventListener('keydown', (event) => {
    if (
      detail === undefined &&
      event.key === '/' &&
      !event.altKey &&
      !event.ctrlKey &&
      !event.metaKey &&
      !event.defaultPrevented &&
      !(event.target instanceof HTMLElement && event.target.closest('input, textarea, select, [contenteditable]'))
    ) {
      event.preventDefault();
      search.focus();
    }
  });

  document.addEventListener('click', (event) => {
    if (
      event.defaultPrevented ||
      event.button !== 0 ||
      event.metaKey ||
      event.ctrlKey ||
      event.shiftKey ||
      event.altKey
    ) {
      return;
    }
    const link = event.target instanceof Element ? event.target.closest<HTMLAnchorElement>('a[href]') : null;
    if (link === null || !link.matches('.channel a, #feature-link, .hit, #back')) {
      return;
    }
    const url = new URL(link.href);
    if (link === back) {
      event.preventDefault();
      if (history.state?.fromGuide === true) {
        history.back();
      } else {
        const overview = new URL(location.href);
        overview.hash = '';
        history.replaceState(null, '', overview);
        updateRoute();
        title.focus();
      }
      return;
    }
    if (url.pathname !== location.pathname && url.pathname !== `/day/${day}`) {
      return;
    }
    event.preventDefault();
    const destination = new URL(location.href);
    destination.searchParams.delete('q');
    const currentChannel = link.closest<HTMLElement>('.p[data-on]')?.closest<HTMLElement>('[data-ch]');
    destination.hash =
      detail === undefined && currentChannel !== null && currentChannel !== undefined ? currentChannel.id : url.hash;
    if (detail === undefined) {
      history.scrollRestoration = 'manual';
      history.replaceState({ overview: true, y: window.scrollY, focus: link.closest('[data-ch]')?.id ?? link.id }, '');
      history.pushState({ fromGuide: true }, '', destination);
    } else {
      history.replaceState(history.state, '', destination);
    }
    updateRoute();
    title.focus({ preventScroll: true });
    scrollToSelection();
  });

  window.addEventListener('popstate', () => {
    updateRoute();
    if (history.state?.overview === true) {
      window.scrollTo(0, history.state.y);
      const focus =
        channelBySlug.get(history.state.focus)?.link ?? document.getElementById(history.state.focus) ?? search;
      focus.focus({ preventScroll: true });
    } else if (detail !== undefined) {
      title.focus({ preventScroll: true });
      scrollToSelection();
    }
  });

  if (day === mskDay(Date.now() / 1000) && location.pathname !== '/') {
    history.replaceState(history.state, '', `/${location.search}${location.hash}`);
  }
  updateRoute();
  if (detail !== undefined) {
    scrollToSelection();
  } else if (history.state?.overview === true) {
    window.scrollTo(0, history.state.y);
  }
  requestAnimationFrame(() => {
    const tab = dates.find((date) => date.dataset.day === day);
    const nav = tab?.parentElement;
    if (tab !== undefined && nav !== null && nav !== undefined && nav.scrollWidth > nav.clientWidth) {
      nav.scrollLeft = tab.offsetLeft - nav.offsetLeft;
    }
  });

  function tick(): void {
    setTimeout(
      () => {
        if (document.visibilityState === 'visible') {
          refresh();
        }
        tick();
      },
      60_000 - (Date.now() % 60_000),
    );
  }

  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') {
      refresh();
    }
  });
  tick();
}

const guide = document.querySelector<HTMLElement>('#guide');
const day = document.body.dataset.day;
if (guide !== null && day !== undefined) {
  start(guide, day);
}
