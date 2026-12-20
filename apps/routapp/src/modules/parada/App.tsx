import { useCallback, useEffect, useRef, useState } from 'react';
import type { UserPublic } from '@routapp/shared/types';
import './styles/globals.css';
import './styles/rework.css';
import type { Lang, ModalState, NearbyPlace } from './data/types';
import { closestDestination, getDestination } from './data/destinations';
import { EVENTS_DATA } from './data/events';
import { pick } from './data/i18n';
import type { EventMarker } from './components/MapCaracas';
import { useCaracasClock } from './hooks/useCaracasClock';
import { useTheme } from './hooks/useTheme';
import { AnimatePresence, motion } from 'motion/react';
import { useShouldReduceMotion } from '@animate-ui/react/utils/motion';
import { Header } from './components/Header';
import { HomeView } from './components/HomeView';
import { DestinationView } from './components/DestinationView';
import { InfoModal } from './components/InfoModal';
import { AdOverlay } from './components/AdOverlay';
import { AppToolbar } from './components/AppToolbar';
import { LauraChat } from './components/LauraChat';
import { Portal } from './components/Portal';
import { useAccessibility } from './hooks/useAccessibility';
import { useIdle } from './hooks/useIdle';
import { fetchAds, fetchNearestAdSite, resolveAdAnchor } from './lib/ads';
import type { NearestAdSiteResult } from './lib/ads';
import type { Advertisement } from './data/ads';
import { LockScreen } from './components/LockScreen';
import { DebugPanel } from './components/DebugPanel';
import { track } from './lib/analytics';
import { initApiDebug } from './lib/apiDebug';
import { ToastHost } from './components/ToastHost';
import { useToast } from './hooks/use-toast';
import { AmbientBackground } from './components/AmbientBackground';
import { CommandPalette } from './components/CommandPalette';

type TransportType = 'metro' | 'metrobus' | 'bus';

export interface ParadaAppProps {
  unifiedUser?: UserPublic | null;
  onUnifiedLogout?: () => Promise<void> | void;
}

