import { useEffect, useState, type FormEvent } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  ArrowRight,
  Bus,
  Eye,
  EyeOff,
  Loader2,
  MapPin,
  Moon,
  ShieldCheck,
  Sun,
  UserPlus,
} from 'lucide-react';
import { useAuth } from '../auth/AuthContext';

type AuthTab = 'login' | 'register';

const ALLOWED_THEMES = ['light', 'dark'] as const;

function getInitialTheme(): 'light' | 'dark' {
  try {
    const stored = localStorage.getItem('rutapp_theme') || localStorage.getItem('routapp_theme') || localStorage.getItem('movi_theme');
    if (stored === 'dark' || stored === 'light') return stored;
  } catch {
    /* noop */
  }
  return typeof window !== 'undefined' && window.matchMedia?.('(prefers-color-scheme: dark)').matches
    ? 'dark'
    : 'light';
}

export default function LoginPage() {
  const { login, register } = useAuth();
  const navigate = useNavigate();

  const [tab, setTab] = useState<AuthTab>('login');
  const [theme, setTheme] = useState<'light' | 'dark'>(getInitialTheme);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [showPass, setShowPass] = useState(false);

  const [correo, setCorreo] = useState('');
  const [password, setPassword] = useState('');

  const [regCedula, setRegCedula] = useState('');
  const [regNombres, setRegNombres] = useState('');
  const [regApellidos, setRegApellidos] = useState('');
  const [regCorreo, setRegCorreo] = useState('');
  const [regPassword, setRegPassword] = useState('');
  const [regRol, setRegRol] = useState<'pasajero' | 'estudiante'>('pasajero');

  useEffect(() => {
    document.title = 'RutApp';
    if (!ALLOWED_THEMES.includes(theme)) {
      return;
    }
    const safeTheme: 'light' | 'dark' = theme === 'dark' ? 'dark' : 'light';
    document.documentElement.setAttribute('data-theme', safeTheme);
    try {
      localStorage.setItem('rutapp_theme', safeTheme);
      localStorage.setItem('routapp_theme', safeTheme);
      localStorage.setItem('movi_theme', safeTheme);
    } catch {
      /* noop */
    }
  }, [theme]);

  async function handleLogin(e: FormEvent) {
    e.preventDefault();
    setError('');
    if (!correo.trim() || !password) {
      setError('Ingresa tu correo y contraseña.');
      return;
    }
    setBusy(true);
    const res = await login(correo, password);
    setBusy(false);
    if (!res.ok) {
      setError(res.error || 'No se pudo iniciar sesión.');
      return;
    }
    navigate(res.redirect_to, { replace: true });
  }

  async function handleRegister(e: FormEvent) {
    e.preventDefault();
    setError('');
    const cleanCedula = regCedula.replace(/\D/g, '');
    if (cleanCedula.length < 6 || cleanCedula.length > 9) {
      setError('Escribe tu cédula con 6 a 9 dígitos.');
      return;
    }
    if (!regNombres.trim() || !regApellidos.trim()) {
      setError('Completa tus nombres y apellidos.');
      return;
    }
    if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(regCorreo.trim())) {
      setError('Ingresa un correo electrónico válido.');
      return;
    }
    if (regPassword.length < 8) {
      setError('La contraseña debe tener al menos 8 caracteres.');
      return;
    }

    setBusy(true);
    const res = await register({
      cedula: cleanCedula,
      nombres: regNombres.trim(),
      apellidos: regApellidos.trim(),
      correo: regCorreo.trim(),
      password: regPassword,
      rol: regRol,
    });
    setBusy(false);
    if (!res.ok) {
      setError(res.error || 'No se pudo crear la cuenta.');
      return;
    }
    navigate('/sistema', { replace: true });
  }

  async function handleQuickDemo(demoCorreo: string, demoPass: string) {
    setError('');
    setBusy(true);
    const res = await login(demoCorreo, demoPass);
    setBusy(false);
    if (!res.ok) {
      setError(res.error || 'No se pudo iniciar sesión demo.');
      return;
    }
    navigate(res.redirect_to, { replace: true });
  }

  return (
    <div className="min-h-screen flex flex-col bg-[var(--routapp-surface-alt)] text-[var(--routapp-text)]">
      {/* Top bar */}
      <header className="w-full max-w-6xl mx-auto px-6 py-4 flex items-center justify-between">
        <div className="flex items-center gap-3">
          <div className="inline-flex items-center rounded-2xl bg-[#031844] px-3.5 py-2 shadow-sm">
            <img
              src="/brand/RutApp-Large.png"
              alt="RutApp"
              className="h-9 w-auto object-contain"
            />
          </div>
        </div>
        <button
          type="button"
          onClick={() => setTheme((prev) => (prev === 'dark' ? 'light' : 'dark'))}
          aria-label={theme === 'dark' ? 'Cambiar a modo claro' : 'Cambiar a modo oscuro'}
          className="inline-flex items-center gap-2 px-3 py-2 rounded-xl text-xs font-semibold border border-[var(--routapp-border)] bg-[var(--routapp-surface)] hover:bg-[var(--routapp-surface-muted)] transition"
        >
          {theme === 'dark' ? <Sun className="w-4 h-4 text-amber-400" /> : <Moon className="w-4 h-4 text-[#0A3D91]" />}
          <span>{theme === 'dark' ? 'Claro' : 'Oscuro'}</span>
        </button>
      </header>

      {/* Main grid */}
      <main className="flex-1 w-full max-w-6xl mx-auto px-6 py-6 grid lg:grid-cols-12 gap-8 items-center">
        {/* Left: Brand Hero */}
        <section className="lg:col-span-6 space-y-6">
          <div className="relative overflow-hidden rounded-3xl bg-gradient-to-br from-[#031844] via-[#0A3D91] to-[#2563EB] text-white p-8 shadow-xl">
            <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-white/15 backdrop-blur text-xs font-semibold tracking-wide">
              <ShieldCheck className="w-3.5 h-3.5" />
              Acceso unificado · Caracas
            </div>

            <h1 className="mt-5 text-3xl sm:text-4xl font-extrabold tracking-tight leading-tight">
              Tu ruta, tu parada y tu ciudad en un solo acceso.
            </h1>
            <p className="mt-3 text-sm sm:text-base text-blue-100/90 leading-relaxed">
              Inicia sesión una sola vez con RutApp. El sistema identifica automáticamente tu perfil para abrir el tótem de Parada Inteligente o la plataforma de movilidad urbana.
            </p>

            <div className="mt-6 grid sm:grid-cols-2 gap-3">
              <div className="rounded-2xl bg-white/10 border border-white/15 p-4 backdrop-blur-sm">
                <div className="flex items-center gap-2 font-bold text-sm">
                  <MapPin className="w-4 h-4 text-sky-300" />
                  RutApp Parada
                </div>
                <p className="mt-1 text-xs text-blue-100/80">
                  Kioscos interactivos, rutas locales, asistente Laura y modo accesibilidad.
                </p>
              </div>
              <div className="rounded-2xl bg-white/10 border border-white/15 p-4 backdrop-blur-sm">
                <div className="flex items-center gap-2 font-bold text-sm">
                  <Bus className="w-4 h-4 text-sky-300" />
                  RutApp Sistema
                </div>
                <p className="mt-1 text-xs text-blue-100/80">
                  Billetera QR/NFC, telemetría en vivo, planificador y tablero de unidades.
                </p>
              </div>
            </div>
          </div>
        </section>

        {/* Right: Auth Card */}
        <section className="lg:col-span-6">
          <div className="rounded-3xl border border-[var(--routapp-border)] bg-[var(--routapp-surface)] p-6 sm:p-8 shadow-xl max-w-lg mx-auto">
            {/* Tabs */}
            <div className="grid grid-cols-2 gap-1 p-1 rounded-2xl bg-[var(--routapp-surface-muted)] mb-6">
              <button
                type="button"
                onClick={() => {
                  setTab('login');
                  setError('');
                }}
                className={`py-2.5 px-4 rounded-xl text-sm font-bold transition ${
                  tab === 'login'
                    ? 'bg-[var(--routapp-surface)] text-[#2563EB] shadow-sm'
                    : 'text-[var(--routapp-text-muted)] hover:text-[var(--routapp-text)]'
                }`}
              >
                Iniciar sesión
              </button>
              <button
                type="button"
                onClick={() => {
                  setTab('register');
                  setError('');
                }}
                className={`py-2.5 px-4 rounded-xl text-sm font-bold transition ${
                  tab === 'register'
                    ? 'bg-[var(--routapp-surface)] text-[#2563EB] shadow-sm'
                    : 'text-[var(--routapp-text-muted)] hover:text-[var(--routapp-text)]'
                }`}
              >
                Registrarse
              </button>
            </div>

            {error ? (
              <div
                role="alert"
                className="mb-4 rounded-xl border border-red-500/30 bg-red-500/10 px-4 py-3 text-xs sm:text-sm font-medium text-red-600 dark:text-red-400"
              >
                {error}
              </div>
            ) : null}

            {tab === 'login' ? (
              <form onSubmit={handleLogin} className="space-y-4">
                <div>
                  <label htmlFor="login-correo" className="block text-xs font-bold uppercase tracking-wider text-[var(--routapp-text-muted)] mb-1.5">
                    Correo electrónico
                  </label>
                  <input
                    id="login-correo"
                    type="email"
                    autoComplete="email"
                    value={correo}
                    onChange={(e) => setCorreo(e.target.value)}
                    placeholder="usuario@rutapp.ve"
                    className="w-full rounded-xl border border-[var(--routapp-border)] bg-[var(--routapp-surface-alt)] px-4 py-3 text-sm outline-none focus:border-[#2563EB] focus:ring-2 focus:ring-[#2563EB]/20 transition"
                  />
                </div>

                <div>
                  <label htmlFor="login-password" className="block text-xs font-bold uppercase tracking-wider text-[var(--routapp-text-muted)] mb-1.5">
                    Contraseña
                  </label>
                  <div className="relative">
                    <input
                      id="login-password"
                      type={showPass ? 'text' : 'password'}
                      autoComplete="current-password"
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      placeholder="••••••••"
                      className="w-full rounded-xl border border-[var(--routapp-border)] bg-[var(--routapp-surface-alt)] pl-4 pr-11 py-3 text-sm outline-none focus:border-[#2563EB] focus:ring-2 focus:ring-[#2563EB]/20 transition"
                    />
                    <button
                      type="button"
                      onClick={() => setShowPass((v) => !v)}
                      aria-label={showPass ? 'Ocultar contraseña' : 'Mostrar contraseña'}
                      className="absolute right-3 top-1/2 -translate-y-1/2 text-[var(--routapp-text-muted)] hover:text-[var(--routapp-text)]"
                    >
                      {showPass ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                    </button>
                  </div>
                </div>

                <button
                  type="submit"
                  disabled={busy}
                  className="w-full inline-flex items-center justify-center gap-2 rounded-xl bg-[#2563EB] hover:bg-[#1D4ED8] disabled:opacity-60 text-white font-bold text-sm py-3.5 px-5 shadow-md shadow-blue-600/20 transition"
                >
                  {busy ? <Loader2 className="w-4 h-4 animate-spin" /> : <ArrowRight className="w-4 h-4" />}
                  <span>{busy ? 'Verificando…' : 'Entrar a RutApp'}</span>
                </button>
              </form>
            ) : (
              <form onSubmit={handleRegister} className="space-y-3.5">
                <div className="grid sm:grid-cols-2 gap-3">
                  <div>
                    <label htmlFor="reg-cedula" className="block text-xs font-bold uppercase tracking-wider text-[var(--routapp-text-muted)] mb-1">
                      Cédula
                    </label>
                    <input
                      id="reg-cedula"
                      type="text"
                      inputMode="numeric"
                      value={regCedula}
                      onChange={(e) => setRegCedula(e.target.value.replace(/\D/g, '').slice(0, 9))}
                      placeholder="28123456"
                      className="w-full rounded-xl border border-[var(--routapp-border)] bg-[var(--routapp-surface-alt)] px-3.5 py-2.5 text-sm outline-none focus:border-[#2563EB]"
                    />
                  </div>
                  <div>
                    <label htmlFor="reg-rol" className="block text-xs font-bold uppercase tracking-wider text-[var(--routapp-text-muted)] mb-1">
                      Perfil
                    </label>
                    <select
                      id="reg-rol"
                      value={regRol}
                      onChange={(e) => setRegRol(e.target.value as 'pasajero' | 'estudiante')}
                      className="w-full rounded-xl border border-[var(--routapp-border)] bg-[var(--routapp-surface-alt)] px-3.5 py-2.5 text-sm outline-none focus:border-[#2563EB]"
                    >
                      <option value="pasajero">Pasajero</option>
                      <option value="estudiante">Estudiante</option>
                    </select>
                  </div>
                </div>

                <div className="grid sm:grid-cols-2 gap-3">
                  <div>
                    <label htmlFor="reg-nombres" className="block text-xs font-bold uppercase tracking-wider text-[var(--routapp-text-muted)] mb-1">
                      Nombres
                    </label>
                    <input
                      id="reg-nombres"
                      type="text"
                      value={regNombres}
                      onChange={(e) => setRegNombres(e.target.value)}
                      placeholder="María"
                      className="w-full rounded-xl border border-[var(--routapp-border)] bg-[var(--routapp-surface-alt)] px-3.5 py-2.5 text-sm outline-none focus:border-[#2563EB]"
                    />
                  </div>
                  <div>
                    <label htmlFor="reg-apellidos" className="block text-xs font-bold uppercase tracking-wider text-[var(--routapp-text-muted)] mb-1">
                      Apellidos
                    </label>
                    <input
                      id="reg-apellidos"
                      type="text"
                      value={regApellidos}
                      onChange={(e) => setRegApellidos(e.target.value)}
                      placeholder="Pérez"
                      className="w-full rounded-xl border border-[var(--routapp-border)] bg-[var(--routapp-surface-alt)] px-3.5 py-2.5 text-sm outline-none focus:border-[#2563EB]"
                    />
                  </div>
                </div>

                <div>
                  <label htmlFor="reg-correo" className="block text-xs font-bold uppercase tracking-wider text-[var(--routapp-text-muted)] mb-1">
                    Correo electrónico
                  </label>
                  <input
                    id="reg-correo"
                    type="email"
                    value={regCorreo}
                    onChange={(e) => setRegCorreo(e.target.value)}
                    placeholder="maria@rutapp.ve"
                    className="w-full rounded-xl border border-[var(--routapp-border)] bg-[var(--routapp-surface-alt)] px-3.5 py-2.5 text-sm outline-none focus:border-[#2563EB]"
                  />
                </div>

                <div>
                  <label htmlFor="reg-password" className="block text-xs font-bold uppercase tracking-wider text-[var(--routapp-text-muted)] mb-1">
                    Contraseña (mín. 8 caracteres)
                  </label>
                  <input
                    id="reg-password"
                    type="password"
                    value={regPassword}
                    onChange={(e) => setRegPassword(e.target.value)}
                    placeholder="••••••••"
                    className="w-full rounded-xl border border-[var(--routapp-border)] bg-[var(--routapp-surface-alt)] px-3.5 py-2.5 text-sm outline-none focus:border-[#2563EB]"
                  />
                </div>

                <p className="text-[11px] text-[var(--routapp-text-muted)]">
                  El registro público habilita automáticamente el acceso al módulo Sistema (<code>es_parada: false</code>).
                </p>

                <button
                  type="submit"
                  disabled={busy}
                  className="w-full inline-flex items-center justify-center gap-2 rounded-xl bg-[#0A3D91] hover:bg-[#031844] disabled:opacity-60 text-white font-bold text-sm py-3.5 px-5 transition"
                >
                  {busy ? <Loader2 className="w-4 h-4 animate-spin" /> : <UserPlus className="w-4 h-4" />}
                  <span>{busy ? 'Creando cuenta…' : 'Crear cuenta RutApp'}</span>
                </button>
              </form>
            )}

            {import.meta.env.DEV ? (
              <div className="mt-6 pt-5 border-t border-[var(--routapp-border)] space-y-2.5">
                <p className="text-[11px] font-bold uppercase tracking-wider text-[var(--routapp-text-muted)]">
                  Acceso rápido (desarrollo local)
                </p>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => void handleQuickDemo('parada@rutapp.ve', 'Parada2026!')}
                    className="flex items-center justify-between gap-2 rounded-xl border border-[var(--routapp-border)] bg-[var(--routapp-surface-alt)] hover:border-[#2563EB] px-3 py-2 text-left text-xs font-semibold transition"
                  >
                    <span>Cuenta Parada</span>
                    <span className="px-1.5 py-0.5 rounded bg-sky-500/15 text-sky-600 dark:text-sky-300 text-[10px]">
                      es_parada=true
                    </span>
                  </button>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => void handleQuickDemo('pasajero@rutapp.ve', 'RutApp2026!')}
                    className="flex items-center justify-between gap-2 rounded-xl border border-[var(--routapp-border)] bg-[var(--routapp-surface-alt)] hover:border-[#2563EB] px-3 py-2 text-left text-xs font-semibold transition"
                  >
                    <span>Cuenta Pasajero</span>
                    <span className="px-1.5 py-0.5 rounded bg-blue-500/15 text-[#2563EB] dark:text-blue-300 text-[10px]">
                      es_parada=false
                    </span>
                  </button>
                </div>
              </div>
            ) : null}
          </div>
        </section>
      </main>
    </div>
  );
}
