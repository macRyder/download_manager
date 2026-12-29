import { useRef, useState } from 'react';
import { ChevronRight, Folder } from 'lucide-react';
import FolderPicker from '@/components/FolderPicker';
import { Button } from '@/components/ui/button';
import { Dialog, DialogClose, DialogContent, DialogFooter } from '@/components/ui/dialog';
import { Field } from '@/components/ui/field';
import { getErrorMessage } from '@/services/api';

const MAX_CONNECTIONS = 16; // the server allows no more

function checkUrl(url) {
  if (!url) return 'Enter the link of the file to download.';
  try {
    if (['http:', 'https:'].includes(new URL(url).protocol)) return null;
  } catch { /* not a link at all */ }
  return 'Enter a full link starting with http:// or https://';
}

function AddDownloadForm({ folder, onFolderChange, onStart, onDone, isChoosing, setIsChoosing }) {
  const [url, setUrl] = useState('');
  const [name, setName] = useState('');
  const [connections, setConnections] = useState('4');
  const [error, setError] = useState(null);
  const [isStarting, setIsStarting] = useState(false);
  const urlWrapper = useRef(null);

  if (isChoosing) {
    return (
      <FolderPicker
        initialPath={folder}
        focusOnMount // replaces the button that opened it
        onCancel={() => setIsChoosing(false)}
        onSelect={(path) => {
          onFolderChange(path);
          setIsChoosing(false);
        }}
      />
    );
  }

  const fail = (message) => {
    setError(message);
    urlWrapper.current.querySelector('input').focus();
  };

  const submit = async (e) => {
    e.preventDefault();
    const link = url.trim();
    const problem = checkUrl(link);
    if (problem) {
      fail(problem);
      return;
    }
    setError(null);
    setIsStarting(true);
    try {
      await onStart(link, folder, parseInt(connections, 10) || undefined, name.trim());
      onDone();
    } catch (err) {
      setIsStarting(false);
      fail(getErrorMessage(err));
    }
  };

  return (
    <form onSubmit={submit} noValidate className="flex min-h-0 flex-col">
      <div className="flex min-h-0 flex-col gap-5 overflow-y-auto px-5 pt-3 pb-5">
        <div ref={urlWrapper}>
          <Field
            label="Link"
            type="url"
            inputMode="url"
            autoComplete="off"
            autoCapitalize="none"
            spellCheck={false}
            placeholder="https://example.com/file.zip"
            value={url}
            onChange={(e) => {
              setUrl(e.target.value);
              setError(null);
            }}
            error={error}
            data-autofocus
          />
        </div>

        <div>
          <span id="save-to" className="mb-1.5 block font-medium">Save to</span>
          <button
            type="button"
            aria-labelledby="save-to save-to-folder"
            onClick={() => setIsChoosing(true)}
            className="flex min-h-11 w-full items-center gap-3 rounded-md border border-input px-3 py-2 text-left transition-colors duration-150 hover:bg-muted"
          >
            <Folder className="size-5 shrink-0 text-primary" aria-hidden="true" />
            <span id="save-to-folder" className="min-w-0 flex-1 wrap-anywhere">{folder || 'All files'}</span>
            <span className="text-sm font-medium text-primary">Change</span>
          </button>
        </div>

        <details className="group">
          <summary className="-ml-1 flex min-h-11 w-fit cursor-pointer list-none items-center gap-1 rounded-md pr-2 font-medium [&::-webkit-details-marker]:hidden">
            <ChevronRight className="size-5 text-muted-foreground transition-transform duration-150 group-open:rotate-90" aria-hidden="true" />
            Advanced
          </summary>
          <div className="mt-2 flex flex-col gap-5">
            <Field
              label="Name in the list"
              help="Optional. The file itself keeps its own name."
              value={name}
              onChange={(e) => setName(e.target.value)}
            />
            <Field
              label="Connections"
              help={`1 to ${MAX_CONNECTIONS}. More can be faster if the server allows it.`}
              type="number"
              inputMode="numeric"
              min="1"
              max={MAX_CONNECTIONS}
              inputClassName="max-w-28"
              value={connections}
              onChange={(e) => setConnections(e.target.value)}
              onBlur={() => setConnections(c =>
                String(Math.min(Math.max(parseInt(c, 10) || 4, 1), MAX_CONNECTIONS)))}
            />
          </div>
        </details>
      </div>
      <DialogFooter>
        <DialogClose asChild><Button variant="secondary">Cancel</Button></DialogClose>
        <Button type="submit" disabled={isStarting}>{isStarting ? 'Starting…' : 'Start download'}</Button>
      </DialogFooter>
    </form>
  );
}

export default function AddDownloadDialog({ open, onOpenChange, ...formProps }) {
  const [isChoosing, setIsChoosing] = useState(false);
  const setOpen = (next) => {
    setIsChoosing(false);
    onOpenChange(next);
  };
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogContent title={isChoosing ? 'Choose a folder' : 'Add download'}>
        <AddDownloadForm
          {...formProps}
          isChoosing={isChoosing}
          setIsChoosing={setIsChoosing}
          onDone={() => setOpen(false)}
        />
      </DialogContent>
    </Dialog>
  );
}
