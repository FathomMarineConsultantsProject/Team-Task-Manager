const palette = require("tailwindcss/colors");
const plugin = require("tailwindcss/plugin");

// Two themes, one set of class names. A class keeps its meaning ("bg-white" is a
// card, "text-slate-900" is the strongest text, "blue" is the accent colour) and
// reads a CSS variable that differs per theme. Dark is the default; light applies
// when <html data-theme="light">.

const SHADES = [50, 100, 200, 300, 400, 500, 600, 700, 800, 900, 950];
const HUES = ["red", "orange", "amber", "yellow", "green", "emerald", "teal", "cyan", "sky", "blue", "indigo", "violet", "purple", "pink", "rose"];
const NEUTRALS = ["slate", "gray"];

const channels = (hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
const mix = (color, amount, base) => {
  const [a, b] = [channels(color), channels(base)];
  return `#${a.map((value, i) => Math.round(value * amount + b[i] * (1 - amount)).toString(16).padStart(2, "0")).join("")}`;
};
const ramp = (...values) => Object.fromEntries(SHADES.map((shade, i) => [shade, values[i]]));

// Dark: black, white text, yellow accent.
function darkTheme() {
  const surface = "#0f0f0f";
  const accent = ramp("#fefce8", "#fef9c3", "#fef08a", "#fde047", "#fdd835", "#facc15", "#facc15", "#eab308", "#a16207", "#854d0e", "#422006");
  const hue = (name) => (name === "blue" ? accent : palette[name]);
  const neutral = {
    base: palette.neutral,
    bg: ramp("#000000", "#1a1a1a", "#262626", "#363636", "#4a4a4a", "#5c5c5c", "#4a4a4a", "#333333", "#fde047", "#facc15", "#000000"),
    text: ramp("#fafafa", "#f5f5f5", "#e5e5e5", "#d4d4d4", "#8a8a8a", "#a3a3a3", "#c2c2c2", "#dcdcdc", "#ededed", "#ffffff", "#ffffff"),
    border: ramp("#171717", "#1f1f1f", "#2a2a2a", "#3d3d3d", "#555555", "#6b6b6b", "#525252", "#404040", "#facc15", "#facc15", "#0a0a0a"),
  };
  return {
    surface,
    black: "#ffffff",
    borderDefault: "#2a2a2a",
    base: (name) => (NEUTRALS.includes(name) ? neutral.base : hue(name)),
    bg: (name, shade) => (NEUTRALS.includes(name) ? neutral.bg[shade] : shade <= 200 ? mix(hue(name)[500], { 50: 0.12, 100: 0.2, 200: 0.3 }[shade], surface) : hue(name)[shade]),
    text: (name, shade) => (NEUTRALS.includes(name) ? neutral.text[shade] : shade >= 500 ? hue(name)[{ 500: 400, 600: 300, 700: 300, 800: 200, 900: 100, 950: 50 }[shade]] : hue(name)[shade]),
    border: (name, shade) => (NEUTRALS.includes(name) ? neutral.border[shade] : shade <= 300 ? mix(hue(name)[500], { 50: 0.18, 100: 0.25, 200: 0.38, 300: 0.55 }[shade], surface) : hue(name)[shade]),
    named: {
      "page-bg": "#000000", surface: "#0f0f0f", ink: "#ffffff", field: "#0a0a0a", line: "rgba(255, 255, 255, 0.12)",
      "tooltip-bg": "#1a1a1a", "tooltip-border": "#363636",
      "chart-a": "#facc15", "chart-b": "#555555", "chart-grid": "#262626", "chart-axis": "#3d3d3d", "chart-tick": "#a3a3a3",
      logo: "#facc15", "logo-ink": "#0a0a0a", "nav-active": "#facc15",
      "yard-bg": "#050505", "yard-done": "#7c7c7c", "yard-open": "#facc15", "yard-late": "#cf432c",
    },
  };
}

// Light: white cards on a cool off-white, navy text, ocean blue accent.
function lightTheme() {
  const accent = ramp("#eef6f8", "#d7ebf0", "#b2d7e0", "#7fbbc9", "#4798ab", "#297f95", "#1f6f8b", "#1a5a71", "#19495c", "#173d4d", "#0a2634");
  const slate = ramp("#f4f7f9", "#eaeff3", "#dbe3ea", "#c3cfd9", "#8b9cac", "#5d7083", "#465a6e", "#31445a", "#1d2f47", "#10233f", "#08162b");
  const hue = (name) => (name === "blue" ? accent : palette[name]);
  const pick = (name, shade) => (NEUTRALS.includes(name) ? slate[shade] : hue(name)[shade]);
  return {
    surface: "#ffffff",
    black: "#000000",
    borderDefault: "#dbe3ea",
    base: (name) => (NEUTRALS.includes(name) ? slate : hue(name)),
    // Filled buttons use slate-800/900 in the markup: ocean blue here.
    bg: (name, shade) => (NEUTRALS.includes(name) && (shade === 800 || shade === 900) ? accent[shade === 800 ? 700 : 600] : pick(name, shade)),
    text: pick,
    border: (name, shade) => (NEUTRALS.includes(name) && shade === 900 ? accent[600] : pick(name, shade)),
    named: {
      "page-bg": "#f4f7f9", surface: "#ffffff", ink: "#10233f", field: "#ffffff", line: "rgba(16, 35, 63, 0.1)",
      "tooltip-bg": "#ffffff", "tooltip-border": "#dbe3ea",
      "chart-a": "#1f6f8b", "chart-b": "#a7b7c6", "chart-grid": "#eef2f6", "chart-axis": "#cbd5e1", "chart-tick": "#64748b",
      logo: "#1f4e79", "logo-ink": "#ffffff", "nav-active": "#1f6f8b",
      "yard-bg": "#e7eef2", "yard-done": "#8ba2b5", "yard-open": "#e8a317", "yard-late": "#cf432c",
    },
  };
}

const themes = { dark: darkTheme(), light: lightTheme() };

const variables = (theme) => {
  const vars = {};
  const set = (name, hex) => (vars[`--${name}`] = channels(hex).join(" "));
  set("bg-white", theme.surface);
  set("text-black", theme.black);
  set("border-default", theme.borderDefault);
  for (const name of [...NEUTRALS, ...HUES]) {
    for (const shade of SHADES) {
      set(`c-${name}-${shade}`, theme.base(name)[shade]);
      set(`bg-${name}-${shade}`, theme.bg(name, shade));
      set(`text-${name}-${shade}`, theme.text(name, shade));
      set(`border-${name}-${shade}`, theme.border(name, shade));
    }
  }
  for (const [name, value] of Object.entries(theme.named)) vars[`--${name}`] = value;
  return vars;
};

const color = (name) => `rgb(var(--${name}) / <alpha-value>)`;
const scale = (kind, names) => Object.fromEntries(names.map((name) => [name, Object.fromEntries(SHADES.map((shade) => [shade, color(`${kind}-${name}-${shade}`)]))]));
const families = [...NEUTRALS, ...HUES];

/** @type {import('tailwindcss').Config} */
module.exports = {
  content: [
    "./app/**/*.{js,ts,jsx,tsx}",
    "./components/**/*.{js,ts,jsx,tsx}",
    "./lib/**/*.{js,ts}", // column and status colour classes live here
  ],
  theme: {
    extend: {
      colors: scale("c", families),
      backgroundColor: { white: color("bg-white"), ...scale("bg", families) },
      textColor: { black: color("text-black"), ...scale("text", families) },
      borderColor: { DEFAULT: "rgb(var(--border-default))", white: color("bg-white"), ...scale("border", families) },
      ringColor: { white: color("bg-white") },
      ringOffsetColor: { DEFAULT: "rgb(var(--bg-white))" },
      gradientColorStops: { white: color("bg-white"), slate: scale("bg", ["slate"]).slate },
    },
  },
  plugins: [
    plugin(({ addBase }) => {
      addBase({
        ":root": variables(themes.dark),
        ':root[data-theme="light"]': variables(themes.light),
      });
    }),
  ],
};
