export const themes = [
  ["light", "Sáng"],
  ["teal", "Xanh ngọc tươi"],
  ["gold", "Vàng năng động"],
  ["violet", "Tím sáng tạo"],
  ["dark", "Tối"],
  ["system", "Theo hệ thống"],
] as const;

export type ThemePreference = (typeof themes)[number][0];

// Older bookmarks and stored preferences retain their light/dark appearance.
export function themePreference(
  value: string | null,
): ThemePreference | undefined {
  switch (value) {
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
  if (
    preference === "teal" ||
    preference === "gold" ||
    preference === "violet"
  ) {
    root.dataset.theme = preference;
    root.classList.remove("dark");
    return;
  }
  const dark =
    preference === "dark" || (preference === "system" && systemDark.matches);
  root.dataset.theme = dark ? "dark" : "light";
  root.classList.toggle("dark", dark);
}

export function applyTheme(value: string) {
  const preference = themePreference(value) ?? "system";
  document.documentElement.dataset.themePreference = preference;
  systemDark.removeEventListener("change", syncSystemTheme);
  if (preference === "system")
    systemDark.addEventListener("change", syncSystemTheme);
  syncSystemTheme();
}
