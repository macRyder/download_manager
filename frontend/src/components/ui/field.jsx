import { useId } from 'react';
import { cn } from '@/lib/utils';

/** A labelled text field with optional help and error text under it. */
export function Field({ label, help, error, className, inputClassName, ...props }) {
  const id = useId();
  const note = error || help;
  return (
    <div className={className}>
      <label htmlFor={id} className="mb-1.5 block font-medium">{label}</label>
      <input
        id={id}
        aria-invalid={error ? true : undefined}
        aria-describedby={note ? `${id}-note` : undefined}
        className={cn(
          'min-h-11 w-full rounded-md border bg-surface px-3 text-base placeholder:text-muted-foreground',
          error ? 'border-destructive' : 'border-input',
          inputClassName
        )}
        {...props}
      />
      {note && (
        <p
          id={`${id}-note`}
          role={error ? 'alert' : undefined}
          className={cn('mt-1.5 text-sm', error ? 'text-destructive' : 'text-muted-foreground')}
        >
          {note}
        </p>
      )}
    </div>
  );
}
