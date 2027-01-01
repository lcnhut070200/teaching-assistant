const pages = new Set([
  "home",
  "help",
  "classes",
  "students",
  "assessments",
  "practice",
  "results",
  "homeroom",
  "timetable",
  "utilities",
  "settings",
  "years",
  "edit-classes",
  "files",
  "week",
  "export",
  "goals",
  "assistant",
]);
export function route(url = new URL(location.href)) {
  const [page, child, view] = url.pathname.split("/").slice(1);
  const step = page || url.searchParams.get("step") || "";
  const id =
    step === "assessments" && /^\d+$/.test(child) ? Number(child) : undefined;
  return { page: pages.has(step) ? step : undefined, id, child, view };
}
export function visit(url: URL, replace = false) {
  url.searchParams.delete("step");
  if (url.href !== location.href)
    history[replace ? "replaceState" : "pushState"](null, "", url);
}
export function examRoute(
  child: string,
  code: string,
  year: string,
  replace = false,
) {
  const url = new URL(location.href);
  url.pathname = "/assessments" + (child ? "/" + child : "");
  url.searchParams.set("year", year);
  url.searchParams.delete("open");
  if (code) url.searchParams.set("class", code);
  else url.searchParams.delete("class");
  visit(url, replace);
}

export function focusClassSettings(panel: HTMLDivElement | null) {
  const url = new URL(location.href);
  if (!panel || url.searchParams.get("view") !== "settings") return;
  panel.focus({ preventScroll: true });
  panel.scrollIntoView({ block: "center" });
  url.searchParams.delete("view");
  history.replaceState(history.state, "", url);
}
