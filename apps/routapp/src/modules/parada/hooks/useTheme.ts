import { useEffect, useMemo, useState } from 'react';

export type ThemeMode = 'auto' | 'day' | 'night';

export interface ThemeState {
  mode: ThemeMode;
  isDayTime: boolean;
  toggleManual: () => void;
}

export function useTheme(autoIsDay: boolean): ThemeState {
  const [mode, setMode] = useState<ThemeMode>('auto');
  const [manualDay, setManualDay] = useState<boolean>(autoIsDay);

  const isDayTime = useMemo(
    () => (mode === 'auto' ? autoIsDay : manualDay),
    [mode, autoIsDay, manualDay]
  );

  useEffect(() => {
    document.body.classList.toggle('theme-day', isDayTime);
    return () => {
      document.body.classList.remove('theme-day');
    };
  }, [isDayTime]);

  const toggleManual = () => {
    const next = !isDayTime;
    setManualDay(next);
    setMode(next ? 'day' : 'night');
  };

  return { mode, isDayTime, toggleManual };
}
