const KEY = 'tv.theme';
type Theme = 'system' | 'light' | 'dark';

function parse(value: string | null): Theme {
  return value === 'light' || value === 'dark' ? value : 'system';
}

function apply(theme: Theme): void {
  if (theme === 'system') {
    delete document.documentElement.dataset.theme;
  } else {
    document.documentElement.dataset.theme = theme;
  }
}

export function bootTheme(): void {
  try {
    apply(parse(localStorage.getItem(KEY)));
  } catch {
    apply('system');
  }
}

export function attachTheme(select: HTMLSelectElement): void {
  select.value = parse(document.documentElement.dataset.theme ?? null);
  select.disabled = false;
  select.addEventListener('change', () => {
    const theme = parse(select.value);
    apply(theme);
    try {
      if (theme === 'system') {
        localStorage.removeItem(KEY);
      } else {
        localStorage.setItem(KEY, theme);
      }
    } catch {
      return;
    }
  });

  window.addEventListener('storage', (event) => {
    if (event.storageArea === localStorage && (event.key === KEY || event.key === null)) {
      const theme = parse(event.newValue);
      apply(theme);
      select.value = theme;
    }
  });
}
