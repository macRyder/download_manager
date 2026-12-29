import { Fragment, useEffect, useState } from 'react';
import { Link, useNavigate, useOutletContext, useSearchParams } from 'react-router';
import { ChevronRight, File, FileArchive, Folder, FolderOpen } from 'lucide-react';
import FolderPickerModal from '@/components/FolderPickerModal';
import Notice from '@/components/Notice';
import PageHeader from '@/components/PageHeader';
import StorageMeter from '@/components/StorageMeter';
import { Button } from '@/components/ui/button';
import { useServerEvents } from '@/hooks/useServerEvents';
import { folderLink, isArchive } from '@/lib/files';
import { formatBytes, formatDate, formatDateTime } from '@/lib/format';
import { folderApi, getErrorMessage } from '@/services/api';

const CHANGES_FILES = ['connected', 'download_complete', 'download_cancelled', 'extraction_complete'];

function Breadcrumbs({ path }) {
  const names = path.split('/').filter(Boolean);
  const crumbs = [
    { name: 'All files', path: '' },
    ...names.map((name, i) => ({ name, path: names.slice(0, i + 1).join('/') })),
  ];
  return (
    <nav aria-label="Folder path" className="mb-4 -ml-2">
      <ol className="flex flex-wrap items-center gap-1">
        {crumbs.map((crumb, i) => (
          <Fragment key={crumb.path}>
            {i > 0 && (
              <li aria-hidden="true"><ChevronRight className="size-4 text-muted-foreground" /></li>
            )}
            <li className="min-w-0">
              {i === crumbs.length - 1 ? (
                <span aria-current="page" className="flex min-h-11 items-center px-2 font-medium wrap-anywhere">
                  {crumb.name}
                </span>
              ) : (
                <Link
                  to={folderLink(crumb.path)}
                  className="flex min-h-11 items-center rounded-md px-2 text-primary wrap-anywhere hover:bg-muted"
                >
                  {crumb.name}
                </Link>
              )}
            </li>
          </Fragment>
        ))}
      </ol>
    </nav>
  );
}

function ItemRow({ item }) {
  const Icon = item.isDirectory ? Folder : isArchive(item.name) ? FileArchive : File;
  const content = (
    <>
      <Icon
        className={`size-5 shrink-0 ${item.isDirectory ? 'text-primary' : 'text-muted-foreground'}`}
        aria-hidden="true"
      />
      <span className="min-w-0 flex-1 wrap-anywhere">
        {item.name}
        <span className="block text-sm text-muted-foreground sm:hidden">
          {[formatBytes(item.size), formatDate(item.modifiedAt)].filter(Boolean).join(' · ')}
        </span>
      </span>
      <span className="hidden w-24 text-right font-mono text-sm text-muted-foreground sm:block">
        {formatBytes(item.size)}
      </span>
      <time
        className="hidden w-28 text-right text-sm text-muted-foreground sm:block"
        dateTime={item.modifiedAt ? new Date(item.modifiedAt).toISOString() : undefined}
        title={formatDateTime(item.modifiedAt)}
      >
        {formatDate(item.modifiedAt)}
      </time>
    </>
  );
  const row = 'flex min-h-12 items-center gap-3 px-4 py-2';
  return (
    <li className="border-b border-border last:border-b-0">
      {item.isDirectory ? (
        <Link to={folderLink(item.path)} className={`${row} transition-colors duration-150 hover:bg-muted focus-visible:-outline-offset-2`}>
          {content}
        </Link>
      ) : (
        <div className={row}>{content}</div>
      )}
    </li>
  );
}

export default function FilesPage() {
  const { storage, extractions } = useOutletContext();
  const navigate = useNavigate();
  const [isManaging, setIsManaging] = useState(false);
  const [params] = useSearchParams();
  const path = params.get('path') || '';
  // Remembers which folder it belongs to, so a slow answer never shows in another folder
  const [result, setResult] = useState({ path: null });
  const [version, setVersion] = useState(0);
  const refresh = () => setVersion(v => v + 1);

  useEffect(() => {
    let current = true;
    folderApi.list(path)
      .then(({ items }) => current && setResult({ path, items }))
      .catch((error) => current && setResult({ path, error }));
    return () => { current = false; };
  }, [path, version]);

  useServerEvents((data) => {
    if (CHANGES_FILES.includes(data.type)) refresh();
  });

  const { items, error } = result.path === path ? result : {};
  return (
    <>
      <PageHeader title="Files">
        <Button variant="secondary" onClick={() => setIsManaging(true)}>Manage files</Button>
      </PageHeader>
      {/* On larger screens this is in the sidebar */}
      <div className="mb-4 md:hidden"><StorageMeter storage={storage} /></div>
      <Breadcrumbs path={path} />
      {error && (
        <Notice action={<Button variant="secondary" onClick={refresh}>Try again</Button>}>
          Could not open this folder. {getErrorMessage(error)}
        </Notice>
      )}
      {!items && !error && <p role="status" className="p-8 text-center text-muted-foreground">Loading…</p>}
      {items?.length === 0 && (
        <div className="flex flex-col items-center gap-3 rounded-lg border border-border bg-surface p-12 text-muted-foreground">
          <FolderOpen className="size-8" aria-hidden="true" />
          <p>This folder is empty</p>
        </div>
      )}
      {items?.length > 0 && (
        <ul className="overflow-hidden rounded-lg border border-border bg-surface">
          {items.map(item => <ItemRow key={item.path} item={item} />)}
        </ul>
      )}
      {/* Rename, move, delete and extract, until they are built into this page */}
      <FolderPickerModal
        isOpen={isManaging}
        onClose={() => {
          setIsManaging(false);
          refresh();
        }}
        currentFolder={path}
        onSelectFolder={(next) => navigate(folderLink(next), { replace: true })}
        onCreateFolder={async (name, parent) => {
          try {
            await folderApi.create(name, parent);
          } catch (err) {
            alert('Failed to create folder: ' + getErrorMessage(err));
          }
        }}
        {...extractions}
      />
    </>
  );
}
