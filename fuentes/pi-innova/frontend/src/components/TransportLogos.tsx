import { SVG_INNER } from '../data/svg';

type TransportType = 'metro' | 'metrobus' | 'bus';

interface TransportLogosProps {
  onShow: (tipo: TransportType) => void;
}

interface TransportButtonProps {
  onClick: () => void;
  title: string;
  label: string;
  shortLabel: string;
  viewBox: string;
  svgClass: string;
  inner: string;
}

function TransportButton({ onClick, title, label, shortLabel, viewBox, svgClass, inner }: TransportButtonProps) {
  return (
    <button
      type="button"
      onClick={onClick}
      title={title}
      aria-label={label}
      className="nx-transport-button"
    >
      <span className="nx-transport-art">
        <svg viewBox={viewBox} className={svgClass} aria-hidden="true" dangerouslySetInnerHTML={{ __html: inner }} />
      </span>
      <span className="nx-transport-label">{shortLabel}</span>
    </button>
  );
}

export function TransportLogos({ onShow }: TransportLogosProps) {
  return (
    <div className="nx-transport-grid" data-tut="transport">
      <TransportButton
        onClick={() => onShow('metro')}
        title="Metro de Caracas"
        label="Metro de Caracas"
        shortLabel="Metro"
        viewBox="0 0 260 155"
        svgClass="nx-transport-svg nx-transport-svg--metro"
        inner={SVG_INNER.metro}
      />
      <TransportButton
        onClick={() => onShow('metrobus')}
        title="Corporación MetroBus Venezuela C.A."
        label="Corporación MetroBus Venezuela C.A."
        shortLabel="MetroBus"
        viewBox="0 0 286 188"
        svgClass="nx-transport-svg nx-transport-svg--metrobus"
        inner={SVG_INNER.metrobus}
      />
      <TransportButton
        onClick={() => onShow('bus')}
        title="Transporte Superficial / Rutas Urbanas"
        label="Autobús Urbano"
        shortLabel="Bus"
        viewBox="0 0 140 145"
        svgClass="nx-transport-svg nx-transport-svg--bus"
        inner={SVG_INNER.bus}
      />
    </div>
  );
}
