/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{js,ts,jsx,tsx}'],
  theme: {
    extend: {
      colors: {
        clinical: {
          bg: '#F7F8FA',
          surface: '#FFFFFF',
          ink: '#182633',
          muted: '#64748B',
          teal: '#167B80',
          'teal-dark': '#116165',
          'teal-soft': '#E9F4F4',
          blue: '#426B8A',
          border: '#E3E8ED',
        },
      },
      fontFamily: {
        sans: ['Inter', 'IBM Plex Sans', 'system-ui', '-apple-system', 'sans-serif'],
      },
    },
  },
  plugins: [],
}