export default function App({ unifiedUser = null, onUnifiedLogout }: ParadaAppProps = {}) {
  const LANGS_VALIDOS: Lang[] = ['es', 'en', 'zh', 'ru', 'fa', 'tr', 'pt'];
  const [lang, setLang] = useState<Lang>(() => {
    try {
      const guardado = localStorage.getItem('totem.lang') as Lang | null;
      const migrado = localStorage.getItem('totem.lang.default.es.v1');
      // Migración única: sesiones antiguas en inglés vuelven a español por defecto.
      if (!migrado) {
        localStorage.setItem('totem.lang', 'es');
        localStorage.setItem('totem.lang.default.es.v1', '1');
        return 'es';
      }
      if (guardado && (LANGS_VALIDOS as string[]).includes(guardado)) return guardado;
    } catch { /* sin almacenamiento */ }
    // Idioma inicial del tótem: español por defecto.
    return 'es';
  });
  const [selectedDestId, setSelectedDestId] = useState<string | null>(null);
  const [routeMode, setRouteMode] = useState<'bus' | 'walk' | 'drive'>('bus');
  const [routeDesdeId, setRouteDesdeId] = useState<string | undefined>(undefined);
  const [placeMarcado, setPlaceMarcado] = useState<NearbyPlace | null>(null);
  const [placesMarcados, setPlacesMarcados] = useState<NearbyPlace[]>([]);
  const [soloLugares, setSoloLugares] = useState(false);
  const [eventosMarcados, setEventosMarcados] = useState<EventMarker[]>([]);
  const [modal, setModal] = useState<ModalState>(null);
  const [ads, setAds] = useState<Advertisement[]>([]);
  const [publicidadCercana, setPublicidadCercana] = useState<NearestAdSiteResult | null>(null);
  const publicidadSeq = useRef(0);
  const { a11y, set: setA11y, applyProfile, reset: resetA11y } = useAccessibility();
  const [adClosing, setAdClosing] = useState(false);
  const [manualAds, setManualAds] = useState(false);
  const adCloseTimer = useRef<number | null>(null);
  // En reposo/lock el anuncio solo se retira por rostro cercano: este flag
  // evita cierre manual y permite dar la bienvenida de Laura al terminar la transición.
  const adFaceDismissedRef = useRef(false);
  const placeModalTimer = useRef<number | null>(null);
  const mainRef = useRef<HTMLDivElement>(null);
  const [locked, setLocked] = useState(() => !unifiedUser);
  const lockedRef = useRef(true);
  lockedRef.current = locked;
  const [logoutConfirm, setLogoutConfirm] = useState(false);
  const [checking, setChecking] = useState(() => !unifiedUser);
  const [userName, setUserName] = useState(() =>
    unifiedUser ? `${unifiedUser.nombres} ${unifiedUser.apellidos}`.trim() || unifiedUser.correo : ''
  );
  const [lauraActive, setLauraActive] = useState(false);
  // Si Laura es llamada durante un anuncio, se queda por encima de él hasta
  // que termine. Si no se le llama, permanece oculta mientras corre el anuncio.
  const [lauraSobreAnuncio, setLauraSobreAnuncio] = useState(false);
  const adOpen = manualAds || adClosing;
  // Frecuencia de anuncios en reposo: 1:30 min (el doble con tiempo extendido).
  // Se suspende el temporizador mientras hay un anuncio visible: así no se
  // acumula un "idle" pendiente que vuelva a abrirlo al cerrarlo.
  // En lock/reposo también se muestran anuncios; allí solo se retiran por rostro/cercanía.
  const { idle, reset: resetIdle } = useIdle(90000 * (a11y.tiempoExtendido ? 2 : 1), !modal && !adOpen && !lauraActive);
  const { idle: sessionIdle } = useIdle(8 * 60 * 1000, !locked);
  const destStart = useRef(0);
  const sessionStartedAt = useRef<number>(0);
  const sessionWarnedRef = useRef(false);

  // Persistir el idioma: antes se leía de localStorage pero nunca se guardaba,
  // así que un cambio por voz se perdía al recargar.
  const cambiarLang = useCallback((siguiente: Lang) => {
    setLang(siguiente);
    try { localStorage.setItem('totem.lang', siguiente); } catch { /* sin almacenamiento */ }
    document.documentElement.lang = siguiente;
    track('idioma', { etiqueta: siguiente, seccion: 'ui' });
  }, []);

  // El modal de lugar se cierra solo para que se vea la ruta trazada, sin
  // perder el marcador ni el origen.
  useEffect(() => {
    if (placeModalTimer.current !== null) {
      window.clearTimeout(placeModalTimer.current);
      placeModalTimer.current = null;
    }
    // Sólo se cierra solo el modal abierto por voz: si el usuario tocó el
    // marcador para ver la foto, debe poder leerla sin prisa.
    if (modal?.type === 'place' && modal.autoClose !== false) {
      placeModalTimer.current = window.setTimeout(() => setModal(null), 5500);
    }
    return () => {
      if (placeModalTimer.current !== null) {
        window.clearTimeout(placeModalTimer.current);
        placeModalTimer.current = null;
      }
    };
  }, [modal]);

  const verRutaDesdeModal = useCallback((place: NearbyPlace) => {
    setModal(null);
    setPlaceMarcado(place);
  }, []);

  // Al tocar un punto del mapa se abre su ficha (misma imagen y enlaces que
  // cuando Laura la abrió por voz) y se deja de cerrarla automáticamente.
  const verFichaLugar = useCallback((place: NearbyPlace) => {
    setPlaceMarcado(place);
    setModal({ type: 'place', place, autoClose: false });
  }, []);

  const verFichaEvento = useCallback((eventId: string) => {
    setModal({ type: 'event', eventId });
  }, []);

  const clock = useCaracasClock();
  const theme = useTheme(clock.esDeDia);
  const destination = getDestination(selectedDestId);

  useEffect(() => {
    mainRef.current?.scrollTo({ top: 0 });
    mainRef.current?.focus({ preventScroll: true });
  }, [selectedDestId]);

  // La bienvenida distingue una cuenta recién creada de una existente. El
  // alta por voz/manual deja la marca; la fecha de creación es el respaldo.
  const consumirUsuarioNuevo = useCallback(() => {
    try {
      const nuevo = localStorage.getItem('totem.welcome.new') === '1';
      localStorage.removeItem('totem.welcome.new');
      return nuevo;
    } catch { return false; }
  }, []);

  const esNuevoPorFecha = (me: any) => {
    try {
      if (localStorage.getItem('totem.tutorial.offered') === '1') return false;
      const creado = me?.user?.created_at || me?.created_at;
      if (!creado) return false;
      const edad = Date.now() - new Date(creado).getTime();
      return Number.isFinite(edad) && edad >= 0 && edad < 3 * 60 * 1000;
    } catch { return false; }
  };

  const avisarLaura = useCallback((name: string, isNew: boolean, delay = 800) => {
    window.setTimeout(() => {
      document.dispatchEvent(new CustomEvent('totem:laura:welcome', {
        detail: { name, isNew, tutorial: isNew }
      }));
    }, delay);
  }, []);

  const pedirSaludoAcceso = useCallback(() => {
    if (unifiedUser) return; // ya autenticado: Laura no pide login/registro/invitado
    window.setTimeout(() => document.dispatchEvent(new CustomEvent('totem:laura:prompt-login')), 700);
  }, [unifiedUser]);

  // Presencia detectada en reposo/lock (rostro o sensor ultrasónico): retira anuncio si está abierto y reinicia inactividad para que no vuelva a aparecer mientras haya alguien cerca.
  const onLockFacePresence = useCallback(() => {
    if (!locked) return;
    resetIdle();
    if (!adOpen || adClosing) return;
    adFaceDismissedRef.current = true;
    setAdClosing(true);
    track('face_presence_dismiss', { seccion: 'lock_ad' });
  }, [locked, adOpen, adClosing, resetIdle]);

  // sesión: si viene autenticado desde AuthContext, entra directo a Parada
  useEffect(() => {
    if (unifiedUser) {
      const fullName = `${unifiedUser.nombres} ${unifiedUser.apellidos}`.trim() || unifiedUser.correo;
      setUserName(fullName);
      setLocked(false);
      setChecking(false);
      track('sesion', { surface: 'parada' });
      avisarLaura(fullName, false, 900);
      return;
    }
    const tok = typeof localStorage !== 'undefined' ? localStorage.getItem('totem.token') : null;
    if (!tok) { setChecking(false); return; }
    const nuevo = consumirUsuarioNuevo();
    fetch('/api/auth/me', { headers: { Authorization: `Bearer ${tok}` } })
      .then(async (r) => {
        if (!r.ok) {
          localStorage.removeItem('totem.token');
          setLocked(true);
          pedirSaludoAcceso();
          toast.info({ title: 'Sesión', description: 'La sesión expiró. Vuelve a entrar para continuar.' });
          return;
        }
        const me = await r.json().catch(() => null);
        const name = String(me?.user?.name || me?.name || '').trim();
        setUserName(name);
        setLocked(false); track('sesion');
        avisarLaura(name, nuevo || esNuevoPorFecha(me), 900);
      })
      .catch(() => { setLocked(true); pedirSaludoAcceso(); toast.warning({ title: 'Conexión', description: 'No se pudo verificar la sesión. Revisa el servicio.' }); })
      .finally(() => setChecking(false));
  }, [unifiedUser, avisarLaura, consumirUsuarioNuevo, pedirSaludoAcceso]);

  // salir desde la sección de seguridad (con confirmación)
  const ejecutarLogout = useCallback(async () => {
    const tok = localStorage.getItem('totem.token');
    try { await fetch('/api/auth/logout', { method: 'POST', credentials: 'include', headers: { 'Content-Type': 'application/json', ...(tok ? { Authorization: `Bearer ${tok}` } : {}) }, body: '{}' }); } catch { /* noop */ }
    localStorage.removeItem('totem.token');
    setUserName('');
    setLocked(true);
    setSelectedDestId(null);
    setPlaceMarcado(null);
    setPlacesMarcados([]); setSoloLugares(false);
    setEventosMarcados([]);
    setModal(null);
    setManualAds(false);
    setLogoutConfirm(false);
    await onUnifiedLogout?.();
  }, [onUnifiedLogout]);

  useEffect(() => {
    const pedir = () => setLogoutConfirm(true);
    document.addEventListener('totem:logout-request', pedir);
    document.addEventListener('totem:logout', pedir);
    return () => {
      document.removeEventListener('totem:logout-request', pedir);
      document.removeEventListener('totem:logout', pedir);
    };
  }, []);

  // debug: registrar peticiones/respuestas a la API cuando se pide (?debug=1) o en dev
  const debugEnabled = typeof window !== 'undefined' && new URLSearchParams(window.location.search).get('debug') === '1';
  useEffect(() => { initApiDebug(debugEnabled); }, [debugEnabled]);

  // cierre automático de sesión por inactividad
  useEffect(() => {
    if (!sessionIdle || locked) return;
    localStorage.removeItem('totem.token');
    setUserName('');
    setLocked(true);
    setSelectedDestId(null);
    setPlaceMarcado(null);
    setModal(null);
  }, [sessionIdle, locked]);

  useEffect(() => {
    const onLauraActive = (e: Event) => {
      const active = !!(e as CustomEvent).detail?.active;
      setLauraActive(active);
      if (active) resetIdle();
    };
    const onLauraSummoned = () => {
      // Sólo una llamada explícita (wake word o micrófono) lleva a Laura por
      // encima del anuncio; que ella esté hablando no cuenta como llamada.
      setLauraSobreAnuncio(true);
    };
    document.addEventListener('totem:laura:active', onLauraActive as EventListener);
    document.addEventListener('totem:laura:summoned', onLauraSummoned as EventListener);
    return () => {
      document.removeEventListener('totem:laura:active', onLauraActive as EventListener);
      document.removeEventListener('totem:laura:summoned', onLauraSummoned as EventListener);
    };
  }, [resetIdle]);

  useEffect(() => {
    // Cada anuncio empieza con Laura oculta: si el usuario la llamó antes (por
    // ejemplo para pedir el anuncio), ese permiso no debe heredarse y dejar su
    // widget abajo a la derecha tapando el botón «Cerrar».
    setLauraSobreAnuncio(false);
  }, [adOpen]);

  useEffect(() => {
    if (manualAds) adFaceDismissedRef.current = false;
  }, [manualAds]);

  // comandos de voz del asistente
  useEffect(() => {
    const onVoice = (e: Event) => {
      const d = (e as CustomEvent).detail as {
        type?: string; payload?: string; mode?: string; desde?: string;
        lat?: number; lng?: number; name?: string; kind?: string; address?: string; selector?: string;
        image?: string; maps_url?: string; link?: string; lugares?: NearbyPlace[]; noModal?: boolean; soloEstos?: boolean;
        target?: string; id?: string; click?: boolean;
        eventId?: string; eventDestId?: string; destId?: string;
      } | undefined;
      if (!d?.type) return;
      // Acciones del catálogo de voz: se resalta el elemento real de la UI y,
      // si la acción lo permite, se pulsa. Nunca se crea un control inexistente.
      const resaltarObjetivo = (target: string, click?: boolean) => {
        const el = document.querySelector<Element>(`[data-voice-action="${target}"]`);
        if (!el || !el.getClientRects?.().length) return false;
        el.scrollIntoView({ behavior: 'smooth', block: 'center' });
        el.classList.add('voice-focus');
        window.setTimeout(() => el.classList.remove('voice-focus'), 1800);
        if (click) window.setTimeout(() => el.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, view: window })), 280);
        resetIdle();
        return true;
      };
      if (d.type === 'ui-action' && d.target) {
        const target = d.target;
        if (resaltarObjetivo(target, d.click)) return;
        // El mapa vive dentro de una zona; si estamos en inicio, abrimos una
        // zona verificada (Chacao) y entonces sí mostramos el mapa real.
        if (target === 'mapa' || /^map-/.test(target)) {
          setModal(null);
          setSelectedDestId((prev) => prev || 'chacao');
          window.setTimeout(() => resaltarObjetivo(target, d.click), 450);
        }
        return;
      }
      if (d.type === 'home') {
        setSelectedDestId(null); setRouteDesdeId(undefined); setModal(null);
        if (!lockedRef.current) setManualAds(false); setPlaceMarcado(null); setPlacesMarcados([]); setEventosMarcados([]); resetIdle();
        window.setTimeout(() => mainRef.current?.scrollTo({ top: 0, behavior: 'smooth' }), 60);
        return;
      }
      if (d.type === 'show-map') {
        setModal(null);
        if (!lockedRef.current) setManualAds(false);
        setSelectedDestId((prev) => prev ?? 'chacao');
        resetIdle();
        window.setTimeout(() => {
          const el = document.querySelector('[data-tut="map"]') || document.querySelector('#mainContentArea');
          el?.scrollIntoView({ behavior: 'smooth', block: 'center' });
        }, 180);
        return;
      }
      if (d.type === 'events') {
        // Los eventos no traen lat/lng propios: se marcan en la zona real de
        // su destino (datos locales verificados), nunca en una posición libre.
        const puntos: EventMarker[] = [];
        for (const ev of EVENTS_DATA) {
          const zona = getDestination(ev.destId);
          const lat = Number((ev as any).lat ?? zona?.lat);
          const lng = Number((ev as any).lng ?? zona?.lng);
          if (!Number.isFinite(lat) || !Number.isFinite(lng)) continue;
          puntos.push({ id: ev.id, name: pick(ev.title, lang) || String((ev as any).title?.es || ev.id), lat, lng });
        }
        setEventosMarcados(puntos);
        setPlacesMarcados([]); setSoloLugares(false);
        setPlaceMarcado(null);
        setModal(null);
        // Mantener una zona abierta deja el mapa montado con los marcadores;
        // si estuviéramos en inicio, no hay mapa donde pintar los eventos.
        setSelectedDestId((prev) => prev ?? 'chacao');
        window.setTimeout(() => {
          const el = document.querySelector('[data-tut="events"]');
          el?.scrollIntoView({ behavior: 'smooth', block: 'center' });
        }, 150);
        return;
      }
      if (d.type === 'ads') { setModal(null); setManualAds(true); resetIdle(); return; }
      if (d.type === 'network') { setModal({ type: 'network' }); return; }
      if (d.type === 'event-route') {
        const evId = String(d.payload || d.eventId || '');
        const ev = EVENTS_DATA.find((e) => e.id === evId);
        const destId = String(d.eventDestId || d.destId || ev?.destId || 'chacao');
        const puntos: EventMarker[] = [];
        for (const e of EVENTS_DATA) {
          const zona = getDestination(e.destId);
          const lat = Number((e as any).lat ?? zona?.lat);
          const lng = Number((e as any).lng ?? zona?.lng);
          if (!Number.isFinite(lat) || !Number.isFinite(lng)) continue;
          puntos.push({ id: e.id, name: pick(e.title, lang) || String((e as any).title?.es || e.id), lat, lng });
        }
        setEventosMarcados(puntos);
        setPlacesMarcados([]); setSoloLugares(false);
        setPlaceMarcado(null);
        setModal(null);
        if (!lockedRef.current) setManualAds(false);
        setSelectedDestId(destId);
        setRouteMode(d.mode === 'walk' || d.mode === 'bus' || d.mode === 'drive' ? d.mode : 'bus');
        setRouteDesdeId(typeof d.desde === 'string' ? d.desde : undefined);
        resetIdle();
        window.setTimeout(() => {
          const target = document.querySelector(`[data-tut="map"]`) || document.querySelector(`[data-map-event="${evId}"]`) || document.querySelector('[data-tut="events"]');
          target?.scrollIntoView({ behavior: 'smooth', block: 'center' });
        }, 260);
        return;
      }
      if (d.type === 'event' && d.payload) { setModal({ type: 'event', eventId: d.payload }); return; }
      if (d.type === 'close-modal') {
        setModal(null);
        // En reposo/lock los anuncios solo se retiran por rostro cercano.
        if (!lockedRef.current) setManualAds(false);
        return;
      }
      if (d.type === 'theme') {
        const quiereNoche = d.payload === 'night' || d.payload === 'dark' || d.payload === 'oscuro';
        if (quiereNoche !== !theme.isDayTime) theme.toggleManual();
        return;
      }
      if (d.type === 'lang' && d.payload) { cambiarLang(d.payload as Lang); return; }
      if (d.type === 'security') {
        if (d.payload === 'logout') document.dispatchEvent(new CustomEvent('totem:logout'));
        else document.dispatchEvent(new CustomEvent('totem:security'));
        return;
      }
      if (d.type === 'menu') { document.dispatchEvent(new CustomEvent('totem:menu')); return; }
      if (d.type === 'a11y' && d.payload) {
        const patch: Record<string, boolean | number> = {};
        switch (d.payload) {
          case 'altoContraste': patch.altoContraste = true; break;
          case 'textoGrande': patch.escalaTexto = 1.5; patch.fuenteLegible = true; break;
          case 'textoNormal': patch.escalaTexto = 1; patch.fuenteLegible = false; break;
          case 'menosMovimiento': patch.menosMovimiento = true; break;
          case 'menosBrillo': patch.menosBrillo = true; break;
          case 'subtitulos': patch.lenguaSenas = true; patch.alertasVisuales = true; break;
          case 'alertasVisuales': patch.alertasVisuales = true; break;
          case 'narracion': patch.narracion = true; break;
          case 'navegacionPorVoz': patch.navegacionPorVoz = true; break;
          case 'modoSimplificado': patch.modoSimplificado = true; break;
          case 'sonido': patch.sonido = true; break;
          case 'silencio': patch.sonido = false; break;
        }
        if (Object.keys(patch).length) setA11y(patch);
        return;
      }
      if (d.type === 'tutorial') { window.setTimeout(() => document.dispatchEvent(new CustomEvent('totem:tutorial:start', { detail: d.payload ? { topic: d.payload } : undefined })), 250); return; }
      if (d.type === 'debug') { document.dispatchEvent(new CustomEvent('totem:debug:toggle')); return; }
      if (d.type === 'click' && d.payload) {
        window.setTimeout(() => {
          // Los paneles del dock solo son visibles cuando el dock está abierto.
          if (/data-tut="a11y"/.test(d.payload!) && !document.querySelector('#app-toolbar-menu')) {
            document.dispatchEvent(new CustomEvent('totem:a11y'));
          }
          const intentarClick = (sel: string) => {
            const el = document.querySelector<HTMLElement>(sel);
            if (!el) return false;
            el.scrollIntoView({ behavior: 'smooth', block: 'center' });
            el.click();
            return true;
          };
          if (intentarClick(d.payload!)) return;
          // Controles de zoom del mapa: si el mapa no está montado, abrir una
          // vista con mapa y reintentar cuando renderice.
          if (/aria-label="(Acercar|Alejar|Restablecer)"/.test(d.payload!)) {
            setSelectedDestId((prev) => prev || 'chacao');
            window.setTimeout(() => intentarClick(d.payload!), 600);
          }
        }, 300);
        return;
      }
      if (d.type === 'transport' && d.payload) { setModal({ type: 'transport', transport: d.payload as TransportType }); return; }
      if (d.type === 'place' && typeof d.lat === 'number' && typeof d.lng === 'number') {
        const lugar: NearbyPlace = {
          id: d.payload || 'lugar',
          name: d.name || d.payload || 'Lugar cercano',
          kind: d.kind || 'place',
          lat: d.lat, lng: d.lng, address: d.address,
          image: d.image, maps_url: d.maps_url, link: d.link
        };
        const todosBase: NearbyPlace[] = Array.isArray(d.lugares) && d.lugares.length
          ? d.lugares.map((p) => ({
              id: p.id || lugar.id, name: p.name, kind: p.kind || lugar.kind,
              lat: p.lat, lng: p.lng, address: p.address, image: p.image,
              maps_url: p.maps_url, link: p.link
            }))
          : [lugar];
        const vistos = new Set<string>();
        const todos: NearbyPlace[] = [];
        for (const p of todosBase) {
          const clave = p.id || `${(p.name || '').toLowerCase()}|${Number(p.lat).toFixed(4)}|${Number(p.lng).toFixed(4)}`;
          if (vistos.has(clave)) continue;
          vistos.add(clave);
          todos.push(p);
        }
        setPlacesMarcados(todos);
        setSoloLugares(!!d.soloEstos);
        setEventosMarcados([]);
        setPlaceMarcado(todos[0]);
        if (d.mode === 'walk') setRouteMode('walk');
        else if (d.mode === 'drive' || d.mode === 'car') setRouteMode('drive');
        const destinoCercano = closestDestination(d.lat, d.lng);
        if (destinoCercano) setSelectedDestId(destinoCercano.id);
        setRouteDesdeId(d.desde);
        // Si el directorio trae imagen real del mapa (centros comerciales,
        // tiendas...), se abre la referencia; siempre queda marcado en el mapa.
        setModal(lugar.image && !d.noModal ? { type: 'place', place: lugar, autoClose: true } : null);
        resetIdle();
        return;
      }
      if (d.type === 'destination' && d.payload) {
        setPlaceMarcado(null); setPlacesMarcados([]); setSoloLugares(false); setEventosMarcados([]);
        if (d.mode === 'walk') setRouteMode('walk');
        else if (d.mode === 'drive' || d.mode === 'car') setRouteMode('drive');
        else setRouteMode('bus');
        setRouteDesdeId(d.desde);
        setSelectedDestId(d.payload);
        setModal(null);
        return;
      }
    };
    document.addEventListener('totem:voice', onVoice);
    return () => document.removeEventListener('totem:voice', onVoice);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [resetIdle, theme.isDayTime, theme.toggleManual, cambiarLang, setA11y]);

  // analítica de lugares visitados
  useEffect(() => {
    if (!destination) return;
    destStart.current = Date.now();
    track('destino', { destino: destination.id });
    return () => {
      const ms = Date.now() - destStart.current;
      if (ms > 400) track('destino_tiempo', { destino: destination.id, ms });
    };
  }, [destination?.id]);

  useEffect(() => {
    let activo = true;
    fetchAds().then((data) => { if (activo) setAds(data); });
    return () => { activo = false; };
  }, []);

  useEffect(() => () => { if (adCloseTimer.current) window.clearTimeout(adCloseTimer.current); }, []);

  useEffect(() => {
    // Si el cierre fue por rostro en reposo, no lo cancelamos por actividad.
    if (adClosing && !idle && !lauraActive && !adFaceDismissedRef.current) {
      if (adCloseTimer.current) window.clearTimeout(adCloseTimer.current);
      setAdClosing(false);
    }
  }, [adClosing, idle, lauraActive]);

  // Anuncios automáticos por inactividad (reposo). En lock se muestran igual;
  // la diferencia es que en lock solo se retiran por detección de rostro cercana.
  useEffect(() => {
    if (!idle || modal || adOpen || ads.length === 0 || lauraActive) return;
    setManualAds(true);
  }, [idle, modal, adOpen, ads.length, lauraActive]);

  useEffect(() => {
    const rtl = lang === 'fa';
    document.documentElement.dir = rtl ? 'rtl' : 'ltr';
    document.documentElement.lang = lang;
  }, [lang]);

  const abrirDestino = (destId: string) => {
    publicidadSeq.current += 1;
    setPublicidadCercana(null);
    setRouteDesdeId(undefined); // desde donde estoy, al abrir manualmente
    setPlaceMarcado(null);
    setPlacesMarcados([]);
    setSoloLugares(false);
    setEventosMarcados([]);
    setSelectedDestId(destId);
  };

  const volverInicio = () => {
    publicidadSeq.current += 1;
    setPublicidadCercana(null);
    setSelectedDestId(null);
    setRouteDesdeId(undefined);
    setPlaceMarcado(null);
  };

  const abrirTransporte = (tipo: TransportType) => {
    setModal({ type: 'transport', transport: tipo });
    track('transporte', { categoria: tipo });
  };

  const desbloquear = () => {
    setLocked(false);
    track('sesion');
    const tok = typeof localStorage !== 'undefined' ? localStorage.getItem('totem.token') : null;
    if (!tok) return;
    const nuevo = consumirUsuarioNuevo();
    fetch('/api/auth/me', { headers: { Authorization: `Bearer ${tok}` } })
      .then((r) => r.ok ? r.json() : null)
      .then((me) => {
        const name = String(me?.user?.name || me?.name || '').trim();
        setUserName(name);
        avisarLaura(name, nuevo || esNuevoPorFecha(me), 750);
      })
      .catch(() => avisarLaura('', nuevo, 750));
  };

  const fondo = (
    <>
      <div className="avila-backdrop" aria-hidden="true">
        <img src="/parada/assets/avila.webp" alt="" />
      </div>
      <AmbientBackground />
    </>
  );

  const { toast } = useToast();

  const mostrarPublicidadEnMapa = useCallback(async (adId: string) => {
    const seq = ++publicidadSeq.current;
    setModal(null);
    setPlaceMarcado(null);
    setPlacesMarcados([]);
    setSoloLugares(false);
    setEventosMarcados([]);
    setRouteDesdeId(undefined);
    setPublicidadCercana(null);
    setSelectedDestId((prev) => prev ?? 'chacao');
    try {
      const anchor = await resolveAdAnchor();
      const result = await fetchNearestAdSite(adId, anchor.lat, anchor.lng);
      if (seq !== publicidadSeq.current) return;
      setPublicidadCercana({ ...result, anchor: { ...result.anchor, ...anchor } });
      setRouteMode(result.selected.mode === 'walk' ? 'walk' : 'drive');
      resetIdle();
      window.setTimeout(() => {
        document.querySelector('[data-tut="map"]')?.scrollIntoView({ behavior: 'smooth', block: 'center' });
      }, 260);
    } catch (error) {
      if (seq !== publicidadSeq.current) return;
      setPublicidadCercana(null);
      toast({
        title: 'No se pudo mostrar la sede',
        description: error instanceof Error ? error.message : 'Revise la fuente de publicidad y la red vial.',
        variant: 'destructive',
      });
    }
  }, [resetIdle, toast]);

  // Límite máximo de interacción por sesión: evita que una persona acapare
  // el tótem y permite medir consumo/rotación. Se extiende con a11y.tiempoExtendido.
  useEffect(() => {
    if (locked) {
      if (sessionStartedAt.current) {
        const ms = Date.now() - sessionStartedAt.current;
        if (ms > 4000) track('sesion_duracion', { ms, limite: false });
      }
      sessionStartedAt.current = 0;
      sessionWarnedRef.current = false;
      return;
    }
    if (!sessionStartedAt.current) sessionStartedAt.current = Date.now();
    const maxMs = (a11y.tiempoExtendido ? 10 : 5) * 60 * 1000;
    const warnMs = Math.max(30_000, maxMs - 60_000);
    const tick = window.setInterval(() => {
      const elapsed = Date.now() - sessionStartedAt.current;
      if (!sessionWarnedRef.current && elapsed >= warnMs) {
        sessionWarnedRef.current = true;
        toast.warning({ title: 'Tiempo de interacción', description: 'Tu sesión terminará en 1 minuto para permitir que otras personas usen el tótem.' });
      }
      if (elapsed >= maxMs) {
        track('sesion_duracion', { ms: elapsed, limite: true });
        localStorage.removeItem('totem.token');
        setUserName('');
        setLocked(true);
        setSelectedDestId(null);
        setPlaceMarcado(null);
        setPlacesMarcados([]); setSoloLugares(false);
        setEventosMarcados([]);
        setModal(null);
        setManualAds(false);
        sessionStartedAt.current = 0;
        sessionWarnedRef.current = false;
        toast.info({ title: 'Sesión finalizada', description: 'Gracias por usar el tótem. La sesión se cerró para dar turno a otras personas.' });
      }
    }, 15_000);
    return () => window.clearInterval(tick);
  }, [locked, a11y.tiempoExtendido, toast]);

  // Una sola instancia de Laura para toda la sesión (bloqueada, cargando y
  // desbloqueada). Con `key` estable React la conserva al cambiar de pantalla
  // y no puede quedar un segundo widget flotante.
  const lauraWidget = (
    <Portal key="laura" className="laura-portal-host">
      <LauraChat lang={lang} userName={userName} autenticado={!!unifiedUser} a11y={a11y} onA11yChange={setA11y} onLangChange={cambiarLang} ocultaPorAnuncio={adOpen && !lauraSobreAnuncio} sobreAnuncio={adOpen && lauraSobreAnuncio} />
    </Portal>
  );

  const reduce = useShouldReduceMotion();
  // Transición corta y sólo con opacidad/desplazamiento: sin `filter: blur`,
  // que obligaba a repintar toda la pantalla en cada cambio de vista.
  const pageMotion = reduce
    ? { initial: { opacity: 0 }, animate: { opacity: 1 }, exit: { opacity: 0 }, transition: { duration: 0.12 } }
    : { initial: { opacity: 0, y: 18, scale: 0.985 }, animate: { opacity: 1, y: 0, scale: 1 }, exit: { opacity: 0, y: -10, scale: 0.992 }, transition: { duration: 0.34, ease: [0.22, 1, 0.36, 1] as const } };

  if (checking) {
    return <main className="totem-frame" id="totemApp">{fondo}<div className="lock-screen" aria-busy="true" />{lauraWidget}</main>;
  }
  if (locked) {
    return (
      <main className="totem-frame" id="totemApp">
        {fondo}
        <AnimatePresence mode="wait">
          <motion.div key="lock" {...pageMotion} style={{ position: 'absolute', inset: 0, zIndex: 10 }}>
            <LockScreen
              lang={lang}
              onSuccess={desbloquear}
              onLangChange={cambiarLang}
              restAdActive={adOpen}
              onFacePresence={onLockFacePresence}
            />
          </motion.div>
        </AnimatePresence>
        {adOpen ? (
          <AdOverlay
            ads={ads}
            lang={lang}
            closing={adClosing}
            manualClose={false}
            onClose={() => { if (adCloseTimer.current) window.clearTimeout(adCloseTimer.current); resetIdle(); setAdClosing(false); setManualAds(false); }}
            onClosed={() => {
              const fuePorRostro = adFaceDismissedRef.current;
              adFaceDismissedRef.current = false;
              resetIdle();
              setAdClosing(false);
              setManualAds(false);
              if (fuePorRostro) pedirSaludoAcceso();
            }}
          />
        ) : null}
        {lauraWidget}
        {debugEnabled ? <DebugPanel /> : null}
        <ToastHost />
      </main>
    );
  }

  return (
    <main className="totem-frame" id="totemApp">
      {fondo}

      <Header
        lang={lang}
        hora={clock.hora}
        isDayTime={theme.isDayTime}
        onToggleTheme={theme.toggleManual}
        onChangeLang={cambiarLang}
      />

      <div
        id="mainContentArea"
        ref={mainRef}
        className="relative z-10 flex-1 flex flex-col totem-scroll"
        tabIndex={-1}
      >
        <AnimatePresence mode="wait" initial={false}>
          {destination ? (
            <motion.div key={`dest-${destination.id}`} {...pageMotion} className="flex-1 flex flex-col min-h-0">
              <DestinationView
                destination={destination}
                lang={lang}
                routeMode={routeMode}
                desdeId={routeDesdeId}
                place={placeMarcado}
                places={placesMarcados}
                eventos={eventosMarcados}
                publicidad={publicidadCercana}
                soloLugares={soloLugares}
                onSetRouteMode={setRouteMode}
                onBack={volverInicio}
                onPlaceClick={verFichaLugar}
                onEventClick={verFichaEvento}
                />
            </motion.div>
          ) : (
            <motion.div key="home" {...pageMotion} className="flex-1 flex flex-col min-h-0">
              <HomeView
                lang={lang}
                userName={userName}
                onOpenDestination={abrirDestino}
                  onShowTransport={abrirTransporte}
                onOpenNetwork={() => setModal({ type: 'network' })}
                onOpenEvent={(eventId) => setModal({ type: 'event', eventId })}
              />
            </motion.div>
          )}
        </AnimatePresence>
      </div>

      <InfoModal
        modal={modal}
        lang={lang}
        onClose={() => setModal(null)}
        onGoToDestination={abrirDestino}
        onGoToRoute={verRutaDesdeModal}
      />

      <CommandPalette lang={lang} onOpenDestination={abrirDestino} />

      <AppToolbar lang={lang} userName={userName} a11y={a11y} onA11yChange={setA11y} onProfile={applyProfile} onReset={resetA11y} onChangeLang={cambiarLang} />
      {debugEnabled ? <DebugPanel /> : null}

      <ToastHost />

      <div className="sr-only" aria-live="polite" aria-atomic="true" />

      {logoutConfirm ? (
        <div
          className="lock-modal-backdrop logout-confirm-backdrop"
          role="dialog"
          aria-modal="true"
          aria-label={lang === 'en' ? 'Confirm sign out' : 'Confirmar cierre de sesión'}
          style={{ position: 'fixed', inset: 0, zIndex: 1200, display: 'grid', placeItems: 'center', background: 'rgba(3, 12, 28, 0.45)' }}
          onClick={(e) => { if (e.target === e.currentTarget) setLogoutConfirm(false); }}
        >
          <div className="glass-panel nx-panel anim-fade-in-scale" style={{ width: 'min(92vw, 440px)', padding: 24, display: 'grid', gap: 14 }}>
            <span className="nx-eyebrow" aria-hidden="true">{lang === 'en' ? 'Session' : 'Sesión'}</span>
            <h2 className="nx-title" style={{ margin: 0, fontSize: 28 }}>{lang === 'en' ? 'Sign out?' : '¿Cerrar sesión?'}</h2>
            <p style={{ margin: 0, fontSize: 15, color: 'var(--nx-text-2)' }}>
              {lang === 'en' ? 'Your session will end and the totem will return to the access screen.' : 'Tu sesión terminará y el tótem volverá a la pantalla de acceso.'}
            </p>
            <div style={{ display: 'flex', gap: 10, justifyContent: 'flex-end', flexWrap: 'wrap' }}>
              <button type="button" className="nx-btn-ghost" onClick={() => setLogoutConfirm(false)}>
                {lang === 'en' ? 'Cancel' : 'Cancelar'}
              </button>
              <button type="button" className="nx-btn-primary" onClick={() => void ejecutarLogout()}>
                {lang === 'en' ? 'Sign out' : 'Cerrar sesión'}
              </button>
            </div>
          </div>
        </div>
      ) : null}

      {adOpen ? (
        <AdOverlay
          ads={ads}
          lang={lang}
          closing={adClosing}
          manualClose={!locked}
          onClose={() => { if (adCloseTimer.current) window.clearTimeout(adCloseTimer.current); resetIdle(); setAdClosing(false); setManualAds(false); }}
          onClosed={() => {
            const fuePorRostro = adFaceDismissedRef.current;
            adFaceDismissedRef.current = false;
            resetIdle();
            setAdClosing(false);
            setManualAds(false);
            if (fuePorRostro) pedirSaludoAcceso();
          }}
          onGo={locked ? undefined : abrirDestino}
          onLocateAd={locked ? undefined : mostrarPublicidadEnMapa}
        />
      ) : null}

      {/* Siempre al final y con key estable: una sola Laura en toda la app. */}
      {lauraWidget}
    </main>
  );
}
