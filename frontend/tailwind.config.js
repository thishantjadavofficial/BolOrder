/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{js,ts,jsx,tsx}'],
  theme: {
    extend: {
      fontFamily: {
        sans: [
          '-apple-system',
          'BlinkMacSystemFont',
          '"SF Pro Display"',
          '"SF Pro Text"',
          '"Inter"',
          'system-ui',
          'sans-serif',
        ],
      },
      colors: {
        apple: {
          canvas: '#F5F5F7',
          ink: '#1D1D1F',
          secondary: '#6E6E73',
          tertiary: '#86868B',
          blue: '#0071E3',
          amber: '#FF9F0A',
          amberTint: '#FFF8EB',
          green: '#34C759',
          greenTint: '#EDF9F0',
          red: '#FF3B30',
          redTint: '#FFF1F0',
        },
      },
      boxShadow: {
        card: '0 1px 2px rgba(0,0,0,0.03), 0 8px 24px rgba(0,0,0,0.04)',
        pill: '0 1px 3px rgba(0,0,0,0.08), 0 1px 1px rgba(0,0,0,0.04)',
        sheet: '0 24px 60px rgba(0,0,0,0.14), 0 4px 16px rgba(0,0,0,0.06)',
      },
      transitionTimingFunction: {
        apple: 'cubic-bezier(0.22, 1, 0.36, 1)',
      },
    },
  },
  plugins: [],
}
