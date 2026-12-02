// Catálogo de acciones de la interfaz que Laura puede ejecutar por voz.
//
// Regla de oro: el modelo NO decide qué hacer con la pantalla. Sólo se permite
// devolver una acción de esta lista (o ninguna). Los sinónimos se comprueban
// localmente y la acción se ejecuta sólo si el elemento existe en el DOM, así
// que una frase no prevista se atiende sin inventar controles ni lugares.

import type { Lang } from '../data/types';

export type VoiceUiAction = {
  // `id` identifica la entrada del catálogo y se usa para responder.
  id?: string;
  type: string;
  payload?: string;
  target?: string;
  selector?: string;
  click?: boolean;
  index?: number;
  // Idioma detectado en la propia frase: Laura habla ese idioma aunque la
  // interfaz siga en otro (no cambia la UI, sólo la voz).
  hablarLang?: Lang;
};

type CatalogoEntrada = {
  id: string;
  type: string;
  payload?: string;
  target?: string;
  selector?: string;
  click?: boolean;
  // Patrones ya normalizados (minúsculas, sin acentos ni puntuación).
  patrones: string[];
  respuesta: Record<Lang, string>;
  // Cuando el elemento aún no está montado, esta acción abre primero un punto
  // verificado (nunca una posición inventada).
  fallbackMapa?: boolean;
};

const T = (es: string, en: string, pt: string, zh: string, ru: string, fa: string, tr: string): Record<Lang, string> =>
  ({ es, en, pt, zh, ru, fa, tr });

