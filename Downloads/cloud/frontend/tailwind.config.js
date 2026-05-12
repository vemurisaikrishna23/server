/** @type {import('tailwindcss').Config} */
module.exports = {
  darkMode: 'class',
  content: [
    './app/**/*.{js,ts,jsx,tsx,mdx}',
    './components/**/*.{js,ts,jsx,tsx,mdx}',
    './hooks/**/*.{js,ts,jsx,tsx}',
    './api/**/*.{js,ts,jsx,tsx}',
  ],
  theme: {
    extend: {
      colors: {
        // Accent — was neon-yellow, now warm orange (kept the name so existing classes still work)
        neon: {
          DEFAULT: '#FF8C42',
          50:  '#FFF5EE',
          100: '#FFE5D2',
          200: '#FFCBA5',
          300: '#FFA463',
          400: '#FF8C42',
          500: '#F26B1C',
          600: '#D4540E',
          700: '#A03E08',
          800: '#7C2F05',
          900: '#4A1C03',
        },
        // Surfaces — was dark ink, now light cream/white (name preserved for compat)
        ink: {
          900: '#FFFFFF',
          800: '#FAFAF7',
          700: '#FFFFFF',
          600: '#F4F4F0',
          500: '#EDEDE8',
          400: '#E2E2DC',
          300: '#C9C9C2',
        },
      },
      fontFamily: {
        sans: ['var(--font-inter)', 'system-ui', 'sans-serif'],
      },
      transitionTimingFunction: {
        'out-luxe': 'cubic-bezier(0.22, 1, 0.36, 1)',
      },
    },
  },
  plugins: [],
};
