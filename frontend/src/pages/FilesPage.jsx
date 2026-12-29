import { Fragment, useEffect, useRef, useState } from 'react';
import { Link, useOutletContext, useSearchParams } from 'react-router';
import { ChevronRight, FolderOpen, FolderPlus, Lock } from 'lucide-react';
import { toast } from 'sonner';
import ConfirmDialog from '@/components/ConfirmDialog';
import FileRow from '@/components/files/FileRow';
import MoveDialog from '@/components/files/MoveDialog';
import NameDialog from '@/components/files/NameDialog';
import Notice from '@/components/Notice';
import PageHeader from '@/components/PageHeader';
import StorageMeter from '@/components/StorageMeter';
import { Button } from '@/components/ui/button';
import { useServerEvents } from '@/hooks/useServerEvents';
import { folderLink } from '@/lib/files';
import { folderApi, getErrorMessage } from '@/services/api';

const CHANGES_FILES = [
  'connected', 'files_changed', 'download_started', 'download_complete', 'extraction_started',
  'extraction_complete', 'extraction_failed',
];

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

export default function FilesPage() {
  const { storage, extractions: { extractions } } = useOutletContext();
  const [params] = useSearchParams();
  const path = params.get('path') || '';
  // Remembers which folder it belongs to, so a slow answer never shows in another folder
  const [result, setResult] = useState({ path: null });
  const [version, setVersion] = useState(0);
  const refresh = () => setVersion(v => v + 1);
  // After opening a folder, or an action that removes its own row, the focused
  // element is gone. Continue from the top of the page content.
  const focusLostRef = useRef(false);
  const refreshWithoutRow = () => {
    focusLostRef.current = true;
    refresh();
  };

  const [nameRequest, setNameRequest] = useState(null);
  const [moving, setMoving] = useState(null);
  const [confirmation, setConfirmation] = useState(null);

  useEffect(() => {
    let current = true;
    folderApi.list(path)
      .then(({ items, readOnly }) => current && setResult({ path, items, readOnly }))
      .catch((error) => current && setResult({ path, error }));
    return () => { current = false; };
  }, [path, version]);

  const previousPathRef = useRef(path);
  useEffect(() => {
    if (previousPathRef.current !== path) focusLostRef.current = true;
    previousPathRef.current = path;
  }, [path]);

  useEffect(() => {
    if (!focusLostRef.current || document.activeElement !== document.body) return;
    focusLostRef.current = false;
    document.getElementById('main').focus({ preventScroll: true });
  }, [result]);

  // Changes made here also arrive as files_changed
  useServerEvents((data) => {
    if (CHANGES_FILES.includes(data.type)) refresh();
  });

  const createFolder = () => setNameRequest({
    title: 'New folder',
    label: 'Folder name',
    submitLabel: 'Create folder',
    onSubmit: async (name) => {
      await folderApi.create(name, path);
      refresh();
    },
  });

  const rename = (item) => setNameRequest({
    title: item.isDirectory ? 'Rename folder' : 'Rename file',
    label: 'New name',
    submitLabel: 'Rename',
    initialName: item.name,
    isDirectory: item.isDirectory,
    onSubmit: async (name) => {
      await folderApi.rename(item.path, name);
      refreshWithoutRow();
    },
  });

  const move = async (item, destination) => {
    await folderApi.move(item.path, destination);
    refreshWithoutRow();
    toast.success(`Moved to ${destination || 'All files'}`);
  };

  const remove = (item) => setConfirmation({
    title: `Delete “${item.name}”?`,
    description: item.isDirectory
      ? 'The folder and everything in it will be permanently deleted. This cannot be undone.'
      : 'The file will be permanently deleted. This cannot be undone.',
    confirmLabel: item.isDirectory ? 'Delete folder' : 'Delete file',
    cancelLabel: item.isDirectory ? 'Keep folder' : 'Keep file',
    onConfirm: async () => {
      try {
        await folderApi.deleteItem(item.path);
        toast.success(`Deleted “${item.name}”`);
      } catch (error) {
        toast.error(getErrorMessage(error));
      }
      refreshWithoutRow();
    },
  });

  const extract = async (item) => {
    try {
      await folderApi.extract(item.path);
    } catch (error) {
      toast.error(getErrorMessage(error));
    }
  };

  const { items, readOnly, error } = result.path === path ? result : {};
  return (
    <>
      <PageHeader title="Files">
        {items && !readOnly && (
          <Button variant="secondary" onClick={createFolder}><FolderPlus aria-hidden="true" />New folder</Button>
        )}
      </PageHeader>
      {/* On larger screens this is in the sidebar */}
      <div className="mb-4 md:hidden"><StorageMeter storage={storage} /></div>
      <Breadcrumbs path={path} />
      {readOnly && (
        <p className="mb-4 flex items-center gap-3 rounded-md bg-muted px-4 py-3 text-sm">
          <Lock className="size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
          You can only look here, because another app uses this folder.
        </p>
      )}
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
          {items.map(item => (
            <FileRow
              key={item.path}
              item={item}
              canExtract={!readOnly}
              isExtracting={extractions.some(e => e.itemPath === item.path && e.status === 'extracting')}
              onExtract={extract}
              onRename={rename}
              onMove={setMoving}
              onDelete={remove}
            />
          ))}
        </ul>
      )}

      <NameDialog request={nameRequest} onClose={() => setNameRequest(null)} />
      <MoveDialog item={moving} currentPath={path} onMove={move} onClose={() => setMoving(null)} />
      <ConfirmDialog request={confirmation} onClose={() => setConfirmation(null)} />
    </>
  );
}
