import { useState } from 'react';
import { Link } from 'react-router';
import { ChevronDown, Copy, EllipsisVertical, FolderOpen, ListX, RotateCw, X } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Menu, MenuContent, MenuItem, MenuTrigger } from '@/components/ui/menu';
import { formatAria2Size, formatEta, isActive } from '@/lib/downloads';
import { folderLink } from '@/lib/files';
import { formatDateTime } from '@/lib/format';
import { cn } from '@/lib/utils';
import StatusLabel from './StatusLabel';

function ProgressBar({ download }) {
  return (
    <div
      role="progressbar"
      aria-label={`Progress of ${download.name}`}
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={download.progress}
      className="h-1.5 flex-1 overflow-hidden rounded-full bg-border"
    >
      <div
        className="h-full w-full origin-left bg-primary transition-transform duration-300"
        style={{ transform: `scaleX(${download.progress / 100})` }}
      />
    </div>
  );
}

/** The line of figures under the name; what it shows depends on the status. */
function Figures({ download }) {
  const total = formatAria2Size(download.total);
  const downloaded = formatAria2Size(download.downloaded);
  let parts;
  if (download.status === 'downloading') {
    parts = [
      downloaded && total ? `${downloaded} of ${total}` : total,
      formatAria2Size(download.speed),
      formatEta(download.eta),
    ];
  } else if (isActive(download)) {
    parts = [download.status === 'queued' && 'Waiting for its turn'];
  } else {
    parts = [
      download.status === 'completed' && total,
      formatDateTime(download.finishedAt || download.startTime),
    ];
  }
  const text = parts.filter(Boolean).join(' · ');
  return text && <span className="tabular-nums">{text}</span>;
}

function Detail({ label, children }) {
  return (
    <div className="sm:grid sm:grid-cols-[6rem_minmax(0,1fr)] sm:gap-2">
      <dt className="text-muted-foreground">{label}</dt>
      <dd className="wrap-anywhere">{children}</dd>
    </div>
  );
}

export default function DownloadRow({ download, onCancel, onRetry, onRemove, onCopy }) {
  const [open, setOpen] = useState(false);
  const active = isActive(download);
  const name = download.name || download.filename;
  const detailsId = `details-${download.id}`;

  return (
    <li className="border-b border-border px-4 py-1.5 last:border-b-0">
      <div className="flex items-start gap-2">
        <div className="min-w-0 flex-1 pt-2.5">
          <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1">
            <h2 className="font-medium wrap-anywhere">{name}</h2>
            <StatusLabel download={download} />
          </div>
          {download.status === 'downloading' && (
            <div className="mt-2 flex items-center gap-3">
              <ProgressBar download={download} />
              <span className="w-10 text-right text-sm font-medium tabular-nums">{download.progress}%</span>
            </div>
          )}
          {download.error && (
            <p className={cn('mt-1 text-sm', download.status === 'failed' ? 'text-destructive' : 'text-warning')}>
              {download.error}
            </p>
          )}
          <div className="flex flex-wrap items-center gap-x-3 text-sm text-muted-foreground sm:mt-0.5">
            <Figures download={download} />
            <button
              type="button"
              aria-expanded={open}
              aria-controls={detailsId}
              onClick={() => setOpen(!open)}
              className="inline-flex min-h-11 items-center gap-1 rounded-md px-1 text-sm text-primary hover:underline sm:min-h-7"
            >
              Details
              <span className="sr-only"> of {name}</span>
              <ChevronDown className={cn('size-4 transition-transform duration-150', open && 'rotate-180')} aria-hidden="true" />
            </button>
          </div>
        </div>

        <div className="-mr-2 flex shrink-0">
          {active && (
            <Button variant="ghost" size="icon" onClick={() => onCancel(download)} aria-label={`Cancel ${name}`} title="Cancel">
              <X aria-hidden="true" />
            </Button>
          )}
          {download.status === 'failed' && (
            <Button variant="ghost" size="icon" onClick={() => onRetry(download)} aria-label={`Retry ${name}`} title="Retry">
              <RotateCw aria-hidden="true" />
            </Button>
          )}
          <Menu>
            <MenuTrigger asChild>
              <Button variant="ghost" size="icon" aria-label={`More actions for ${name}`} title="More actions">
                <EllipsisVertical aria-hidden="true" />
              </Button>
            </MenuTrigger>
            <MenuContent>
              <MenuItem onSelect={() => onCopy(download)}><Copy aria-hidden="true" />Copy link</MenuItem>
              <MenuItem asChild>
                <Link to={folderLink(download.folder)}><FolderOpen aria-hidden="true" />Open folder</Link>
              </MenuItem>
              {!active && (
                <MenuItem onSelect={() => onRemove(download)}><ListX aria-hidden="true" />Remove from list</MenuItem>
              )}
            </MenuContent>
          </Menu>
        </div>
      </div>
      {open && (
        <dl id={detailsId} className="mt-1 mb-2 flex flex-col gap-2 rounded-md bg-muted p-3 text-sm">
          <Detail label="Link">{download.url}</Detail>
          <Detail label="Folder">{download.folder || 'All files'}</Detail>
          {download.filename && download.filename !== name && <Detail label="File name">{download.filename}</Detail>}
          <Detail label="Added">{formatDateTime(download.startTime)}</Detail>
          {download.finishedAt && <Detail label="Ended">{formatDateTime(download.finishedAt)}</Detail>}
        </dl>
      )}
    </li>
  );
}
