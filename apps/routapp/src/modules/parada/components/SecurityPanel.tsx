import { useEffect, useState } from 'react';
import { useAuth } from '../../../auth/AuthContext';
import type { Lang } from '../data/types';
import { TOOL_LABELS } from '../data/tools';
import { Portal } from './Portal';

const TOKEN_KEY = 'totem.token';

type Me = { name?: string; cedula?: string; totp_confirmed?: boolean; totp_algorithm?: string; face_id_enabled?: boolean; has_face_image?: boolean };

const T: Record<Lang, Record<string, string>> = {
  es: { title: 'Seguridad', account: 'Sesión de', anon: 'Sin sesión', signOut: 'Salir', note: 'Tu cuenta está protegida.', close: 'Cerrar', cedula: 'Cédula', face: 'Rostro', totp: 'TOTP', active: 'Activo', inactive: 'No activo', enableTotp: 'Activar TOTP', scan: 'Escanea el QR con tu app de verificación e ingresa el código.', code: 'Código de 6 dígitos', confirm: 'Confirmar TOTP', cancel: 'Cancelar', algorithm: 'Algoritmo', removeTotp: 'Quitar TOTP', removed: 'TOTP eliminado.', removeConfirm: '¿Quitar TOTP de esta cuenta?' },
  en: { title: 'Security', account: 'Signed in as', anon: 'No session', signOut: 'Sign out', note: 'Your account is protected.', close: 'Close', cedula: 'ID', face: 'Face', totp: 'TOTP', active: 'Active', inactive: 'Inactive', enableTotp: 'Enable TOTP', scan: 'Scan the QR with your authenticator app and enter the code.', code: '6-digit code', confirm: 'Confirm TOTP', cancel: 'Cancel', algorithm: 'Algorithm', removeTotp: 'Remove TOTP', removed: 'TOTP removed.', removeConfirm: 'Remove TOTP from this account?' },
  zh: { title: '安全', account: '当前用户', anon: '无会话', signOut: '退出', note: '您的账户受保护。', close: '关闭', cedula: '身份证', face: '人脸', totp: 'TOTP', active: '已启用', inactive: '未启用', enableTotp: '启用 TOTP', scan: '用验证应用扫描二维码并输入代码。', code: '6位代码', confirm: '确认 TOTP', cancel: '取消', algorithm: '算法', removeTotp: '移除 TOTP', removed: 'TOTP 已移除。', removeConfirm: '移除此账户的 TOTP？' },
  ru: { title: 'Безопасность', account: 'Сессия', anon: 'Нет сессии', signOut: 'Выйти', note: 'Ваш аккаунт защищён.', close: 'Закрыть', cedula: 'Удостоверение', face: 'Лицо', totp: 'TOTP', active: 'Активно', inactive: 'Неактивно', enableTotp: 'Включить TOTP', scan: 'Отсканируйте QR и введите код.', code: '6-значный код', confirm: 'Подтвердить TOTP', cancel: 'Отмена', algorithm: 'Алгоритм', removeTotp: 'Удалить TOTP', removed: 'TOTP удалён.', removeConfirm: 'Удалить TOTP для этой учетной записи?' },
  fa: { title: 'امنیت', account: 'نشست', anon: 'بدون نشست', signOut: 'خروج', note: 'حساب شما محافظت شده است.', close: 'بستن', cedula: 'شناسه', face: 'چهره', totp: 'TOTP', active: 'فعال', inactive: 'غیرفعال', enableTotp: 'فعال کردن TOTP', scan: 'QR را اسکن و کد را وارد کنید.', code: 'کد ۶ رقمی', confirm: 'تایید TOTP', cancel: 'لغو', algorithm: 'الگوریتم', removeTotp: 'حذف TOTP', removed: 'TOTP حذف شد.', removeConfirm: 'TOTP این حساب حذف شود؟' },
  tr: { title: 'Güvenlik', account: 'Oturum', anon: 'Oturum yok', signOut: 'Çıkış', note: 'Hesabınız korunuyor.', close: 'Kapat', cedula: 'Kimlik', face: 'Yüz', totp: 'TOTP', active: 'Aktif', inactive: 'Pasif', enableTotp: 'TOTP etkinleştir', scan: 'QR kodu tarayın ve kodu girin.', code: '6 haneli kod', confirm: 'TOTP onayla', cancel: 'İptal', algorithm: 'Algoritma', removeTotp: 'TOTP kaldır', removed: 'TOTP kaldırıldı.', removeConfirm: 'Bu hesaptan TOTP kaldırılsın mı?' },
  pt: { title: 'Segurança', account: 'Sessão de', anon: 'Sem sessão', signOut: 'Sair', note: 'Sua conta está protegida.', close: 'Fechar', cedula: 'Cédula', face: 'Rosto', totp: 'TOTP', active: 'Ativo', inactive: 'Inativo', enableTotp: 'Ativar TOTP', scan: 'Escaneie o QR com seu app autenticador e digite o código.', code: 'Código de 6 dígitos', confirm: 'Confirmar TOTP', cancel: 'Cancelar', algorithm: 'Algoritmo', removeTotp: 'Remover TOTP', removed: 'TOTP removido.', removeConfirm: 'Remover TOTP desta conta?' },
};

