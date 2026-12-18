/** @type {import('tailwindcss').Config} */
export default {
  content: [
    './index.html',
    './src/**/*.{js,ts,jsx,tsx}',
  ],
  darkMode: ['selector', '[data-theme="dark"]'],
  theme: {
    extend: {
      colors: {
        ssc: {
          orange: '#f97316',
          'orange-hover': '#ea580c',
          cyan: '#0284c7',
          deep: '#090c15',
          surface: '#0e1220',
          card: 'rgba(16, 20, 33, 0.7)',
        },
        wms: {
          bg: {
            app: 'var(--bg-deep)',
            surface: 'var(--bg-surface)',
            card: 'var(--bg-card)',
            elevated: 'var(--bg-card-hover)',
            hover: 'var(--bg-card-hover)',
          },
          border: {
            subtle: 'var(--border-light)',
            active: 'var(--border-subtle)',
            focus: 'var(--accent-orange)',
          },
          text: {
            primary: 'var(--text-primary)',
            secondary: 'var(--text-secondary)',
            muted: 'var(--text-muted)',
          },
          brand: {
            primary: '#f97316',
            hover: '#ea580c',
            subtle: 'rgba(249, 115, 22, 0.15)',
          },
          status: {
            draft: '#64748b',
            processing: '#0284c7',
            ready: '#f59e0b',
            completed: '#10b981',
            danger: '#ef4444',
            quarantine: '#a855f7',
          },
        },
      },
      fontFamily: {
        display: ['Outfit', 'Cairo', 'sans-serif'],
        body: ['"Plus Jakarta Sans"', '"IBM Plex Sans Arabic"', 'sans-serif'],
        sans: ['"Plus Jakarta Sans"', '"IBM Plex Sans Arabic"', 'Outfit', 'Cairo', 'system-ui', 'sans-serif'],
        arabic: ['Cairo', '"IBM Plex Sans Arabic"', 'sans-serif'],
        mono: ['"JetBrains Mono"', 'ui-monospace', 'monospace'],
      },
    },
  },
  plugins: [],
};
