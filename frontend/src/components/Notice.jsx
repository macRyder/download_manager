import { CircleAlert, X } from 'lucide-react';
import { Button } from './ui/button';

/** An error message above a list, with an optional action. */
export default function Notice({ children, onDismiss, action }) {
  return (
    <div role="alert" className="flex items-center gap-3 rounded-md border border-destructive bg-destructive-soft py-1 pr-1 pl-4 text-destructive">
      <CircleAlert className="size-5 shrink-0" aria-hidden="true" />
      <p className="flex-1 py-2">{children}</p>
      {action}
      {onDismiss && (
        <Button variant="ghost" size="icon" onClick={onDismiss} aria-label="Dismiss" className="text-destructive">
          <X aria-hidden="true" />
        </Button>
      )}
    </div>
  );
}
