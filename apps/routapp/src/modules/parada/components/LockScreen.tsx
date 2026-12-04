import { useEffect, useRef, useState } from 'react';
import type { Lang } from '../data/types';
import { Logo } from './Logo';

interface Props {
  lang?: Lang;
  onSuccess?: (token: string) => void;
  onLangChange?: (lang: Lang) => void;
  /** Anuncio de reposo visible: detectar presencia (rostro/ultrasónico) para quitar anuncio, sin login. */
  restAdActive?: boolean;
  onFacePresence?: () => void;
}

type Modo = 'entrar' | 'crear';
type Reg = { nombre: string; apellido: string; cedula: string; code: string; qr: string; uri: string; id: string; msg: string; faceImage: string; faceEmbedding: string };

const T: Record<Lang, Record<string, string>> = {
  es: { title: 'Parada Inteligente', sub: 'Acceso restringido', enter: 'Entrar', create: 'Crear cuenta',
    user: 'Usuario', code: 'Código de 6 dígitos', signin: 'Entrar', name: 'Nombre', createBtn: 'Crear cuenta',
    scan: 'Escanea el código con tu app de verificación y escribe el número que muestra.', activate: 'Activar cuenta',
    needUser: 'Escribe un usuario.', needCode: 'Escribe el código de 6 dígitos.', badCode: 'Código incorrecto.',
    created: 'Cuenta lista. Entra con tu código.', signedOut: '',
    help: 'Toca una opción grande o díle a Laura: “entrar como invitado”, “iniciar sesión” o “crear cuenta”. Laura te escucha y te guía.' },
  en: { title: 'Smart Stop', sub: 'Restricted access', enter: 'Sign in', create: 'Create account',
    user: 'User', code: '6-digit code', signin: 'Sign in', name: 'Name', createBtn: 'Create account',
    scan: 'Scan the code with your verification app and type the number it shows.', activate: 'Activate account',
    needUser: 'Enter a user.', needCode: 'Enter the 6-digit code.', badCode: 'Wrong code.',
    created: 'Account ready. Sign in with your code.', signedOut: '',
    help: 'Tap a large option or tell Laura: “enter as guest”, “sign in” or “create account”. Laura listens and guides you.' },
  zh: { title: '智能站', sub: '受限访问', enter: '登录', create: '创建账户', user: '用户', code: '6 位验证码',
    signin: '登录', name: '姓名', createBtn: '创建账户', scan: '用验证应用扫描并输入显示的数字。', activate: '激活账户',
    needUser: '请输入用户。', needCode: '请输入 6 位验证码。', badCode: '验证码错误。', created: '账户已就绪，请用验证码登录。', signedOut: '',
    help: '点按大按钮，或告诉 Laura：“以访客身份进入”“登录”或“创建账户”。Laura 会聆听并引导你。' },
  ru: { title: 'Умная остановка', sub: 'Ограниченный доступ', enter: 'Войти', create: 'Создать аккаунт',
    user: 'Пользователь', code: '6-значный код', signin: 'Войти', name: 'Имя', createBtn: 'Создать аккаунт',
    scan: 'Отсканируйте код приложением и введите число.', activate: 'Активировать', needUser: 'Введите пользователя.',
    needCode: 'Введите 6-значный код.', badCode: 'Неверный код.', created: 'Аккаунт готов. Войдите кодом.', signedOut: '',
    help: 'Нажмите крупную кнопку или скажите Лауре: «войти как гость», «войти» или «создать аккаунт». Лаура поможет.' },
  fa: { title: 'ایستگاه هوشمند', sub: 'دسترسی محدود', enter: 'ورود', create: 'ایجاد حساب', user: 'کاربر', code: 'کد ۶ رقمی',
    signin: 'ورود', name: 'نام', createBtn: 'ایجاد حساب', scan: 'کد را با برنامه تأیید اسکن و عدد را بنویسید.',
    activate: 'فعال‌سازی', needUser: 'نام کاربر را بنویسید.', needCode: 'کد ۶ رقمی را بنویسید.', badCode: 'کد اشتباه است.',
    created: 'حساب آماده است. با کد وارد شوید.', signedOut: '',
    help: 'روی گزینه بزرگ بزنید یا به Laura بگویید: «به عنوان مهمان وارد شو»، «وارد شو» یا «حساب بساز». Laura راهنمایی می\u200bکند.' },
  tr: { title: 'Akıllı Durak', sub: 'Sınırlı erişim', enter: 'Giriş', create: 'Hesap oluştur', user: 'Kullanıcı',
    code: '6 haneli kod', signin: 'Giriş', name: 'Ad', createBtn: 'Hesap oluştur', scan: 'Kodu doğrulama uygulamasıyla tarayın ve sayıyı yazın.',
    activate: 'Etkinleştir', needUser: 'Kullanıcı yazın.', needCode: '6 haneli kodu yazın.', badCode: 'Yanlış kod.',
    created: 'Hesap hazır. Kodla giriş yapın.', signedOut: '',
    help: 'Büyük bir seçeneğe dokunun veya Laura’ya deyin: “misafir olarak gir”, “giriş yap” ya da “hesap oluştur”. Laura size yol gösterir.' },
  pt: { title: 'Parada Inteligente', sub: 'Acesso restrito', enter: 'Entrar', create: 'Criar conta',
    user: 'Usuário', code: 'Código de 6 dígitos', signin: 'Entrar', name: 'Nome', createBtn: 'Criar conta',
    scan: 'Escaneie o código com seu app de verificação e digite o número mostrado.', activate: 'Ativar conta',
    needUser: 'Digite um usuário.', needCode: 'Digite o código de 6 dígitos.', badCode: 'Código incorreto.',
    created: 'Conta pronta. Entre com seu código.', signedOut: '',
    help: 'Toque numa opção grande ou diga à Laura: “entrar como convidado”, “entrar” ou “criar conta”. A Laura escuta e guia você.' }
};

function captureFrame(video: HTMLVideoElement) {
  if (!video.videoWidth || !video.videoHeight) return '';
  const c = document.createElement('canvas');
  const w = 480;
  const h = Math.max(360, Math.round((video.videoHeight / Math.max(1, video.videoWidth)) * w));
  c.width = w; c.height = h;
  const ctx = c.getContext('2d');
  if (!ctx) return '';
  ctx.drawImage(video, 0, 0, w, h);
  return c.toDataURL('image/jpeg', 0.8);
}

