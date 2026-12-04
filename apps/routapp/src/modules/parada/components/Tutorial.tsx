import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import type { CSSProperties } from 'react';
import type { Lang } from '../data/types';
import { ADVERTISEMENTS } from '../data/ads';
import { pick } from '../data/i18n';
import { Portal } from './Portal';

interface Step { target?: string; preview?: 'ad'; title: Record<Lang, string>; body: Record<Lang, string> }
interface Box { top: number; left: number; width: number; height: number }

const L = (es: string, en: string, zh: string, ru: string, fa: string, tr: string, pt: string): Record<Lang, string> =>
  ({ es, en, zh, ru, fa, tr, pt });
const normalizeText = (s: string) => s.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').trim();

// Laura habla exactamente este texto y avanza sola cuando termina de narrarlo.
const STEPS: Step[] = [
  {
    title: L('Bienvenido', 'Welcome', '欢迎', 'Добро пожаловать', 'خوش آمدید', 'Hoş geldiniz', 'Bem-vindo'),
    body: L(
      'Voy a recorrerte la pantalla. Yo avanzo sola cuando termino de hablar; tú no tienes que tocar Siguiente.',
      'I will walk you through the screen. I move on by myself when I finish speaking; you do not need to tap Next.',
      '我会带你了解屏幕。我讲完会自己前进，你不需要点“下一步”。',
      'Я проведу вас по экрану. Я перехожу сама, когда заканчиваю говорить; нажимать «Далее» не нужно.',
      'من صفحه را با شما مرور می\u200bکنم. وقتی حرفم تمام شد خودم پیش می\u200bروم؛ نیازی به زدن «بعدی» نیست.',
      'Ekranı gezeceğim. Konuşmam bitince kendiliğinden ilerlerim; İleriye dokunman gerekmez.',
      'Vou percorrer a tela. Avanço sozinha quando termino de falar; você não precisa tocar em Seguinte.'
    )
  },
  {
    title: L('Idiomas', 'Languages', '语言', 'Язык', 'زبان', 'Dil', 'Idiomas'),
    body: L(
      'Puedes cambiar el idioma por voz: dime “cambia el idioma a inglés” o “cambia el lenguaje a español” y lo cambio al instante. Entiendo español, inglés, portugués, chino, ruso, persa y turco. El persa se lee de derecha a izquierda.',
      'You can change the language by voice: say “change language to Spanish” or “switch the interface to English” and I change it right away. I understand Spanish, English, Portuguese, Chinese, Russian, Persian and Turkish. Persian reads right to left.',
      '你可以用语音切换语言：说“换成英语”或“change language to Spanish”，我会马上切换。我支持西语、英语、葡语、中文、俄语、波斯语和土耳其语。',
      'Язык можно менять голосом: скажите «переключи язык на английский» — и я сделаю это сразу. Я понимаю испанский, английский, португальский, китайский, русский, персидский и турецкий.',
      'می\u200bتوانید زبان را با صدا عوض کنید: بگویید «زبان را به انگلیسی تغییر بده» تا بلافاصله عوض کنم. اسپانیایی، انگلیسی، پرتغالی، چینی، روسی، فارسی و ترکی را می\u200bفهمم.',
      'Dili sesle değiştirebilirsin: “dili İngilizceye değiştir” de, hemen değiştireyim. İspanyolca, İngilizce, Portekizce, Çince, Rusça, Farsça ve Türkçe anlarım.',
      'Você pode mudar o idioma por voz: diga “mude o idioma para inglês” e eu mudo na hora. Entendo espanhol, inglês, português, chinês, russo, persa e turco.'
    )
  },
  {
    target: '[data-tut="theme"]',
    title: L('Día / Noche', 'Day / Night', '昼 / 夜', 'День / Ночь', 'روز / شب', 'Gün / Gece', 'Día / Noche'),
    body: L(
      'Este botón cambia entre modo día y noche. En automático seguimos el reloj de Caracas; si quieres, dime “modo noche”.',
      'This button switches day and night mode. Automatic mode follows the Caracas clock; you can say “night mode”.',
      '此按钮切换日间和夜间模式。自动模式跟随加拉加斯时间；也可说“夜间模式”。',
      'Эта кнопка переключает день и ночь. Авто следует за часами Каракаса; можно сказать «ночной режим».',
      'این دکمه روز و شب را عوض می\u200bکند. حالت خودکار ساعت کاراکاس را دنبال می\u200bکند؛ بگویید «حالت شب».',
      'Bu düğme gündüz ve geceyi değiştirir. Otomatik mod Karakas saatini izler; “gece modu” diyebilirsin.',
      'Este botão alterna dia e noite. O modo automático segue o relógio de Caracas; você pode dizer “modo noturno”.'
    )
  },
  {
    target: '[data-tut="dest"]',
    title: L('Destinos', 'Destinations', '目的地', 'Места', 'مقصدها', 'Hedefler', 'Destinos'),
    body: L(
      'Estos son los destinos de Caracas. Toca uno, o dime adónde quieres ir, y trazo una ruta real en el mapa con origen y llegada.',
      'These are the Caracas destinations. Tap one, or tell me where to go, and I trace a real route on the map with start and arrival.',
      '这些是加拉加斯目的地。点一个或告诉我去哪儿，我会在地图上画出真实路线，标出起点和终点。',
      'Это места Каракаса. Выберите одно или скажите, куда идти, и я построю реальный маршрут с началом и концом.',
      'اینها مقصدهای کاراکاس است. یکی را بزنید یا بگویید کجا می\u200bروید؛ مسیر واقعی با مبدأ و مقصد ترسیم می\u200bکنم.',
      'Bunlar Karakas hedefleri. Birini seç veya nereye gideceğini söyle; başlangıç ve varışla gerçek rota çizeyim.',
      'Estes são os destinos de Caracas. Toque em um ou diga para onde vai; traço uma rota real com partida e chegada.'
    )
  },
  {
    target: '[data-tut="transport"]',
    title: L('Transporte', 'Transport', '交通', 'Транспорт', 'حمل\u200bونقل', 'Ulaşım', 'Transporte'),
    body: L(
      'Aquí están Metro, MetroBus y Bus. Cada logo abre su información. Dime qué prefieres y ajusto la ruta y los tiempos.',
      'Here are Metro, MetroBus and Bus. Each logo opens its details. Tell me your preference and I adjust the route and times.',
      '这里是地铁、MetroBus 和公交。点击看详情。告诉我偏好，我会调整路线和时间。',
      'Здесь метро, MetroBus и автобус. Логотип открывает детали. Скажите предпочтение — подстрою маршрут.',
      'اینجا مترو، MetroBus و اتوبوس است. هر لوگو جزئیات را باز می\u200bکند. ترجیحتان را بگویید تا مسیر را تنظیم کنم.',
      'Metro, MetroBus ve Otobüs burada. Logolar detayı açar. Tercihini söyle, rota ve süreleri ayarlayayım.',
      'Aqui estão Metrô, MetroBus e Ônibus. Cada logo abre os detalhes. Diga sua preferência e eu ajusto a rota.'
    )
  },
  {
    target: '[data-tut="events"]',
    title: L('Eventos', 'Events', '活动', 'События', 'رویدادها', 'Etkinlikler', 'Eventos'),
    body: L(
      'Esta sección muestra eventos cercanos. Cada tarjeta abre el detalle y puede trazar la ruta. Di “muéstrame eventos” y la abro por ti.',
      'This section shows nearby events. Each card opens the details and can trace the route. Say “show me events” and I open it.',
      '这里显示附近活动。每张卡片打开详情并可规划路线。说“给我看活动”我就打开。',
      'Здесь ближайшие события. Карточка открывает детали и маршрут. Скажите «покажи события».',
      'اینجا رویدادهای نزدیک است. کارت جزئیات و مسیر را باز می\u200bکند. بگویید «رویدادها را نشان بده».',
      'Burada yakın etkinlikler var. Kartlar detayı ve rotayı açar. “Etkinlikleri göster” de.',
      'Esta seção mostra eventos próximos. Cada cartão abre detalhes e rota. Diga “mostre eventos”.'
    )
  },
  {
    target: '[data-tut="toolbar"]',
    title: L('Herramientas', 'Tools', '工具', 'Инструменты', 'ابزارها', 'Araçlar', 'Ferramentas'),
    body: L(
      'En este borde están las herramientas rápidas: tutorial, accesibilidad, seguridad y Laura. Puedes arrastrar el menú a la altura que te quede cómoda.',
      'On this edge are the quick tools: tutorial, accessibility, security and Laura. You can drag the menu to a comfortable height.',
      '侧边是快捷工具：教程、无障碍、安全和 Laura。可拖动菜单到合适高度。',
      'На краю быстрые инструменты: обзор, доступность, безопасность и Лаура. Меню можно перетаскивать.',
      'در لبه ابزارهای سریع است: راهنما، دسترسی، امنیت و لورا. منو را می\u200bشود جابه\u200bجا کرد.',
      'Yan kenarda hızlı araçlar: eğitim, erişilebilirlik, güvenlik ve Laura. Menüyü sürükleyebilirsin.',
      'Nesta borda ficam as ferramentas rápidas: tutorial, acessibilidade, segurança e Laura. Arraste o menu para a altura ideal.'
    )
  },
  {
    target: '[data-tut="toolbar"]',
    title: L('Accesibilidad y seguridad', 'Accessibility and security', '无障碍与安全', 'Доступность и безопасность', 'دسترسی و امنیت', 'Erişilebilirlik ve güvenlik', 'Acessibilidade e segurança'),
    body: L(
      'Dentro del menú ajustas texto grande, contraste, subtítulos y movimiento. En seguridad configures rostro, verificación en dos pasos y cierre de sesión. También puedes pedirlo por voz.',
      'Inside the menu you adjust large text, contrast, captions and motion. In security you set up face, two-step verification and sign out. You can request all of this by voice too.',
      '菜单里可调大字、对比度、字幕和动画。安全里可设置人脸、双步验证和退出。这些也能用语音执行。',
      'В меню крупный текст, контраст, субтитры и анимация. В безопасности лицо, 2FA и выход. Всё можно голосом.',
      'در منو متن بزرگ، کنتراست، زیرنویس و حرکت تنظیم می\u200bشود. در امنیت چهره، تأیید دو مرحله\u200bای و خروج. با صدا هم möglich است.',
      'Menüde büyük yazı, kontrast, altyazı ve hareket ayarlanır. Güvenlikte yüz, 2FA ve çıkış. Sesle de yapılır.',
      'No menu você ajusta texto grande, contraste, legendas e movimento. Em segurança, rosto, verificação em duas etapas e logout. Tudo por voz também.'
    )
  },
  {
    preview: 'ad',
    title: L('Promociones', 'Promotions', '促销', 'Акции', 'پیشنهادها', 'Promosyonlar', 'Promoções'),
    body: L(
      'Aquí aparecen promociones y anuncios cuando hay una pausa; no tapan mientras usas la pantalla. Si dices “muéstrame promociones”, las abro enseguida.',
      'Promotions and ads appear here after a pause; they do not cover the screen while you use it. Say “show me promotions” and I open them right away.',
      '暂停后才显示促销和广告，使用时不会遮挡。说“给我看促销”即可打开。',
      'Акции появляются после паузы и не мешают, пока вы работаете. Скажите «покажи акции».',
      'پیشنهادها پس از توقف ظاهر می\u200bشوند و هنگام کار مزاحم نیستند. بگویید «پیشنهادها را نشان بده».',
      'Promosyonlar bir duraklamadan sonra çıkar; kullanırken engellemez. “Promosyonları göster” de.',
      'Promoções aparecem após uma pausa e não atrapalham enquanto você usa a tela. Diga “mostre promoções”.'
    )
  },
  {
    target: '[data-tut="laura"]',
    title: L('Laura', 'Laura', 'Laura', 'Laura', 'Laura', 'Laura', 'Laura'),
    body: L(
      'Aquí estoy yo, Laura. Di mi nombre cuando quieras y te escucho incluso mientras hablo. Pregúntame por rutas, farmacias, centros comerciales o accesibilidad: marco lugares reales en el mapa y te explico cómo llegar.',
      'Here I am, Laura. Say my name anytime and I listen even while I am speaking. Ask me about routes, pharmacies, malls or accessibility: I mark real places on the map and explain the way.',
      '这是 Laura。随时叫我的名字，即使我正在说话也会听你。问我路线、药店、商场或无障碍：我在地图上标真实地点并说明怎么走。',
      'Это я, Лаура. Назовите меня в любой момент: я слышу, даже когда говорю. Спросите о маршрутах, аптеках, торговых центрах или доступности.',
      'اینجا منم، لورا. هر وقت نامم را بگویید، حتی هنگام صحبت هم گوش می\u200bدهم. درباره مسیرها، داروخانه\u200bها، مراکز خرید یا دسترسی بپرسید.',
      'İşte ben, Laura. Adımı istediğin zaman söyle; konuşurken de dinlerim. Rota, eczane, AVM veya erişilebilirlik sor.',
      'Aqui estou eu, Laura. Diga meu nome quando quiser: escuto mesmo enquanto falo. Pergunte sobre rotas, farmácias, centros comerciais ou acessibilidade.'
    )
  }
];

