// index.html applies the saved theme before the first paint; keep them in step.
const KEY = 'dm_theme';
const systemDark = window.matchMedia('(prefers-color-scheme: dark)');
const listeners = new Set();

/** 'system' | 'light' | 'dark' */
export function getTheme() {
  const saved = localStorage.getItem(KEY);
  return saved === 'light' || saved === 'dark' ? saved : 'system';
}

function apply() {
  const theme = getTheme();
  const dark = theme === 'dark' || (theme === 'system' && systemDark.matches);
  const root = document.documentElement;
  root.classList.add('theme-switching');
  root.classList.toggle('dark', dark);
  getComputedStyle(root).color; // apply the new colours before fades are allowed again
  requestAnimationFrame(() => root.classList.remove('theme-switching'));
  listeners.forEach((fn) => fn());
}

export function setTheme(theme) {
  if (theme === 'system') localStorage.removeItem(KEY);
  else localStorage.setItem(KEY, theme);
  apply();
}

export function subscribeTheme(listener) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

systemDark.addEventListener('change', apply);
window.addEventListener('storage', (e) => { // changed in another tab
  if (e.key === KEY) apply();
});
