import lightswind from 'lightswind/plugin';

/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{ts,tsx,js,jsx}'],
  darkMode: ['selector', '[data-theme="dark"]'],
  theme: {
    extend: {
      fontFamily: {
        sans: ['"Inter"', '"Plus Jakarta Sans"', 'system-ui', 'sans-serif'],
        inter: ['Inter', 'sans-serif'],
        montserrat: ['Montserrat', 'sans-serif'],
        mono: ['"JetBrains Mono"', 'ui-monospace', 'monospace'],
      },
      colors: {
        bg: 'var(--bg)',
        card: 'var(--card)',
        card2: 'var(--card2)',
        ink: 'var(--ink)',
        muted: 'var(--muted)',
        line: 'var(--line)',
        brand: 'var(--brand)',
        deep: 'var(--brand-deep)',
        soft: 'var(--brand-soft)',
        onbrand: 'var(--onbrand)',
        ok: 'var(--ok)',
        okink: 'var(--ok-ink)',
        oks: 'var(--ok-soft)',
        warn: 'var(--warn)',
        warnink: 'var(--warn-ink)',
        warns: 'var(--warn-soft)',
        bad: 'var(--bad)',
        badink: 'var(--bad-ink)',
        bads: 'var(--bad-soft)',
        blue: 'var(--blue)',
        blues: 'var(--blue-soft)',
        orange: 'var(--orange)',
        oranges: 'var(--orange-soft)',
        device: 'var(--device)',
      },
      boxShadow: {
        soft: '0 10px 30px -18px var(--shadow, rgba(3,24,68,0.22))',
      },
    },
  },
  plugins: [lightswind({ effect3d: false })],
};