const UI = {
  step: L('Paso', 'Step', '步骤', 'Шаг', 'گام', 'Adım', 'Paso'),
  skip: L('Saltar', 'Skip', '跳过', 'Пропустить', 'رد کردن', 'Atla', 'Saltar'),
  auto: L('Laura está explicando…', 'Laura is explaining…', 'Laura 正在讲解…', 'Лаура объясняет…', 'لورا در حال توضیح است…', 'Laura anlatıyor…', 'Laura está explicando…')
};

const texto = (v: Record<Lang, string>, lang: Lang): string => v[lang] ?? v.es;

function esVisible(el: HTMLElement): boolean {
  const r = el.getBoundingClientRect();
  const cs = getComputedStyle(el);
  return cs.visibility !== 'hidden' && cs.display !== 'none' && cs.opacity !== '0' && r.width > 0 && r.height > 0;
}

/** Revela el objetivo dentro del contenedor scrollable más cercano (o el marco). */
function revelarEnVista(el: HTMLElement, overlay: HTMLElement): void {
  const base = overlay.getBoundingClientRect();
  const r = el.getBoundingClientRect();
  const m = 4;
  const fuera = r.top < base.top + m || r.bottom > base.bottom - m || r.left < base.left + m || r.right > base.right - m;
  if (!fuera) return;
  const scroller = el.closest<HTMLElement>('.totem-scroll');
  if (scroller) {
    const sr = scroller.getBoundingClientRect();
    scroller.scrollTop += r.top - sr.top - 8;
    scroller.scrollLeft += r.left - sr.left - 8;
  } else {
    el.scrollIntoView({ block: 'center', inline: 'center', behavior: 'auto' });
  }
}

