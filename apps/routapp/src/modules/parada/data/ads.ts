import type { Localized } from './types';

export type AdKind = 'food' | 'mall' | 'event' | 'totem' | 'tip';

export interface AdSite {
  id: string;
  name: string;
  address?: string;
  lat: number;
  lng: number;
}

export interface Advertisement {
  id: string;
  kind: AdKind;
  /** Etiqueta corta */
  tag: Localized;
  title: Localized;
  body: Localized;
  /** Lugar físico (no verificado externamente; referencia local) */
  place: Localized;
  /** **Imagen provista por la empresa** (local, sin remoto). Pantalla vertical. */
  image?: string;
  imageAlt?: Localized;
  /** Video local (ad-videos/). Si existe, se reproduce en automático. */
  video?: string;
  /** Empresa patrocinadora */
  sponsor?: Localized;
  /** `true` si es pago */
  paid?: boolean;
  distance?: string;
  accent: string;
  cta: Localized;
  /** destino opcional para "ver ruta" */
  destId?: string;
  /** Enlace externo/local del anuncio para "Más información" (QR). */
  url?: string;
  /** Sedes del anuncio cargadas desde el GeoJSON de publicidad. */
  sites?: AdSite[];
}

// Datos locales. Sin recursos remotos. "Cerca" = referencia en el sector;
// no se afirma precisión exacta sin verificación en tiempo real.
export const ADVERTISEMENTS: readonly Advertisement[] = [
  {
    id: 'ad-food-las-mercedes',
    video: 'ad-videos/1.mp4',
    url: 'https://www.lasmercedes.com.ve/',
    kind: 'food',
    tag: { es: 'CERCA · COMIDA', en: 'NEARBY · FOOD', zh: '附近 · 美食', ru: 'РЯДОМ · ЕДА', fa: 'نزدیک · غذا', tr: 'YAKIN · YEMEK' },
    title: { es: 'Zona gastronómica Las Mercedes', en: 'Las Mercedes dining district', zh: 'Las Mercedes 美食区', ru: 'Гастрономический район Las Mercedes', fa: 'منطقه غذایی Las Mercedes', tr: 'Las Mercedes gastronomi bölgesi' },
    body: { es: 'Restaurantes, cafés y vida nocturna cerca del destino Las Mercedes. Conexión Metro L3 / MetroBus.', en: 'Restaurants, cafes and nightlife near Las Mercedes. Metro L3 / MetroBus access.', zh: 'Las Mercedes 附近的餐厅、咖啡与夜生活。地铁 L3 / MetroBus。', ru: 'Рестораны, кафе и ночная жизнь рядом. Метро L3 / MetroBus.', fa: 'رستوران، کافه و شب زنده. مترو L3 / MetroBus.', tr: 'Restoran, kafe ve gece hayatı. Metro L3 / MetroBus.' },
    place: { es: 'Las Mercedes', en: 'Las Mercedes', zh: 'Las Mercedes', ru: 'Las Mercedes', fa: 'Las Mercedes', tr: 'Las Mercedes' },
    accent: '#fbbf24',
    cta: { es: 'Ver ruta', en: 'See route', zh: '看路线', ru: 'Маршрут', fa: 'مسیر', tr: 'Rota' },
    destId: 'las_mercedes'
  },
  {
    id: 'ad-food-sabana',
    video: 'ad-videos/2.mp4',
    url: 'https://es.wikipedia.org/wiki/Bulevar_de_Sabana_Grande',
    kind: 'food',
    tag: { es: 'CERCA · COMIDA', en: 'NEARBY · FOOD', zh: '附近 · 美食', ru: 'РЯДОМ · ЕДА', fa: 'نزدیک · غذا', tr: 'YAKIN · YEMEK' },
    title: { es: 'Bulevar Sabana Grande', en: 'Sabana Grande Boulevard', zh: 'Sabana Grande 大道', ru: 'Бульвар Sabana Grande', fa: 'بلوار Sabana Grande', tr: 'Sabana Grande Caddesi' },
    body: { es: 'Bulevar peatonal con comercios, cafés y galerías. Ideal para comer cerca.', en: 'Pedestrian boulevard with shops, cafes and galleries. Good to eat nearby.', zh: '步行大道，商店、咖啡与画廊。附近可用餐。', ru: 'Пешеходный бульвар с магазинами и кафе.', fa: 'بلوار پیاده با فروشگاه و کافه.', tr: 'Mağaza ve kafeyle yaya bulvarı.' },
    place: { es: 'Sabana Grande', en: 'Sabana Grande', zh: 'Sabana Grande', ru: 'Sabana Grande', fa: 'Sabana Grande', tr: 'Sabana Grande' },
    accent: '#0073FF',
    cta: { es: 'Ver ruta', en: 'See route', zh: '看路线', ru: 'Маршрут', fa: 'مسیر', tr: 'Rota' },
    destId: 'sabana_grande'
  },
  {
    id: 'ad-mall-sambil',
    video: 'ad-videos/3.mp4',
    url: 'https://tusambil.com/caracas/',
    kind: 'mall',
    tag: { es: 'CERCA', en: 'NEARBY', zh: '附近', ru: 'РЯДОМ', fa: 'نزدیک', tr: 'YAKIN' },
    title: { es: 'Centro Sambil Caracas', en: 'Sambil Caracas Mall', zh: 'Sambil 卡拉卡斯', ru: 'Sambil Caracas', fa: 'Sambil کاراکاس', tr: 'Sambil Caracas' },
    body: { es: 'Centro comercial en Chacao con comida, cines y tiendas. A pocos minutos del tótem.', en: 'Shopping mall in Chacao with food, cinemas and stores. Minutes from the totem.', zh: 'Chacao 购物中心，含美食、电影与商店。', ru: 'ТЦ в Chacao с едой, кино и магазинами.', fa: 'مرکز خرید Chacao با غذا و سینما.', tr: 'Chacao AVM, yemek, sinema ve mağaza.' },
    place: { es: 'Chacao', en: 'Chacao', zh: 'Chacao', ru: 'Chacao', fa: 'Chacao', tr: 'Chacao' },
    accent: '#c084fc',
    cta: { es: 'Ver ruta', en: 'See route', zh: '看路线', ru: 'Маршрут', fa: 'مسیر', tr: 'Rota' },
    destId: 'chacao'
  },
  {
    id: 'ad-mall-paseo',
    video: 'ad-videos/4.mp4',
    url: 'https://es.wikipedia.org/wiki/Paseo_Las_Mercedes',
    kind: 'mall',
    tag: { es: 'CERCA', en: 'NEARBY', zh: '附近', ru: 'РЯДОМ', fa: 'نزدیک', tr: 'YAKIN' },
    title: { es: 'C.C. Paseo Las Mercedes', en: 'Paseo Las Mercedes Mall', zh: 'Paseo Las Mercedes', ru: 'Paseo Las Mercedes', fa: 'Paseo Las Mercedes', tr: 'Paseo Las Mercedes' },
    body: { es: 'Centro comercial en Las Mercedes, cerca de la zona gastronómica.', en: 'Mall in Las Mercedes near the dining district.', zh: 'Las Mercedes 购物中心，靠近美食区。', ru: 'ТЦ в Las Mercedes.', fa: 'مرکز خرید Las Mercedes.', tr: 'Las Mercedes AVM.' },
    place: { es: 'Las Mercedes', en: 'Las Mercedes', zh: 'Las Mercedes', ru: 'Las Mercedes', fa: 'Las Mercedes', tr: 'Las Mercedes' },
    accent: '#3b9eff',
    cta: { es: 'Ver ruta', en: 'See route', zh: '看路线', ru: 'Маршрут', fa: 'مسیر', tr: 'Rota' },
    destId: 'las_mercedes'
  },
  {
    id: 'ad-event-feria',
    video: 'ad-videos/5.mp4',
    url: 'https://www.caracas.gob.ve/',
    kind: 'event',
    tag: { es: 'EVENTO CERCA', en: 'NEARBY EVENT', zh: '附近活动', ru: 'СОБЫТИЕ', fa: 'رویداد', tr: 'ETKİNLİK' },
    title: { es: 'Feria Urbana & Sabores', en: 'Urban Food & Art Fair', zh: '城市美食集市', ru: 'Городская ярмарка', fa: 'نمایشگاه غذا', tr: 'Kentsel Yemek Fuarı' },
    body: { es: 'Gastronomía y arte local. Bulevar de Sabana Grande.', en: 'Local gastronomy & art. Sabana Grande Boulevard.', zh: '本地美食与艺术。', ru: 'Местная гастрономия.', fa: 'غذا و هنر محلی.', tr: 'Yerel gastronomi.' },
    place: { es: 'Sabana Grande', en: 'Sabana Grande', zh: 'Sabana Grande', ru: 'Sabana Grande', fa: 'Sabana Grande', tr: 'Sabana Grande' },
    accent: '#fb7185',
    cta: { es: 'Trazar ruta', en: 'Show route', zh: '路线', ru: 'Маршрут', fa: 'مسیر', tr: 'Rota' },
    destId: 'sabana_grande'
  }
];
