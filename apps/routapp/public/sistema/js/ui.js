/**
 * Utilidades visuales y ganchos DOM (data-*) para RutApp.
 * Sin dependencias de frameworks; complementa tokens.css y components.css.
 */
(function (global) {
  'use strict';

  const MoviUI = {
    getTheme() {
      try {
        const stored = localStorage.getItem('movi_theme');
        if (stored === 'light' || stored === 'dark') return stored;
      } catch (_) {}
      return global.matchMedia && global.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
    },

    setTheme(theme) {
      const next = theme === 'dark' ? 'dark' : 'light';
      document.documentElement.setAttribute('data-theme', next);
      try {
        localStorage.setItem('movi_theme', next);
      } catch (_) {}
      return next;
    },

    bindDeclarativeActions(root = document) {
      root.addEventListener('click', (event) => {
        const trigger = event.target.closest('[data-action]');
        if (!trigger) return;
        const action = trigger.getAttribute('data-action');
        if (action === 'toggle-theme') {
          const current = document.documentElement.getAttribute('data-theme') || MoviUI.getTheme();
          MoviUI.setTheme(current === 'dark' ? 'light' : 'dark');
        }
      });
    }
  };

  MoviUI.bindDeclarativeActions();
  global.MoviUI = MoviUI;
})(window);
