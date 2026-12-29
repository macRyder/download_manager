import { LoaderCircle, Wifi, WifiOff } from 'lucide-react';
import { useConnectionStatus } from '@/hooks/useServerEvents';
import { cn } from '@/lib/utils';

const STATES = {
  live: { label: 'Live', Icon: Wifi, className: 'text-success' },
  connecting: { label: 'Connecting…', Icon: LoaderCircle, className: 'text-muted-foreground' },
  reconnecting: { label: 'Reconnecting…', Icon: WifiOff, className: 'text-warning' },
};

export default function ConnectionStatus({ className }) {
  const { label, Icon, className: color } = STATES[useConnectionStatus()];
  return (
    <span
      role="status"
      title="Whether this page is receiving live updates"
      className={cn('inline-flex items-center gap-2 text-sm font-medium', color, className)}
    >
      <Icon className="size-4" aria-hidden="true" />
      {label}
    </span>
  );
}
