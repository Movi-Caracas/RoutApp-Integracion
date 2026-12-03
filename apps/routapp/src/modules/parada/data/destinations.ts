// Datos base migrados del HTML de referencia.
// Las coordenadas x/y son esquematicas del mapa original; lat/lng son reales.

export const DESTINATIONS = {
  "chacao": {
    "id": "chacao",
    "coords": {
      "x": 325,
      "y": 108
    },
    "lineColor": "#ef4444",
    "lineBadge": {
      "es": "Metro L1 · MetroBus 221",
      "en": "Metro L1 · MetroBus 221"
    },
    "distance": "0.2 km",
    "walkTime": {
      "es": "3 min",
      "en": "3 min"
    },
    "busTime": {
      "es": "2 min",
      "en": "2 min"
    },
    "name": {
      "es": "CHACAO",
      "en": "CHACAO"
    },
    "desc": {
      "es": "Eje financiero, gastronómico y cultural de la Av. Francisco de Miranda.",
      "en": "Financial, dining, and cultural hub along Francisco de Miranda Ave."
    },
    "busPath": "M 325,108 L 325,108",
    "walkPath": "M 325,108 L 325,108",
    "stops": [
      {
        "x": 325,
        "y": 108,
        "name": {
          "es": "Tótem Principal Chacao",
          "en": "Chacao Main Totem"
        },
        "type": "totem"
      },
      {
        "x": 332,
        "y": 108,
        "name": {
          "es": "Estación Metro Chacao",
          "en": "Chacao Metro Station"
        },
        "type": "metro"
      },
      {
        "x": 325,
        "y": 108,
        "name": {
          "es": "Plaza Bolívar de Chacao",
          "en": "Chacao Bolívar Square"
        },
        "type": "stop",
        "image": "assets/places/chacaito.webp",
        "url": "https://es.wikipedia.org/wiki/Chacao_(Venezuela)"
      }
    ],
    "malls": [
      {
        "x": 322,
        "y": 92,
        "name": {
          "es": "Centro Sambil Caracas (Ref.)",
          "en": "Sambil Caracas Mall (Ref.)"
        },
        "dist": "350 m",
        "image": "assets/places/sambil.webp",
        "url": "https://es.wikipedia.org/wiki/Centro_Sambil_Caracas"
      },
      {
        "x": 344,
        "y": 90,
        "name": {
          "es": "Centro San Ignacio (Ref.)",
          "en": "San Ignacio Center (Ref.)"
        },
        "dist": "450 m",
        "image": "assets/places/centro-san-ignacio.webp",
        "url": "https://es.wikipedia.org/wiki/Centro_San_Ignacio"
      },
      {
        "x": 315,
        "y": 122,
        "name": {
          "es": "C.C. Mata de Coco (Ref.)",
          "en": "Mata de Coco Mall (Ref.)"
        },
        "dist": "300 m",
        "image": "assets/places/chacaito.webp",
        "url": "https://es.wikipedia.org/wiki/Municipio_Chacao"
      }
    ],
    "pharmacies": [
      {
        "x": 320,
        "y": 100,
        "name": { "es": "Farmatodo Chacao", "en": "Farmatodo Chacao" },
        "dist": "250 m",
        "address": "Av. Francisco de Miranda, Chacao, Caracas",
        "hours": "24h",
        "url": "https://www.farmatodo.com.ve/"
      },
      {
        "x": 330,
        "y": 112,
        "name": { "es": "Farmatodo Los Palos Grandes", "en": "Farmatodo Los Palos Grandes" },
        "dist": "900 m",
        "address": "Av. Principal de Los Palos Grandes, Caracas",
        "hours": "24h",
        "url": "https://www.farmatodo.com.ve/"
      }
    ],
    "commerce": [
      { "name": { "es": "Centro San Ignacio", "en": "Centro San Ignacio" }, "kind": "mall", "dist": "450 m", "address": "Av. Blandín, La Castellana, Caracas" },
      { "name": { "es": "Sambil Caracas", "en": "Sambil Caracas" }, "kind": "mall", "dist": "350 m", "address": "Av. Libertador, Chacao, Caracas" },
      { "name": { "es": "Mercado Municipal de Chacao", "en": "Chacao Municipal Market" }, "kind": "market", "dist": "300 m", "address": "Calle Cecilio Acosta, Chacao" },
      { "name": { "es": "Cafés y restaurantes Av. Francisco de Miranda", "en": "Cafes and restaurants on Av. Francisco de Miranda" }, "kind": "food", "dist": "100 m", "address": "Av. Francisco de Miranda, Chacao" }
    ],
    "lat": 10.493031,
    "lng": -66.854536
  },
  "plaza_venezuela": {
    "id": "plaza_venezuela",
    "coords": {
      "x": 235,
      "y": 116
    },
    "lineColor": "#ef4444",
    "lineBadge": {
      "es": "Metro L1 / L3 · MetroBus",
      "en": "Metro L1 / L3 · MetroBus"
    },
    "distance": "3.5 km",
    "walkTime": {
      "es": "42 min",
      "en": "42 min"
    },
    "busTime": {
      "es": "10 min",
      "en": "10 min"
    },
    "name": {
      "es": "PLAZA VENEZUELA",
      "en": "PLAZA VENEZUELA"
    },
    "desc": {
      "es": "Nodo central de conexión entre el Este, Oeste y Sur de Caracas.",
      "en": "Central transit hub connecting East, West, and South Caracas."
    },
    "busPath": "M 325,108 L 295,112 L 265,115 L 235,116",
    "walkPath": "M 325,108 L 292,116 L 260,120 L 235,116",
    "stops": [
      {
        "x": 295,
        "y": 112,
        "name": {
          "es": "Estación Chacaíto",
          "en": "Chacaíto Station"
        },
        "type": "metro",
        "image": "assets/places/chacaito.webp",
        "url": "https://es.wikipedia.org/wiki/Chaca%C3%ADto_(metro_de_Caracas)"
      },
      {
        "x": 265,
        "y": 115,
        "name": {
          "es": "Estación Sabana Grande",
          "en": "Sabana Grande Station"
        },
        "type": "metro",
        "image": "assets/places/sabana-grande.webp",
        "url": "https://es.wikipedia.org/wiki/Sabana_Grande_(metro_de_Caracas)"
      },
      {
        "x": 235,
        "y": 116,
        "name": {
          "es": "Terminal Plaza Venezuela",
          "en": "Plaza Venezuela Hub"
        },
        "type": "stop",
        "image": "assets/places/plaza-venezuela.webp",
        "url": "https://es.wikipedia.org/wiki/Plaza_Venezuela_(Caracas)"
      }
    ],
    "malls": [
      {
        "x": 256,
        "y": 101,
        "name": {
          "es": "C.C. El Recreo (Ref.)",
          "en": "El Recreo Mall (Ref.)"
        },
        "dist": "400 m",
        "image": "assets/places/el-recreo.webp",
        "url": "https://es.wikipedia.org/wiki/Centro_Comercial_El_Recreo"
      },
      {
        "x": 230,
        "y": 131,
        "name": {
          "es": "C.C. Los Cedros (Ref.)",
          "en": "Los Cedros Mall (Ref.)"
        },
        "dist": "350 m",
        "image": "assets/places/sabana-grande.webp",
        "url": "https://es.wikipedia.org/wiki/Sabana_Grande_(Caracas)"
      },
      {
        "x": 245,
        "y": 102,
        "name": {
          "es": "Galerías Bolívar (Ref.)",
          "en": "Bolívar Galleries (Ref.)"
        },
        "dist": "500 m",
        "image": "assets/places/plaza-venezuela.webp",
        "url": "https://es.wikipedia.org/wiki/Plaza_Venezuela_(Caracas)"
      }
    ],
    "commerce": [
      { "name": { "es": "Zona comercial Plaza Venezuela", "en": "Plaza Venezuela commercial area" }, "kind": "shop", "dist": "100 m", "address": "Plaza Venezuela, Caracas" },
      { "name": { "es": "Restaurantes y servicios Plaza Venezuela", "en": "Restaurants and services at Plaza Venezuela" }, "kind": "food", "dist": "150 m", "address": "Plaza Venezuela" }
    ],
    "lat": 10.496234,
    "lng": -66.881876
  },
  "la_hoyada": {
    "id": "la_hoyada",
    "coords": {
      "x": 92,
      "y": 112
    },
    "lineColor": "#ef4444",
    "lineBadge": {
      "es": "Metro L1 · Ruta Av. Bolívar",
      "en": "Metro L1 · Bolívar Ave Route"
    },
    "distance": "7.3 km",
    "walkTime": {
      "es": "1 h 28 min",
      "en": "1 hr 28 min"
    },
    "busTime": {
      "es": "20 min",
      "en": "20 min"
    },
    "name": {
      "es": "LA HOYADA",
      "en": "LA HOYADA"
    },
    "desc": {
      "es": "Casco histórico, comercial y administrativo del centro de Caracas.",
      "en": "Historic, commercial, and administrative heart of Downtown Caracas."
    },
    "busPath": "M 325,108 L 295,112 L 235,116 L 185,115 L 135,113 L 92,112",
    "walkPath": "M 325,108 L 290,115 L 225,119 L 155,116 L 92,112",
    "stops": [
      {
        "x": 235,
        "y": 116,
        "name": {
          "es": "Plaza Venezuela",
          "en": "Plaza Venezuela"
        },
        "type": "metro",
        "image": "assets/places/plaza-venezuela.webp",
        "url": "https://es.wikipedia.org/wiki/Plaza_Venezuela_(metro_de_Caracas)"
      },
      {
        "x": 185,
        "y": 115,
        "name": {
          "es": "Colegio de Ingenieros",
          "en": "Colegio de Ingenieros"
        },
        "type": "metro",
        "image": "assets/places/bellas-artes.webp",
        "url": "https://es.wikipedia.org/wiki/Colegio_de_Ingenieros_(metro_de_Caracas)"
      },
      {
        "x": 145,
        "y": 114,
        "name": {
          "es": "Bellas Artes / Parque Carabobo",
          "en": "Bellas Artes / Parque Carabobo"
        },
        "type": "metro",
        "image": "assets/places/bellas-artes.webp",
        "url": "https://es.wikipedia.org/wiki/Museo_de_Bellas_Artes_de_Caracas"
      },
      {
        "x": 92,
        "y": 112,
        "name": {
          "es": "Estación y Terminal La Hoyada",
          "en": "La Hoyada Station & Terminal"
        },
        "type": "stop",
        "image": "assets/places/panteon-nacional.webp",
        "url": "https://es.wikipedia.org/wiki/La_Hoyada_(metro_de_Caracas)"
      }
    ],
    "malls": [
      {
        "x": 84,
        "y": 97,
        "name": {
          "es": "Galerías Ávila / Centro (Ref.)",
          "en": "Galerías Ávila / Downtown (Ref.)"
        },
        "dist": "450 m",
        "image": "assets/places/panteon-nacional.webp",
        "url": "https://es.wikipedia.org/wiki/Centro_Sim%C3%B3n_Bol%C3%ADvar"
      },
      {
        "x": 108,
        "y": 125,
        "name": {
          "es": "C.C. Parque Central (Ref.)",
          "en": "Parque Central Complex (Ref.)"
        },
        "dist": "600 m"
      ,
        "image": "assets/places/parque-central.webp",
        "url": "https://es.wikipedia.org/wiki/Parque_Central_(Caracas)"
      },
      {
        "x": 76,
        "y": 122,
        "name": {
          "es": "Galerías Capitolio (Ref.)",
          "en": "Capitolio Commercial Galleries (Ref.)"
        },
        "dist": "400 m"
      ,
        "image": "assets/places/panteon-nacional.webp",
        "url": "https://es.wikipedia.org/wiki/Capitolio_Federal"
      }
    ],
    "lat": 10.5056,
    "lng": -66.9185
  },
  "sabana_grande": {
    "id": "sabana_grande",
    "coords": {
      "x": 268,
      "y": 114
    },
    "lineColor": "#3b9eff",
    "lineBadge": {
      "es": "Metro L1 · Bulevar Peatonal",
      "en": "Metro L1 · Pedestrian Blvd"
    },
    "distance": "2.3 km",
    "walkTime": {
      "es": "28 min",
      "en": "28 min"
    },
    "busTime": {
      "es": "8 min",
      "en": "8 min"
    },
    "name": {
      "es": "SABANA GRANDE",
      "en": "SABANA GRANDE"
    },
    "desc": {
      "es": "Bulevar peatonal emblemático, comercios, cafés y galerías urbanas.",
      "en": "Iconic pedestrian boulevard with shops, cafes, and urban galleries."
    },
    "busPath": "M 325,108 L 295,112 L 268,114",
    "walkPath": "M 325,108 L 295,114 L 268,114",
    "stops": [
      {
        "x": 295,
        "y": 112,
        "name": {
          "es": "Plaza Brión de Chacaíto",
          "en": "Chacaíto Brión Square"
        },
        "type": "metro"
      },
      {
        "x": 268,
        "y": 114,
        "name": {
          "es": "Estación Sabana Grande",
          "en": "Sabana Grande Station"
        },
        "type": "stop"
      }
    ],
    "malls": [
      {
        "x": 260,
        "y": 100,
        "name": {
          "es": "C.C. El Recreo (Ref.)",
          "en": "El Recreo Mall (Ref.)"
        },
        "dist": "250 m"
      ,
        "image": "assets/places/el-recreo.webp",
        "url": "https://es.wikipedia.org/wiki/Centro_Comercial_El_Recreo"
      },
      {
        "x": 284,
        "y": 101,
        "name": {
          "es": "C.C. Chacaíto / Único (Ref.)",
          "en": "Chacaíto / Único Mall (Ref.)"
        },
        "dist": "380 m"
      ,
        "image": "assets/places/c-c-chaca-to-nico.webp",
        "url": "https://es.wikipedia.org/wiki/Centro_Comercial_Ciudad_Tamanaco"
      },
      {
        "x": 274,
        "y": 127,
        "name": {
          "es": "City Market Bulevar (Ref.)",
          "en": "City Market Blvd (Ref.)"
        },
        "dist": "180 m"
      }
    ],
    "lat": 10.495355,
    "lng": -66.876524
  },
  "las_mercedes": {
    "id": "las_mercedes",
    "coords": {
      "x": 344,
      "y": 206
    },
    "lineColor": "#0073FF",
    "lineBadge": {
      "es": "MetroBus 222 · Ruta Chacaíto",
      "en": "MetroBus 222 · Chacaíto Route"
    },
    "distance": "2.8 km",
    "walkTime": {
      "es": "34 min",
      "en": "34 min"
    },
    "busTime": {
      "es": "11 min",
      "en": "11 min"
    },
    "name": {
      "es": "LAS MERCEDES",
      "en": "LAS MERCEDES"
    },
    "desc": {
      "es": "Zona gastronómica, vida nocturna y centros comerciales modernos.",
      "en": "Premier dining district, nightlife, and modern shopping malls."
    },
    "busPath": "M 325,108 L 318,112 L 324,168 L 344,206",
    "walkPath": "M 325,108 L 330,148 L 336,182 L 344,206",
    "stops": [
      {
        "x": 318,
        "y": 112,
        "name": {
          "es": "Parada MetroBus Chacaíto",
          "en": "Chacaíto MetroBus Stop"
        },
        "type": "bus"
      },
      {
        "x": 325,
        "y": 165,
        "name": {
          "es": "Puente Veracruz / Río Guaire",
          "en": "Veracruz Bridge / Guaire River"
        },
        "type": "bus"
      },
      {
        "x": 344,
        "y": 206,
        "name": {
          "es": "Plaza Alfredo Sadel",
          "en": "Alfredo Sadel Square"
        },
        "type": "stop",
        "image": "assets/places/c-c-paseo-las-mercedes.webp",
        "url": "https://es.wikipedia.org/wiki/Las_Mercedes_(Caracas)"
      }
    ],
    "malls": [
      {
        "x": 329,
        "y": 194,
        "name": {
          "es": "Tolón Fashion Mall (Ref.)",
          "en": "Tolón Fashion Mall (Ref.)"
        },
        "dist": "220 m"
      ,
        "image": "assets/places/tol-n-fashion-mall.webp",
        "url": "https://es.wikipedia.org/wiki/Tol%C3%B3n_Fashion_Mall"
      },
      {
        "x": 362,
        "y": 215,
        "name": {
          "es": "C.C. Paseo Las Mercedes (Ref.)",
          "en": "Paseo Las Mercedes Mall (Ref.)"
        },
        "dist": "450 m"
      ,
        "image": "assets/places/c-c-paseo-las-mercedes.webp",
        "url": "https://es.wikipedia.org/wiki/Paseo_Las_Mercedes"
      },
      {
        "x": 356,
        "y": 192,
        "name": {
          "es": "C.C. San Ignacio / Cubo Negro (Ref.)",
          "en": "Cubo Negro Center (Ref.)"
        },
        "dist": "550 m"
      ,
        "image": "assets/places/centro-san-ignacio.webp",
        "url": "https://es.wikipedia.org/wiki/Centro_San_Ignacio"
      }
    ],
    "lat": 10.4805,
    "lng": -66.8585
  },
  "coche": {
    "id": "coche",
    "coords": {
      "x": 168,
      "y": 284
    },
    "lineColor": "#3b82f6",
    "lineBadge": {
      "es": "Metro L3 · Ruta Valle-Coche",
      "en": "Metro L3 · Valle-Coche Route"
    },
    "distance": "10.1 km",
    "walkTime": {
      "es": "2 h 00 min",
      "en": "2 hr 00 min"
    },
    "busTime": {
      "es": "28 min",
      "en": "28 min"
    },
    "name": {
      "es": "COCHE",
      "en": "COCHE"
    },
    "desc": {
      "es": "Sector sur de Caracas, mercado mayorista e intercambio vial Valle-Coche.",
      "en": "Southern Caracas sector, wholesale market, and Valle-Coche interchange."
    },
    "busPath": "M 325,108 L 235,116 L 168,122 L 176,180 L 182,238 L 168,284",
    "walkPath": "M 325,108 L 245,125 L 172,178 L 180,235 L 168,284",
    "stops": [
      {
        "x": 235,
        "y": 116,
        "name": {
          "es": "Transferencia Plaza Venezuela (L3)",
          "en": "Plaza Venezuela Transfer (L3)"
        },
        "type": "metro",
        "image": "assets/places/plaza-venezuela.webp",
        "url": "https://es.wikipedia.org/wiki/Plaza_Venezuela_(metro_de_Caracas)"
      },
      {
        "x": 174,
        "y": 178,
        "name": {
          "es": "Estación Los Símbolos",
          "en": "Los Símbolos Station"
        },
        "type": "metro",
        "image": "assets/places/los-simbolos.webp",
        "url": "https://es.wikipedia.org/wiki/Los_S%C3%ADmbolos_(metro_de_Caracas)"
      },
      {
        "x": 182,
        "y": 238,
        "name": {
          "es": "Estación El Valle / Jardines",
          "en": "El Valle / Los Jardines Station"
        },
        "type": "metro"
      },
      {
        "x": 168,
        "y": 284,
        "name": {
          "es": "Estación Mercado / Coche",
          "en": "Mercado / Coche Station"
        },
        "type": "stop",
        "image": "assets/places/coche.webp",
        "url": "https://es.wikipedia.org/wiki/Coche_(metro_de_Caracas)"
      }
    ],
    "malls": [
      {
        "x": 152,
        "y": 274,
        "name": {
          "es": "C.C. Coche / Mercado Mayor (Ref.)",
          "en": "Coche Commercial Center (Ref.)"
        },
        "dist": "300 m"
      ,
        "image": "assets/places/c-c-coche-mercado-mayor.webp",
        "url": "https://es.wikipedia.org/wiki/Mercado_Mayor_de_Coche"
      },
      {
        "x": 156,
        "y": 215,
        "name": {
          "es": "C.C. Los Próceres / IPSFA (Ref.)",
          "en": "Los Próceres Mall (Ref.)"
        },
        "dist": "1.8 km"
      ,
        "image": "assets/places/c-c-los-pr-ceres-ipsfa.jpg",
        "url": "https://es.wikipedia.org/wiki/Paseo_Los_Pr%C3%B3ceres"
      }
    ],
    "lat": 10.447824,
    "lng": -66.923477
  },
  "los_simbolos": {
    "id": "los_simbolos",
    "coords": {
      "x": 172,
      "y": 178
    },
    "lineColor": "#3b82f6",
    "lineBadge": {
      "es": "Metro L3 · Ruta UCV / Los Ilustres",
      "en": "Metro L3 · UCV / Los Ilustres"
    },
    "distance": "5.2 km",
    "walkTime": {
      "es": "1 h 04 min",
      "en": "1 hr 04 min"
    },
    "busTime": {
      "es": "16 min",
      "en": "16 min"
    },
    "name": {
      "es": "LOS SÍMBOLOS",
      "en": "LOS SÍMBOLOS"
    },
    "desc": {
      "es": "Acceso al Paseo Los Ilustres, Ciudad Universitaria (UCV) y Los Próceres.",
      "en": "Gateway to Los Ilustres Promenade, UCV Campus, and Los Próceres."
    },
    "busPath": "M 325,108 L 295,112 L 235,116 L 185,122 L 172,178",
    "walkPath": "M 325,108 L 265,120 L 205,140 L 172,178",
    "stops": [
      {
        "x": 235,
        "y": 116,
        "name": {
          "es": "Plaza Venezuela",
          "en": "Plaza Venezuela"
        },
        "type": "metro",
        "image": "assets/places/plaza-venezuela.webp",
        "url": "https://es.wikipedia.org/wiki/Plaza_Venezuela_(metro_de_Caracas)"
      },
      {
        "x": 192,
        "y": 142,
        "name": {
          "es": "Ciudad Universitaria (UCV)",
          "en": "University City (UCV)"
        },
        "type": "metro",
        "image": "assets/places/ucv.webp",
        "url": "https://es.wikipedia.org/wiki/Ciudad_Universitaria_de_Caracas"
      },
      {
        "x": 172,
        "y": 178,
        "name": {
          "es": "Plaza Las Tres Gracias / Los Símbolos",
          "en": "Las Tres Gracias / Los Símbolos"
        },
        "type": "stop",
        "image": "assets/places/plaza-las-tres-gracias.webp",
        "url": "https://es.wikipedia.org/wiki/Plaza_Las_Tres_Gracias"
      }
    ],
    "malls": [
      {
        "x": 154,
        "y": 194,
        "name": {
          "es": "C.C. Los Próceres (Ref.)",
          "en": "Los Próceres Mall (Ref.)"
        },
        "dist": "750 m"
      ,
        "image": "assets/places/c-c-los-pr-ceres.jpg",
        "url": "https://es.wikipedia.org/wiki/Paseo_Los_Pr%C3%B3ceres"
      },
      {
        "x": 194,
        "y": 168,
        "name": {
          "es": "C.C. Valle Abajo / Santa Mónica (Ref.)",
          "en": "Santa Mónica Center (Ref.)"
        },
        "dist": "600 m"
      ,
        "image": "assets/places/c-c-los-pr-ceres.jpg",
        "url": "https://es.wikipedia.org/wiki/El_Valle_(Caracas)"
      }
    ],
    "lat": 10.4825,
    "lng": -66.8935
  },
  "el_valle": {
    "id": "el_valle",
    "coords": {
      "x": 182,
      "y": 242
    },
    "lineColor": "#3b82f6",
    "lineBadge": {
      "es": "Metro L3 · MetroBus 601",
      "en": "Metro L3 · MetroBus 601"
    },
    "distance": "7.9 km",
    "walkTime": {
      "es": "1 h 36 min",
      "en": "1 hr 36 min"
    },
    "busTime": {
      "es": "22 min",
      "en": "22 min"
    },
    "name": {
      "es": "EL VALLE",
      "en": "EL VALLE"
    },
    "desc": {
      "es": "Parroquia residencial y comercial del sur con conexión directa Línea 3.",
      "en": "Southern residential and commercial district with direct Line 3 access."
    },
    "busPath": "M 325,108 L 235,116 L 185,122 L 172,178 L 182,242",
    "walkPath": "M 325,108 L 245,122 L 176,178 L 182,242",
    "stops": [
      {
        "x": 235,
        "y": 116,
        "name": {
          "es": "Plaza Venezuela (Conexión L3)",
          "en": "Plaza Venezuela (L3 Transfer)"
        },
        "type": "metro",
        "image": "assets/places/plaza-venezuela.webp",
        "url": "https://es.wikipedia.org/wiki/Plaza_Venezuela_(metro_de_Caracas)"
      },
      {
        "x": 172,
        "y": 178,
        "name": {
          "es": "Estación Los Símbolos",
          "en": "Los Símbolos Station"
        },
        "type": "metro",
        "image": "assets/places/los-simbolos.webp",
        "url": "https://es.wikipedia.org/wiki/Los_S%C3%ADmbolos_(metro_de_Caracas)"
      },
      {
        "x": 177,
        "y": 210,
        "name": {
          "es": "Estación La Bandera",
          "en": "La Bandera Station"
        },
        "type": "metro",
        "image": "assets/places/los-simbolos.webp",
        "url": "https://es.wikipedia.org/wiki/La_Bandera_(metro_de_Caracas)"
      },
      {
        "x": 182,
        "y": 242,
        "name": {
          "es": "Estación El Valle",
          "en": "El Valle Station"
        },
        "type": "stop",
        "image": "assets/places/el-valle.webp",
        "url": "https://es.wikipedia.org/wiki/El_Valle_(metro_de_Caracas)"
      }
    ],
    "malls": [
      {
        "x": 199,
        "y": 236,
        "name": {
          "es": "C.C. El Valle (Ref.)",
          "en": "El Valle Mall (Ref.)"
        },
        "dist": "150 m"
      ,
        "image": "assets/places/c-c-el-valle-centro-comercial.webp",
        "url": "https://es.wikipedia.org/wiki/El_Valle_(Caracas)"
      },
      {
        "x": 162,
        "y": 205,
        "name": {
          "es": "C.C. Los Próceres (Ref.)",
          "en": "Los Próceres Mall (Ref.)"
        },
        "dist": "1.1 km"
      ,
        "image": "assets/places/c-c-los-pr-ceres.jpg",
        "url": "https://es.wikipedia.org/wiki/Paseo_Los_Pr%C3%B3ceres"
      }
    ],
    "lat": 10.468466,
    "lng": -66.904964
  },
  "ucv": {
    "id": "ucv",
    "coords": { "x": 210, "y": 132 },
    "lineColor": "#3b82f6",
    "lineBadge": { "es": "Metro L3 · Ciudad Universitaria", "en": "Metro L3 · Ciudad Universitaria" },
    "distance": "4.2 km",
    "walkTime": { "es": "52 min", "en": "52 min" },
    "busTime": { "es": "14 min", "en": "14 min" },
    "name": { "es": "UCV", "en": "UCV" },
    "desc": {
      "es": "Ciudad Universitaria de Caracas, campus principal de la Universidad Central de Venezuela y Patrimonio Mundial de la UNESCO.",
      "en": "Caracas University City, main campus of the Central University of Venezuela and a UNESCO World Heritage Site."
    },
    "busPath": "M 325,108 L 295,112 L 265,115 L 235,116 L 210,132",
    "walkPath": "M 325,108 L 292,116 L 260,120 L 235,122 L 210,132",
    "stops": [
      { "x": 265, "y": 115, "name": { "es": "Sabana Grande", "en": "Sabana Grande" }, "type": "metro" },
      { "x": 235, "y": 116, "name": { "es": "Plaza Venezuela / Ciudad Universitaria", "en": "Plaza Venezuela / Ciudad Universitaria" }, "type": "metro" },
      { "x": 210, "y": 132, "name": { "es": "UCV - Ciudad Universitaria", "en": "UCV - University City" }, "type": "stop" }
    ],
    "malls": [
      { "x": 218, "y": 124, "name": { "es": "Tierra de Nadie (Ref.)", "en": "Tierra de Nadie (Ref.)" }, "dist": "250 m" },
      { "x": 202, "y": 140, "name": { "es": "Aula Magna UCV (Ref.)", "en": "UCV Aula Magna (Ref.)" }, "dist": "300 m" },
      { "x": 224, "y": 138, "name": { "es": "Jardín Botánico (Ref.)", "en": "Botanical Garden (Ref.)" }, "dist": "450 m" }
    ],
    "lat": 10.4896,
    "lng": -66.8906
  }
} as const;

