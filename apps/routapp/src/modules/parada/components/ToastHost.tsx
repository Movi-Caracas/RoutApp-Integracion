import { useToast } from '../hooks/use-toast';

/**
 * Host global de notificaciones tipo toast. Se consume el store ya existente
 * (hooks/use-toast) y se renderiza un stack visual reutilizable en toda la app.
 * La gestión de estado vive en el hook; este componente sólo presenta.
 */
export function ToastHost() {
  const { toasts } = useToast();
  const items = (toasts ?? []).filter((t) => t?.open);
  if (items.length === 0) return null;
  return (
    <div
      className="fixed top-24 inset-x-0 z-[999] flex flex-col items-center gap-2 px-4 pointer-events-none"
      role="region"
      aria-live="polite"
      aria-label="Avisos"
    >
      {items.map((t) => (
        <div
          key={t.id}
          data-toast={t.id}
          className="pointer-events-auto w-full max-w-sm rounded-2xl border border-white/15 bg-slate-950/90 backdrop-blur-md px-4 py-3 text-center shadow-2xl"
        >
          {t.title ? <p className="text-white font-bold text-sm">{t.title}</p> : null}
          {t.description ? <p className="mt-0.5 text-slate-300 text-xs font-medium">{t.description}</p> : null}
        </div>
      ))}
    </div>
  );
}
