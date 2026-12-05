/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{js,jsx}'],
  theme: {
    extend: {
      colors: {
        primary: '#1A56DB',
        danger: '#E02424',
        warning: '#FF8A00',
        success: '#057A55',
      },
    },
  },
  plugins: [],
};
