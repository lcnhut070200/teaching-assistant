import type { LucideIcon } from "lucide-react";
import { Card, CardContent } from "./components/ui/card";

type Metric = readonly [string, number | string, LucideIcon, string];

export function LibraryStats({ metrics }: { metrics: readonly Metric[] }) {
  const colors = [
    "bg-primary/5",
    "bg-accent/60",
    "bg-[var(--classroom,var(--color-accent))]/40",
    "bg-secondary/50",
  ];
  return (
    <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
      {metrics.map(([label, value, Icon, description], index) => (
        <Card key={label} className={colors[index]}>
          <CardContent className="relative grid gap-2">
            <Icon
              className="absolute right-4 top-0 size-5 text-primary"
              aria-hidden
            />
            <p className="pr-6 text-sm font-medium">{label}</p>
            <strong className="text-3xl">{value}</strong>
            <p className="text-xs text-muted-foreground">{description}</p>
          </CardContent>
        </Card>
      ))}
    </div>
  );
}