export type DestinationId = keyof typeof DESTINATIONS;
import type { Destination } from './types';
export type DestinationData = Destination;

import { project, MAP_BOUNDS, type MapBounds } from '../lib/map';
import { hav } from '../../../shared/geo';

// Totem origin default (Chacao)
const TOTEM_ORIGIN = { lat: 10.488, lng: -66.852 };

const dynamicDestinationsRecord: Record<string, DestinationData> = {};

export function registerDynamicDestination(item: {
  id: string;
  name: string;
  lat: number;
  lng: number;
  desc?: string;
  lineColor?: string;
  geojson?: any;
  busPath?: string;
  walkPath?: string;
  stops?: any[];
}): DestinationData {
  const distanceKm = hav([TOTEM_ORIGIN.lat, TOTEM_ORIGIN.lng], [item.lat, item.lng]);
  const distanceStr = distanceKm < 1 ? `${Math.round(distanceKm * 1000)} m` : `${distanceKm.toFixed(1)} km`;
  const walkMin = Math.max(1, Math.round((distanceKm / 4.8) * 60));
  const busMin = Math.max(1, Math.round(walkMin * 0.35));

  const proj = project({ lat: item.lat, lng: item.lng }, MAP_BOUNDS);

  const dest: DestinationData = {
    id: item.id,
    coords: { x: proj.x, y: proj.y },
    lineColor: item.lineColor || '#3b82f6',
    lineBadge: { es: item.name, en: item.name },
    distance: distanceStr,
    walkTime: { es: `${walkMin} min`, en: `${walkMin} min` },
    busTime: { es: `${busMin} min`, en: `${busMin} min` },
    name: { es: item.name, en: item.name },
    desc: { es: item.desc || item.name, en: item.desc || item.name },
    busPath: item.busPath || `M 240,155 L ${proj.x},${proj.y}`,
    walkPath: item.walkPath || `M 240,155 L ${proj.x},${proj.y}`,
    stops: item.stops && item.stops.length > 0 ? item.stops : [
      { x: proj.x, y: proj.y, name: { es: item.name, en: item.name }, type: 'stop' }
    ],
    malls: [],
    geojson: item.geojson,
    lat: item.lat,
    lng: item.lng
  } as DestinationData;

  dynamicDestinationsRecord[item.id] = dest;
  return dest;
}

