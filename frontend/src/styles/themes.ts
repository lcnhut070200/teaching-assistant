export const themes = [
  ["light", "Sáng"],
  ["gold", "Vàng năng động"],
  ["dark", "Tối"],
  ["system", "Theo hệ thống"],
] as const;

export type ThemePreference = (typeof themes)[number][0];

// Map retired palette names from saved preferences and shared links.
export function themePreference(
  value: string | null,
): ThemePreference | undefined {
  switch (value) {
    case "teal":
    case "violet":
    case "amber":
    case "amber-dark":
    case "amber-hearth":
      return "gold";
    case "neutral":
    case "accessible":
    case "harbor":
    case "jade":
      return "light";
    case "neutral-dark":
    case "accessible-dark":
    case "night":
      return "dark";
    default:
      return themes.find(([id]) => id === value)?.[0];
  }
}

const systemDark = window.matchMedia("(prefers-color-scheme: dark)");

function syncSystemTheme() {
  const root = document.documentElement;
  const preference = root.dataset.themePreference;
  const dark =
    preference === "dark" || (preference === "system" && systemDark.matches);
  root.dataset.theme = preference === "gold" ? "gold" : dark ? "dark" : "light";
  root.classList.toggle("dark", dark);
}

export function applyTheme(value?: string) {
  const preference = themePreference(value ?? null) ?? "gold";
  document.documentElement.dataset.themePreference = preference;
  systemDark.removeEventListener("change", syncSystemTheme);
  if (preference === "system")
    systemDark.addEventListener("change", syncSystemTheme);
  syncSystemTheme();
}
