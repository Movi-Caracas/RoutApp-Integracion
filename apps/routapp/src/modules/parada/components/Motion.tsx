import { AnimateUIProvider } from '@animate-ui/react/provider';
import { ReducedMotionConfig } from '@animate-ui/react/utils/motion';
import type { ReactNode } from 'react';

export function MotionRoot({ children }: { children: ReactNode }) {
  return (
    <AnimateUIProvider tempo={1}>
      <ReducedMotionConfig>{children}</ReducedMotionConfig>
    </AnimateUIProvider>
  );
}
