/**
 * Copy text. The modern clipboard API only exists on HTTPS and localhost, so
 * over plain HTTP this falls back to the older copy command.
 */
export async function copyText(text) {
  if (navigator.clipboard && window.isSecureContext) {
    await navigator.clipboard.writeText(text);
    return;
  }
  // Stay inside an open menu or dialog: those pull focus back from outside
  const active = document.activeElement;
  const parent = active?.closest('[role="menu"], [role="dialog"]') || document.body;
  const field = document.createElement('textarea');
  field.value = text;
  field.readOnly = true;
  field.setAttribute('aria-hidden', 'true');
  field.style.cssText = 'position:fixed;top:0;left:0;opacity:0;font-size:16px';
  parent.appendChild(field);
  field.select();
  const copied = document.execCommand('copy');
  field.remove();
  active?.focus?.({ preventScroll: true });
  if (!copied) throw new Error('The browser refused to copy');
}
