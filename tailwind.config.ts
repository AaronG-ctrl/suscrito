import type { Config } from "tailwindcss";

const config: Config = {
  darkMode: "class",
  content: [
    "./src/pages/**/*.{js,ts,jsx,tsx,mdx}",
    "./src/components/**/*.{js,ts,jsx,tsx,mdx}",
    "./src/app/**/*.{js,ts,jsx,tsx,mdx}",
  ],
  theme: {
    extend: {
      colors: {
        ocean: "#0A2540",
        ink: "#071A2F",
        mint: {
          DEFAULT: "#00D4B2",
          hover: "#00B89A",
          soft: "#E6FBF7",
        },
        electric: "#6358FF",
        appbg: "#F6F9FC",
        secondary: "#425466",
      },
      fontFamily: {
        sans: ["var(--font-plus-jakarta)", "system-ui", "sans-serif"],
      },
    },
  },
  plugins: [],
};

export default config;