export const VOICE_UI_CATALOG: CatalogoEntrada[] = [
  {
    id: 'network', type: 'network',
    patrones: [
      'mapa de totem', 'mapa de los totem', 'totems cercanos', 'red de totem', 'red de totems', 'donde estan los totem', 'donde hay totems',
      'mostrar red de totems', 'abre la red de totems', 'abrir red de totems', 'ver totems',
      'map of totems', 'totem map', 'nearby totems', 'totem network', 'show totem network', 'open totem network',
      'mapa de totems', 'rede de totems', 'mostrar rede de totems', 'totens proximos',
      '图腾网络', '服务亭网络', '附近的服务亭',
      'сеть терминалов', 'карта терминалов', 'ближайшие терминалы',
      'شبکه کیوسک', 'نقشه کیوسک ها', 'کیوسک های نزدیک',
      'totem ağı', 'totem haritası', 'yakındaki totemler', 'totem agi',
    ],
    respuesta: T('Abriendo la red de tótems.', 'Opening the totem network.', 'Abrindo a rede de totems.',
      '打开服务亭网络地图。', 'Открываю карту терминалов.', 'نقشه کیوسکها را باز میکنم.', 'Servis ağı haritasını açıyorum.'),
  },
  {
    id: 'eventos-agenda', type: 'events',
    patrones: [
      'agenda cultural', 'programacion cultural', 'cartelera de eventos', 'que hay esta semana', 'que hay hoy',
      'mostrar eventos', 'muestrame los eventos', 'ver eventos', 'abre eventos', 'abrir eventos', 'que eventos hay', 'que actividades hay',
      'what is on', 'whats on', 'events calendar', 'cultural agenda', 'show events', 'open events', 'what events are there',
      'agenda cultural', 'programacao cultural', 'mostrar eventos', 'ver eventos', 'abrir eventos', 'quais eventos',
      '显示活动', '活动日历', '有什么活动', '打开活动',
      'показать события', 'какие события', 'открыть события', 'календарь событий',
      'نمایش رویدادها', 'رویدادها چیست', 'باز کردن رویدادها',
      'etkinlikleri göster', 'etkinlikler neler', 'etkinlikleri aç', 'etkinlik takvimi',
    ],
    respuesta: T('Marcé los eventos en el mapa. Toca un punto rosa para ver los detalles.',
      'I marked the events on the map. Tap a pink pin for details.',
      'Marquei os eventos no mapa. Toque um ponto rosa para ver os detalhes.',
      '我已在地图上标出活动；点粉色标记看详情。', 'Я отметил события на карте; нажмите розовую метку.',
      'رویدادها را روی نقشه علامت زدم؛ روی علامت صورتی بزنید.', 'Etkinlikleri haritada işaretledim; pembe işarete dokunun.'),
  },
  {
    id: 'luz-baja', type: 'theme', payload: 'night',
    patrones: [
      'baja la luz', 'bajar la luz', 'baja el brillo', 'bajar el brillo', 'menos luz', 'menos brillo',
      'mas oscuro', 'pon oscuro', 'ponlo oscuro', 'modo noche', 'modo oscuro', 'tema oscuro', 'pon modo noche', 'cambiar a noche',
      'darken', 'dim the screen', 'dim screen', 'dark mode', 'night mode', 'switch to dark', 'make it dark',
      'lower brightness', 'reduce brightness', 'diminua o brilho', 'menos brilho', 'escurecer', 'modo escuro', 'modo noite', 'tema escuro',
      '调暗屏幕', '夜间模式', '深色模式', '暗模式',
      'тёмный режим', 'ночной режим', 'темнее', 'уменьшить яркость',
      'حالت تاریک', 'حالت شب', 'کم نور', 'روشنایی کم',
      'karanlik mod', 'gece modu', 'ekranı karart', 'karanlık tema', 'daha az parlaklık',
    ],
    respuesta: T('Bajando la luz del tótem.', 'Dimming the totem screen.', 'Diminuindo o brilho do totem.',
      '调暗服务亭屏幕。', 'Уменьшаю яркость экрана.', 'روشنایی صفحه را کم میکنم.', 'Ekran parlaklığını azaltıyorum.'),
  },
  {
    id: 'luz-alta', type: 'theme', payload: 'day',
    patrones: [
      'sube la luz', 'subir la luz', 'sube el brillo', 'subir el brillo', 'mas luz', 'mas brillo',
      'mas claro', 'ponlo claro', 'modo dia', 'modo claro', 'tema claro', 'pon modo dia', 'cambiar a dia',
      'brighten', 'increase brightness', 'light mode', 'day mode', 'switch to light', 'make it bright',
      'aumentar o brilho', 'clarear', 'mais claro', 'modo claro', 'modo dia', 'tema claro',
      '调亮屏幕', '日间模式', '浅色模式', '亮模式',
      'светлый режим', 'дневной режим', 'ярче', 'увеличить яркость',
      'حالت روشن', 'حالت روز', 'بیشتر روشن',
      'aydınlık mod', 'gündüz modu', 'ekranı aydınlat', 'açık tema', 'daha parlak',
    ],
    respuesta: T('Subiendo la luz del tótem.', 'Brightening the totem screen.', 'Aumentando o brilho do totem.',
      '调亮服务亭屏幕。', 'Увеличиваю яркость экрана.', 'روشنایی صفحه را زیاد میکنم.', 'Ekranı daha parlak yapıyorum.'),
  },
  {
    id: 'ficha-amarilla', type: 'ui-action', target: 'place-card', click: true,
    patrones: [
      'ficha amarilla', 'ficha del lugar', 'ficha del punto', 'detalles del lugar marcado',
      'detalles del lugar', 'marcador amarillo', 'punto amarillo', 'abre el punto amarillo',
      'lee la ficha', 'abrir ficha', 'yellow pin', 'yellow marker', 'place details', 'marked place details',
      'ficha amarela', 'ponto amarelo', 'detalhes do lugar', 'detalhes do ponto',
      '黄色标记', 'желтая метка', 'جزئیات مکان', 'sari isaret', 'sar&#305; i&#351;aret', 'yer detaylari',
    ],
    respuesta: T('Abriendo la ficha del lugar marcado en amarillo.', 'Opening the details of the yellow place pin.',
      'Abrindo os detalhes do lugar marcado em amarelo.', '打开黄色地点标记的详情。',
      'Открываю карточку места, отмеченного жёлтым.', 'جزئیات مکان علامت\u200bزدهشده با زرد را باز میکنم.',
      'Sarı işaretli yerin detaylarını açıyorum.'),
  },
  {
    id: 'ficha-rosa', type: 'ui-action', target: 'event-card', click: true,
    patrones: [
      'ficha rosa', 'punto rosa', 'marcador rosa', 'detalles del evento marcado', 'detalles del evento',
      'pink pin', 'event details', 'marked event details', 'ponto rosa', 'detalhes do evento',
      '粉色标记', 'розовая метка', 'جزئیات رویداد', 'pembe isaret', 'etkinlik detaylari',
    ],
    respuesta: T('Abriendo la ficha del evento marcado en rosa.', 'Opening the details of the pink event pin.',
      'Abrindo os detalhes do evento marcado em rosa.', '打开粉色活动标记的详情。',
      'Открываю карточку события, отмеченного розовым.', 'جزئیات رویداد علامت\u200bزدهشده با صورتی را باز میکنم.',
      'Pembe işaretli etkinliğin detaylarını açıyorum.'),
  },
  {
    id: 'map-zoom-in', type: 'ui-action', target: 'map-zoom-in', click: true,
    patrones: [
      'haz grande el mapa', 'hacer grande el mapa', 'agranda el mapa', 'agrandar el mapa',
      'amplia el mapa', 'ampliar el mapa', 'ensancha el mapa', 'mas zoom en el mapa', 'acerca el mapa',
      'haz zoom en el mapa', 'hacer zoom en el mapa', 'haz zoom al mapa', 'hacer zoom al mapa',
      'zoom en el mapa', 'zoom al mapa', 'dale zoom al mapa', 'dale zoom en el mapa',
      'make the map bigger', 'zoom in on the map', 'zoom in the map', 'enlarge the map',
      'zoom the map', 'zoom on the map', 'do zoom on the map',
      'aumentar o mapa', 'ampliar o mapa', 'aproximar o mapa', 'mais zoom',
      'dar zoom no mapa', 'da zoom no mapa', 'zoom no mapa', 'faça zoom no mapa', 'faca zoom no mapa',
      '放大地图', '地图放大', '给地图放大', '地图缩放放大',
      'увеличить карту', 'сделай зум карты', 'зум на карте', 'приблизь карту',
      'بزرگ کردن نقشه', 'زوم روی نقشه', 'زوم کن نقشه', 'نقشه را زوم کن',
      'haritayi buyut', 'haritayı büyüt', 'haritaya zoom yap', 'haritada zoom yap', 'haritayı yakınlaştır',
    ],
    respuesta: T('Acercando el mapa.', 'Zooming in on the map.', 'Aproximando o mapa.',
      '放大地图。', 'Приближаю карту.', 'نقشه را بزرگ میکنم.', 'Haritayı yakınlaştırıyorum.'),
  },
  {
    id: 'map-zoom-out', type: 'ui-action', target: 'map-zoom-out', click: true,
    patrones: [
      'haz pequeño el mapa', 'achica el mapa', 'achicar el mapa', 'reduce el mapa', 'reducir el mapa',
      'aleja el mapa', 'menos zoom en el mapa', 'make the map smaller', 'zoom out on the map',
      'zoom out the map', 'diminuir o mapa', 'afastar o mapa', 'menos zoom',
      '缩小地图', 'уменьшить карту', 'کوچک کردن نقشه', 'haritayi kucult', 'haritayı küçült',
    ],
    respuesta: T('Alejando el mapa.', 'Zooming out of the map.', 'Afastando o mapa.',
      '缩小地图。', 'Отдаляю карту.', 'نقشه را کوچک میکنم.', 'Haritayı uzaklaştırıyorum.'),
  },
  {
    id: 'map-reset', type: 'ui-action', target: 'map-reset', click: true,
    patrones: [
      'restablece el mapa', 'restaurar el mapa', 'mapa a uno a uno', 'mapa 1 a 1', 'centra el mapa',
      'reset the map', 'restore the map', 'one to one map', 'redefinir o mapa', 'centralizar o mapa',
      '重置地图', 'сбросить карту', 'بازنشانی نقشه', 'haritayi sifirla', 'haritayı sıfırla',
    ],
    respuesta: T('Dejando el mapa en su tamaño original.', 'Restoring the map to its original view.',
      'Restaurando o mapa ao tamanho original.', '将地图恢复为原始视图。',
      'Возвращаю карту к исходному виду.', 'نقشه را به حالت اول برمیگردانم.', 'Haritayı eski haline getiriyorum.'),
  },
  {
    id: 'mapa', type: 'ui-action', target: 'mapa', fallbackMapa: true,
    patrones: [
      'muestra el mapa', 'mostrar el mapa', 'enseñame el mapa', 'ensename el mapa', 'ver el mapa',
      'abre el mapa', 'abrir el mapa', 'pon el mapa', 'quiero ver el mapa', 'donde estoy', 'donde estoy en el mapa', 'ubicacion',
      'show me the map', 'show the map', 'open the map', 'see the map', 'display the map', 'where am i', 'my location',
      'mostre o mapa', 'mostrar o mapa', 'abra o mapa', 'ver o mapa', 'abrir o mapa', 'onde estou', 'minha localizacao',
      '显示地图', '打开地图', '看地图', '我在哪里', '我的位置',
      'покажи карту', 'открыть карту', 'где я', 'моё местоположение',
      'نقشه را نشان بده', 'باز کردن نقشه', 'کجا هستم', 'موقعیت من',
      'haritayı göster', 'haritayı aç', 'neredeyim', 'konumum',
    ],
    respuesta: T('Abriendo el mapa con datos verificados de Caracas.', 'Opening the map with verified Caracas data.',
      'Abrindo o mapa com dados verificados de Caracas.', '打开包含加拉加斯核实数据的地图。',
      'Открываю карту с проверенными данными Каракаса.', 'نقشه را با دادههای تأییدشده کاراکاس باز میکنم.',
      'Doğrulanmış Caracas verileriyle haritayı açıyorum.'),
  },
  {
    id: 'inicio', type: 'home',
    patrones: [
      'ir al inicio', 'volver al inicio', 'ir a inicio', 'llevame al inicio', 've al inicio', 'pantalla principal', 'pagina principal',
      'go home', 'go to home', 'back to home', 'home screen', 'main screen', 'take me home',
      'ir para o inicio', 'voltar ao inicio', 'tela principal', 'pagina inicial',
      '回到首页', '返回主页', '主页', '首页',
      'на главную', 'вернуться на главную', 'домой', 'главный экран',
      'برو به خانه', 'صفحه اصلی', 'بازگشت به خانه',
      'ana sayfaya git', 'ana sayfa', 'başlangıca dön', 'eve git',
    ],
    respuesta: T('Volviendo al inicio.', 'Going back home.', 'Voltando ao início.',
      '返回首页。', 'Возвращаюсь на главную.', 'به صفحه اصلی برمیگردم.', 'Ana sayfaya dönüyorum.'),
  },
  {
    id: 'promos', type: 'ads',
    patrones: [
      'mostrar promociones', 'ver promociones', 'abre promociones', 'abrir promociones', 'ver ofertas', 'mostrar anuncios', 'ver anuncios',
      'show promotions', 'show ads', 'open promotions', 'see offers', 'show offers',
      'mostrar promocoes', 'ver promocoes', 'abrir promocoes', 'ver ofertas', 'mostrar anuncios',
      '显示促销', '查看优惠', '打开促销', '显示广告',
      'показать акции', 'открыть акции', 'показать предложения', 'реклама',
      'نمایش تبلیغات', 'نمایش پیشنهادها', 'باز کردن پیشنهادها',
      'promosyonları göster', 'teklifleri göster', 'reklamları aç', 'indirimler',
    ],
    respuesta: T('Abriendo las promociones.', 'Opening promotions.', 'Abrindo as promoções.',
      '打开促销信息。', 'Открываю акции.', 'پیشنهادها را باز میکنم.', 'Promosyonları açıyorum.'),
  },
  {
    id: 'menu-herramientas', type: 'menu',
    patrones: [
      'abrir menu', 'abre el menu', 'abrir herramientas', 'abre herramientas', 'panel de herramientas', 'mostrar herramientas', 'menu de herramientas',
      'open menu', 'open tools', 'show tools', 'open the menu', 'quick tools', 'tools panel',
      'abrir menu', 'abrir ferramentas', 'mostrar ferramentas', 'painel de ferramentas',
      '打开菜单', '打开工具', '显示工具', '工具面板',
      'открыть меню', 'открыть инструменты', 'панель инструментов',
      'باز کردن منو', 'باز کردن ابزارها', 'پنل ابزارها',
      'menüyü aç', 'araçları aç', 'araç paneli', 'hızlı araçlar',
    ],
    respuesta: T('Abriendo las herramientas rápidas.', 'Opening quick tools.', 'Abrindo as ferramentas rápidas.',
      '打开快速工具。', 'Открываю быстрые инструменты.', 'ابزارهای سریع را باز میکنم.', 'Hızlı araçları açıyorum.'),
  },
  {
    id: 'accesibilidad-panel', type: 'click', selector: '[data-tut="a11y"]',
    patrones: [
      'abrir accesibilidad', 'abre accesibilidad', 'panel de accesibilidad', 'opciones de accesibilidad', 'ajustes de accesibilidad', 'mostrar accesibilidad',
      'open accessibility', 'accessibility panel', 'accessibility settings', 'show accessibility',
      'abrir acessibilidade', 'painel de acessibilidade', 'opcoes de acessibilidade',
      '打开无障碍', '无障碍设置', '辅助功能',
      'открыть доступность', 'настройки доступности', 'панель доступности',
      'باز کردن دسترس پذیری', 'تنظیمات دسترس پذیری',
      'erişilebilirliği aç', 'erişilebilirlik paneli', 'erişilebilirlik ayarları',
    ],
    respuesta: T('Abriendo el panel de accesibilidad.', 'Opening the accessibility panel.', 'Abrindo o painel de acessibilidade.',
      '打开无障碍面板。', 'Открываю панель доступности.', 'پنل دسترسپذیری را باز میکنم.', 'Erişilebilirlik panelini açıyorum.'),
  },
  {
    id: 'seguridad-panel', type: 'security', payload: 'panel',
    patrones: [
      'abrir seguridad', 'abre seguridad', 'panel de seguridad', 'configuracion de seguridad', 'ajustes de seguridad', 'mostrar seguridad',
      'open security', 'security panel', 'security settings', 'show security',
      'abrir seguranca', 'painel de seguranca', 'configuracoes de seguranca',
      '打开安全设置', '安全面板',
      'открыть безопасность', 'настройки безопасности', 'панель безопасности',
      'باز کردن امنیت', 'تنظیمات امنیت',
      'güvenliği aç', 'güvenlik paneli', 'güvenlik ayarları',
    ],
    respuesta: T('Abriendo la configuración de seguridad.', 'Opening security settings.', 'Abrindo as configurações de segurança.',
      '打开安全设置。', 'Открываю настройки безопасности.', 'تنظیمات امنیت را باز میکنم.', 'Güvenlik ayarlarını açıyorum.'),
  },
  {
    id: 'tutorial-guiado', type: 'tutorial',
    patrones: [
      'abrir tutorial', 'iniciar tutorial', 'dame un tutorial', 'quiero un tutorial', 'empezar tutorial', 'mostrar tutorial', 'guia rapida',
      'start tutorial', 'open tutorial', 'give me a tutorial', 'show tutorial', 'guided tour',
      'abrir tutorial', 'iniciar tutorial', 'quero um tutorial', 'mostrar tutorial',
      '开始教程', '打开教程', '教程',
      'начать обучение', 'открыть обучение', 'показать обучение',
      'شروع آموزش', 'آموزش را باز کن',
      'öğreticiyi aç', 'öğreticiyi başlat', 'rehber tur',
    ],
    respuesta: T('Iniciando el tutorial guiado.', 'Starting the guided tour.', 'Iniciando o tutorial guiado.',
      '开始引导教程。', 'Запускаю обучение.', 'آموزش راهنما را شروع میکنم.', 'Rehberli turu başlatıyorum.'),
  },
  {
    id: 'destinos-seccion', type: 'ui-action', target: 'destinos',
    patrones: [
      'mostrar destinos', 'ver destinos', 'abrir destinos', 'zonas disponibles', 'mostrar zonas', 'ver zonas', 'que destinos hay',
      'show destinations', 'show zones', 'open destinations', 'available zones', 'where can i go',
      'mostrar destinos', 'ver destinos', 'mostrar zonas', 'zonas disponiveis',
      '显示目的地', '查看区域', '目的地',
      'показать направления', 'показать зоны', 'куда можно поехать',
      'نمایش مقصدها', 'نمایش مناطق',
      'hedefleri göster', 'bölgeleri göster', 'nereye gidebilirim',
    ],
    respuesta: T('Mostrando las zonas y destinos disponibles.', 'Showing available zones and destinations.', 'Mostrando zonas e destinos disponíveis.',
      '显示可用区域和目的地。', 'Показываю доступные зоны и направления.', 'مناطق و مقصدهای موجود را نشان میدهم.', 'Mevcut bölge ve hedefleri gösteriyorum.'),
  },
  {
    id: 'transporte-metro', type: 'transport', payload: 'metro',
    patrones: [
      'abrir metro(?!bus)', 'mostrar metro(?!bus)', 'informacion del metro(?!bus)', 'ver metro(?!bus)', 'horarios del metro(?!bus)', 'lineas del metro(?!bus)',
      'open metro(?!bus)', 'show metro(?!bus)', 'metro info', 'metro information',
      'informacao do metro(?!bus)',
      '打开地铁', '地铁信息', '显示地铁',
      'открыть метро', 'информация о метро', 'показать метро',
      'باز کردن مترو', 'اطلاعات مترو',
      'metro yu aç', 'metro bilgisi', 'metro göster',
    ],
    respuesta: T('Abriendo información del Metro.', 'Opening Metro information.', 'Abrindo informações do Metrô.',
      '打开地铁信息。', 'Открываю информацию о метро.', 'اطلاعات مترو را باز میکنم.', 'Metro bilgisini açıyorum.'),
  },
  {
    id: 'transporte-metrobus', type: 'transport', payload: 'metrobus',
    patrones: [
      'abrir metrobus', 'mostrar metrobus', 'informacion del metrobus', 'ver metrobus',
      'open metrobus', 'show metrobus', 'metrobus info', 'metrobus information',
      'abrir metrobus', 'mostrar metrobus', 'informacao do metrobus',
      '打开快速公交', '快速公交信息',
      'открыть метробус', 'информация о метробусе',
      'باز کردن متروباس', 'اطلاعات متروباس',
      'metrobüsü aç', 'metrobus bilgisi',
    ],
    respuesta: T('Abriendo información de MetroBus.', 'Opening MetroBus information.', 'Abrindo informações do MetroBus.',
      '打开 MetroBus 信息。', 'Открываю информацию о MetroBus.', 'اطلاعات MetroBus را باز میکنم.', 'MetroBus bilgisini açıyorum.'),
  },
  {
    id: 'transporte-bus', type: 'transport', payload: 'bus',
    patrones: [
      'abrir bus(?!es)', 'mostrar bus(?!es)', 'informacion de autobuses', 'ver autobuses', 'rutas de bus(?!es)', 'horarios de bus(?!es)',
      'open bus(?!es)', 'show bus(?!es)', 'bus info', 'bus information', 'bus routes',
      'abrir onibus', 'mostrar onibus', 'informacao de onibus', 'rotas de onibus',
      '打开公交', '公交信息', '公交路线',
      'открыть автобус', 'информация об автобусе', 'автобусные маршруты',
      'باز کردن اتوبوس', 'اطلاعات اتوبوس',
      'otobüsü aç', 'otobüs bilgisi', 'otobüs rotaları',
    ],
    respuesta: T('Abriendo información de autobuses.', 'Opening bus information.', 'Abrindo informações de ônibus.',
      '打开公交信息。', 'Открываю информацию об автобусах.', 'اطلاعات اتوبوس را باز میکنم.', 'Otobüs bilgisini açıyorum.'),
  },
  {
    id: 'scroll-arriba', type: 'scroll', payload: 'top',
    patrones: [
      'volver arriba', 'subir arriba', 'ir arriba', 'al principio', 'volver al principio', 'sube al inicio de la pagina', 'scroll arriba', 'desplazar arriba',
      'scroll to top', 'go to top', 'back to top', 'top of page', 'scroll up to top',
      'voltar ao topo', 'ir ao topo', 'topo da pagina',
      '回到顶部', '滚动到顶部', '顶部',
      'наверх', 'в начало страницы', 'прокрутить вверх',
      'برو بالا', 'ابتدای صفحه', 'بالای صفحه',
      'yukarı git', 'sayfanın başına', 'en üste git',
    ],
    respuesta: T('Subiendo al inicio de la página.', 'Scrolling to the top.', 'Voltando ao topo da página.',
      '滚动到页面顶部。', 'Прокручиваю вверх.', 'به بالای صفحه میروم.', 'Sayfanın üstüne gidiyorum.'),
  },
  {
    id: 'scroll-abajo', type: 'scroll', payload: 'down',
    patrones: [
      'desplazar abajo', 'scroll abajo', 'baja la pagina', 'bajar la pagina', 'ir abajo', 'mas abajo', 'baja la pantalla',
      'scroll down', 'go down', 'page down', 'down the page',
      'rolar para baixo', 'descer a pagina', 'ir para baixo',
      '向下滚动', '往下', '页面向下',
      'прокрутить вниз', 'вниз страницы',
      'پایین برو', 'اسکرول پایین',
      'aşağı kaydır', 'aşağı git', 'sayfa aşağı',
    ],
    respuesta: T('Bajando la página.', 'Scrolling down.', 'Descendo a página.',
      '向下滚动页面。', 'Прокручиваю вниз.', 'صفحه را پایین میبرم.', 'Sayfayı aşağı kaydırıyorum.'),
  },
  {
    id: 'modo-caminar', type: 'ui-action', target: 'mode-walk', click: true,
    patrones: [
      'modo caminando', 'ir a pie', 'ruta a pie', 'seleccionar a pie', 'caminar',
      'walking mode', 'on foot', 'walk mode', 'select walking',
      'modo a pe', 'ir a pe', 'caminhar',
      '步行模式', '走路',
      'пешком', 'режим ходьбы',
      'پیاده', 'حالت پیاده',
      'yürüyerek', 'yürüme modu',
    ],
    respuesta: T('Seleccionando ruta a pie.', 'Selecting walking route.', 'Selecionando rota a pé.',
      '选择步行路线。', 'Выбираю пеший маршрут.', 'مسیر پیاده را انتخاب میکنم.', 'Yürüyüş rotasını seçiyorum.'),
  },
  {
    id: 'modo-bus', type: 'ui-action', target: 'mode-bus', click: true,
    patrones: [
      'modo bus', 'ir en bus', 'ruta en bus', 'seleccionar bus', 'en autobus', 'transporte publico',
      'bus mode', 'by bus', 'select bus', 'public transport mode',
      'modo onibus', 'ir de onibus', 'selecionar onibus',
      '公交模式', '坐公交',
      'на автобусе', 'режим автобуса',
      'با اتوبوس', 'حالت اتوبوس',
      'otobüs modu', 'otobüsle',
    ],
    respuesta: T('Seleccionando ruta en bus.', 'Selecting bus route.', 'Selecionando rota de ônibus.',
      '选择公交路线。', 'Выбираю маршрут на автобусе.', 'مسیر اتوبوس را انتخاب میکنم.', 'Otobüs rotasını seçiyorum.'),
  },
  {
    id: 'modo-carro', type: 'ui-action', target: 'mode-drive', click: true,
    patrones: [
      'modo carro', 'ir en carro', 'ruta en carro', 'seleccionar carro', 'en auto', 'conducir',
      'car mode', 'by car', 'driving mode', 'select car',
      'modo carro', 'ir de carro', 'dirigir',
      '驾车模式', '开车',
      'на машине', 'режим автомобиля',
      'با ماشین', 'حالت ماشین',
      'araba modu', 'arabayla',
    ],
    respuesta: T('Seleccionando ruta en carro.', 'Selecting driving route.', 'Selecionando rota de carro.',
      '选择驾车路线。', 'Выбираю маршрут на машине.', 'مسیر ماشین را انتخاب میکنم.', 'Araba rotasını seçiyorum.'),
  },
  {
    id: 'volver-atras', type: 'ui-action', target: 'volver', click: true,
    patrones: [
      'volver atras', 'ir atras', 'regresar', 'volver a la pantalla anterior', 'atras',
      'go back', 'back', 'previous screen', 'return',
      'voltar', 'voltar atras', 'tela anterior',
      '返回', '后退', '上一页',
      'назад', 'вернуться назад',
      'برگرد', 'بازگشت',
      'geri dön', 'geri git',
    ],
    respuesta: T('Volviendo atrás.', 'Going back.', 'Voltando.',
      '返回。', 'Возвращаюсь назад.', 'برمیگردم.', 'Geri dönüyorum.'),
  },
];

