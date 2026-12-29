import { useSyncExternalStore } from 'react';
import { Monitor, Moon, Sun } from 'lucide-react';
import { getTheme, setTheme, subscribeTheme } from '@/lib/theme';
import { Button } from './ui/button';

const THEMES = {
  system: { label: 'same as device', Icon: Monitor, next: 'light' },
  light: { label: 'light', Icon: Sun, next: 'dark' },
  dark: { label: 'dark', Icon: Moon, next: 'system' },
};

export default function ThemeToggle() {
  const theme = useSyncExternalStore(subscribeTheme, getTheme);
  const { label, Icon, next } = THEMES[theme];
  const text = `Theme: ${label}. Switch to ${THEMES[next].label}.`;
  return (
    <Button variant="ghost" size="icon" onClick={() => setTheme(next)} aria-label={text} title={text}>
      <Icon aria-hidden="true" />
    </Button>
  );
}
