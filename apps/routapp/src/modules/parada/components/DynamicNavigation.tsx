import { useLayoutEffect, useRef, useState, type ReactNode } from 'react';

/**
 * DynamicNavigation — variante local (sin Framer Motion) inspirada en
 * Lightswind `dynamic-navigation`. Pill deslizante que se redimensiona a la
 * medida del ítem activo. Mantiene el estilo del frontend (CSS vars).
 */
export interface NavItem {
  id: string;
  label: string;
  icon?: ReactNode;
}

interface DynamicNavigationProps {
  items: NavItem[];
  activeId: string;
  onSelect: (id: string) => void;
  ariaLabel?: string;
}

export function DynamicNavigation({ items, activeId, onSelect, ariaLabel }: DynamicNavigationProps) {
  const contRef = useRef<HTMLDivElement>(null);
  const [pill, setPill] = useState({ left: 0, width: 0 });

  useLayoutEffect(() => {
    const cont = contRef.current;
    if (!cont) return;
    const activo = cont.querySelector<HTMLElement>(`[data-id="${activeId}"]`);
    if (!activo) return;
    setPill({ left: activo.offsetLeft, width: activo.offsetWidth });
  }, [activeId, items]);

  return (
    <nav className="dynamic-nav" aria-label={ariaLabel} ref={contRef}>
      <span
        className="dynamic-nav-pill"
        style={{ transform: `translateX(${pill.left}px)`, width: `${pill.width}px` }}
      />
      {items.map((it) => (
        <button
          key={it.id}
          type="button"
          data-id={it.id}
          aria-pressed={it.id === activeId}
          onClick={() => onSelect(it.id)}
          className={`dynamic-nav-item ${it.id === activeId ? 'is-active' : ''}`}
        >
          {it.icon ? <span className="dynamic-nav-icon">{it.icon}</span> : null}
          <span>{it.label}</span>
        </button>
      ))}
    </nav>
  );
}
