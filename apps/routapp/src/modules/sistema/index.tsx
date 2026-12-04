import React, { useEffect, useState, type JSX } from 'react';
import * as LucideReact from 'lucide-react';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import qrcode from 'qrcode-generator';
import { useAuth } from '../../auth/AuthContext';
import './styles/tokens.css';
import './styles/base.css';
import './styles/components.css';
import '../../shared/laura/laura.css';

type SistemaAppComponent = React.ComponentType<{
  authUser?: ReturnType<typeof useAuth>['user'];
  onUnifiedLogout?: () => Promise<void> | void;
}>;

const LEGACY_SCRIPTS = [
  '/sistema/js/rutapp-data.js',
  '/sistema/js/ui.js',
  '/sistema/js/legacy-modules/api.js',
  '/sistema/js/legacy-modules/auth.js',
  '/sistema/js/legacy-modules/telemetry.js',
  '/sistema/js/legacy-modules/occupancy.js',
  '/sistema/js/legacy-modules/qr-validation.js',
  '/sistema/js/legacy-modules/route-planner.js',
  '/sistema/js/legacy-modules/voice.js',
  '/sistema/js/legacy-modules/ai-assist.js',
];

let scriptsPromise: Promise<void> | null = null;

function loadScriptOnce(src: string): Promise<void> {
  return new Promise((resolve, reject) => {
    const existing = document.querySelector<HTMLScriptElement>(`script[data-routapp-src="${src}"]`);
    if (existing) {
      if (existing.dataset.loaded === '1') resolve();
      else existing.addEventListener('load', () => resolve(), { once: true });
      return;
    }
    const script = document.createElement('script');
    script.src = src;
    script.async = false;
    script.dataset.routappSrc = src;
    script.onload = () => {
      script.dataset.loaded = '1';
      resolve();
    };
    script.onerror = () => reject(new Error(`No se pudo cargar ${src}`));
    document.head.appendChild(script);
  });
}

function ensureLegacyEnvironment(): Promise<void> {
  if (typeof window !== 'undefined') {
    const w = window as unknown as Record<string, unknown>;
    w.React = React;
    w.react = React;
    w.LucideReact = LucideReact;
    w.L = L;
    w.qrcode = qrcode;
  }
  if (!scriptsPromise) {
    scriptsPromise = (async () => {
      for (const src of LEGACY_SCRIPTS) {
        await loadScriptOnce(src);
      }
      const w = window as unknown as {
        MoviLegacy?: { api?: { configure?: (opts: { baseUrl?: string }) => void } };
      };
      w.MoviLegacy?.api?.configure?.({ baseUrl: '' });
    })();
  }
  return scriptsPromise;
}

export default function SistemaModule(): JSX.Element {
  const { user, logout } = useAuth();
  const [AppComponent, setAppComponent] = useState<SistemaAppComponent | null>(null);
  const [loadError, setLoadError] = useState('');

  useEffect(() => {
    document.title = 'RoutApp Sistema';
    let alive = true;
    ensureLegacyEnvironment()
      .then(() => import('./SistemaApp.jsx'))
      .then((mod) => {
        if (alive) setAppComponent(() => mod.default as SistemaAppComponent);
      })
      .catch((err: unknown) => {
        if (alive) setLoadError(err instanceof Error ? err.message : 'Error cargando módulo Sistema');
      });
    return () => {
      alive = false;
    };
  }, []);

  if (loadError) {
    return (
      <div className="routapp-sistema min-h-screen flex items-center justify-center p-6" data-surface="sistema">
        <div className="card p-6 max-w-md w-full space-y-3">
          <h2 className="text-lg font-bold">No se pudo iniciar RoutApp Sistema</h2>
          <p className="text-sm text-muted">{loadError}</p>
          <button type="button" className="btn-brand px-4 py-2" onClick={() => window.location.reload()}>
            Reintentar
          </button>
        </div>
      </div>
    );
  }

  if (!AppComponent) {
    return (
      <div className="routapp-sistema min-h-screen flex items-center justify-center p-6" data-surface="sistema">
        <div className="text-center space-y-3">
          <div className="w-10 h-10 border-2 border-brand/30 border-t-brand rounded-full animate-spin mx-auto" />
          <p className="text-sm font-semibold text-muted">Cargando mapa y flota de RoutApp…</p>
        </div>
      </div>
    );
  }

  return (
    <div className="routapp-sistema min-h-screen w-full" data-surface="sistema">
      <AppComponent authUser={user} onUnifiedLogout={logout} />
    </div>
  );
}
