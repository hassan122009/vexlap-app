// Tailwind v4 through PostCSS, so the utilities are compiled into a real
// stylesheet. The Turbopack plugin emits them as JS chunks, which a static
// export does not carry, and that left the GitHub Pages build unstyled.
const config = {
  plugins: {
    "@tailwindcss/postcss": {},
  },
};

export default config;
