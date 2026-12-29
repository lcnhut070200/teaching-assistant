import type { ReactNode } from "react";
import { CircleAlert, CircleCheck, Info, TriangleAlert } from "lucide-react";
import { Alert, AlertTitle, AlertDescription } from "./components/ui/alert";

const tones = {
  error: [CircleAlert, "border-error-border bg-error-surface text-error"],
  warning: [
    TriangleAlert,
    "border-warning-border bg-warning-surface text-warning",
  ],
  info: [Info, "border-info-border bg-info-surface text-info"],
  success: [
    CircleCheck,
    "border-success-border bg-success-surface text-success",
  ],
} as const;

export function Notice({
  tone,
  title,
  children,
}: {
  tone: keyof typeof tones;
  title: ReactNode;
  children?: ReactNode;
}) {
  const [Icon, color] = tones[tone];
  return (
    <Alert
      role={tone === "error" ? "alert" : "status"}
      className={"min-w-0 gap-y-1 border-l-4 p-3 wrap-anywhere " + color}
    >
      <Icon aria-hidden className="size-5" />
      <AlertTitle className="font-semibold">{title}</AlertTitle>
      {children && (
        <AlertDescription className="col-start-2 text-current">
          {children}
        </AlertDescription>
      )}
    </Alert>
  );
}
