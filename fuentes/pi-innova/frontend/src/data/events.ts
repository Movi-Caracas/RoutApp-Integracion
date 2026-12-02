// Datos base migrados del HTML de referencia.
// Las coordenadas x/y son esquematicas del mapa original; lat/lng son reales.

export const POSTER = {
  "ev1": {
    "font": "Georgia, 'Times New Roman', serif",
    "tc": "#e0f2fe",
    "bg": "linear-gradient(180deg,#0b1330,#1e3a6e 55%,#0b1330)",
    "art": "<circle cx=\"60\" cy=\"44\" r=\"29\" fill=\"#e0f2fe\"/><circle cx=\"60\" cy=\"44\" r=\"34\" fill=\"none\" stroke=\"#e0f2fe\" stroke-opacity=\".25\"/><g fill=\"#0b1330\" stroke=\"#0b1330\"><path d=\"M33 76q16 10 42 4q15-4 19-17q-14 8-26 0q-10 4-22-2q-8 6-13 15z\" stroke=\"none\"/><path d=\"M46 62c-9-14-1-28 9-26c7 2 4 11-2 13\" fill=\"none\" stroke-width=\"4\" stroke-linecap=\"round\"/><circle cx=\"56\" cy=\"36\" r=\"3.6\" stroke=\"none\"/></g><path d=\"M59 35l8 3-8 2z\" fill=\"#f59e0b\"/><g stroke=\"#e0f2fe\" stroke-opacity=\".5\" fill=\"none\"><path d=\"M24 88q36 8 72 0\"/><path d=\"M34 95q26 6 52 0\"/></g><g fill=\"#fff\"><circle cx=\"16\" cy=\"14\" r=\".9\"/><circle cx=\"102\" cy=\"20\" r=\"1.1\"/><circle cx=\"90\" cy=\"8\" r=\".8\"/><circle cx=\"26\" cy=\"36\" r=\".8\"/></g>"
  },
  "ev2": {
    "font": "'Montserrat', sans-serif",
    "tc": "#fbbf24",
    "bg": "linear-gradient(180deg,#0c0a09,#1c1917 60%,#0c0a09)",
    "art": "<circle cx=\"60\" cy=\"48\" r=\"56\" fill=\"none\" stroke=\"#fbbf24\" stroke-opacity=\".16\" stroke-width=\"112\" stroke-dasharray=\"11.7 11.7\"/><path d=\"M60 0L20 112h80z\" fill=\"#fff\" fill-opacity=\".07\"/><rect x=\"50\" y=\"22\" width=\"20\" height=\"30\" rx=\"10\" fill=\"#fbbf24\"/><path d=\"M50 34h20M50 40h20M50 46h20\" stroke=\"#1c1917\" stroke-width=\"1.2\"/><path d=\"M44 40v5a16 16 0 0032 0v-5M60 61v14M50 75h20\" fill=\"none\" stroke=\"#fbbf24\" stroke-width=\"3\" stroke-linecap=\"round\"/>"
  },
  "ev3": {
    "font": "Georgia, 'Times New Roman', serif",
    "tc": "#fde68a",
    "bg": "linear-gradient(180deg,#450a0a,#9f1239 60%,#450a0a)",
    "art": "<g fill=\"#0b2a6b\" stroke=\"#fde68a\" stroke-width=\"1.4\" stroke-linejoin=\"round\"><path d=\"M60 26l16 24H44z\"/><path d=\"M60 40l21 30H39z\"/><path d=\"M60 56l26 36H34z\"/></g><path d=\"M57 92h6v10h-6z\" fill=\"#92400e\"/><path d=\"M60 12l2.4 6 6.3.4-4.9 4 1.7 6.2-5.5-3.5-5.5 3.5 1.7-6.2-4.9-4 6.3-.4z\" fill=\"#fde68a\"/><g fill=\"#fb7185\"><circle cx=\"54\" cy=\"48\" r=\"2\"/><circle cx=\"66\" cy=\"64\" r=\"2\"/><circle cx=\"50\" cy=\"78\" r=\"2\"/><circle cx=\"72\" cy=\"84\" r=\"2\"/></g><g fill=\"#fff\" fill-opacity=\".8\"><circle cx=\"20\" cy=\"22\" r=\"1.3\"/><circle cx=\"98\" cy=\"30\" r=\"1.1\"/><circle cx=\"30\" cy=\"62\" r=\"1\"/><circle cx=\"96\" cy=\"70\" r=\"1.4\"/><circle cx=\"14\" cy=\"90\" r=\"1\"/></g>"
  },
  "ev4": {
    "font": "'Montserrat', sans-serif",
    "tc": "#ffffff",
    "bg": "linear-gradient(180deg,#4c1d95,#c2410c 62%,#3b0f47)",
    "art": "<circle cx=\"60\" cy=\"62\" r=\"30\" fill=\"#fdba74\"/><path d=\"M0 40h120M0 46h120M0 52h120M0 58h120M0 64h120\" stroke=\"#fff\" stroke-opacity=\".75\" stroke-width=\".6\" fill=\"none\"/><g fill=\"#fff\"><ellipse cx=\"34\" cy=\"55\" rx=\"3.2\" ry=\"2.4\"/><ellipse cx=\"62\" cy=\"43\" rx=\"3.2\" ry=\"2.4\"/><ellipse cx=\"88\" cy=\"49\" rx=\"3.2\" ry=\"2.4\"/></g><path d=\"M37 55V36M65 43V24M91 49V30\" stroke=\"#fff\" stroke-width=\"1\"/><path d=\"M0 86l22-18 16 12 24-26 20 22 14-10 24 20v32H0z\" fill=\"#3b0f47\"/>"
  },
  "ev5": {
    "font": "'Montserrat', sans-serif",
    "tc": "#fde047",
    "bg": "linear-gradient(180deg,#2e1065,#6b21a8 60%,#1e1b4b)",
    "art": "<circle cx=\"42\" cy=\"38\" r=\"22\" fill=\"#fb923c\"/><path d=\"M62 74a24 24 0 0148 0z\" fill=\"#3b9eff\"/><path d=\"M12 86l14-20 14 20z\" fill=\"#f472b6\"/><path d=\"M60 22q8-10 16 0t16 0t16 0\" fill=\"none\" stroke=\"#fde047\" stroke-width=\"3\" stroke-linecap=\"round\"/><rect x=\"70\" y=\"36\" width=\"24\" height=\"24\" rx=\"3\" fill=\"none\" stroke=\"#c084fc\" stroke-width=\"3\" transform=\"rotate(12 82 48)\"/><g fill=\"#fff\" fill-opacity=\".7\"><circle cx=\"20\" cy=\"20\" r=\"1.4\"/><circle cx=\"28\" cy=\"20\" r=\"1.4\"/><circle cx=\"20\" cy=\"28\" r=\"1.4\"/><circle cx=\"28\" cy=\"28\" r=\"1.4\"/></g>"
  }
} as const;

