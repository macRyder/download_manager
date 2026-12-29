import { createContext, useContext, useRef } from 'react';
import { DropdownMenu as Radix } from 'radix-ui';
import { cn } from '@/lib/utils';

export const Menu = Radix.Root;
export const MenuTrigger = Radix.Trigger;

const AfterCloseContext = createContext(null);

export function MenuContent({ className, children, ...props }) {
  const afterCloseRef = useRef(null);
  return (
    <Radix.Portal>
      <Radix.Content
        align="end"
        sideOffset={4}
        collisionPadding={8}
        onCloseAutoFocus={() => {
          // Radix is about to focus the menu button; run the action after that
          const action = afterCloseRef.current;
          afterCloseRef.current = null;
          if (action) queueMicrotask(action);
        }}
        className={cn(
          'z-50 min-w-48 animate-[fade-in_120ms_ease-out] rounded-lg border border-border bg-surface p-1 shadow-lg',
          className
        )}
        {...props}
      >
        <AfterCloseContext value={afterCloseRef}>{children}</AfterCloseContext>
      </Radix.Content>
    </Radix.Portal>
  );
}

/**
 * Set opensDialog when onSelect opens a dialog. It then runs once the menu has
 * closed; otherwise the menu would take the focus back from the dialog.
 */
export function MenuItem({ className, opensDialog = false, onSelect, ...props }) {
  const afterCloseRef = useContext(AfterCloseContext);
  return (
    <Radix.Item
      onSelect={opensDialog ? () => { afterCloseRef.current = onSelect; } : onSelect}
      className={cn(
        'flex min-h-11 cursor-pointer items-center gap-3 rounded-md px-3 outline-none select-none data-disabled:cursor-default data-disabled:opacity-50 data-highlighted:bg-muted [&_svg]:size-5 [&_svg]:shrink-0 [&_svg]:text-muted-foreground',
        className
      )}
      {...props}
    />
  );
}
