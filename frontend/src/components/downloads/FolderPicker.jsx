import { useEffect, useRef, useState } from 'react';
import { ArrowUp, Folder, FolderPlus } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { DialogFooter } from '@/components/ui/dialog';
import { Field } from '@/components/ui/field';
import { folderApi, getErrorMessage } from '@/services/api';

const parentOf = (path) => path.split('/').slice(0, -1).join('/');

/** Choose a folder. Nothing changes until Select is pressed. */
export default function FolderPicker({ initialPath, onSelect, onCancel }) {
  const [path, setPath] = useState(initialPath);
  const [version, setVersion] = useState(0);
  const [result, setResult] = useState({ path: null });
  const [newName, setNewName] = useState(null); // null while not creating a folder
  const [createError, setCreateError] = useState(null);
  const pathRef = useRef(null);

  useEffect(() => {
    let current = true;
    folderApi.getTree(path)
      .then(({ folders }) => {
        folders.sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true }));
        if (current) setResult({ path, folders });
      })
      .catch((error) => current && setResult({ path, error }));
    return () => { current = false; };
  }, [path, version]);

  // Opened by a button that no longer exists, so take over the focus
  useEffect(() => pathRef.current.focus(), []);

  const open = (next) => {
    setPath(next);
    setNewName(null);
    setCreateError(null);
    pathRef.current?.focus(); // the button just pressed is about to disappear
  };

  const create = async (e) => {
    e.preventDefault();
    e.stopPropagation();
    try {
      const { data } = await folderApi.create(newName.trim(), path);
      open(data.path);
    } catch (error) {
      setCreateError(getErrorMessage(error));
    }
  };

  const { folders, error } = result.path === path ? result : {};
  const row = 'flex min-h-12 w-full items-center gap-3 px-5 text-left transition-colors duration-150 hover:bg-muted focus-visible:-outline-offset-2';
  return (
    <>
      <p ref={pathRef} tabIndex={-1} className="px-5 pt-1 pb-3 wrap-anywhere text-muted-foreground outline-none" aria-live="polite">
        In: <span className="font-medium text-foreground">{path || 'All files'}</span>
      </p>
      <div className="h-72 min-h-32 shrink overflow-y-auto border-y border-border">
        {path && (
          <button type="button" className={row} onClick={() => open(parentOf(path))}>
            <ArrowUp className="size-5 text-muted-foreground" aria-hidden="true" />
            Up to {parentOf(path) || 'All files'}
          </button>
        )}
        {error && (
          <div className="flex flex-col items-start gap-3 p-5">
            <p role="alert" className="text-destructive">Could not open this folder. {getErrorMessage(error)}</p>
            <Button variant="secondary" onClick={() => setVersion(v => v + 1)}>Try again</Button>
          </div>
        )}
        {!folders && !error && <p role="status" className="p-5 text-muted-foreground">Loading…</p>}
        {folders?.length === 0 && <p className="p-5 text-muted-foreground">No folders in here</p>}
        <ul>
          {folders?.map(folder => (
            <li key={folder.path}>
              <button type="button" className={row} onClick={() => open(folder.path)}>
                <Folder className="size-5 shrink-0 text-primary" aria-hidden="true" />
                <span className="min-w-0 wrap-anywhere">{folder.name}</span>
              </button>
            </li>
          ))}
        </ul>
      </div>
      <div className="px-5 py-3">
        {newName === null ? (
          <Button variant="ghost" onClick={() => setNewName('')} className="-ml-4">
            <FolderPlus aria-hidden="true" />New folder
          </Button>
        ) : (
          <form onSubmit={create} className="flex items-end gap-2">
            <Field
              className="flex-1"
              label="New folder name"
              value={newName}
              onChange={(e) => setNewName(e.target.value)}
              error={createError}
              autoFocus
            />
            <Button type="submit" variant="secondary" disabled={!newName.trim()}>Create</Button>
          </form>
        )}
      </div>
      <DialogFooter>
        <Button variant="secondary" onClick={onCancel}>Back</Button>
        <Button onClick={() => onSelect(path)}>Select this folder</Button>
      </DialogFooter>
    </>
  );
}