/** Tutorial automático: Laura narra cada paso y avanza sola al terminar. */
export function Tutorial({ lang, mostrarBoton: _mostrarBoton = false }: { lang: Lang; mostrarBoton?: boolean }) {
  const [open, setOpen] = useState(false);
  const [i, setI] = useState(0);
  const [hole, setHole] = useState<Box | null>(null);
  const [tip, setTip] = useState<{ left: number; top: number } | null>(null);
  const [tick, setTick] = useState(0);
  const overlayRef = useRef<HTMLDivElement>(null);
  const tipRef = useRef<HTMLDivElement>(null);
  const avanceRef = useRef<number | null>(null);
  const ultimoPasoRef = useRef('');
  const haArrancadoRef = useRef(false);
  const step = STEPS[i];

  const cancelarAvance = useCallback(() => {
    if (avanceRef.current) window.clearTimeout(avanceRef.current);
    avanceRef.current = null;
  }, []);

  const close = useCallback(() => {
    cancelarAvance();
    ultimoPasoRef.current = '';
    // Cierre idempotente: avisa a Laura una sola vez aunque haya varios caminos.
    if (haArrancadoRef.current) {
      haArrancadoRef.current = false;
      document.dispatchEvent(new CustomEvent('totem:tutorial:end'));
    }
    setOpen(false);
    setI(0);
  }, [cancelarAvance]);

  const resolverPaso = useCallback((detail?: any): number => {
    if (!detail) return 0;
    if (typeof detail.step === 'number' && detail.step >= 0 && detail.step < STEPS.length) return Math.floor(detail.step);
    const raw = normalizeText(String(detail.topic || detail.step || detail.target || detail.section || ''));
    if (!raw) return 0;
    const mapa: Array<[RegExp, number]> = [
      [/(bienven|welcome|inicio|intro)/, 0],
      [/(idioma|language|lengua)/, 1],
      [/(tema|noche|dia|d[ií]a|night|day|oscuro|claro)/, 2],
      [/(destin|lugar|zona|donde ir)/, 3],
      [/(transporte|metro|bus|autobus)/, 4],
      [/(evento|event)/, 5],
      [/(herramienta|toolbar|menu|boton|bot[oó]n)/, 6],
      [/(accesib|seguridad|security|rostro|face|2fa|verificacion)/, 7],
      [/(promo|anuncio|ads|publicidad|oferta)/, 8],
      [/(laura|asistente|voz|hablar)/, 9],
    ];
    for (const [re, idx] of mapa) if (re.test(raw)) return idx;
    const porTarget = STEPS.findIndex((s) => s.target && raw.includes(normalizeText(s.target.replace(/\[data-tut="|"\]/g, ''))));
    return porTarget >= 0 ? porTarget : 0;
  }, []);

  const start = useCallback((detail?: any) => {
    cancelarAvance();
    ultimoPasoRef.current = '';
    setI(resolverPaso(detail));
    setOpen(true);
  }, [cancelarAvance, resolverPaso]);

  useEffect(() => {
    const onStart = (e: Event) => start((e as CustomEvent).detail);
    const onCancel = () => close();
    document.addEventListener('totem:tutorial:start', onStart as EventListener);
    document.addEventListener('totem:tutorial:cancel', onCancel);
    return () => {
      document.removeEventListener('totem:tutorial:start', onStart as EventListener);
      document.removeEventListener('totem:tutorial:cancel', onCancel);
    };
  }, [start, close]);

  // Un solo evento por paso: Laura habla ese mismo texto desde su widget.
  useEffect(() => {
    if (!open) return;
    const clave = `${i}:${lang}`;
    if (ultimoPasoRef.current === clave) return;
    // Si cambia el idioma (o el paso) a mitad de la pausa, anula el avance previo
    // para que no se encadenen dos pasos con el mismo índice.
    cancelarAvance();
    ultimoPasoRef.current = clave;
    haArrancadoRef.current = true;
    document.dispatchEvent(new CustomEvent('totem:tutorial:step', {
      detail: { index: i, total: STEPS.length, text: texto(step.body, lang) }
    }));
    return () => cancelarAvance();
  }, [open, i, lang, step.body, cancelarAvance]);

  useEffect(() => {
    if (!open) {
      cancelarAvance();
      if (haArrancadoRef.current) {
        haArrancadoRef.current = false;
        document.dispatchEvent(new CustomEvent('totem:tutorial:end'));
      }
      return;
    }
    // Laura avisa cuando termina de narrar; entonces hacemos una pausa corta
    // y mostramos el siguiente paso. El ritmo lo marca su voz, no un botón.
    const onDone = (e: Event) => {
      const idx = (e as CustomEvent).detail?.index;
      if (idx !== i) return;
      cancelarAvance();
      avanceRef.current = window.setTimeout(() => {
        avanceRef.current = null;
        if (i + 1 >= STEPS.length) close();
        else setI(i + 1);
      }, 1100);
    };
    document.addEventListener('totem:tutorial:step-done', onDone as EventListener);
    return () => document.removeEventListener('totem:tutorial:step-done', onDone as EventListener);
  }, [open, i, cancelarAvance, close]);

  useEffect(() => () => cancelarAvance(), [cancelarAvance]);

  // Medir SIEMPRE relativo al marco del tótem (no al viewport). Re-medir
  // tras animación de entrada, fuentes, cambios de layout y scroll; desplazar
  // el objetivo a la vista si está fuera; ocultar el hueco si no es visible.
  useLayoutEffect(() => {
    if (!open) return;
    const overlay = overlayRef.current;
    if (!overlay) return;
    const base = overlay.getBoundingClientRect();
    const el = step.target ? document.querySelector<HTMLElement>(step.target) : null;
    if (!el || !esVisible(el)) { setHole(null); return; }
    if (!el.closest('.app-toolbar-menu') && !el.closest('.app-toolbar')) revelarEnVista(el, overlay);
    const r = el.getBoundingClientRect();
    const pad = 8;
    const left = Math.max(0, Math.min(base.width, r.left - base.left - pad));
    const top = Math.max(0, Math.min(base.height, r.top - base.top - pad));
    const width = Math.max(0, Math.min(base.width - left, r.width + pad * 2));
    const height = Math.max(0, Math.min(base.height - top, r.height + pad * 2));
    setHole(width > 4 && height > 4 ? { left, top, width, height } : null);
  }, [open, i, step.target, lang, tick]);

  // Colocar el globo: debajo del hueco si cabe, si no arriba, si no al pie.
  useLayoutEffect(() => {
    if (!open) return;
    const overlay = overlayRef.current;
    const el = tipRef.current;
    if (!overlay || !el) return;
    setTip(null);
    const W = overlay.clientWidth;
    const H = overlay.clientHeight;
    const m = 12;
    const gap = 14;
    const tw = el.offsetWidth;
    const th = el.offsetHeight;
    let top: number;
    let left: number;
    if (!hole) {
      top = H - th - 24;
      left = (W - tw) / 2;
    } else {
      const below = hole.top + hole.height + gap;
      const above = hole.top - gap - th;
      if (below + th <= H - m) top = below;
      else if (above >= m) top = above;
      else top = H - th - m;
      left = hole.left + hole.width / 2 - tw / 2;
    }
    left = Math.min(W - tw - m, Math.max(m, left));
    top = Math.min(H - th - m, Math.max(m, top));
    setTip({ left, top });
  }, [open, hole, i, lang, tick]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      // No hay flechas: Laura controla el ritmo. Escape permite salir.
      if (e.key === 'Escape') { e.preventDefault(); close(); }
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [open, close]);

  useEffect(() => {
    if (!open) return;
    let raf = 0;
    const remeasure = () => { cancelAnimationFrame(raf); raf = requestAnimationFrame(() => setTick((t) => t + 1)); };
    window.addEventListener('resize', remeasure);
    window.addEventListener('scroll', remeasure, true);
    document.addEventListener('animationend', remeasure, true);
    document.addEventListener('transitionend', remeasure, true);
    window.visualViewport?.addEventListener('resize', remeasure);
    window.visualViewport?.addEventListener('scroll', remeasure);
    const t1 = window.setTimeout(remeasure, 260);
    const t2 = window.setTimeout(remeasure, 520);
    void (document as Document & { fonts?: { ready?: Promise<unknown> } }).fonts?.ready?.then?.(remeasure);
    const frame = document.getElementById('totemApp');
    let ro: ResizeObserver | null = null;
    let mo: MutationObserver | null = null;
    if (frame && typeof ResizeObserver !== 'undefined') { ro = new ResizeObserver(remeasure); ro.observe(frame); }
    if (frame && typeof MutationObserver !== 'undefined') {
      mo = new MutationObserver(remeasure);
      const menu = frame.querySelector('.app-toolbar-menu');
      const scroller = frame.querySelector('.totem-scroll');
      if (menu) mo.observe(menu, { attributes: true, childList: true, subtree: true });
      if (scroller) mo.observe(scroller, { attributes: true, childList: true, subtree: true, characterData: true });
    }
    return () => {
      cancelAnimationFrame(raf); window.clearTimeout(t1); window.clearTimeout(t2);
      window.removeEventListener('resize', remeasure);
      window.removeEventListener('scroll', remeasure, true);
      document.removeEventListener('animationend', remeasure, true);
      document.removeEventListener('transitionend', remeasure, true);
      window.visualViewport?.removeEventListener('resize', remeasure);
      window.visualViewport?.removeEventListener('scroll', remeasure);
      ro?.disconnect(); mo?.disconnect();
    };
  }, [open, i]);

  const holeStyle: CSSProperties = hole
    ? { top: hole.top, left: hole.left, width: hole.width, height: hole.height }
    : { top: 0, left: 0, width: 0, height: 0 };

  const scrimStyle = {
    '--hole-x': `${hole?.left ?? 0}px`,
    '--hole-y': `${hole?.top ?? 0}px`,
    '--hole-w': `${hole?.width ?? 0}px`,
    '--hole-h': `${hole?.height ?? 0}px`
  } as CSSProperties;

  if (!open) return null;

  return (
    <Portal>
      <div ref={overlayRef} className="tut-overlay" role="dialog" aria-modal="true" aria-label={texto(UI.auto, lang)}>
        <div className="tut-scrim" style={scrimStyle} onClick={close} aria-hidden="true" />
        {hole ? <div className="tut-spotlight" style={holeStyle} aria-hidden="true" /> : null}

        <div
          ref={tipRef}
          className="tut-tooltip glass-panel"
          role="document"
          key={i}
          style={tip ? { left: tip.left, top: tip.top } : { left: 0, top: 0, visibility: 'hidden' }}
        >
          <div className="tut-tooltip-head">
            <span className="tut-badge" aria-hidden="true">
              <svg viewBox="0 0 24 24" className="w-4 h-4" fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round">
                <path d="M2.5 9 12 5l9.5 4L12 13 2.5 9Z" />
                <path d="M6.5 11v4.2c0 1.4 2.5 2.8 5.5 2.8s5.5-1.4 5.5-2.8V11" />
                <path d="M21.5 9v5" />
              </svg>
            </span>
            <div className="tut-titles">
              <strong>{texto(step.title, lang)}</strong>
                          </div>
          </div>

          <p className="tut-body">{texto(step.body, lang)}</p>

          {step.preview === 'ad' ? (() => {
            const a = ADVERTISEMENTS[0];
            return (
              <div className="tut-ad-preview" style={{ borderColor: a.accent }} data-tut-ad-preview>
                <span className="tut-ad-tag" style={{ color: a.accent }}>{pick(a.tag, lang)}</span>
                <strong>{pick(a.title, lang)}</strong>
                <span className="tut-ad-body">{pick(a.body, lang).slice(0, 100)}…</span>
                <span className="tut-ad-cta" style={{ background: a.accent }}>{pick(a.cta, lang)}</span>
              </div>
            );
          })() : null}

          <div className="tut-dots" aria-hidden="true">
            {STEPS.map((_, k) => <span key={k} className={`tut-dot${k <= i ? ' is-on' : ''}`} />)}
          </div>

          <div className="tut-actions">
            <span className="tut-auto"><i aria-hidden="true" />{texto(UI.auto, lang)}</span>
            <span className="tut-spacer" />
            <button type="button" className="tut-btn tut-btn-ghost" onClick={close}>{texto(UI.skip, lang)}</button>
          </div>
        </div>
      </div>
    </Portal>
  );
}