function normalizar(s: string): string {
  return s.toLowerCase()
    .replace(/ı/g, 'i').replace(/İ/g, 'i')
    .normalize('NFD').replace(/\p{Diacritic}/gu, '')
    .replace(/[.,;:!?¡¿()\[\]{}"'`<>|/\\]+/g, ' ')
    .replace(/&#\d+;/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

/** Idioma de la frase del catálogo, sin cambiar el idioma de la interfaz. */
export function idiomaDeFraseCatalogo(original: string): Lang | undefined {
  return idiomaDeFrase(original, normalizar(original));
}

function idiomaDeFrase(original: string, q: string): Lang | undefined {
  if (/[\u3040-\u30ff\u3400-\u4dbf\u4e00-\u9fff]/.test(original)) return 'zh';
  if (/[\u0400-\u04FF]/.test(original)) return 'ru';
  if (/[\u0600-\u06FF]/.test(original)) return 'fa';
  if (/[ıİŞĞğşçÇÖöÜü]/.test(original) || /(harita|isaret|detay|buyut|kucult|sifirla)/.test(q)) return 'tr';
  if (/(the map|zoom in|zoom out|zoom the|screen brightness|brightness|pin details|yellow pin|pink pin|show me|open the|dim the|reduce brightness)/.test(q)) return 'en';
  if (/(o mapa|aproximar|ampliar o|diminua|brilho|mostre|abra o|detalhes do|ponto amarelo|ponto rosa)/.test(q)) return 'pt';
  return undefined; // español por defecto
}

function visible(target: string): boolean {
  if (typeof document === 'undefined') return false;
  const el = document.querySelector<Element>(`[data-voice-action="${target}"]`);
  return !!el && (el.getClientRects?.().length ?? 0) > 0;
}

/**
 * Traduce una frase libre a acciones permitidas por el catálogo.
 * `existentes` viene del detector de intenciones antiguo: si ya reconoció algo,
 * no añadimos nada para no duplicar efectos.
 */
export function matchUiCatalog(
  texto: string,
  _lang: Lang,
  existentes: Array<{ type?: string; payload?: string; selector?: string }> = [],
): VoiceUiAction[] {
  if (existentes.some((a) => !!a.type)) return [];
  if (typeof document !== 'undefined' && document.querySelector('.lock-screen')) return [];

  const q = normalizar(texto);
  const hablarLang = idiomaDeFrase(texto, q);
  const acciones: VoiceUiAction[] = [];
  const tipos = new Set<string>();

  for (const entrada of VOICE_UI_CATALOG) {
    const dedupeKey = `${entrada.type}:${entrada.payload ?? ''}`;
    if (tipos.has(dedupeKey)) continue;
    // "mapa de tótems" es la red, no el mapa de destinos.
    if (entrada.id === 'mapa' && acciones.some((a) => a.type === 'network')) continue;
    if (!entrada.patrones.some((patron) => new RegExp(patron).test(q))) continue;
    if (entrada.target && !entrada.fallbackMapa && !visible(entrada.target)) continue;

    tipos.add(dedupeKey);
    acciones.push({
      id: entrada.id,
      type: entrada.type,
      payload: entrada.payload,
      target: entrada.target,
      selector: entrada.selector ?? (entrada.target ? `[data-voice-action="${entrada.target}"]` : undefined),
      click: entrada.click,
      hablarLang,
    });
  }
  return acciones;
}

export function respuestaUiCatalog(id: string | undefined, lang: Lang): string {
  const entrada = VOICE_UI_CATALOG.find((e) => e.id === id);
  if (!entrada) return lang === 'en' ? 'Done.' : lang === 'pt' ? 'Pronto.' : 'Listo.';
  return entrada.respuesta[lang] || entrada.respuesta.es;
}
