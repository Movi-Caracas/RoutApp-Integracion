export interface QuickReplyItem {
  /** Identificador estable: usado como clave del chip y para resolver la acción. */
  id: string;
  /** Etiqueta ya localizada para el chip. */
  label: string;
  /** Si es true, el chip vuelve a abrir el micrófono en lugar de enviar texto. */
  isListen?: boolean;
}

interface QuickRepliesProps {
  /** Visibleidad del bloque de chips. */
  visible: boolean;
  /** Chips contextuales a mostrar. */
  items: QuickReplyItem[];
  /** Acción al tocar un chip. */
  onPick: (id: string) => void;
  /** Clases extra (p. ej. `is-dock`) para posicionamiento especial. */
  className?: string;
}

/**
 * Chips de respuesta rápida del asistente Laura: permiten a quien no puede o no
 * quiere hablar interactuar con el tótem mediante toque. Se usa, entre otras
 * cosas, para elegir el medio de transporte ("a pie" / "en carro") o para
 * responder la pregunta de tutorial del primer ingreso ("sí" / "no").
 */
export function QuickReplies({ visible, items, onPick, className }: QuickRepliesProps) {
  if (!visible) return null;
  if (!items || items.length === 0) return null;
  return (
    <div className={`laura-quick-answers${className ? ` ${className}` : ''}`} role="group" aria-label="Respuestas rápidas">
      {items.map((item) => (
        <button
          key={item.id}
          type="button"
          className={item.isListen ? 'is-listen' : undefined}
          onClick={(e) => { e.stopPropagation(); onPick(item.id); }}
        >
          {item.isListen ? (<><span aria-hidden="true">🎤</span> {item.label}</>) : item.label}
        </button>
      ))}
    </div>
  );
}
