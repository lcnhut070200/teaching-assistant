import { type ComponentProps, Suspense, lazy } from "react";
import { useQuery } from "@tanstack/react-query";
import { Bell } from "lucide-react";
import { api } from "./lib/api";
// Keep the workspace visible while optional chat controls load on first open.
const HistoryControl = lazy(() => import("./ChatHistory"));
export function ChatHistory(props: ComponentProps<typeof HistoryControl>) {
  return (
    <Suspense fallback={<span aria-hidden className="size-8 shrink-0" />}>
      <HistoryControl {...props} />
    </Suspense>
  );
}
export function useUpcoming(base: string) {
  const path = base + "chat/upcoming/";
  return useQuery({
    queryKey: [path],
    queryFn: () => api<{ items: string[] }>(path),
    refetchInterval: 300000,
    staleTime: 30000,
    retry: false,
  });
}
export function Upcoming({ base }: { base: string }) {
  const { data } = useUpcoming(base);
  if (!data) return null;
  return (
    <>
      {Array.isArray(data.items) && data.items.length > 0 && (
        <section
          aria-label="Việc sắp tới"
          className="mt-3 space-y-1 rounded-xl border bg-card p-3 text-sm text-card-foreground"
        >
          <h3 className="flex items-center gap-2 font-medium">
            <Bell size={16} />
            Trong 7 ngày tới
          </h3>
          {data.items.map((line, i) => (
            <p className="wrap-anywhere" key={i}>
              {line}
            </p>
          ))}
        </section>
      )}
    </>
  );
}
