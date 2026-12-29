import { useRef } from 'react';

/**
 * Focus handling for Radix dialogs opened from code. Radix only gives the focus
 * back to its own trigger button, which these dialogs do not have. On opening,
 * the element marked data-autofocus gets the focus. (React's autoFocus would
 * act before the previous element could be noted.)
 */
export function useDialogFocus() {
  const previousRef = useRef(null);
  return {
    onOpenAutoFocus: (event) => {
      previousRef.current = document.activeElement;
      const target = event.currentTarget.querySelector('[data-autofocus]');
      if (!target) return;
      event.preventDefault();
      target.focus();
    },
    onCloseAutoFocus: (event) => {
      event.preventDefault();
      previousRef.current?.focus();
    },
  };
}