export const EVENTS_DATA = [
  {
    "id": "ev1",
    "image": "assets/events/ev-cantv.webp",
    "title": {"es":"EL LAGO DE LOS CISNES","en":"SWAN LAKE BALLET","zh":"白天鹅之湖","ru":"Лебединое озеро","fa":"دریاچه قوها","tr":"Kuğu Gölü"},
    "subtitle": {"es":"Ballet Clásico de Gala","en":"Classic Gala Ballet","zh":"经典芭蕾音乐会","ru":"Классический балет","fa":"باله کلاسیک","tr":"Klasik Ballet"},
    "date": {"es":"SÁB 12 DIC · 7:00 PM","en":"SAT DEC 12 · 7:00 PM","zh":"12月12日 周六 · 19:00","ru":"12 декабря, сб · 19:00","fa":"شنبه ۱۲ دسامبر · ۱۹:۰۰","tr":"12 ARA · 19:00 Cts"},
    "venue": {"es":"Teatro Teresa Carreño","en":"Teresa Carreño Theater","zh":"Teresa Carreño 剧院","ru":"Театр Тереса Каррено","fa":"تئاتر Teresa Carreño","tr":"Teresa Carreño Tiyatrosu"},
    "destId": "la_hoyada",
    "gradient": "from-slate-900 via-indigo-950 to-sky-900",
    "accent": "#38bdf8"
  },
  {
    "id": "ev2",
    "image": "assets/events/ev-concierto.webp",
    "title": {"es":"VENGA QUE SÍ ES PA' ESO","en":"STAND-UP COMEDY NIGHT","zh":"喜剧之夜","ru":"Комедия вживую","fa":"شب کمدی","tr":"Stand-up Komedi Gecesi"},
    "subtitle": {"es":"Show de Comedia en Vivo","en":"Live Comedy Special","zh":"现场脱口秀","ru":"Стендап","fa":"استندآپ زنده","tr":"Canlı Komedi"},
    "date": {"es":"VIE 04 DIC · 7:30 PM","en":"FRI DEC 04 · 7:30 PM","zh":"12月4日 周五 · 19:30","ru":"4 декабря, пт · 19:30","fa":"جمعه ۴ دسامبر · ۱۹:۳۰","tr":"4 ARA · 19:30 Cum"},
    "venue": {"es":"Teatro Teresa Carreño","en":"Teresa Carreño Theater","zh":"Teresa Carreño 剧院","ru":"Театр Тереса Каррено","fa":"تئاتر Teresa Carreño","tr":"Teresa Carreño Tiyatrosu"},
    "destId": "la_hoyada",
    "gradient": "from-stone-950 via-amber-950 to-yellow-900",
    "accent": "#fbbf24"
  },
  {
    "id": "ev3",
    "image": "assets/events/ev-teatro.webp",
    "title": {"es":"VERSIÓN NAVIDEÑA","en":"CHRISTMAS GALA SHOW","zh":"圣诞音乐会","ru":"Рождественский гала-концерт","fa":"گالای کریسمس","tr":"Noel Galası"},
    "subtitle": {"es":"Concierto & Sala Teatro","en":"Concert & Theater Hall","zh":"音乐会 & 剧场","ru":"Концерт и театр","fa":"کنسرت و سالن تئاتر","tr":"Konser & Tiyatro Salonu"},
    "date": {"es":"VIE 25 DIC · 8:00 PM","en":"FRI DEC 25 · 8:00 PM","zh":"12月25日 周五 · 20:00","ru":"25 декабря, пт · 20:00","fa":"جمعه ۲۵ دسامبر · ۲۰:۰۰","tr":"25 ARA · 20:00 Cum"},
    "venue": {"es":"Centro Cultural Chacao","en":"Chacao Cultural Center","zh":"Chacao 文化中心","ru":"Культурный центр Chacao","fa":"مرکز فرهنگی Chacao","tr":"Chacao Kültür Merkezi"},
    "destId": "chacao",
    "gradient": "from-red-950 via-rose-900 to-amber-900",
    "accent": "#fb7185"
  },
  {
    "id": "ev4",
    "image": "assets/events/ev-bellas-artes.webp",
    "title": {"es":"SINFÓNICA AL ATARDECER","en":"SUNSET SYMPHONY","zh":"日落交响乐","ru":"Симфония на закате","fa":"سمفونی غروب","tr":"Gün Batımı Senfonisi"},
    "subtitle": {"es":"Orquesta Juvenil de Caracas","en":"Caracas Youth Orchestra","zh":"卡拉卡斯青年管弦乐团","ru":"Молодежный оркестр Каракаса","fa":"ارکستر جوان کاراکاس","tr":"Caracas Genç Orkestrası"},
    "date": {"es":"DOM 13 DIC · 5:30 PM","en":"SUN DEC 13 · 5:30 PM","zh":"12月13日 周日 · 17:30","ru":"13 декабря, вс · 17:30","fa":"یکشنبه ۱۳ دسامبر · ۱۷:۳۰","tr":"13 ARA · 17:30 Pzr"},
    "venue": {"es":"Concha Acústica Bello Monte","en":"Bello Monte Acoustic Shell","zh":"Bello Monte 音乐壳","ru":"Акустическая оболочка Bello Monte","fa":"گوشی آکوستیک Bello Monte","tr":"Bello Monte Akustik Kabuk"},
    "destId": "las_mercedes",
    "gradient": "from-blue-950 via-sky-900 to-blue-950",
    "accent": "#3b9eff"
  },
  {
    "id": "ev5",
    "image": "assets/events/ev-feria.webp",
    "title": {"es":"FERIA URBANA & SABORES","en":"URBAN FOOD & ART FAIR","zh":"城市美食 & 艺术集市","ru":"Городская ярмарка еды и искусства","fa":"نمایشگاه غذا و هنر شهری","tr":"Kentsel Yemek & Sanat Fuarı"},
    "subtitle": {"es":"Gastronomía y Arte Local","en":"Local Gastronomy & Art","zh":"本地美食与艺术","ru":"Местная гастрономия и искусство","fa":"گردشگری و هنر محلی","tr":"Yerel Gastronomi & Sanat"},
    "date": {"es":"DOMINGO · 4:00 PM","en":"SUNDAY · 4:00 PM","zh":"周日 · 16:00","ru":"воскресенье · 16:00","fa":"یکشنبه · ۱۶:۰۰","tr":"Pazar · 16:00"},
    "venue": {"es":"Bulevar de Sabana Grande","en":"Sabana Grande Boulevard","zh":"Sabana Grande 大道","ru":"Бульвар Sabana Grande","fa":"بلوار Sabana Grande","tr":"Sabana Grande Caddesi"},
    "destId": "sabana_grande",
    "gradient": "from-purple-950 via-fuchsia-900 to-indigo-950",
    "accent": "#c084fc"
  },
  {
    "id": "ev6",
    "image": "assets/events/ev-orquesta.webp",
    "title": {"es":"CONCIERTO SINFÓNICO","en":"SYMPHONIC CONCERT","zh":"交响音乐会","ru":"Симфонический концерт","fa":"کنسرت سمفونیک","tr":"Senfonik Konser"},
    "subtitle": {"es":"Orquesta Sinfónica de Venezuela","en":"Venezuela Symphony Orchestra","zh":"委内瑞拉交响乐团","ru":"Симфонический оркестр Венесуэлы","fa":"ارکستر سمفونیک ونزوئلا","tr":"Venezuela Senfoni Orkestrası"},
    "date": {"es":"SÁB 19 DIC · 5:00 PM","en":"SAT DEC 19 · 5:00 PM","zh":"12月19日 周六 · 17:00","ru":"19 декабря, сб · 17:00","fa":"شنبه ۱۹ دسامبر · ۱۷:۰۰","tr":"19 ARA · 17:00 Cts"},
    "venue": {"es":"Teatro Teresa Carreño","en":"Teresa Carreño Theater","zh":"Teresa Carreño 剧院","ru":"Театр Тереса Каррено","fa":"تئاتر Teresa Carreño","tr":"Teresa Carreño Tiyatrosu"},
    "destId": "la_hoyada",
    "gradient": "from-sky-950 via-blue-900 to-blue-950",
    "accent": "#3b9eff"
  },
  {
    "id": "ev7",
    "image": "assets/events/ev-gastronomia.webp",
    "title": {"es":"RUTA GASTRONÓMICA","en":"FOOD ROUTE","zh":"美食之旅","ru":"Гастрономический маршрут","fa":"مسیر غذایی","tr":"Gastronomi Rotası"},
    "subtitle": {"es":"Sabores de Caracas","en":"Flavors of Caracas","zh":"加拉加斯风味","ru":"Вкусы Каракаса","fa":"طعم‌های کاراکاس","tr":"Caracas Lezzetleri"},
    "date": {"es":"DOM 06 DIC · 12:00 PM","en":"SUN DEC 06 · 12:00 PM","zh":"12月6日 周日 · 12:00","ru":"6 декабря, вс · 12:00","fa":"یکشنبه ۶ دسامبر · ۱۲:۰۰","tr":"6 ARA Pzr · 12:00"},
    "venue": {"es":"Bulevar de Sabana Grande","en":"Sabana Grande Boulevard","zh":"萨瓦纳格兰德大道","ru":"Бульвар Сабана-Гранде","fa":"بلوار سابانا گرانده","tr":"Sabana Grande Bulvarı"},
    "destId": "sabana_grande",
    "gradient": "from-orange-950 via-amber-900 to-yellow-800",
    "accent": "#fb923c"
  }
] as const;
