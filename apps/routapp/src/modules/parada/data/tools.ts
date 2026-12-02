import type { Lang } from './types';

/** Etiquetas cortas de las herramientas rápidas (6 idiomas). */
export const TOOL_LABELS: Record<Lang, {
  tutorial: string;
  a11y: string;
  security: string;
  chat: string;
  menu: string;
}> = {
  es: { tutorial: 'Tutorial', a11y: 'Accesibilidad', security: 'Seguridad', chat: 'Laura', menu: 'Herramientas' },
  en: { tutorial: 'Tutorial', a11y: 'Accessibility', security: 'Security', chat: 'Laura', menu: 'Tools' },
  zh: { tutorial: '教程', a11y: '无障碍', security: '安全', chat: 'Laura', menu: '工具' },
  ru: { tutorial: 'Обучение', a11y: 'Доступность', security: 'Безопасность', chat: 'Laura', menu: 'Инструменты' },
  fa: { tutorial: 'آموزش', a11y: 'دسترس‌پذیری', security: 'امنیت', chat: 'Laura', menu: 'ابزارها' },
  tr: { tutorial: 'Eğitim', a11y: 'Erişilebilirlik', security: 'Güvenlik', chat: 'Laura', menu: 'Araçlar' },
  pt: { tutorial: 'Tutorial', a11y: 'Acessibilidade', security: 'Segurança', chat: 'Laura', menu: 'Ferramentas' }
};
