/**
 * Textura urbana estática sobre el Ávila. Sin animaciones ni filtros costosos:
 * el fondo aporta contexto y no compite con el contenido ni con Laura.
 */
export function AmbientBackground() {
  return (
    <div className="nx-ambient" aria-hidden="true">
      <svg className="nx-ambient-lines" viewBox="0 0 100 100" preserveAspectRatio="none">
        <path d="M -5 78 C 18 72, 24 34, 48 38 S 76 74, 105 56" />
        <path d="M -5 22 C 20 30, 34 8, 54 20 S 82 48, 105 18" />
        <path d="M -5 52 C 16 44, 30 68, 52 60 S 84 26, 105 40" />
        <circle cx="48" cy="38" r="0.45" />
        <circle cx="54" cy="20" r="0.35" />
      </svg>
    </div>
  );
}
