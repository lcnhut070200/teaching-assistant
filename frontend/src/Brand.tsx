import { cn } from "./lib/utils";

export const appName = "Lên Lớp";
export const slogan = "Nhẹ việc mỗi ngày, tự tin lên lớp.";

export function Brand({
  className,
  compact = false,
}: {
  className?: string;
  compact?: boolean;
}) {
  return (
    <span
      className={cn(
        "inline-flex items-center gap-2 font-bold whitespace-nowrap",
        className,
      )}
    >
      <img
        src="/favicon.svg"
        alt=""
        width={28}
        height={28}
        className="size-7 shrink-0"
      />
      <span
        className={
          compact ? "group-data-[collapsible=icon]:sr-only" : undefined
        }
      >
        {appName}
      </span>
    </span>
  );
}
