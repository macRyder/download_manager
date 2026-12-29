import { useState } from 'react';
import { Link } from 'react-router';
import { ChevronDown, CircleAlert, CircleCheck, FileArchive, X } from 'lucide-react';
import { folderLink } from '@/lib/files';
import { cn } from '@/lib/utils';
import { Button } from './ui/button';

const plural = (count, word) => `${count} ${word}${count === 1 ? '' : 's'}`;

function summarize(extractions) {
  const running = extractions.filter(e => e.status === 'extracting').length;
  if (running) return `Extracting ${plural(running, 'archive')}`;
  const failed = extractions.filter(e => e.status === 'failed').length;
  return failed ? `${plural(failed, 'extraction')} failed` : 'Extraction finished';
}

function ExtractionRow({ extraction }) {
  const { filename, status, percent, extracted, total, fileCount, error, outputPath } = extraction;
  const Icon = { extracting: FileArchive, complete: CircleCheck, failed: CircleAlert }[status];
  const color = { extracting: 'text-primary', complete: 'text-success', failed: 'text-destructive' }[status];
  return (
    <li className="flex items-start gap-3 px-4 py-3">
      <Icon className={cn('mt-0.5 size-5 shrink-0', color)} aria-hidden="true" />
      <div className="min-w-0 flex-1">
        <p className="font-medium wrap-anywhere">{filename}</p>
        {status === 'extracting' && (
          <>
            <div
              role="progressbar"
              aria-label={`Extracting ${filename}`}
              aria-valuemin={0}
              aria-valuemax={100}
              // Only zip archives report progress; without a value it means "busy"
              aria-valuenow={total ? percent : undefined}
              className="my-2 h-1.5 overflow-hidden rounded-full bg-border"
            >
              <div
                className={cn('h-full w-full origin-left bg-primary', total ? 'transition-transform duration-300' : 'animate-pulse')}
                style={total ? { transform: `scaleX(${percent / 100})` } : undefined}
              />
            </div>
            <p className="text-sm text-muted-foreground tabular-nums">
              {total ? `${extracted} of ${plural(total, 'file')}` : 'Working…'}
            </p>
          </>
        )}
        {status === 'complete' && (
          <p className="text-sm text-muted-foreground">
            {plural(fileCount, 'file')} ·{' '}
            <Link to={folderLink(outputPath)} className="inline-flex min-h-11 items-center text-primary hover:underline sm:min-h-0">
              Open folder
            </Link>
          </p>
        )}
        {status === 'failed' && <p className="text-sm wrap-anywhere text-destructive">{error}</p>}
      </div>
    </li>
  );
}

/** Extraction progress, shown over every page while there is any. */
export default function ActivityTray({ extractions, onClear }) {
  const [open, setOpen] = useState(true);
  const summary = summarize(extractions);
  const hasFinished = extractions.some(e => e.status !== 'extracting');

  return (
    <>
      {/* Always present, so screen readers announce changes */}
      <p role="status" className="sr-only">{extractions.length > 0 && summary}</p>
      {extractions.length > 0 && (
        <section
          aria-label="Extractions"
          className="fixed inset-x-2 bottom-[calc(4rem+env(safe-area-inset-bottom))] z-20 animate-[rise-in_200ms_ease-out] rounded-lg border border-border bg-surface shadow-lg md:right-6 md:bottom-6 md:left-auto md:w-96"
        >
          <div className="flex items-center pr-1">
            <button
              type="button"
              aria-expanded={open}
              onClick={() => setOpen(!open)}
              className="flex min-h-12 flex-1 items-center gap-2 rounded-lg px-4 text-left font-medium focus-visible:-outline-offset-2"
            >
              {summary}
              <ChevronDown className={cn('size-5 text-muted-foreground transition-transform duration-150', !open && 'rotate-180')} aria-hidden="true" />
            </button>
            {hasFinished && (
              <Button variant="ghost" size="icon" onClick={onClear} aria-label="Dismiss finished extractions" title="Dismiss finished">
                <X aria-hidden="true" />
              </Button>
            )}
          </div>
          {open && (
            <ul className="max-h-60 divide-y divide-border overflow-y-auto border-t border-border">
              {extractions.map(e => <ExtractionRow key={e.id} extraction={e} />)}
            </ul>
          )}
        </section>
      )}
    </>
  );
}
