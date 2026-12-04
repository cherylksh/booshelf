import type { Config } from "tailwindcss"

const config: Config = {
  content: [
    "./src/app/**/*.{js,ts,jsx,tsx,mdx}",
    "./src/pages/**/*.{js,ts,jsx,tsx,mdx}",
    "./src/components/**/*.{js,ts,jsx,tsx,mdx}",
  ],
  theme: {
    extend: {
      colors: {
        cat: {
          page: "#f2ebdd",
          card: "#faf5e8",
          ink: "#302a23",
          muted: "#655b4e",
          line: "#c8bba5",
          field: "#a89a83",
          edge: "#d1c3a9",
          green: "#304d40",
          rule: "#a4493f",
          wood: "#62402e",
        },
      },
      fontFamily: {
        display: ["var(--font-lora)", "Georgia", "serif"],
        typewriter: ["var(--font-courier)", "Courier New", "monospace"],
      },
    },
  },
  plugins: [],
}
export default config
