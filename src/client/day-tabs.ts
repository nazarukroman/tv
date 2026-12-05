export function todayTabCss(day: string): string {
  return `.days a[data-day="${day}"] .now{display:inline}`;
}
