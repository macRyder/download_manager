import { Ban, CircleAlert, CircleCheck, Clock, Download, RotateCw } from 'lucide-react';
import { cn } from '@/lib/utils';

const STATUSES = {
  downloading: { label: 'Downloading', Icon: Download, className: 'text-primary' },
  queued: { label: 'Queued', Icon: Clock, className: 'text-muted-foreground' },
  retrying: { label: 'Retrying', Icon: RotateCw, className: 'text-warning' },
  completed: { label: 'Done', Icon: CircleCheck, className: 'text-success' },
  failed: { label: 'Failed', Icon: CircleAlert, className: 'text-destructive' },
  cancelled: { label: 'Cancelled', Icon: Ban, className: 'text-muted-foreground' },
};

/** Status as icon and word, so it never depends on colour alone. */
export default function StatusLabel({ download }) {
  const { label, Icon, className } = STATUSES[download.status] || STATUSES.queued;
  return (
    <span className={cn('inline-flex shrink-0 items-center gap-1.5 text-sm font-medium', className)}>
      <Icon className="size-4" aria-hidden="true" />
      {label}
      {download.status === 'retrying' && download.attempt && ` (${download.attempt} of ${download.maxAttempts})`}
    </span>
  );
}
