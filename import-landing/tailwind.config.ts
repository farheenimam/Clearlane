import type { Config } from "tailwindcss";

/**
 * Brand system: black and graphite surfaces, warm ivory text, orange accent, a restrained blue for light only.
 * Token names are kept from the original palette so every component picks up the theme.
 *  - charcoal     : surfaces, near black (DEFAULT) to raised graphite (800, 700)
 *  - copper       : the orange accent. btn = deep orange for ivory text on pills (about 4.4:1);
 *                   primary buttons use dark text on bright orange instead (about 6:1)
 *  - copper.light : small orange text on black (about 8:1)
 *  - azure        : background lighting only (glows, gradients), never text or controls
 *  - signal       : the single red status colour, plus a muted green for "clear" in sample UI only
 */
const config: Config = {
  content: [
    "./app/**/*.{ts,tsx}",
    "./components/**/*.{ts,tsx}",
    "./lib/**/*.{ts,tsx}",
  ],
  theme: {
    extend: {
      colors: {
        charcoal: { DEFAULT: "#0E0F11", 900: "#08090A", 800: "#16181C", 700: "#1F2228" },
        ivory: { DEFAULT: "#F3F0E8", 200: "#E8E3D6", 300: "#D9D3C3" },
        copper: {
          DEFAULT: "#F07A2E",
          btn: "#B8501C",
          deep: "#C85A1E",
          light: "#FF9F62",
        },
        azure: { DEFAULT: "#3D7BFF", deep: "#1E3A8A" },
        signal: { DEFAULT: "#C0392B", ok: "#6FA582" },
      },
      fontFamily: {
        serif: ["var(--font-serif)", "Georgia", "serif"],
        sans: ["var(--font-sans)", "system-ui", "sans-serif"],
        mono: ["var(--font-mono)", "ui-monospace", "monospace"],
        urdu: ["var(--font-urdu)", "serif"],
      },
      maxWidth: { content: "1200px" },
    },
  },
  plugins: [],
};

export default config;
