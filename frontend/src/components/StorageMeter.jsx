import { formatBytes } from '@/lib/format';
import { cn } from '@/lib/utils';

const LOW_SPACE = 0.1; // warn when less than 10% is free

export default function StorageMeter({ storage }) {
  if (!storage) return null;
  const { free, total } = storage;
  const low = free / total < LOW_SPACE;
  return (
    <div className="text-sm">
      <div
        role="meter"
        aria-label="Disk space used"
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={Math.round((1 - free / total) * 100)}
        aria-valuetext={`${formatBytes(free)} free of ${formatBytes(total)}`}
        className="h-1.5 overflow-hidden rounded-full bg-border"
      >
        <div
          className={cn('h-full rounded-full', low ? 'bg-warning' : 'bg-primary')}
          style={{ width: `${(1 - free / total) * 100}%` }}
        />
      </div>
      <p className={cn('mt-2', low ? 'text-warning' : 'text-muted-foreground')}>
        {low && 'Low space: '}
        <span className="font-mono">{formatBytes(free)}</span> free of{' '}
        <span className="font-mono">{formatBytes(total)}</span>
      </p>
    </div>
  );
}
