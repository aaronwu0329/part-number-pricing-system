/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      colors: {
        ibm: {
          900: '#001141',
          800: '#0f2768',
          700: '#0f62fe',
          600: '#4589ff',
          100: '#edf5ff'
        }
      },
      fontFamily: {
        sans: ['Inter', 'Noto Sans TC', 'Microsoft JhengHei', 'system-ui', 'sans-serif']
      }
    }
  },
  plugins: []
};
