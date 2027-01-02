import type { ReactNode } from "react";
import { ChevronDown } from "lucide-react";
import {
  Collapsible,
  CollapsibleTrigger,
  CollapsibleContent,
} from "../ui/collapsible";
import { Button } from "../ui/button";

export function Disclosure({
  title,
  children,
  onOpenChange,
  defaultOpen = false,
  keepMounted = true,
}: {
  title: ReactNode;
  children: ReactNode;
  onOpenChange?: (open: boolean) => void;
  defaultOpen?: boolean;
  keepMounted?: boolean;
}) {
  return (
    <Collapsible
      defaultOpen={defaultOpen}
      onOpenChange={onOpenChange}
      className="min-w-0 rounded-xl border bg-card text-card-foreground"
    >
      <CollapsibleTrigger
        render={<Button type="button" variant="ghost" />}
        className="group h-auto min-h-11 w-full justify-between gap-3 rounded-xl px-3 py-2 text-left font-semibold whitespace-normal aria-expanded:bg-muted/60"
      >
        <span className="min-w-0 wrap-anywhere">{title}</span>
        <ChevronDown
          aria-hidden
          className="shrink-0 motion-safe:transition-transform group-aria-expanded:rotate-180"
        />
      </CollapsibleTrigger>
      <CollapsibleContent
        keepMounted={keepMounted}
        className="min-w-0 border-t p-3 text-sm wrap-anywhere"
      >
        {children}
      </CollapsibleContent>
    </Collapsible>
  );
}
