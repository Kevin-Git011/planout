// App settings: theme, accent colour and the Prompt shortcut. Kept in localStorage (per PC, not per project).

export type Mode = "light" | "dark";
export type Settings = {
  theme: "light" | "dark" | "custom";
  customMode: Mode; // custom theme: light (white) or dark (black) background
  customAccent: string; // custom theme: colour of buttons, selection, highlights
  promptKey: string; // e.g. "Ctrl+Shift+C"
};

export const YELLOW = "#facc15";
export const DEFAULTS: Settings = { theme: "light", customMode: "dark", customAccent: YELLOW, promptKey: "Ctrl+Shift+C" };

export function loadSettings(): Settings {
  try {
    return { ...DEFAULTS, ...JSON.parse(localStorage.getItem("settings") ?? "{}") };
  } catch {
    return DEFAULTS; // broken JSON: fall back instead of crashing the app
  }
}

/** The colours a theme actually uses. */
export function resolveTheme(s: Settings): { mode: Mode; accent: string } {
  if (s.theme === "custom") return { mode: s.customMode, accent: s.customAccent };
  return { mode: s.theme, accent: YELLOW };
}

/** Black or white, whichever is readable on `hex` (WCAG relative luminance). */
export function textOn(hex: string): string {
  const [r, g, b] = [1, 3, 5].map((i) => {
    const c = parseInt(hex.slice(i, i + 2), 16) / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  const L = 0.2126 * r + 0.7152 * g + 0.0722 * b;
  return L > 0.179 ? "#1e1e1e" : "#ffffff";
}

/** "Ctrl+Shift+C" style name for a key press, or "" for a lone modifier key. */
export function keyCombo(e: { ctrlKey: boolean; shiftKey: boolean; altKey: boolean; metaKey: boolean; key: string; code: string }): string {
  if (["Control", "Shift", "Alt", "Meta"].includes(e.key)) return "";
  const key = /^Key[A-Z]$/.test(e.code) ? e.code.slice(3) : /^Digit\d$/.test(e.code) ? e.code.slice(5) : e.key.length === 1 ? e.key.toUpperCase() : e.key;
  return [e.ctrlKey && "Ctrl", e.altKey && "Alt", e.shiftKey && "Shift", e.metaKey && "Meta", key].filter(Boolean).join("+");
}

/** Pushes the theme into CSS variables (ours + Excalidraw's purple "primary" colours). */
export function applyTheme(mode: Mode, accent: string) {
  const root = document.documentElement;
  root.dataset.mode = mode;
  const mix = (pct: number, other: string) => `color-mix(in srgb, ${accent} ${pct}%, ${other})`;
  const vars: Record<string, string> = {
    "--accent": accent,
    "--accent-text": textOn(accent),
    "--accent-soft": mix(25, "transparent"),
    "--color-primary": accent,
    "--color-primary-darker": mix(85, mode === "dark" ? "white" : "black"),
    "--color-primary-darkest": mix(70, mode === "dark" ? "white" : "black"),
    "--color-primary-hover": mix(85, mode === "dark" ? "white" : "black"),
    "--color-brand-hover": mix(85, mode === "dark" ? "white" : "black"),
    "--color-brand-active": mix(70, mode === "dark" ? "white" : "black"),
    "--color-primary-light": mix(30, mode === "dark" ? "#121212" : "white"),
    "--color-primary-light-darker": mix(40, mode === "dark" ? "#121212" : "white"),
    "--color-surface-primary-container": mix(30, mode === "dark" ? "#121212" : "white"),
    "--color-on-primary-container": mode === "dark" ? "#ffffff" : "#1e1e1e",
  };
  for (const [k, v] of Object.entries(vars)) root.style.setProperty(k, v);
}
