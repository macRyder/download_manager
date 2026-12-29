import { useState } from 'react';
import { Button } from '@/components/ui/button';
import { Dialog, DialogClose, DialogContent, DialogFooter } from '@/components/ui/dialog';
import { Field } from '@/components/ui/field';
import { getErrorMessage } from '@/services/api';

/** Select the name but not the extension, so typing keeps ".mkv" in place. */
function selectBaseName(input, isDirectory) {
  const dot = input.value.lastIndexOf('.');
  input.setSelectionRange(0, isDirectory || dot <= 0 ? input.value.length : dot);
}

function NameForm({ request, onDone }) {
  const { initialName = '', isDirectory, label, submitLabel, onSubmit } = request;
  const [name, setName] = useState(initialName);
  const [error, setError] = useState(null);
  const [isSaving, setIsSaving] = useState(false);

  const submit = async (e) => {
    e.preventDefault();
    const input = e.currentTarget.querySelector('input');
    const trimmed = name.trim();
    const problem = (!trimmed && 'Enter a name.') || (/[\\/]/.test(trimmed) && 'A name cannot contain / or \\.');
    if (problem) {
      setError(problem);
      input.focus();
      return;
    }
    if (trimmed === initialName) {
      onDone();
      return;
    }
    setIsSaving(true);
    try {
      await onSubmit(trimmed);
      onDone();
    } catch (err) {
      setError(getErrorMessage(err));
      setIsSaving(false);
      input.focus();
    }
  };

  return (
    <form onSubmit={submit} noValidate>
      <div className="px-5 pt-3 pb-5">
        <Field
          label={label}
          autoComplete="off"
          spellCheck={false}
          value={name}
          onChange={(e) => {
            setName(e.target.value);
            setError(null);
          }}
          onFocus={(e) => !error && selectBaseName(e.currentTarget, isDirectory)}
          error={error}
          data-autofocus
        />
      </div>
      <DialogFooter>
        <DialogClose asChild><Button variant="secondary">Cancel</Button></DialogClose>
        <Button type="submit" disabled={isSaving}>{submitLabel}</Button>
      </DialogFooter>
    </form>
  );
}

/**
 * Asks for the name of a file or folder. `request` is null when closed, or
 * { title, label, submitLabel, onSubmit, initialName?, isDirectory? }.
 */
export default function NameDialog({ request, onClose }) {
  return (
    <Dialog open={request !== null} onOpenChange={(open) => !open && onClose()}>
      {request && (
        <DialogContent title={request.title}>
          <NameForm request={request} onDone={onClose} />
        </DialogContent>
      )}
    </Dialog>
  );
}
