// Datos base migrados del HTML de referencia.
// Las coordenadas x/y son esquematicas del mapa original; lat/lng son reales.

export const CURRENT_TOTEM = {
  "id": "totem_chacao",
  "x": 325,
  "y": 108,
  "name": {
    "es": "Chacao (Principal)",
    "en": "Chacao (Main Totem)"
  },
  "sector": {
    "es": "Av. Francisco de Miranda, Chacao",
    "en": "Francisco de Miranda Ave, Chacao"
  },
  "image": "assets/places/chacaito.webp",
  "lat": 10.493031,
  "lng": -66.854536
} as const;

export const NETWORK_TOTEMS = [
  {
    "id": "t_altamira",
    "image": "assets/places/plaza-altamira.webp",
    "x": 362,
    "y": 105,
    "name": {
      "es": "Tótem Plaza Altamira",
      "en": "Altamira Square Totem"
    },
    "sector": {
      "es": "Av. Francisco de Miranda",
      "en": "Francisco de Miranda Ave"
    },
    "lat": 10.495524,
    "lng": -66.848939
  },
  {
    "id": "t_chacaito",
    "image": "assets/places/chacaito.webp",
    "x": 295,
    "y": 112,
    "name": {
      "es": "Tótem Chacaíto",
      "en": "Chacaíto Totem"
    },
    "sector": {
      "es": "Bulevar de Sabana Grande",
      "en": "Sabana Grande Blvd"
    },
    "lat": 10.491886,
    "lng": -66.868203
  },
  {
    "id": "t_plaza_vzla",
    "image": "assets/places/plaza-venezuela.webp",
    "x": 235,
    "y": 116,
    "name": {
      "es": "Tótem Plaza Venezuela",
      "en": "Plaza Venezuela Totem"
    },
    "sector": {
      "es": "Paseo Colón / Torre La Previsora",
      "en": "Paseo Colón / La Previsora"
    },
    "lat": 10.496234,
    "lng": -66.881876
  },
  {
    "id": "t_bellas_artes",
    "image": "assets/places/bellas-artes.webp",
    "x": 155,
    "y": 114,
    "name": {
      "es": "Tótem Bellas Artes",
      "en": "Bellas Artes Totem"
    },
    "sector": {
      "es": "Plaza de los Museos / Av. México",
      "en": "Museums Square / México Ave"
    },
    "lat": 10.5003,
    "lng": -66.897
  },
  {
    "id": "t_hoyada",
    "image": "assets/places/parque-central.webp",
    "x": 92,
    "y": 112,
    "name": {
      "es": "Tótem La Hoyada",
      "en": "La Hoyada Totem"
    },
    "sector": {
      "es": "Av. Universidad / Centro",
      "en": "Universidad Ave / Downtown"
    },
    "lat": 10.5056,
    "lng": -66.9185
  },
  {
    "id": "t_las_mercedes",
    "image": "assets/places/c-c-paseo-las-mercedes.webp",
    "x": 342,
    "y": 205,
    "name": {
      "es": "Tótem Las Mercedes",
      "en": "Las Mercedes Totem"
    },
    "sector": {
      "es": "Av. Principal de Las Mercedes",
      "en": "Las Mercedes Main Ave"
    },
    "lat": 10.4805,
    "lng": -66.8585
  },
  {
    "id": "t_simbolos",
    "image": "assets/places/los-simbolos.webp",
    "x": 172,
    "y": 178,
    "name": {
      "es": "Tótem Los Símbolos",
      "en": "Los Símbolos Totem"
    },
    "sector": {
      "es": "Paseo Los Ilustres / UCV",
      "en": "Los Ilustres Promenade / UCV"
    },
    "lat": 10.4825,
    "lng": -66.8935
  },
  {
    "id": "t_el_valle",
    "image": "assets/places/el-valle.webp",
    "x": 182,
    "y": 242,
    "name": {
      "es": "Tótem El Valle",
      "en": "El Valle Totem"
    },
    "sector": {
      "es": "Av. Intercomunal de El Valle",
      "en": "El Valle Intercomunal Ave"
    },
    "lat": 10.468466,
    "lng": -66.904964
  }
] as const;
