export type Appearance = "system" | "light" | "dark";
type Theme = "light" | "dark";

const KEY = "od-appearance";

export function readAppearance(): Appearance {
  try {
    const saved = localStorage.getItem(KEY);
    if (saved === "system" || saved === "light" || saved === "dark")
      return saved;
  } catch {
    // Storage unavailable: fall back to system without breaking rendering.
  }
  return "system";
}

function systemTheme(): Theme {
  return window.matchMedia("(prefers-color-scheme: dark)").matches
    ? "dark"
    : "light";
}

export function applyAppearance(appearance: Appearance) {
  document.documentElement.dataset.appearance = appearance;
  document.documentElement.dataset.theme =
    appearance === "system" ? systemTheme() : appearance;
}

export function saveAppearance(appearance: Appearance) {
  try {
    localStorage.setItem(KEY, appearance);
  } catch {
    // Storage unavailable: the choice still applies to this tab.
  }
  applyAppearance(appearance);
}
