import type { ReactNode } from "react";
import {
  BookOpen,
  CalendarDays,
  ChartColumn,
  ClipboardList,
  FolderOpen,
  Inbox,
  MessagesSquare,
  SearchX,
  UsersRound,
} from "lucide-react";
import {
  Empty,
  EmptyContent,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from "../ui/empty";
import { cn } from "../../lib/utils";

const icons = {
  classes: UsersRound,
  exams: ClipboardList,
  practice: BookOpen,
  calendar: CalendarDays,
  results: ChartColumn,
  activity: Inbox,
  messages: MessagesSquare,
  filter: SearchX,
  other: FolderOpen,
};

type Props = {
  title: ReactNode;
  description?: ReactNode;
  kind?: keyof typeof icons;
  compact?: boolean;
  children?: ReactNode;
  help?: ReactNode;
};

export function EmptyState({
  title,
  description,
  kind = "other",
  compact = false,
  children,
  help,
}: Props) {
  const Icon = icons[kind];
  return (
    <Empty
      data-kind={kind}
      className={cn(
        "border bg-card text-card-foreground",
        compact ? "min-h-28 gap-2 p-4" : "min-h-60 gap-4 px-4 py-8 sm:px-6",
      )}
    >
      <EmptyHeader role="status" className="max-w-lg gap-1.5">
        <EmptyMedia
          variant="icon"
          className={cn(
            "mb-1 rounded-full bg-primary/10 text-primary",
            !compact && "size-11",
          )}
        >
          <Icon aria-hidden className={compact ? "size-4" : "size-5"} />
        </EmptyMedia>
        <EmptyTitle
          className={
            compact ? "text-sm font-semibold" : "text-base font-semibold"
          }
        >
          {compact ? title : <h2>{title}</h2>}
        </EmptyTitle>
        {description && <EmptyDescription>{description}</EmptyDescription>}
      </EmptyHeader>
      {children && (
        <EmptyContent className="max-w-lg flex-row flex-wrap justify-center gap-2">
          {children}
        </EmptyContent>
      )}
      {help}
    </Empty>
  );
}