export function upsertGeocodeDestination(item: {
  id: string;
  name: string;
  lat: number;
  lng: number;
  kind?: string;
  description?: string;
  geojson?: any;
}): DestinationData {
  return registerDynamicDestination({
    id: `geo_${item.id}`,
    name: item.name,
    lat: item.lat,
    lng: item.lng,
    desc: item.description || item.kind,
    geojson: item.geojson
  });
}

export function getDestination(id: string | null): DestinationData | null {
  if (!id) return null;
  if ((DESTINATIONS as Record<string, DestinationData>)[id]) {
    return (DESTINATIONS as Record<string, DestinationData>)[id];
  }
  return dynamicDestinationsRecord[id] ?? null;
}

// Devuelve el destino conocido más cercano a un punto (para abrir el mapa
// cuando Laura marca un lugar cercano que no es uno de los destinos).
export function closestDestination(lat: number, lng: number): DestinationData | null {
  let mejor: DestinationData | null = null;
  let dist = Infinity;
  const allDests = [...Object.values(DESTINATIONS), ...Object.values(dynamicDestinationsRecord)] as DestinationData[];
  for (const d of allDests) {
    const dx = (lng - d.lng) * 111320 * Math.cos(((lat + d.lat) / 2) * Math.PI / 180);
    const dy = (lat - d.lat) * 110540;
    const dd = dx * dx + dy * dy;
    if (dd < dist) { dist = dd; mejor = d; }
  }
  return mejor;
}
