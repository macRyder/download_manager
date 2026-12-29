import { AlertDialog } from 'radix-ui';
import { Button } from './ui/button';

/**
 * Ask before something that cannot be undone. `request` is null when closed, or
 * { title, description, confirmLabel, cancelLabel, onConfirm }.
 */
export default function ConfirmDialog({ request, onClose }) {
  return (
    <AlertDialog.Root open={request !== null} onOpenChange={(open) => !open && onClose()}>
      <AlertDialog.Portal>
        <AlertDialog.Overlay className="fixed inset-0 z-50 flex animate-[fade-in_150ms_ease-out] items-center justify-center bg-(--overlay) p-4">
          <AlertDialog.Content className="w-full max-w-md rounded-xl border border-border bg-surface p-5 outline-none">
            <AlertDialog.Title className="text-lg font-semibold wrap-anywhere">{request?.title}</AlertDialog.Title>
            <AlertDialog.Description className="mt-2 text-muted-foreground">
              {request?.description}
            </AlertDialog.Description>
            <div className="mt-5 flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
              <AlertDialog.Cancel asChild>
                <Button variant="secondary">{request?.cancelLabel}</Button>
              </AlertDialog.Cancel>
              <AlertDialog.Action asChild>
                <Button variant="destructive" onClick={() => request.onConfirm()}>{request?.confirmLabel}</Button>
              </AlertDialog.Action>
            </div>
          </AlertDialog.Content>
        </AlertDialog.Overlay>
      </AlertDialog.Portal>
    </AlertDialog.Root>
  );
}
