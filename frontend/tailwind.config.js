/** @type {import('tailwindcss').Config} */
export default {
  content: ["./index.html", "./src/**/*.{js,ts,jsx,tsx}"],
  theme: {
    extend: {
      fontFamily: {
        sans: ["Inter", "-apple-system", "BlinkMacSystemFont", "Trebuchet MS", "sans-serif"],
        mono: ["JetBrains Mono", "ui-monospace", "SFMono-Regular", "monospace"],
      },
      colors: {
        surface: {
          950: "var(--bg-canvas, #131722)",
          900: "var(--bg-panel, #1E222D)",
          850: "var(--bg-elevated, #2A2E39)",
          800: "#2A2E39",
          700: "#363A45",
        },
        tv: {
          blue: "#2962FF",
          green: "#089981",
          red: "#F23645",
          text: "#D1D4DC",
          muted: "#787B86",
        },
      },
    },
  },
  plugins: [],
};
