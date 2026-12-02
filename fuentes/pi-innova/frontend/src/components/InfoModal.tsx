import { useEffect, useState, type ReactNode } from 'react';
import type { Lang, ModalState, NearbyPlace } from '../data/types';
import { getI18n, pick } from '../data/i18n';
import { EVENTS_DATA } from '../data/events';
import { CURRENT_TOTEM, NETWORK_TOTEMS } from '../data/totems';
import { Icon } from './Icon';
import { stopImage } from '../lib/stopImages';
import { POSTER } from '../data/events';
import { fetchMetro, fetchMetrobus, fetchBus, type MetroData } from '../lib/api';

interface InfoModalProps {
  modal: ModalState;
  lang: Lang;
  onClose: () => void;
  onGoToDestination: (destId: string) => void;
  onGoToRoute?: (place: NearbyPlace) => void;
}

export function InfoModal({ modal, lang, onClose, onGoToDestination, onGoToRoute }: InfoModalProps) {
  const [transporteData, setTransporteData] = useState<MetroData | null>(null);
  useEffect(() => {
    if (modal?.type !== 'transport') { setTransporteData(null); return; }
    const loaders = { metro: fetchMetro, metrobus: fetchMetrobus, bus: fetchBus } as const;
    const load = loaders[modal.transport];
    if (load) load().then(setTransporteData).catch(() => setTransporteData(null));
  }, [modal]);

  if (!modal) {
    return null;
  }

  const t = getI18n(lang);
  let tag = '';
  let title = '';
  let body = '';
  let extra: ReactNode = null;
  let actionLabel: string | null = null;
  let actionDest: string | null = null;

  if (modal.type === 'event') {
    const ev = EVENTS_DATA.find((item) => item.id === modal.eventId);
    if (ev) {
      tag = pick(ev.date, lang);
      title = pick(ev.title, lang);
      body = `${pick(ev.subtitle, lang)} — ${pick(ev.venue, lang)}.`;
      actionLabel = t.modalGoBtn;
      actionDest = ev.destId;
      const poster = POSTER[ev.id as keyof typeof POSTER];
      const img = (ev as any).image ? `${import.meta.env.BASE_URL}${String((ev as any).image).replace(/^\//, '')}` : '';
      extra = (
        <div className="event-modal-figure" style={{ background: poster?.bg || 'var(--bg-card)' }}>
          {img ? <img className="event-modal-img" src={img} alt={title} loading="lazy" decoding="async" style={{ width: '100%', height: '100%', objectFit: 'cover' }} /> : null}
        </div>
      );
    }
  } else if (modal.type === 'transport') {
    const info = t.transportInfo[modal.transport];
    tag = info.tag;
    title = info.title;
    body = info.body;
    const imgMap: Record<string,string> = { metro: 'assets/transport/metro.webp', metrobus: 'assets/transport/metrobus.webp', bus: 'assets/transport/bus.webp' };
    const img = imgMap[modal.transport] ? `${import.meta.env.BASE_URL}${imgMap[modal.transport]}` : '';
    const lineColors: Record<string, string> = { '1': '#f97316', '2': '#0073FF', '3': '#3b9eff', '4': '#e11d48', '5': '#a855f7', '6': '#60a5fa', '7': '#eab308' };
    const fallbackColors = ['#0073FF','#3b9eff','#f59e0b','#e11d48','#a855f7','#60a5fa','#f97316','#64748b'];
    const colorLinea = (l: string, i: number) => lineColors[l] || fallbackColors[i % fallbackColors.length];
    const titulos: Record<string, { es: string; en: string }> = {
      metro: { es: 'Líneas del Metro de Caracas (datos locales verificados)', en: 'Caracas Metro lines (local verified data)' },
      metrobus: { es: 'Rutas de Metrobús (referencia local)', en: 'Metrobús routes (local reference)' },
      bus: { es: 'Rutas de bus / BRT (referencia local)', en: 'Bus / BRT routes (local reference)' },
    };
    const tituloLineas = titulos[modal.transport] || titulos.bus;
    extra = (
      <div className="space-y-3">
        {img ? (
          <div className="event-modal-figure" style={{ background: 'var(--bg-card)' }}>
            <img className="event-modal-img" src={img} alt={title} loading="lazy" decoding="async" style={{ width:'100%', height:'100%', objectFit:'cover' }} onError={(e)=>{ (e.currentTarget as HTMLImageElement).style.display='none'; }} />
          </div>
        ) : null}
        {transporteData?.lineas?.length ? (
          <div className="space-y-2 max-h-[38vh] overflow-auto pr-1">
            <div className="text-[11px] font-bold opacity-80">
              {lang === 'en' ? tituloLineas.en : tituloLineas.es}
            </div>
            {transporteData.lineas.map((l, i) => {
              const c = colorLinea(l.linea, i);
              return (
                <div key={`${modal.transport}-${l.linea}`} className="rounded-xl border p-2.5" style={{ borderColor: 'rgba(148,163,184,.25)', background: 'rgba(255,255,255,.03)' }}>
                  <div className="flex items-center gap-2 mb-1.5">
                    <span className="inline-flex items-center justify-center min-w-6 h-6 px-1 rounded-full text-[11px] font-black text-white" style={{ background: c }}>{l.linea}</span>
                    <span className="text-xs font-bold">{l.nombre}</span>
                    <span className="text-[10px] opacity-60 ml-auto">{l.estaciones.length} {lang === 'en' ? 'stops' : 'paradas'}</span>
                  </div>
                  <div className="flex flex-wrap gap-1">
                    {l.estaciones.map((e) => (
                      <span key={`${modal.transport}-${l.linea}-${e.nombre}`} className="px-1.5 py-0.5 rounded-md text-[10px] border" style={{ borderColor: `${c}55`, color: 'var(--nx-text)' }}>
                        {e.nombre}
                      </span>
                    ))}
                  </div>
                </div>
              );
            })}
          </div>
        ) : null}
      </div>
    );
  } else if (modal.type === 'place') {
    tag = lang === 'en' ? 'Verified place' : 'Lugar verificado';
    title = modal.place.name;
    body = modal.place.address
      ? `${modal.place.address}. ${lang === 'en' ? 'Marked on the map with a route from the totem.' : 'Marcado en el mapa con la ruta desde el tótem.'}`
      : (lang === 'en' ? 'Marked on the map with a route from the totem.' : 'Marcado en el mapa con la ruta desde el tótem.');
    const img = stopImage(modal.place);
    extra = (
      <>
        <div className="event-modal-figure" style={{ background: 'var(--bg-card)' }}>
          <img className="event-modal-img" src={img} alt={title} loading="lazy" decoding="async" style={{ width: '100%', height: '100%', objectFit: 'cover' }} onError={(e)=>{ (e.currentTarget as HTMLImageElement).style.display='none'; }} />
        </div>
        {onGoToRoute ? (
          <div className="flex flex-wrap gap-2 pt-1">
            <button
              type="button"
              data-tut="place-route"
              className="nx-btn-primary"
              onClick={() => { onClose(); onGoToRoute(modal.place); }}
            >
              {lang === 'en' ? 'See route on map' : 'Ver ruta en el mapa'}
            </button>
          </div>
        ) : null}
      </>
    );
  } else {
    const info = t.networkModal;
    tag = info.tag;
    title = info.title;
    body = info.body;
    extra = (
      <div className="flex flex-wrap gap-1.5 pt-1">
        <span className="nx-chip">
          <i className="inline-block w-1.5 h-1.5 rounded-full bg-current mr-1 align-middle" />
          {pick(CURRENT_TOTEM.name, lang)}
        </span>
        {NETWORK_TOTEMS.map((totem) => (
          <span className="nx-stop-card" key={totem.id}>
            <img src={stopImage({ id: totem.id, name: pick(totem.name, lang), image: (totem as any).image })} alt="" loading="lazy" onError={(e)=>{ (e.currentTarget as HTMLImageElement).style.display='none'; }} />
            <span className="nx-stop-body">
              <i className="inline-block w-1.5 h-1.5 rounded-full bg-current mr-1 align-middle" />
              {pick(totem.name, lang)}
            </span>
          </span>
        ))}
      </div>
    );
  }

  return (
    <div className="absolute inset-0 z-[150] flex items-center justify-center p-5 bg-black/70 backdrop-blur-md">
      <div
        className="nx-panel w-full max-w-md rounded-2xl p-6 space-y-4 anim-fade-in-scale"
        style={{ color: 'var(--nx-text)' }}
      >
        <div className="flex items-start justify-between gap-3">
          <div style={{ minWidth: 0 }}>
            <span className="nx-chip" style={{ minHeight: 30 }}>
              {tag}
            </span>
            <h3 className="nx-title text-2xl mt-3">{title}</h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="modal-close nx-modal-close w-9 h-9 rounded-full flex items-center justify-center font-bold text-sm border cursor-pointer"
          >
            <Icon name="close" className="w-3.5 h-3.5" />
          </button>
        </div>
        <p className="text-xs leading-relaxed opacity-90">{body}</p>
        {extra ? <div className="pt-1">{extra}</div> : null}
        <div className="pt-2 flex justify-end gap-2">
          {actionLabel && actionDest ? (
            <button
              type="button"
              onClick={() => {
                onClose();
                onGoToDestination(actionDest);
              }}
              className="nx-btn-primary"
            >
              {actionLabel}
            </button>
          ) : null}
          <button
            type="button"
            onClick={onClose}
            className="nx-btn-ghost"
          >
            {t.modalCloseBtn}
          </button>
        </div>
      </div>
    </div>
  );
}
