import { useEffect, useState } from 'react';

export interface CaracasClock {
  hora: string;
  esDeDia: boolean;
}

function leerReloj(): CaracasClock {
  const ahora = new Date();
  const hora = ahora.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: false });
  const h = ahora.getHours();
  return {
    hora,
    esDeDia: h >= 6 && h < 18
  };
}

export function useCaracasClock(): CaracasClock {
  const [reloj, setReloj] = useState<CaracasClock>(() => leerReloj());

  useEffect(() => {
    const timer = window.setInterval(() => setReloj(leerReloj()), 1000);
    return () => window.clearInterval(timer);
  }, []);

  return reloj;
}
