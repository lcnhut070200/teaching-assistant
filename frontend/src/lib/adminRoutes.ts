export const adminHost = ["admin.lenlop.dpdns.org", "admin.localhost"].includes(
  location.hostname,
);
export const adminPaths: Record<string, string> = {
  overview: "/",
  people: "/accounts",
  codes: "/invitations",
  notices: "/notifications",
  support: "/support",
  events: "/audit-logs",
};
export function adminPage() {
  return Object.keys(adminPaths).find(
    (key) => adminPaths[key] === (location.pathname.replace(/\/$/, "") || "/"),
  );
}
