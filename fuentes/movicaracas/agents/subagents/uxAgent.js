/**
 * Subagente 3: UXAgent — Traducción de datos técnicos a mensajes amigables para usuarios.
 */

const FAQ_KB = {
  pago: 'Puedes pagar con tu código QR desde la pestaña Boleto o acercando tu tarjeta NFC al validador de la unidad.',
  ruta: 'Usa el buscador superior o selecciona una parada en el mapa para ver las rutas disponibles y su tiempo estimado.',
  sos: 'El botón SOS alerta de inmediato al centro de despacho con la ubicación GPS de la unidad.'
};

export const UXAgent = {
  async format_route_instructions({ route_json, language = 'es' }) {
    const features = route_json?.features || [];
    const steps = features.map((f, idx) => ({
      step: idx + 1,
      instruction: language === 'es'
        ? `Toma ${f.properties?.name || 'el tramo'} hacia el siguiente punto.`
        : `Follow ${f.properties?.name || 'segment'} to the next stop.`
    }));
    return { language, total_steps: steps.length, steps };
  },

  async generate_traffic_alert({ incident_data }) {
    const zone = incident_data?.zone || 'la vía principal';
    const type = incident_data?.type || 'incidencia';
    return {
      title: `Alerta en ${zone}`,
      body: `Se reporta ${type} cerca de ${zone}. Considera tomar una ruta alterna.`
    };
  },

  async answer_user_faq({ query = '' }) {
    const q = query.toLowerCase();
    const match = Object.entries(FAQ_KB).find(([key]) => q.includes(key));
    return {
      matched_topic: match ? match[0] : 'general',
      answer: match ? match[1] : 'Consulta el mapa principal o abre el menú de ayuda en la app de Movi-Caracas.'
    };
  }
};
