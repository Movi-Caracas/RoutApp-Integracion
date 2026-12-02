export type Section = 'resumen' | 'audiencia' | 'anuncios' | 'comportamiento' | 'destinos' | 'exportar' | 'admin';

export type Totales = {
  usuarios_registrados: number;
  usuarios_activos: number;
  sesiones: number;
  eventos: number;
  impresiones: number;
  vistas: number;
  clicks: number;
  ctr: number;
  permanencia_ms: number;
  retencion: number;
  cobertura_destinos: number;
  eventos_beta: number;
  busquedas: number;
  interacciones_ui: number;
  errores_ui: number;
  duracion_sesion_ms: number;
};

export type KpiDelta = {
  id: string;
  etiqueta: string;
  valor: number;
  anterior: number;
  delta: number;
  formato: 'numero' | 'porcentaje' | 'ms';
};

export type PuntoDia = {
  dia: string;
  sesiones: number;
  eventos: number;
  usuarios: number;
  impresiones: number;
  clicks: number;
};

export type MetricaAnuncio = {
  id: string;
  titulo: string;
  categoria: string;
  impresiones: number;
  vistas: number;
  clicks: number;
  ctr: number;
  permanencia_ms: number;
  usuarios: number;
};

export type MetricaTipo = {
  categoria: string;
  impresiones: number;
  vistas: number;
  clicks: number;
  ctr: number;
  permanencia_ms: number;
};

export type MetricaDestino = {
  id: string;
  nombre: string;
  lat: number;
  lng: number;
  visitas: number;
  usuarios: number;
  rutas: number;
  share: number;
  sesiones: number;
};

export type Persona = {
  id?: number;
  etiqueta: string;
  descripcion?: string;
  usuarios: number;
  destino_top: string;
  tipo_top: string;
  actividad: number;
  ctr: number;
  permanencia_ms: number;
};

export type PerfilUsuario = {
  id: string;
  segmento: string;
  sesiones: number;
  eventos: number;
  destino_top: string;
  favoritos?: string[];
  anuncio_top: string;
  tipo_top: string;
  ctr: number;
  permanencia_ms: number;
  ultima: string;
};

export type Cohorte = { etiqueta: string; usuarios: number };
export type MetricaCanal = { canal: string; eventos: number; usuarios: number; valor?: number };
export type PasoEmbudo = { paso: string; usuarios: number; tasa: number };
export type MetricaSeccion = { seccion: string; eventos: number; usuarios: number };
export type AfinidadSegmento = {
  segmento: string;
  usuarios: number;
  categoria_top: string;
  ctr: number;
  permanencia_ms: number;
  destino_top: string;
  anuncio_top: string;
  confianza: number;
};
export type CalidadDatos = {
  eventos_totales: number;
  eventos_validos: number;
  tipos_detectados: string[];
  primer_evento?: string;
  ultimo_evento?: string;
  dias_con_datos: number;
};

export type RangoInfo = {
  id: string;
  etiqueta: string;
  desde?: string;
  hasta?: string;
  dias?: number;
};

export type MinutoRT = { minuto: string; eventos: number };
export type MetricaAnuncioRT = { id: string; titulo: string; eventos: number; clicks: number };
export type MetricaDestinoRT = { id: string; nombre: string; eventos: number };

export type TiempoReal = {
  ventana_minutos: number;
  desde: string;
  hasta: string;
  eventos: number;
  usuarios_activos: number;
  sesiones: number;
  eventos_por_minuto: number;
  ultimo_evento?: string;
  por_tipo: MetricaCanal[];
  anuncios: MetricaAnuncioRT[];
  destinos: MetricaDestinoRT[];
  minutos: MinutoRT[];
};

export type Snapshot = {
  generado: string;
  privacidad: string;
  beta: boolean;
  rango?: RangoInfo;
  comparativo_periodo?: string;
  totales: Totales;
  comparativo: KpiDelta[];
  serie_diaria: PuntoDia[];
  anuncios: MetricaAnuncio[];
  tipos: MetricaTipo[];
  destinos: MetricaDestino[];
  horas: number[];
  personas: Persona[];
  usuarios: PerfilUsuario[];
  cohortes: Cohorte[];
  canales: MetricaCanal[];
  embudo: PasoEmbudo[];
  secciones: MetricaSeccion[];
  afinidad: AfinidadSegmento[];
  calidad_datos: CalidadDatos;
  tiempo_real?: TiempoReal;
};

export type AdminUser = {
  name: string;
  id: string;
  created_at?: string;
  totp_confirmed?: boolean;
  face_id_enabled?: boolean;
};