async function postJSON(path: string, body: unknown) {
  const r = await fetch(path, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
  const data = await r.json().catch(() => ({}));
  return { ...data, httpStatus: String(r.status) };
}

function NumericKeypad({ value, onChange, disabled }: { value: string; onChange: (v: string) => void; disabled?: boolean }) {
  const keys = ['1','2','3','4','5','6','7','8','9','C','0','⌫'];
  return (
    <div className="totp-keypad nx-panel" aria-label="Teclado numérico">
      {keys.map((k) => (
        <button key={k} type="button" className="totp-key" disabled={disabled}
          onClick={() => {
            if (k === 'C') onChange('');
            else if (k === '⌫') onChange(value.slice(0, -1));
            else if (value.length < 6) onChange(value + k);
          }}>{k}</button>
      ))}
    </div>
  );
}

export function LockScreen({ lang = 'es', onSuccess, onLangChange: _onLangChange, restAdActive = false, onFacePresence }: Props) {
  const [modo, setModo] = useState<Modo>('entrar');
  const [code, setCode] = useState('');
  const [msg, setMsg] = useState('');
  const [busy, setBusy] = useState(false);
  const [reg, setReg] = useState<Reg>({ nombre: '', apellido: '', cedula: '', code: '', qr: '', uri: '', id: '', msg: '', faceImage: '', faceEmbedding: '' });
  const [confirmCreate, setConfirmCreate] = useState(false);
  const [devCode, setDevCode] = useState('');
  const [devOpen, setDevOpen] = useState(false);
  const [faceLogin, setFaceLogin] = useState(true);
  const [facePreview, setFacePreview] = useState('');
  const [guestPrompt, setGuestPrompt] = useState(true);
  const [capturando, setCapturando] = useState(false);
  const [camLabel, setCamLabel] = useState('');
  const [cams, setCams] = useState<MediaDeviceInfo[]>([]);
  const [camId, setCamId] = useState('');
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const faceScanRef = useRef(false);
  const autoFaceRef = useRef(false);
  // Detección de presencia para modo reposo: rostro o sensor ultrasónico cercano.
  // NO inicia sesión: solo avisa a App para quitar anuncio y dar paso a Laura.
  const presenceScanRef = useRef(false);
  const presenceFiredRef = useRef(false);
  const onFacePresenceRef = useRef(onFacePresence);
  onFacePresenceRef.current = onFacePresence;

  function fireRestPresence() {
    if (presenceFiredRef.current) return;
    presenceFiredRef.current = true;
    presenceScanRef.current = false;
    // Evita que el auto-login facial se dispare justo tras quitar el anuncio.
    autoFaceRef.current = true;
    window.setTimeout(() => { autoFaceRef.current = false; }, 8000);
    onFacePresenceRef.current?.();
  }
  const regScanId = useRef(0);
  const startFaceAutoCaptureRef = useRef<() => Promise<void>>(async () => {});
  const solicitarCrearRef = useRef<() => Promise<void>>(async () => {});
  const crearRef = useRef<() => Promise<void>>(async () => {});
  const entrarInvitadoRef = useRef<() => Promise<void>>(async () => {});
  const confirmCreateRef = useRef(false);
  // El alta sólo ocurre al pulsar Confirmar. Estos refs evitan que un doble
  // clic o una orden de voz repetida registre dos veces la misma cédula.
  const creandoRef = useRef(false);
  const creadoRef = useRef(false);
  const regRef = useRef(reg);
  regRef.current = reg;
  const devEnabled = typeof window !== 'undefined' && new URLSearchParams(window.location.search).get('dev') === '1';
  const t = T[lang] ?? T.es;

  function notificarLaura(activo: boolean) {
    document.dispatchEvent(new CustomEvent('totem:laura:suppress', { detail: { active: activo, reason: 'face-capture' } }));
  }

  function stopCamera() {
    faceScanRef.current = false;
    notificarLaura(false);
    try { streamRef.current?.getTracks().forEach((tr) => tr.stop()); } catch {}
    streamRef.current = null;
    if (videoRef.current) videoRef.current.srcObject = null;
  }

  useEffect(() => () => stopCamera(), []);

  // Pedir permiso de cámara al primer gesto/arranque para detectarla.
  useEffect(() => {
    let done = false;
    const pedir = async () => {
      if (done) return;
      try {
        if (!navigator.mediaDevices?.getUserMedia) return;
        const st = await navigator.mediaDevices.getUserMedia({ video: true, audio: false });
        st.getTracks().forEach((t) => t.stop());
        done = true;
      } catch { /* sin permiso/dispositivo: se pedirá al usar cámara */ }
    };
    void pedir();
    const onGesture = () => { void pedir(); };
    document.addEventListener('pointerdown', onGesture, { passive: true });
    document.addEventListener('keydown', onGesture, { passive: true });
    return () => {
      document.removeEventListener('pointerdown', onGesture);
      document.removeEventListener('keydown', onGesture);
    };
  }, []);

  useEffect(() => {
    const onFill = (e: Event) => {
      const d = (e as CustomEvent).detail as { nombre?: string; apellido?: string; cedula?: string } | undefined;
      if (!d) return;
      setModo('crear'); setGuestPrompt(false);
      setReg((r) => {
        const next = { ...r, nombre: d.nombre ? String(d.nombre) : r.nombre, apellido: d.apellido ? String(d.apellido) : r.apellido, cedula: d.cedula ? String(d.cedula) : r.cedula, msg: 'Datos completados por Laura. Revisa y captura tu rostro.' };
        return next;
      });
      // si ya tenemos nombre, apellido y cedula, iniciar captura real
      window.setTimeout(() => {
        setReg((cur) => {
          if (cur.nombre.trim() && cur.apellido.trim() && cur.cedula.trim() && !cur.faceImage && !cur.faceEmbedding) {
            window.setTimeout(() => { void startFaceAutoCaptureRef.current(); }, 250);
          }
          return cur;
        });
      }, 0);
    };
    const onAction = (e: Event) => {
      const d = (e as CustomEvent).detail as { action?: string } | undefined;
      if (!d?.action) return;
      if (d.action === 'guest') { void entrarInvitadoRef.current(); return; }
      if (d.action === 'register') { stopCamera(); setGuestPrompt(false); setModo('crear'); setMsg(''); return; }
      if (d.action === 'login') { stopCamera(); setGuestPrompt(false); setModo('entrar'); setMsg(''); return; }
      if (d.action === 'capture-face') { setModo('crear'); setGuestPrompt(false); void startFaceAutoCaptureRef.current(); return; }
      if (d.action === 'create-account' || d.action === 'show-confirm') {
        if (d.action === 'show-confirm' && confirmCreateRef.current) return;
        setModo('crear'); setGuestPrompt(false); void solicitarCrearRef.current(); return;
      }
      if (d.action === 'confirm-create') {
        // Confirmar es el único momento en que se crea la cuenta. Abrir la
        // revisión ('show-confirm') no registra nada todavía.
        setModo('crear'); setGuestPrompt(false);
        if (regRef.current.faceImage || regRef.current.faceEmbedding) void crearRef.current();
        else void solicitarCrearRef.current();
        return;
      }
      if (d.action === 'cancel-create') { confirmCreateRef.current = false; setConfirmCreate(false); return; }
    };
    document.addEventListener('totem:lock-fill', onFill as EventListener);
    document.addEventListener('totem:lock-action', onAction as EventListener);
    return () => { document.removeEventListener('totem:lock-fill', onFill as EventListener); document.removeEventListener('totem:lock-action', onAction as EventListener); };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (restAdActive) return;
    if (guestPrompt || modo !== 'entrar' || !faceLogin) return;
    if (autoFaceRef.current) return;
    autoFaceRef.current = true;
    const timer = window.setTimeout(() => { void entrarFace(true); }, 450);
    return () => window.clearTimeout(timer);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [guestPrompt, modo, faceLogin, restAdActive]);

  // Modo reposo: detectar rostro cercano para quitar anuncio. NO inicia sesión.
  useEffect(() => {
    if (!restAdActive) { presenceScanRef.current = false; presenceFiredRef.current = false; return; }
    // Pausar cualquier escaneo/login/captura facial activo para no interferir.
    faceScanRef.current = false;
    autoFaceRef.current = false;
    regScanId.current += 1;
    presenceFiredRef.current = false;
    if (presenceScanRef.current) return;
    presenceScanRef.current = true;
    let cancelled = false;
    let hiddenVideo: HTMLVideoElement | null = null;

    const ensureVideo = async () => {
      if (videoRef.current) {
        if (streamRef.current && videoRef.current.srcObject !== streamRef.current) {
          videoRef.current.srcObject = streamRef.current;
          await videoRef.current.play().catch(() => {});
        }
        return videoRef.current;
      }
      // Si la UI no tiene video visible (ej. tab TOTP), usar video oculto para detección.
      if (!hiddenVideo) {
        hiddenVideo = document.createElement('video');
        hiddenVideo.autoplay = true;
        hiddenVideo.muted = true;
        hiddenVideo.playsInline = true;
        hiddenVideo.setAttribute('aria-hidden', 'true');
        Object.assign(hiddenVideo.style, { position: 'absolute', width: '1px', height: '1px', opacity: '0', pointerEvents: 'none', left: '-9999px' });
        document.body.appendChild(hiddenVideo);
      }
      if (streamRef.current && hiddenVideo.srcObject !== streamRef.current) {
        hiddenVideo.srcObject = streamRef.current;
        await hiddenVideo.play().catch(() => {});
      }
      return hiddenVideo;
    };

    const loop = async () => {
      try {
        await startCamera().catch(() => {});
        let stable = 0;
        while (presenceScanRef.current && !cancelled && !presenceFiredRef.current) {
          if (!streamRef.current) {
            await startCamera().catch(() => {});
            await new Promise((r) => setTimeout(r, 500));
            continue;
          }
          const v = await ensureVideo();
          if (!v || !v.videoWidth || !v.videoHeight) {
            await new Promise((r) => setTimeout(r, 300));
            continue;
          }
          const img = captureFrame(v);
          if (img) {
            try {
              const res = await postJSON('/api/auth/face/analyze', { image: img });
              if (res.ok) {
                stable += 1;
                // "Oficialmente detecta un rostro cerca": 2 detecciones estables.
                if (stable >= 2) {
                  fireRestPresence();
                  return;
                }
              } else {
                stable = 0;
              }
            } catch { stable = 0; }
          }
          await new Promise((r) => setTimeout(r, 450));
        }
      } finally {
        if (hiddenVideo) { try { hiddenVideo.srcObject = null; hiddenVideo.remove(); } catch {} hiddenVideo = null; }
        if (!cancelled) presenceScanRef.current = false;
      }
    };

    void loop();
    return () => { cancelled = true; presenceScanRef.current = false; };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [restAdActive]);

  // Sensor ultrasónico: presencia cercana desde el inicio de sesión/bloqueo.
  // Si hay anuncio de reposo activo, lo descarta; si no, reinicia la inactividad para evitar que el anuncio aparezca mientras haya alguien cerca.
  useEffect(() => {
    let cancelled = false;
    let stable = 0;
    let lastPing = 0;
    if (restAdActive) presenceFiredRef.current = false;

    const poll = async () => {
      if (cancelled) return;
      if (restAdActive && presenceFiredRef.current) return;
      const ctrl = new AbortController();
      const timer = window.setTimeout(() => ctrl.abort(), 2500);
      try {
        const r = await fetch('/api/sensores/ultrasonico', { signal: ctrl.signal, cache: 'no-store' });
        if (!r.ok) { stable = 0; return; }
        const d = await r.json().catch(() => null) as Record<string, unknown> | null;
        const fresh = typeof d?.edad_ms !== 'number' || (d.edad_ms as number) <= 5000;
        const presente = d?.presente === true && d?.ok !== false && fresh;
        if (presente) {
          stable += 1;
          if (stable >= 2) {
            if (restAdActive) {
              fireRestPresence();
            } else {
              const now = Date.now();
              if (now - lastPing > 3000) {
                lastPing = now;
                onFacePresenceRef.current?.();
              }
            }
          }
        } else {
          stable = 0;
        }
      } catch {
        stable = 0; // endpoint ausente/red: ignorar
      } finally {
        window.clearTimeout(timer);
      }
    };

    void poll();
    const id = window.setInterval(() => { void poll(); }, 850);
    return () => { cancelled = true; window.clearInterval(id); };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [restAdActive]);

  useEffect(() => {
    if (modo !== 'crear' || reg.qr) return;
    // Iniciar captura solo cuando ya hay datos mínimos o ya se solicitó rostro.
    if (!(reg.nombre.trim() && reg.apellido.trim() && reg.cedula.trim())) return;
    if (reg.faceImage || reg.faceEmbedding) return;
    const timer = window.setTimeout(() => { void startFaceAutoCapture(); }, 150);
    return () => window.clearTimeout(timer);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [modo, reg.qr]);

  async function listCameras(): Promise<MediaDeviceInfo[]> {
    try {
      let devices = await navigator.mediaDevices.enumerateDevices();
      let list = devices.filter((d) => d.kind === 'videoinput');
      if (!list.some((c) => c.label)) {
        try { const tmp = await navigator.mediaDevices.getUserMedia({ video: true, audio: false }); tmp.getTracks().forEach((t) => t.stop()); } catch {}
        devices = await navigator.mediaDevices.enumerateDevices();
        list = devices.filter((d) => d.kind === 'videoinput');
      }
      setCams(list);
      return list;
    } catch { return []; }
  }

  function pickUsbId(list: MediaDeviceInfo[]): string {
    // Preferir cámara guardada válida en ESTE dispositivo. No rechazar cámaras integradas:
    // en laptops/móviles es la cámara correcta; el backend USB es solo fallback del tótem.
    let saved: { id?: string; label?: string } = {};
    try { saved = JSON.parse(localStorage.getItem('totem.faceCam') || '{}'); } catch {}
    const byId = saved.id ? list.find((c) => c.deviceId === saved.id) : undefined;
    if (byId) return byId.deviceId;
    const byLabel = saved.label ? list.find((c) => c.label && c.label === saved.label) : undefined;
    if (byLabel) return byLabel.deviceId;
    const front = list.find((c) => /front|user|frontal|delantera/i.test(c.label));
    if (front) return front.deviceId;
    return list[0]?.deviceId || '';
  }

  async function startCamera(requestedId?: string) {
    try {
      if (streamRef.current) return;
      const list = await listCameras();
      const deviceId = requestedId || camId || pickUsbId(list);
      if (deviceId) setCamId(deviceId);
      const constraints: MediaStreamConstraints = deviceId
        ? { video: { deviceId: { exact: deviceId }, width: { ideal: 960 }, height: { ideal: 540 } }, audio: false }
        : { video: { width: { ideal: 960 }, height: { ideal: 540 }, facingMode: 'user' }, audio: false };
      let st: MediaStream;
      try { st = await navigator.mediaDevices.getUserMedia(constraints); }
      catch (err: any) {
        const errName = (err.name || '').toString();
        if (errName === 'NotAllowedError' || errName === 'NotFoundError' || errName === 'NotReadableError') {
          setMsg('No se pudo acceder a la cámara: se denegó el permiso o no se encontró el dispositivo. ' +
            'Por favor, habilita los permisos de cámara en tu navegador o usa el acceso TOTP.');
        } else if (!window.isSecureContext || errName === 'SecurityError') {
          setMsg('La cámara requiere un entorno seguro (HTTPS o localhost). Usa acceso TOTP o invitado.');
        } else {
          setMsg('No se pudo acceder a la cámara: ' + (err.message || err.name) + '. Usa TOTP o invitado.');
        }
        return;
      }
      const track = st.getVideoTracks()[0];
      const label = track?.label ?? '';
      setCamLabel(label);
      const prev = streamRef.current as MediaStream | null;
      if (prev) prev.getTracks().forEach((t: MediaStreamTrack) => t.stop());
      streamRef.current = st;
      for (let i = 0; i < 12 && !videoRef.current; i++) await new Promise((r) => setTimeout(r, 80));
      if (videoRef.current) { videoRef.current.srcObject = st; await videoRef.current.play().catch(() => {}); }
      try { localStorage.setItem('totem.faceCam', JSON.stringify({ id: track?.getSettings().deviceId || deviceId, label })); } catch {}
    } catch {
      setMsg('Error inesperado al iniciar la cámara. Por favor, usa TOTP o acceso invitado.');
    }
  }

  async function entrarFaceBackend(): Promise<boolean> {
    // La cámara USB del backend es física del tótem: solo tiene sentido en el kiosco local.
    // Desde otra PC/navegador remoto se debe usar la cámara del propio dispositivo.
    const host = window.location.hostname;
    const esLocal = host === 'localhost' || host === '127.0.0.1' || host === '::1' || host === '0.0.0.0';
    if (!esLocal) return false;
    setMsg('Capturando con la cámara USB del tótem...');
    try {
      const res = await postJSON('/api/auth/face/login-camera', {});
      const preview = String(res.preview_image || res.frame_image || '');
      if (preview) setFacePreview(preview);
      if (res.success && res.token) {
        faceScanRef.current = false;
        localStorage.setItem('totem.token', String(res.token));
        stopCamera();
        onSuccess?.(String(res.token));
        return true;
      }
      // Servidor respondió error: mostrar res.error de forma acción
      const status = String(res.httpStatus || res.status || '');
      if (status.startsWith('4')) {
        setMsg('Error de validación en el tótem: ' + (res.error || 'Datos inválidos.'));
      } else if (status.startsWith('5')) {
        setMsg('Error del servidor en el tótem: ' + (res.error || 'Intenta más tarde.'));
      } else if (res.reason) {
        setMsg(String(res.reason));
      } else {
        setMsg('No se pudo iniciar sesión con la cámara del tótem. Usa TOTP o invitado.');
      }
    } catch {
      setMsg('No se pudo contactar con el tótem. Verifica la conexión o usa TOTP/invitado.');
    }
    return false;
  }

  async function entrarFace(_auto = false) {
    if (faceScanRef.current) return;
    setBusy(true); setMsg('Mira a la cámara y mantente quieto...');
    try {
      await startCamera();
      await new Promise((r) => setTimeout(r, 1200));
      const track = streamRef.current?.getVideoTracks()[0];
      // No forzar cámara backend por ser "integrada": en laptops/móviles es la cámara correcta.
      // El backend USB del tótem se usa solo si no hay cámara de navegador disponible.
      if (!track) {
        if (await entrarFaceBackend()) return;
      }
      faceScanRef.current = true;
      let attempts = 0; let stable = 0; let backendTried = false;
      while (faceScanRef.current && attempts < 60) {
        attempts += 1;
        if (!videoRef.current || !streamRef.current) {
          if (!backendTried) { backendTried = true; if (await entrarFaceBackend()) return; }
          break;
        }
        const img = captureFrame(videoRef.current);
        if (img) {
          const res = await postJSON('/api/auth/face/analyze', { image: img });
          const preview = String(res.preview_image || res.frame_image || '');
          if (preview) setFacePreview(preview);
          if (res.ok && res.face_image) {
            stable += 1;
            if (stable < 3) { setMsg(`Rostro detectado. Mantente quieto... ${stable}/3`); }
            else {
              const login = await postJSON('/api/auth/face', { face_image: String(res.face_image), face_embedding: String(res.embedding || '') });
              if (login.token) {
                faceScanRef.current = false;
                localStorage.setItem('totem.token', String(login.token));
                stopCamera();
                onSuccess?.(String(login.token));
                return;
              }
              stable = 0;
              setMsg('Rostro no reconocido. Intentando de nuevo...');
              await new Promise((r) => setTimeout(r, 700));
            }
          } else {
            // Servidor respondió con error (400/401/403/5xx): mostrar res.error de forma clara
            const status = String(res.httpStatus || res.status || '');
            if (status.startsWith('4')) {
              setMsg('Error de validación: ' + (res.error || 'Datos inválidos. Por favor, intenta de nuevo.'));
            } else if (status.startsWith('5')) {
              setMsg('Error del servidor: ' + (res.error || 'Error interno. Intenta de nuevo más tarde.'));
            } else {
              setMsg((res.error || 'Mira a la cámara y mantente quieto...'));
            }
            stable = 0;
          }
        }
        // Fallback a cámara USB del tótem solo si el navegador no logra detectar nada útil.
        if (!backendTried && attempts === 18 && stable === 0) { backendTried = true; if (await entrarFaceBackend()) return; }
        await new Promise((r) => setTimeout(r, 350));
      }
      if (faceScanRef.current) setMsg('No se pudo verificar el rostro. Usa TOTP o intenta de nuevo.');
    } finally { faceScanRef.current = false; setBusy(false); }
  }

  async function entrarInvitado() {
    setBusy(true); setMsg('');
    try {
      stopCamera();
      const r = await postJSON('/api/auth/guest', {});
      if (r.token) {
        localStorage.setItem('totem.token', String(r.token));
        // Un invitado que nunca vio el recorrido se trata como usuario nuevo:
        // Laura lo recibe y le pregunta si quiere el tutorial.
        try { if (localStorage.getItem('totem.tutorial.offered') !== '1') localStorage.setItem('totem.welcome.new', '1'); } catch {}
        onSuccess?.(String(r.token));
      }
      else setMsg(String(r.error || 'No se pudo entrar como invitado'));
    } catch {
      setMsg('No se pudo entrar como invitado. Revisa la conexión con el tótem.');
    } finally { setBusy(false); }
  }

  async function entrar() {
    if (!/^\d{6}$/.test(code.trim())) { setMsg(t.needCode); return; }
    setBusy(true); setMsg('');
    try {
      const res = await postJSON('/api/auth/2fa/login', { code: code.trim() });
      if (res.token) { localStorage.setItem('totem.token', String(res.token)); onSuccess?.(String(res.token)); return; }
      // Servidor respondió error HTTP: mostrar mensajeacciónable
      const status = String(res.httpStatus || res.status || '');
      if (status.startsWith('4')) {
        setMsg('Error de validación: ' + (res.error || 'Código inválido o sesión expirada.'));
      } else if (status.startsWith('5')) {
        setMsg('Error del servidor: ' + (res.error || 'Intenta más tarde.'));
      } else {
        setMsg(String(res.error || t.badCode));
      }
    } catch {
      setMsg('Error de conexión con el servidor. Revisa la red e intenta de nuevo.');
    } finally { setBusy(false); }
  }

  async function entrarDev() {
    if (!devCode.trim()) { setMsg('Ingresa el código directo.'); return; }
    setBusy(true); setMsg('');
    try {
      const res = await postJSON('/api/auth/dev', { code: devCode.trim() });
      if (res.token) { localStorage.setItem('totem.token', String(res.token)); onSuccess?.(String(res.token)); return; }
      setMsg(String(res.error || 'Código directo inválido.'));
    } finally { setBusy(false); }
  }

  async function captureFaceRegister(): Promise<boolean> {
    const scanId = ++regScanId.current;
    const deadline = Date.now() + 20000;
    let stable = 0;
    while (scanId === regScanId.current && Date.now() < deadline) {
      if (!videoRef.current || !streamRef.current) break;
      const img = captureFrame(videoRef.current);
      if (img) {
        const res = await postJSON('/api/auth/face/analyze', { image: img, save_embedding: true });
        const preview = String(res.preview_image || res.frame_image || '');
        if (preview) setFacePreview(preview);
        if (res.ok && res.face_image) {
          stable += 1;
          if (stable < 2) { setReg((r) => ({ ...r, msg: `Rostro detectado. Mantente quieto... ${stable}/2` })); }
          else {
            setReg((r) => ({ ...r, faceImage: String(res.face_image), faceEmbedding: String(res.embedding || ''), msg: 'Rostro capturado correctamente.' }));
            return true;
          }
        } else { stable = 0; setReg((r) => ({ ...r, msg: String(res.error || 'Mira a la cámara...') })); }
      }
      await new Promise((r) => setTimeout(r, 350));
    }
    return false;
  }

  async function startFaceAutoCapture() {
    if (busy || reg.faceImage) return;
    setBusy(true); setCapturando(true); notificarLaura(true);
    setMsg(''); setReg((r) => ({ ...r, msg: 'Abriendo cámara...' }));
    try {
      await startCamera();
      // La vista previa queda visible: Laura no se superpone mientras se capta.
      await new Promise((r) => setTimeout(r, 900));
      await captureFaceRegister();
    } finally {
      setCapturando(false);
      notificarLaura(false);
      setBusy(false);
    }
  }

  async function solicitarCrear() {
    if (creadoRef.current || creandoRef.current) return;
    const nombre = reg.nombre.trim(); const apellido = reg.apellido.trim(); const cedula = reg.cedula.trim();
    if (!nombre || !apellido) { setReg((r) => ({ ...r, msg: 'Escribe nombre y apellido.' })); return; }
    if (!cedula) { setReg((r) => ({ ...r, msg: 'Escribe tu cédula.' })); return; }
    if (!reg.faceImage && !reg.faceEmbedding) { setReg((r) => ({ ...r, msg: 'Debes capturar tu rostro antes de crear la cuenta.' })); void startFaceAutoCapture(); return; }
    // Sólo abre la revisión: la foto se muestra aquí y el alta espera al botón.
    confirmCreateRef.current = true; setConfirmCreate(true);
    document.dispatchEvent(new CustomEvent('totem:lock-action', { detail: { action: 'show-confirm' } }));
  }

  async function crear() {
    if (creandoRef.current || creadoRef.current) return;
    creandoRef.current = true;
    setBusy(true); setReg((r) => ({ ...r, msg: '' }));
    try {
      const res = await postJSON('/api/auth/register', { name: reg.nombre.trim(), last_name: reg.apellido.trim(), cedula: reg.cedula.trim(), face_image: reg.faceImage, face_embedding: reg.faceEmbedding });
      // El backend responde 201 con el usuario creado; versiones anteriores no
      // incluían `success`, así que también aceptamos `user` como confirmación.
      if (res.success === true || !!res.user) {
        creadoRef.current = true;
        confirmCreateRef.current = false; setConfirmCreate(false);
        // La cuenta recién creada se marca como nueva para que Laura la reciba
        // por su nombre y le ofrezca el tutorial una sola vez.
        try { localStorage.setItem('totem.welcome.new', '1'); } catch {}
        // Intentar login facial automático
        try {
          const login = await postJSON('/api/auth/face', { face_image: reg.faceImage, face_embedding: reg.faceEmbedding });
          if (login.token) { localStorage.setItem('totem.token', String(login.token)); stopCamera(); onSuccess?.(String(login.token)); return; }
        } catch {}
        setReg({ nombre: '', apellido: '', cedula: '', code: '', qr: '', uri: '', id: '', msg: '', faceImage: '', faceEmbedding: '' });
        setModo('entrar'); setFaceLogin(true); setMsg('Cuenta creada. Entra con tu rostro.');
      } else { setReg((r) => ({ ...r, msg: String(res.error ?? 'Error al crear cuenta') })); }
    } finally { creandoRef.current = false; setBusy(false); }
  }

  startFaceAutoCaptureRef.current = startFaceAutoCapture;
  solicitarCrearRef.current = async () => { await solicitarCrear(); };
  crearRef.current = crear;
  entrarInvitadoRef.current = entrarInvitado;

  return (
    <section className="lock-screen" aria-labelledby="lock-title" aria-describedby="lock-help" data-lock-ui="1">
      <div className="nx-ambient" aria-hidden="true" style={{ zIndex: -1 }}>
        <div className="nx-ambient-lines">
          <svg viewBox="0 0 1000 700" preserveAspectRatio="none" aria-hidden="true">
            <path d="M-40 520 C 180 430, 320 610, 560 470 S 860 300, 1040 380" />
            <path d="M-40 250 C 220 330, 380 120, 620 250 S 880 420, 1040 300" />
            <path d="M120 720 C 260 520, 460 640, 700 420 S 920 260, 1080 340" />
            <circle cx="560" cy="470" r="4" />
            <circle cx="620" cy="250" r="3" />
          </svg>
        </div>
      </div>
      <div className="lock-card glass-panel nx-panel" style={{ overflowY: 'auto' }}>
        <div className="nx-lock-rail" aria-hidden="true" style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12 }}>
          <span className="nx-eyebrow">RoutApp Parada — Acceso</span>
          <span className="nx-chip"><span style={{ color: '#3b9eff' }}>●</span> En servicio</span>
        </div>
        <div className="lock-brand">
          <div className="nx-lock-mark" onClick={() => devEnabled && setDevOpen((v) => !v)} style={{ cursor: devEnabled ? 'pointer' : 'default' }} aria-hidden="true"><Logo /></div>
          <div style={{ flex: 1 }}>
            <span className="nx-eyebrow" aria-hidden="true">Identidad</span>
            <h1 id="lock-title" className="nx-title">{t.title}</h1>
            <p>{t.sub}</p>
          </div>
        </div>

        <p id="lock-help" className="lock-help nx-panel" role="note">
          <span aria-hidden="true">👁</span>
          <span><strong>{lang === 'es' ? 'Cómo entrar:' : 'How to sign in:'}</strong> {t.help}</span>
        </p>

        <span className="nx-label" aria-hidden="true">Método de acceso</span>
        <div className="lock-tabs" role="tablist" aria-label={lang === 'es' ? 'Elige entrar o crear cuenta' : 'Choose sign in or create account'}>
          <button type="button" role="tab" aria-selected={modo === 'entrar'} className={`lock-tab${modo === 'entrar' ? ' is-on' : ''}`} onClick={() => { stopCamera(); setModo('entrar'); setMsg(''); setFacePreview(''); }}>{t.enter}</button>
          <button type="button" role="tab" aria-selected={modo === 'crear'} className={`lock-tab${modo === 'crear' ? ' is-on' : ''}`} onClick={() => { stopCamera(); setModo('crear'); setMsg(''); setFacePreview(''); setReg((r)=>({...r, faceImage:'', faceEmbedding:'', msg:''})); }}>{t.create}</button>
        </div>

        {modo === 'entrar' ? (
          <div className="lock-body" role="tabpanel">
            {guestPrompt ? (
              <div className="lock-guest glass-panel nx-panel" data-lock-option="guest">
                <span className="nx-eyebrow" aria-hidden="true">Invitado / Free pass</span>
                <strong>{lang === 'es' ? '¿Quieres entrar como invitado?' : 'Enter as a guest?'}</strong>
                <p>{lang === 'es'
                  ? 'Puedes explorar el tótem sin registrarte. El registro es opcional. Laura también puede ayudarte por voz.'
                  : 'You can explore the totem without signing up. Registration is optional. Laura can also help by voice.'}</p>
                <div className="lock-guest-row">
                  <button type="button" className="lock-btn nx-btn-primary" data-lock-action="guest" onClick={() => void entrarInvitado()} disabled={busy}>
                    {lang === 'es' ? 'Entrar como invitado' : 'Enter as guest'}
                  </button>
                  <button type="button" className="lock-tab is-on" data-lock-action="login" onClick={()=>{ setGuestPrompt(false); autoFaceRef.current = false; }}>
                    {t.enter}
                  </button>
                </div>
                <span className="nx-label" aria-hidden="true">{lang === 'es' ? 'Acceso seguro' : 'Secure access'}</span>
                <div className="lock-tabs" role="group" aria-label={lang === 'es' ? 'Acceso con rostro o código TOTP' : 'Face or TOTP access'}>
                  <button
                    type="button"
                    className="lock-tab"
                    data-lock-action="face"
                    onClick={() => { setGuestPrompt(false); setFaceLogin(true); setMsg(''); setFacePreview(''); autoFaceRef.current = false; void entrarFace(true); }}
                    disabled={busy}
                  >
                    <span aria-hidden="true">👁</span> {lang === 'es' ? 'Rostro' : 'Face'}
                  </button>
                  <button
                    type="button"
                    className="lock-tab"
                    data-lock-action="totp"
                    onClick={() => { setGuestPrompt(false); setFaceLogin(false); stopCamera(); setMsg(''); setFacePreview(''); }}
                    disabled={busy}
                  >
                    <span aria-hidden="true">⌨</span> TOTP
                  </button>
                </div>
              </div>
            ) : <>
            <span className="nx-label" aria-hidden="true">Verificación</span>
            <div className="lock-tabs" role="tablist" aria-label="Método de acceso">
              <button type="button" role="tab" aria-selected={faceLogin} className={`lock-tab${faceLogin ? ' is-on' : ''}`} onClick={() => { setFaceLogin(true); setMsg(''); setFacePreview(''); void entrarFace(true); }}>Rostro</button>
              <button type="button" role="tab" aria-selected={!faceLogin} className={`lock-tab${!faceLogin ? ' is-on' : ''}`} onClick={() => { setFaceLogin(false); stopCamera(); setMsg(''); setFacePreview(''); }}>TOTP</button>
            </div>
            {!faceLogin ? (
              <>
                <label className="lock-field"><span className="nx-label">{t.code}</span>
                  <input value={code} readOnly inputMode="numeric" autoComplete="one-time-code" className="lock-code" placeholder="000000" />
                </label>
                <NumericKeypad value={code} onChange={setCode} disabled={busy} />
                <button type="button" className="lock-btn nx-btn-primary" onClick={entrar} disabled={busy || code.length !== 6}>{t.signin}</button>
              </>
            ) : (
              <>
                <div className="lock-face-area">
                  <span className="nx-label" aria-hidden="true">Cámara / en vivo</span>
                  <div className="lock-face-box nx-panel">
                    <video ref={videoRef} autoPlay playsInline muted className="lock-face-video" />
                    {facePreview ? <img src={facePreview} alt="Captura de verificación" className="lock-face-overlay" /> : null}
                    {!streamRef.current && !facePreview ? <div className="lock-face-placeholder">Vista previa de cámara</div> : null}
                    <div aria-hidden="true" style={{ position: 'absolute', inset: '18% 26%', borderRadius: '50%', border: '1px solid rgba(0,115,255,0.65)', boxShadow: '0 0 0 1px rgba(3,9,16,0.25), inset 0 0 30px rgba(59,158,255,0.14)', pointerEvents: 'none' }} />
                    <span className="nx-label" aria-hidden="true" style={{ position: 'absolute', left: 12, bottom: 10, color: 'var(--nx-accent)' }}>LIVE / ROSTRO</span>
                  </div>
                  {cams.length > 1 ? (
                    <select className="lock-field" value={camId} onChange={(e) => { setCamId(e.target.value); void startCamera(e.target.value); }} style={{ width: '100%', padding: 8, borderRadius: 10 }}>
                      {cams.map((c) => <option key={c.deviceId} value={c.deviceId}>{c.label || `Cámara ${c.deviceId.slice(0,6)}`}</option>)}
                    </select>
                  ) : null}
                  {camLabel ? <p style={{ margin: 0, fontSize: 11, opacity: 0.7 }}>Navegador: {camLabel}</p> : null}
                  <div className="lock-face-result-meta">
                    <span className="nx-label" aria-hidden="true">Resultado</span>
                    <strong>{facePreview ? 'Captura de verificación' : 'Cámara lista'}</strong>
                    <span>{facePreview ? 'Si el rostro coincide, iniciarás sesión.' : 'Mira a la cámara y mantente quieto.'}</span>
                  </div>
                </div>
                <div style={{ display: 'flex', gap: 8 }}>
                  <button type="button" className="lock-btn nx-btn-ghost" style={{ flex: 1 }} onClick={() => void entrarFace(false)} disabled={busy}>{busy ? 'Verificando...' : 'Reintentar verificación'}</button>
                  {busy ? <button type="button" className="lock-btn nx-btn-ghost" style={{ flex: 0.7 }} onClick={() => { faceScanRef.current = false; setBusy(false); setMsg('Búsqueda cancelada.'); }}>Cancelar</button> : null}
                </div>
                <button type="button" className="lock-btn nx-btn-primary" style={{ marginTop: 10, width: '100%', opacity: .92 }} onClick={() => void entrarInvitado()} disabled={busy}>Entrar como invitado</button>
              </>
            )}
            </>}
            {devEnabled && devOpen ? (
              <div className="lock-dev nx-panel" style={{ marginTop: 10 }}>
                <span className="nx-label" aria-hidden="true">Modo técnico</span>
                <label className="lock-field"><span className="nx-label">Acceso directo</span><input value={devCode} onChange={(e) => setDevCode(e.target.value)} autoComplete="off" /></label>
                <button type="button" className="lock-btn nx-btn-primary" onClick={entrarDev} disabled={busy}>Entrar directo</button>
              </div>
            ) : null}
            {msg ? <div className="lock-msg is-error" role="status" aria-live="assertive">Aviso: {msg}</div> : null}
          </div>
        ) : (
          <div className="lock-body" role="tabpanel">
            <span className="nx-label" aria-hidden="true">Datos del pasajero</span>
            <label className="lock-field"><span className="nx-label">Nombre</span><input value={reg.nombre} onChange={(e) => setReg((r) => ({ ...r, nombre: e.target.value }))} autoComplete="given-name" /></label>
            <label className="lock-field"><span className="nx-label">Apellido</span><input value={reg.apellido} onChange={(e) => setReg((r) => ({ ...r, apellido: e.target.value }))} autoComplete="family-name" /></label>
            <label className="lock-field"><span className="nx-label">Cédula</span><input value={reg.cedula} onChange={(e) => setReg((r) => ({ ...r, cedula: e.target.value }))} inputMode="numeric" /></label>
            <div className="lock-face-area" data-camera={capturando ? '1' : undefined}>
              <span className="nx-label" aria-hidden="true">Rostro</span>
              <div className="lock-face-box nx-panel">
                <video ref={videoRef} autoPlay playsInline muted className="lock-face-video" />
                {facePreview ? <img src={facePreview} alt="Rostro capturado" className="lock-face-overlay" /> : null}
                {!streamRef.current && !facePreview ? <div className="lock-face-placeholder">Vista previa de cámara</div> : null}
                <div aria-hidden="true" style={{ position: 'absolute', inset: '18% 26%', borderRadius: '50%', border: '1px solid rgba(0,115,255,0.65)', boxShadow: '0 0 0 1px rgba(3,9,16,0.25), inset 0 0 30px rgba(59,158,255,0.14)', pointerEvents: 'none' }} />
                <span className="nx-label" aria-hidden="true" style={{ position: 'absolute', left: 12, bottom: 10, color: 'var(--nx-accent)' }}>CAPTURA / ROSTRO</span>
              </div>
              <div style={{ display: 'flex', gap: 8, justifyContent: 'center', flexWrap: 'wrap' }}>
                <button type="button" className="lock-btn nx-btn-primary" style={{ flex: '1 1 120px' }} onClick={() => void startFaceAutoCapture()} disabled={busy}>Activar cámara</button>
                <button type="button" className="lock-btn nx-btn-ghost" style={{ flex: '1 1 120px' }} onClick={() => { setReg((r)=>({ ...r, faceImage: '', faceEmbedding: '', msg: '' })); setFacePreview(''); void startFaceAutoCapture(); }} disabled={busy}>Reintentar</button>
              </div>
              {cams.length > 1 ? (
                <select className="lock-field" value={camId} onChange={(e) => { setCamId(e.target.value); void startCamera(e.target.value); }} style={{ width: '100%', padding: 8, borderRadius: 10 }}>
                  {cams.map((c) => <option key={c.deviceId} value={c.deviceId}>{c.label || `Cámara ${c.deviceId.slice(0,6)}`}</option>)}
                </select>
              ) : null}
              <div className="lock-face-result-meta">
                <span className="nx-label" aria-hidden="true">{reg.faceImage ? 'Captura lista' : 'Pendiente'}</span>
                <strong>{reg.faceImage ? 'Rostro capturado' : 'Captura facial obligatoria'}</strong>
                <span>{reg.faceImage ? 'Rostro listo para asociar a tu cuenta.' : (reg.msg || 'Mira a la cámara, buena luz, mantente quieto.')}</span>
              </div>
            </div>
            <button type="button" className="lock-btn nx-btn-primary" onClick={solicitarCrear} disabled={busy}>{t.createBtn}</button>
            {reg.msg ? <div className="lock-msg is-error" role="status" aria-live="assertive">Aviso: {reg.msg}</div> : null}
          </div>
        )}
        <div className="lock-foot">
          <img
            src="/parada/assets/mincyt.webp"
            alt="MincyT — Ministerio del Poder Popular para Ciencia y Tecnología"
            width={52}
            height={51}
            loading="lazy"
            decoding="async"
          />
          <img
            src="/parada/assets/RutApp-Large.png"
            alt="RoutApp Parada"
            className="lock-foot-brand"
            width={900}
            height={297}
            loading="lazy"
            decoding="async"
          />
        </div>
      </div>
      {confirmCreate ? (
        <div className="lock-modal-backdrop" role="dialog" aria-modal="true" aria-label={lang === 'en' ? 'Confirm account creation' : 'Confirmar creación de cuenta'}>
          <div className="lock-modal glass-panel nx-panel anim-fade-in-scale">
            <div style={{ display: 'grid', gap: 6 }}>
              <span className="nx-eyebrow" aria-hidden="true">Revisión final</span>
              <h2 className="nx-title" style={{ margin: 0, fontSize: 28 }}>{lang === 'en' ? 'Create account' : 'Crear cuenta'}</h2>
            </div>
            <p style={{ margin: 0, fontSize: 15, opacity: 0.9 }}>
              {lang === 'en' ? 'Your account will be created with these details and this photo:' : 'Se creará tu cuenta con estos datos y esta foto:'}
            </p>
            <div className="lock-confirm-preview">
              <img src={reg.faceImage || facePreview} alt={lang === 'en' ? 'Photo captured for registration' : 'Foto tomada para el registro'} />
              <span>{lang === 'en' ? 'Face photo captured for registration' : 'Foto del rostro tomada para el registro'}</span>
            </div>
            <div className="lock-modal-card">
              <div><span className="nx-label">{lang === 'en' ? 'Name:' : 'Nombre:'}</span> <strong>{reg.nombre} {reg.apellido}</strong></div>
              <div><span className="nx-label">{lang === 'en' ? 'ID:' : 'Cédula:'}</span> <strong>{reg.cedula}</strong></div>
            </div>
            {reg.msg ? <div className="lock-msg is-error" role="status" aria-live="assertive">{reg.msg}</div> : null}
            <div style={{ display: 'flex', gap: 10 }}>
              <button type="button" className="lock-tab nx-btn-ghost" style={{ flex: 1 }} onClick={() => { confirmCreateRef.current = false; setConfirmCreate(false); document.dispatchEvent(new CustomEvent('totem:lock-action', { detail: { action: 'cancel-create' } })); }} disabled={busy}>
                {lang === 'en' ? 'Cancel' : 'Cancelar'}
              </button>
              <button type="button" className="lock-btn nx-btn-primary" style={{ flex: 1 }} onClick={() => document.dispatchEvent(new CustomEvent('totem:lock-action', { detail: { action: 'confirm-create' } }))} disabled={busy}>
                {busy ? (lang === 'en' ? 'Creating…' : 'Creando…') : (lang === 'en' ? 'Confirm' : 'Confirmar')}
              </button>
            </div>
          </div>
        </div>
      ) : null}
    </section>
  );
}
