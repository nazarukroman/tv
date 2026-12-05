import { mskDay } from '../lib/time.ts';
import { todayTabCss } from './day-tabs.ts';
import { favouritesOrderCss } from './favourites.ts';
import { currentFavourites } from './storage.ts';
import { bootTheme } from './theme.ts';

function addStyle(id: string, css: string): void {
  const style = document.createElement('style');
  style.id = id;
  style.textContent = css;
  document.head.append(style);
}

bootTheme();
document.documentElement.classList.add('js');

const now = Math.floor(Date.now() / 1000);
addStyle('today-tab', todayTabCss(mskDay(now)));
addStyle('tomorrow-tab', `.days [data-day="${mskDay(now + 86_400)}"] .tomorrow{display:inline}`);

const order = favouritesOrderCss(currentFavourites());
if (order !== '') {
  addStyle('fav-order', order);
}