function NumericKeypad({ value, onChange, disabled }: { value: string; onChange: (v: string) => void; disabled?: boolean }) {
  const keys = ['1','2','3','4','5','6','7','8','9','C','0','⌫'];
  return (
    <div className="totp-keypad" aria-label="Teclado numérico">
      {keys.map((k) => (
        <button
          key={k}
          type="button"
          className="totp-key"
          disabled={disabled}
          onClick={() => {
            if (k === 'C') onChange('');
            else if (k === '⌫') onChange(value.slice(0, -1));
            else if (value.length < 6) onChange(value + k);
          }}
        >{k}</button>
      ))}
    </div>
  );
}

/** Sección de seguridad: sesión actual, estado de rostro/TOTP y activación TOTP. */
export function SecurityPanel({ lang }: { lang: Lang }) {
  const { user: unifiedUser } = useAuth();
  const [open, setOpen] = useState(false);
  const [me, setMe] = useState<Me | null>(null);
  const [qr, setQr] = useState('');
  const [code, setCode] = useState('');
  const [msg, setMsg] = useState('');
  const [busy, setBusy] = useState(false);
  const [alg, setAlg] = useState<'SHA1'|'SHA256'|'SHA512'>('SHA1');
  const t = T[lang] ?? T.es;

  async function loadMe() {
    const tok = localStorage.getItem(TOKEN_KEY);
    try {
      const r = await fetch('/api/auth/me', {
        credentials: 'include',
        headers: tok ? { Authorization: `Bearer ${tok}` } : {},
      });
      const d = r.ok ? await r.json() : null;
      const u = d?.user;
      if (u) {
        setMe({
          name: u.name || `${u.nombres || ''} ${u.apellidos || ''}`.trim() || unifiedUser?.correo,
          cedula: u.cedula,
          totp_confirmed: u.totp_confirmed,
          totp_algorithm: u.totp_algorithm,
          face_id_enabled: u.face_id_enabled,
          has_face_image: u.has_face_image,
        });
        return;
      }
    } catch { /* fallback to unifiedUser */ }
    if (unifiedUser) {
      setMe({
        name: `${unifiedUser.nombres} ${unifiedUser.apellidos}`.trim() || unifiedUser.correo,
        cedula: unifiedUser.cedula,
      });
    } else {
      setMe(null);
    }
  }

  useEffect(() => { if (open) void loadMe(); }, [open]);

  useEffect(() => {
    const abrir = () => setOpen(true);
    document.addEventListener('totem:security-panel', abrir);
    return () => document.removeEventListener('totem:security-panel', abrir);
  }, []);

  function solicitarSalir() {
    setOpen(false);
    document.dispatchEvent(new CustomEvent('totem:logout-request'));
  }

  async function setupTotp() {
    const tok = localStorage.getItem(TOKEN_KEY);
    if (!tok) return;
    setBusy(true); setMsg('');
    try {
      const r = await fetch(`/api/auth/totp/setup?algorithm=${encodeURIComponent(alg)}`, { headers: { Authorization: `Bearer ${tok}` } });
      const d = await r.json().catch(() => ({}));
      if (r.ok && d.qr_png_data_url) setQr(String(d.qr_png_data_url));
      else setMsg(String(d.error ?? 'Error'));
    } finally { setBusy(false); }
  }

  async function confirmTotp() {
    const tok = localStorage.getItem(TOKEN_KEY);
    if (!tok || !/^\d{6}$/.test(code.trim())) return;
    setBusy(true); setMsg('');
    try {
      const r = await fetch('/api/auth/totp/confirm', { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${tok}` }, body: JSON.stringify({ code: code.trim() }) });
      const d = await r.json().catch(() => ({}));
      if (r.ok && d.ok) { setQr(''); setCode(''); setMsg('TOTP activado.'); await loadMe(); }
      else setMsg(String(d.error ?? 'Código inválido'));
    } finally { setBusy(false); }
  }

  async function removeTotp() {
    const tok = localStorage.getItem(TOKEN_KEY);
    if (!tok) return;
    if (!window.confirm(t.removeConfirm)) return;
    setBusy(true); setMsg('');
    try {
      const r = await fetch('/api/auth/totp/remove', { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${tok}` }, body: '{}' });
      const d = await r.json().catch(() => ({}));
      if (r.ok && d.ok) { setQr(''); setCode(''); setMsg(t.removed); await loadMe(); }
      else setMsg(String(d.error ?? 'Error'));
    } finally { setBusy(false); }
  }

  return (
    <>
      <button type="button" data-tut="security" className="toolbar-btn toolbar-btn-label" aria-label={TOOL_LABELS[lang].security} title={TOOL_LABELS[lang].security} aria-expanded={open} aria-haspopup="dialog" onClick={() => setOpen((o) => !o)}>
        <svg viewBox="0 0 24 24" className="w-5 h-5" fill="none" stroke="currentColor" strokeWidth={1.7} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M12 3 5 6v5c0 4.5 3 8.2 7 10 4-1.8 7-5.5 7-10V6l-7-3Z" /><path d="m9 12 2 2 4-4" /></svg>
        <span className="toolbar-btn-text">{TOOL_LABELS[lang].security}</span>
      </button>
      {open ? (
        <Portal>
          <div className="sec-backdrop" onClick={() => setOpen(false)} aria-hidden="true" />
          <aside className="sec-panel glass-panel" role="dialog" aria-modal="true" aria-label={t.title}>
            <div className="sec-head">
              <div className="sec-title"><strong>{t.title}</strong></div>
              <button type="button" className="sec-x" onClick={() => setOpen(false)} aria-label={t.close}>×</button>
            </div>
            <div className="sec-card">
              {me ? (
                <div style={{ display: 'grid', gap: 4 }}>
                  <div>{t.account}: <strong>{me.name}</strong></div>
                  {me.cedula ? <div style={{ fontSize: 12, opacity: 0.85 }}>{t.cedula}: {me.cedula}</div> : null}
                  <div style={{ fontSize: 12, opacity: 0.85 }}>{t.face}: {me.face_id_enabled || me.has_face_image ? t.active : t.inactive}</div>
                  <div style={{ fontSize: 12, opacity: 0.85 }}>{t.totp}: {me.totp_confirmed ? `${t.active} (${me.totp_algorithm || 'SHA1'})` : t.inactive}</div>
                </div>
              ) : t.anon}
            </div>
            {me && !me.totp_confirmed ? (
              !qr ? (
                <div style={{ display: 'grid', gap: 8 }}>
                  <label className="sec-field">
                    <span>{t.algorithm}</span>
                    <select value={alg} onChange={(e) => setAlg(e.target.value as any)} style={{ padding: '9px 10px', borderRadius: 10, border: '1px solid var(--border-subtle)', background: 'var(--bg-card)', color: 'var(--text-primary)' }}>
                      <option value="SHA1">SHA1</option>
                      <option value="SHA256">SHA256</option>
                      <option value="SHA512">SHA512</option>
                    </select>
                  </label>
                  <button type="button" className="sec-btn sec-btn-primary" onClick={setupTotp} disabled={busy}>{t.enableTotp}</button>
                </div>
              ) : (
                <div className="sec-qr">
                  <img src={qr} alt={t.scan} width={180} height={180} />
                  <p>{t.scan}</p>
                  <label className="sec-field">
                    <span>{t.code}</span>
                    <input className="sec-code" value={code} onChange={(e) => setCode(e.target.value.replace(/\D/g, '').slice(0, 6))} inputMode="numeric" autoComplete="one-time-code" readOnly />
                  </label>
                  <NumericKeypad value={code} onChange={setCode} disabled={busy} />
                  <div style={{ display: 'flex', gap: 8 }}>
                    <button type="button" className="sec-btn sec-btn-primary" style={{ flex: 1 }} onClick={confirmTotp} disabled={busy || code.length !== 6}>{t.confirm}</button>
                    <button type="button" className="sec-btn" style={{ flex: 1 }} onClick={() => { setQr(''); setCode(''); }}>{t.cancel}</button>
                  </div>
                </div>
              )
            ) : null}
            {me?.totp_confirmed ? (
              <button type="button" className="sec-btn" onClick={removeTotp} disabled={busy}>{t.removeTotp}</button>
            ) : null}
            {msg ? <p className="sec-msg" role="status" aria-live="polite">{msg}</p> : null}
            <p className="sec-note">{t.note}</p>
            <button type="button" className="sec-btn" onClick={solicitarSalir}>{t.signOut}</button>
          </aside>
        </Portal>
      ) : null}
    </>
  );
}
