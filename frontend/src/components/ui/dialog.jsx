import { Dialog as Radix } from 'radix-ui';
import { X } from 'lucide-react';
import { useDialogFocus } from '@/hooks/useDialogFocus';
import { cn } from '@/lib/utils';
import { Button } from './button';

export const Dialog = Radix.Root;
export const DialogClose = Radix.Close;

/** A window over the page: centred on larger screens, at the bottom on phones. */
export function DialogContent({ title, description, className, children, ...props }) {
  const focus = useDialogFocus();
  return (
    <Radix.Portal>
      <Radix.Overlay className="fixed inset-0 z-40 flex animate-[fade-in_150ms_ease-out] items-end justify-center bg-(--overlay) sm:items-center sm:p-4">
        <Radix.Content
          {...focus}
          // Radix warns unless a missing description is explicit
          {...(description ? {} : { 'aria-describedby': undefined })}
          className={cn(
            'flex max-h-[90dvh] w-full animate-[rise-in_200ms_ease-out] flex-col rounded-t-xl border border-border bg-surface pb-[env(safe-area-inset-bottom)] outline-none sm:max-w-lg sm:rounded-xl',
            className
          )}
          {...props}
        >
          <div className="flex items-start gap-2 pt-3 pr-2 pl-5">
            <div className="flex-1 pt-2">
              <Radix.Title className="text-lg font-semibold">{title}</Radix.Title>
              {description && (
                <Radix.Description className="mt-1 text-muted-foreground">{description}</Radix.Description>
              )}
            </div>
            <Radix.Close asChild>
              <Button variant="ghost" size="icon" aria-label="Close"><X aria-hidden="true" /></Button>
            </Radix.Close>
          </div>
          {children}
        </Radix.Content>
      </Radix.Overlay>
    </Radix.Portal>
  );
}

export function DialogFooter({ className, ...props }) {
  return (
    <div
      className={cn('flex flex-col-reverse gap-2 border-t border-border p-4 sm:flex-row sm:justify-end', className)}
      {...props}
    />
  );
}
