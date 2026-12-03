import { useState } from 'react';
import { Lock, ShieldCheck } from 'lucide-react';

const BASE = import.meta.env.BASE_URL || '/ui/';

export function Login({ msg, onLogin, busy }: { msg?: string; onLogin: (u: string, p: string, code: string) => void; busy?: boolean }) {
  const [u, setU] = useState('');
  const [p, setP] = useState('');
  const [code, setCode] = useState('');
  return (
    <div className="ad-login">
      <div className="ad-login-bg" aria-hidden="true"><div className="ad-login-glow" /><div className="ad-login-grid" /></div>
      <div className="ad-login-card">
        <div className="ad-login-brand">
          <div className="ad-login-logo-wrap">
            <img src={`${BASE}assets/RutApp-Large.png`} alt="RoutApp Parada" className="ad-login-logo-fdl" onError={(e) => { (e.currentTarget as HTMLImageElement).style.display = 'none'; }} />
          </div>
          <div className="ad-login-logo-wrap ad-login-logo-wrap--mincyt">
            <img src={`${BASE}assets/mincyt.webp`} alt="MINCYT" className="ad-login-logo-mincyt" onError={(e) => { (e.currentTarget as HTMLImageElement).style.display = 'none'; }} />
          </div>
        </div>
        <div className="ad-login-head">
          <span className="ad-eyebrow"><ShieldCheck size={14} /> RoutApp Parada</span>
          <h1>Observatorio de Analítica</h1>
          <p>Panel profesional de comportamiento, rutas y rendimiento publicitario. Acceso restringido a administradores autorizados.</p>
        </div>
        <label className="ad-field"><span>Usuario</span><input value={u} onChange={(e) => setU(e.target.value)} autoComplete="username" placeholder="Usuario admin" /></label>
        <label className="ad-field"><span>Clave</span><input type="password" value={p} onChange={(e) => setP(e.target.value)} autoComplete="current-password" placeholder="••••••••" /></label>
        <label className="ad-field"><span>Código TOTP <small>(si aplica)</small></span><input value={code} onChange={(e) => setCode(e.target.value.replace(/\D/g, '').slice(0, 6))} inputMode="numeric" autoComplete="one-time-code" placeholder="000000" onKeyDown={(e) => e.key === 'Enter' && onLogin(u, p, code)} /></label>
        <button className="ad-btn ad-btn-primary ad-login-submit" onClick={() => onLogin(u, p, code)} disabled={busy}>
          <Lock size={16} /> {busy ? 'Verificando…' : 'Ingresar al panel'}
        </button>
        <div className="ad-login-msg" role="status" aria-live="polite">{msg || ''}</div>
      </div>
    </div>
  );
}
