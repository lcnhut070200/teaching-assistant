import type { ReactNode, ComponentProps } from "react";
import { cn } from "../../lib/utils";

import { Search, ChevronRight } from "lucide-react";
import { Button } from "../ui/button";
import {
  InputGroup,
  InputGroupInput,
  InputGroupAddon,
} from "../ui/input-group";
import { createContext, useContext } from "react";

export const PageNavigation = createContext<(id: string) => void>(() => {});
export const pageTitle = "text-2xl font-semibold tracking-tight wrap-anywhere";
export const pageTabs =
  "grid w-full auto-rows-[2.5rem] gap-1 border border-input bg-card group-data-horizontal/tabs:h-auto [&>button]:whitespace-normal [&>button]:text-foreground [&>button[data-active]]:bg-primary [&>button[data-active]]:text-primary-foreground [&>button]:max-sm:text-xs";
export const filterGrid = "grid min-w-0 items-end gap-3 sm:grid-cols-2";
export function SearchField({
  className,
  ...props
}: ComponentProps<typeof InputGroupInput>) {
  return (
    <InputGroup className={cn("min-w-0", className)}>
      <InputGroupInput type="search" {...props} />
      <InputGroupAddon>
        <Search aria-hidden />
      </InputGroupAddon>
    </InputGroup>
  );
}
const parents: Record<string, string> = {
  "Trang chủ": "home",
  "Lớp học": "classes",
  "Tiện ích": "utilities",
};
export function PageBreadcrumb({
  items,
}: {
  items: readonly (
    string | { label: string; onClick: () => void; disabled?: boolean }
  )[];
}) {
  const navigate = useContext(PageNavigation);
  return (
    <nav
      aria-label="Đường dẫn"
      className="flex min-w-0 flex-wrap items-center gap-2 text-sm text-muted-foreground"
    >
      {items.map((item, index) => {
        const label = typeof item === "string" ? item : item.label;
        return (
          <span key={index} className="flex min-w-0 items-center gap-2">
            {index > 0 && (
              <ChevronRight aria-hidden className="size-4 shrink-0" />
            )}
            {index === items.length - 1 ? (
              <span aria-current="page" className="truncate text-foreground">
                {label}
              </span>
            ) : (
              <Button
                type="button"
                variant="link"
                className="h-8 min-w-0 max-w-56 px-0"
                disabled={typeof item !== "string" && item.disabled}
                aria-label={typeof item === "string" ? "Về " + item : undefined}
                onClick={
                  typeof item === "string"
                    ? () => navigate(parents[item])
                    : item.onClick
                }
              >
                <span className="truncate">{label}</span>
              </Button>
            )}
          </span>
        );
      })}
    </nav>
  );
}

export function PageHeader({
  id,
  breadcrumb,
  title,
  description,
  actions,
  className,
}: {
  id?: string;
  breadcrumb?: ComponentProps<typeof PageBreadcrumb>["items"];
  title: string;
  description?: ReactNode;
  actions?: ReactNode;
  className?: string;
}) {
  return (
    <div
      data-slot="page-header"
      className={cn("grid min-w-0 gap-2", className)}
    >
      {breadcrumb && <PageBreadcrumb items={breadcrumb} />}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="grid min-w-0 gap-1">
          <h1 id={id} className={pageTitle}>
            {title}
          </h1>
          {description && (
            <p className="text-muted-foreground wrap-anywhere">{description}</p>
          )}
        </div>
        {actions && (
          <div className="flex min-w-0 flex-wrap items-center gap-2 sm:ml-auto">
            {actions}
          </div>
        )}
      </div>
    </div>
  );
}

export function PageToolbar({
  children,
  className,
}: {
  children: ReactNode;
  className?: string;
}) {
  return (
    <div
      className={cn(
        "flex flex-wrap items-center gap-2 rounded-xl border bg-card p-3",
        className,
      )}
    >
      {children}
    </div>
  );
}
