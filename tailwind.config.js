/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      colors: { bg: '#0f131a', panel: '#161b24', line: '#252c38', txt: '#e2e5eb', mute: '#8a91a0', up: '#26a69a', down: '#ef5350', acc: '#3b6cf6' },
    },
  },
  plugins: [],
}
