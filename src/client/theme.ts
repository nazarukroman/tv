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

export function attachTheme(picker: HTMLDetailsElement): void {
  const trigger = picker.querySelector('summary')!;
  const options = [...picker.querySelectorAll<HTMLButtonElement>('button')];

  const sync = (theme: Theme): void => {
    apply(theme);
    for (const option of options) {
      option.setAttribute('aria-pressed', String(option.value === theme));
    }
  };

  sync(parse(document.documentElement.dataset.theme ?? null));
  for (const option of options) {
    option.disabled = false;
    option.addEventListener('click', () => {
      const theme = parse(option.value);
      sync(theme);
      picker.open = false;
      trigger.focus();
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
  }

  picker.addEventListener('keydown', (event) => {
    if (event.key === 'Escape' && picker.open) {
      event.preventDefault();
      picker.open = false;
      trigger.focus();
    }
  });
  document.addEventListener('click', (event) => {
    if (picker.open && event.target instanceof Node && !picker.contains(event.target)) {
      picker.open = false;
    }
  });
  window.addEventListener('storage', (event) => {
    if (event.storageArea === localStorage && (event.key === KEY || event.key === null)) {
      sync(parse(event.newValue));
    }
  });
}
