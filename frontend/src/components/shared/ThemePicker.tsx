import {
  Select,
  SelectTrigger,
  SelectValue,
  SelectContent,
  SelectItem,
} from "../ui/select";
import { Palette } from "lucide-react";
import { useState } from "react";
import { themes, applyTheme, themePreference } from "../../styles/themes";
const storageKey = "teaching.theme";
export function initializeTheme() {
  let saved: string | null = null;
  try {
    saved = localStorage.getItem(storageKey);
  } catch {
    /* Storage may be disabled. */
  }
  const requested = new URLSearchParams(window.location.search).get("theme");
  applyTheme(themePreference(requested) ?? themePreference(saved));
}
export function ThemePicker({ compact = false }: { compact?: boolean }) {
  const [value, setValue] = useState(
    document.documentElement.dataset.themePreference,
  );
  return (
    <Select
      items={themes.map(([value, label]) => ({ value, label }))}
      value={value}
      onValueChange={(next) => {
        if (!next) return;
        applyTheme(next);
        const url = new URL(window.location.href);
        if (url.searchParams.has("theme")) {
          url.searchParams.delete("theme");
          window.history.replaceState(window.history.state, "", url);
        }
        setValue(next);
        try {
          localStorage.setItem(storageKey, next);
        } catch {
          /* Keep the theme for this visit. */
        }
      }}
    >
      <SelectTrigger
        aria-label="Giao diện"
        title={
          compact
            ? "Giao diện · " + themes.find(([id]) => id === value)?.[1]
            : undefined
        }
        className={
          compact
            ? "size-8 justify-center border-0 p-0 hover:bg-accent dark:bg-transparent [&>svg:last-child]:hidden"
            : "gap-2"
        }
      >
        <Palette aria-hidden />
        <SelectValue className={compact ? "sr-only" : undefined} />
      </SelectTrigger>
      <SelectContent alignItemWithTrigger={false} align="end">
        {themes.map(([id, label]) => (
          <SelectItem key={id} value={id}>
            {label}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}
