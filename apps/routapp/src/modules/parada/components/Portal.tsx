import type { ReactNode } from 'react';
import { createPortal } from 'react-dom';

/**
 * Portal al marco del tótem (`#totemApp`). Así los paneles flotantes se
 * posicionan contra el marco real y no contra el menú de herramientas.
 */
export function Portal({ children, className }: { children: ReactNode; className?: string }) {
  const target = typeof document !== 'undefined' ? document.getElementById('totemApp') : null;
  if (!target) return null;
  return createPortal(className ? <div className={className}>{children}</div> : children, target);
}
