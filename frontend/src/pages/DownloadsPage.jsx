import { useDeferredValue, useState } from 'react';
import { useOutletContext, useSearchParams } from 'react-router';
import { ArrowDownToLine, Plus, Search } from 'lucide-react';
import { toast } from 'sonner';
import ConfirmDialog from '@/components/ConfirmDialog';
import AddDownloadDialog from '@/components/downloads/AddDownloadDialog';
import DownloadRow from '@/components/downloads/DownloadRow';
import Notice from '@/components/Notice';
import PageHeader from '@/components/PageHeader';
import { Button } from '@/components/ui/button';
import { copyText } from '@/lib/clipboard';
import { FILTERS, isActive, matchesSearch, sortDownloads } from '@/lib/downloads';
import { cn } from '@/lib/utils';
import { getErrorMessage } from '@/services/api';

/** Run an action and show why it failed, if it does. */
async function attempt(action) {
  try {
    await action();
  } catch (error) {
    toast.error(getErrorMessage(error));
  }
}

function EmptyState({ title, children }) {
  return (
    <div className="flex flex-col items-center gap-3 rounded-lg border border-border bg-surface px-6 py-12 text-center">
      <ArrowDownToLine className="size-8 text-muted-foreground" aria-hidden="true" />
      <p className="font-medium">{title}</p>
      {children}
    </div>
  );
}

export default function DownloadsPage() {
  const { downloads: store } = useOutletContext();
  const { downloads, isLoading, loadError } = store;
  const [params, setParams] = useSearchParams();
  const [query, setQuery] = useState('');
  const [isAdding, setIsAdding] = useState(false);
  const [folder, setFolder] = useState('');
  const [confirmation, setConfirmation] = useState(null);

  const filter = FILTERS.find(f => f.id === params.get('show')) || FILTERS[0];
  const setFilter = (id) => setParams(id === 'all' ? {} : { show: id }, { replace: true });
  const search = useDeferredValue(query.trim());
  const visible = sortDownloads(downloads.filter(d => filter.matches(d) && matchesSearch(d, search)));
  const finishedCount = downloads.filter(d => !isActive(d)).length;

  const start = async (...args) => {
    await store.startDownload(...args);
    // Make sure the new download is in view
    setFilter('all');
    setQuery('');
    toast.success('Added to downloads');
  };

  const cancel = (download) => {
    const run = () => attempt(() => store.cancelDownload(download.id));
    if (download.status === 'queued') {
      run(); // nothing to lose yet
      return;
    }
    setConfirmation({
      title: `Cancel “${download.name}”?`,
      description: 'The part downloaded so far will be deleted.',
      confirmLabel: 'Cancel download',
      cancelLabel: 'Keep downloading',
      onConfirm: run,
    });
  };

  const remove = (download) => attempt(async () => {
    await store.removeDownload(download.id);
    toast.success(download.status === 'completed'
      ? 'Removed from the list. The file is still in its folder.'
      : 'Removed from the list');
  });

  const clearFinished = () => setConfirmation({
    title: `Clear ${finishedCount} finished ${finishedCount === 1 ? 'download' : 'downloads'}?`,
    description: 'This empties the list of done, failed and cancelled downloads. Your files are not deleted.',
    confirmLabel: 'Clear list',
    cancelLabel: 'Keep list',
    onConfirm: () => attempt(store.clearFinished),
  });

  const copy = async (download) => {
    try {
      await copyText(download.url);
      toast.success('Link copied');
    } catch {
      toast.error('Could not copy. Open Details to select the link yourself.');
    }
  };

  const addButton = (
    <Button onClick={() => setIsAdding(true)}><Plus aria-hidden="true" />Add download</Button>
  );

  return (
    <>
      <PageHeader title="Downloads">{addButton}</PageHeader>

      {loadError && (
        <div className="mb-4">
          <Notice action={<Button variant="secondary" onClick={store.reload}>Try again</Button>}>
            Could not load downloads. {getErrorMessage(loadError)}
          </Notice>
        </div>
      )}

      {downloads.length > 0 && (
        <div className="mb-4 flex flex-col gap-3">
          <div className="relative">
            <Search className="pointer-events-none absolute top-3 left-3 size-5 text-muted-foreground" aria-hidden="true" />
            <input
              type="search"
              aria-label="Search downloads"
              placeholder="Search by name, folder or link"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              className="min-h-11 w-full rounded-md border border-input bg-surface pr-3 pl-10 text-base placeholder:text-muted-foreground"
            />
          </div>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div role="group" aria-label="Show" className="flex flex-wrap gap-1">
              {FILTERS.map(({ id, label, matches }) => (
                <button
                  key={id}
                  type="button"
                  aria-pressed={filter.id === id}
                  onClick={() => setFilter(id)}
                  className={cn(
                    'min-h-11 rounded-md px-3 font-medium transition-colors duration-150',
                    filter.id === id
                      ? 'bg-primary-soft text-primary'
                      : 'text-muted-foreground hover:bg-muted hover:text-foreground'
                  )}
                >
                  {label} <span className="text-sm tabular-nums">{downloads.filter(matches).length}</span>
                </button>
              ))}
            </div>
            {finishedCount > 0 && (
              <Button variant="ghost" onClick={clearFinished} className="max-sm:-ml-1">Clear finished</Button>
            )}
          </div>
        </div>
      )}

      {isLoading && downloads.length === 0 && (
        <p role="status" className="p-8 text-center text-muted-foreground">Loading…</p>
      )}
      {!isLoading && !loadError && downloads.length === 0 && (
        <EmptyState title="No downloads yet">
          <p className="text-muted-foreground">Paste a link and the server downloads it for you.</p>
          {addButton}
        </EmptyState>
      )}
      {downloads.length > 0 && visible.length === 0 && (
        <EmptyState title={search ? `Nothing matches “${search}”` : `Nothing under “${filter.label}”`}>
          <Button variant="secondary" onClick={() => { setQuery(''); setFilter('all'); }}>Show all</Button>
        </EmptyState>
      )}
      {visible.length > 0 && (
        <ul className="rounded-lg border border-border bg-surface">
          {visible.map(download => (
            <DownloadRow
              key={download.id}
              download={download}
              onCancel={cancel}
              onRetry={(d) => attempt(() => store.retryDownload(d.id))}
              onRemove={remove}
              onCopy={copy}
            />
          ))}
        </ul>
      )}

      <AddDownloadDialog
        open={isAdding}
        onOpenChange={setIsAdding}
        folder={folder}
        onFolderChange={setFolder}
        onStart={start}
      />
      <ConfirmDialog request={confirmation} onClose={() => setConfirmation(null)} />
    </>
  );
}
