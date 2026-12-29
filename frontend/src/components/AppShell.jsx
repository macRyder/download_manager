import { useEffect } from 'react';
import { NavLink, Outlet, useLocation, useNavigationType } from 'react-router';
import { ArrowDownToLine, Folder, LogOut } from 'lucide-react';
import { toast, Toaster } from 'sonner';
import { isAuthEnabled, signOut } from '@/auth';
import { useDownloads } from '@/hooks/useDownloads';
import { useExtractions } from '@/hooks/useExtractions';
import { useStorage } from '@/hooks/useStorage';
import { cn } from '@/lib/utils';
import ActivityTray from './ActivityTray';
import ConnectionStatus from './ConnectionStatus';
import StorageMeter from './StorageMeter';
import ThemeToggle from './ThemeToggle';
import { Button } from './ui/button';

const PAGES = [
  { to: '/downloads', label: 'Downloads', Icon: ArrowDownToLine },
  { to: '/files', label: 'Files', Icon: Folder },
];

/** New pages start at the top; going back keeps the browser's position. */
function useScrollToTop() {
  const { pathname, search } = useLocation();
  const navigationType = useNavigationType();
  useEffect(() => {
    if (navigationType === 'PUSH') window.scrollTo(0, 0);
  }, [pathname, search, navigationType]);
}

function SignOutButton() {
  if (!isAuthEnabled()) return null;
  return (
    <Button variant="ghost" size="icon" onClick={() => signOut().catch((err) => toast.error(err.message))} aria-label="Sign out" title="Sign out">
      <LogOut aria-hidden="true" />
    </Button>
  );
}

/** Navigation around every page. Holds the state that must survive page changes. */
export default function AppShell() {
  const downloads = useDownloads();
  const extractions = useExtractions();
  const hasActivity = extractions.extractions.length > 0;
  const storage = useStorage();
  useScrollToTop();

  return (
    <div className="min-h-dvh md:grid md:grid-cols-[15rem_minmax(0,1fr)]">
      <a
        href="#main"
        className="sr-only z-50 rounded-md bg-primary px-4 py-3 text-on-primary focus:not-sr-only focus:fixed focus:top-2 focus:left-2"
      >
        Skip to content
      </a>

      {/* Desktop */}
      <aside className="sticky top-0 hidden h-dvh flex-col border-r border-border bg-surface p-4 md:flex">
        <p className="px-3 py-2 text-lg font-semibold">Download Manager</p>
        <nav aria-label="Main" className="mt-4 flex flex-col gap-1">
          {PAGES.map(({ to, label, Icon }) => (
            <NavLink
              key={to}
              to={to}
              className={({ isActive }) => cn(
                'flex min-h-11 items-center gap-3 rounded-md px-3 font-medium transition-colors duration-150',
                isActive
                  ? 'bg-primary-soft text-primary'
                  : 'text-muted-foreground hover:bg-muted hover:text-foreground'
              )}
            >
              <Icon className="size-5" aria-hidden="true" />
              {label}
            </NavLink>
          ))}
        </nav>
        <div className="mt-auto flex flex-col gap-3">
          <div className="px-3"><StorageMeter storage={storage} /></div>
          <div className="flex items-center justify-between border-t border-border pt-3 pl-3">
            <ConnectionStatus />
            <div className="flex">
              <ThemeToggle />
              <SignOutButton />
            </div>
          </div>
        </div>
      </aside>

      {/* Phone */}
      <header className="sticky top-0 z-10 flex items-center justify-between border-b border-border bg-surface pt-[env(safe-area-inset-top)] pr-1 pl-4 md:hidden">
        <ConnectionStatus />
        <div className="flex">
          <ThemeToggle />
          <SignOutButton />
        </div>
      </header>

      <main
        id="main"
        tabIndex={-1}
        className={cn(
          'mx-auto w-full max-w-5xl px-4 pt-6 pb-28 outline-none md:px-8 md:py-8',
          hasActivity && 'pb-96 md:pb-80' // room to scroll the last row clear of the tray
        )}
      >
        <Outlet context={{ downloads, extractions, storage }} />
      </main>

      <ActivityTray extractions={extractions.extractions} onClear={extractions.clearFinished} />

      <Toaster
        position="bottom-center"
        mobileOffset={{ bottom: 'calc(5rem + env(safe-area-inset-bottom))' }}
        toastOptions={{
          style: {
            background: 'var(--foreground)',
            color: 'var(--background)',
            border: 'none',
            fontFamily: 'var(--font-sans)',
            fontSize: '1rem',
          },
        }}
      />

      <nav
        aria-label="Main"
        className="fixed inset-x-0 bottom-0 z-10 flex border-t border-border bg-surface pb-[env(safe-area-inset-bottom)] md:hidden"
      >
        {PAGES.map(({ to, label, Icon }) => (
          <NavLink
            key={to}
            to={to}
            className={({ isActive }) => cn(
              'flex min-h-14 flex-1 flex-col items-center justify-center gap-1 text-sm font-medium',
              isActive ? 'text-primary' : 'text-muted-foreground'
            )}
          >
            <Icon className="size-5" aria-hidden="true" />
            {label}
          </NavLink>
        ))}
      </nav>
    </div>
  );
}
