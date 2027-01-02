import { Button } from "../ui/button";
import { useId, useState, type Ref, type ReactNode } from "react";
import { ChevronDown, type LucideIcon } from "lucide-react";
import { cn } from "../../lib/utils";

type Props = {
  title: string;
  ariaLabel?: string;
  icon: LucideIcon;
  children: ReactNode;
  summary?: ReactNode;
  className?: string;
  headingRef?: Ref<HTMLHeadingElement>;
  level?: 2 | 3;
  defaultOpen?: boolean;
  onOpenChange?: (open: boolean) => void;
};

/** Reveal all containing panels before focusing a validation error or shortcut. */
export function focusInSection(input: HTMLElement | null | undefined) {
  if (!input) return;
  for (
    let parent = input.parentElement;
    parent;
    parent = parent.parentElement
  ) {
    if (parent.hasAttribute("data-section"))
      parent
        .querySelector<HTMLButtonElement>(
          ':scope > :is(h2,h3) > button[aria-expanded="false"]',
        )
        ?.click();
  }
  requestAnimationFrame(() => input.focus());
}

/** Keep forms and filters mounted when teachers collapse a section. */
export function Section({
  title,
  ariaLabel,
  icon: Icon,
  children,
  summary,
  className,
  headingRef,
  level = 2,
  defaultOpen = true,
  onOpenChange,
}: Props) {
  const [open, setOpen] = useState(defaultOpen);
  const id = useId();
  const Heading = level === 3 ? "h3" : "h2";
  return (
    <section
      data-section=""
      aria-label={ariaLabel ?? title}
      className="min-w-0 rounded-xl border bg-card text-card-foreground"
    >
      <Heading ref={headingRef} tabIndex={headingRef ? -1 : undefined}>
        <Button
          variant="section"
          type="button"
          aria-expanded={open}
          aria-controls={id}
          onClick={() => {
            setOpen(!open);
            onOpenChange?.(!open);
          }}
          className="flex h-auto whitespace-normal min-h-12 w-full cursor-pointer items-center gap-2 rounded-none px-3 py-3 text-left hover:underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-ring sm:gap-3 sm:px-4"
        >
          <Icon aria-hidden className="size-5 shrink-0 text-primary" />
          <span className="flex min-w-0 flex-1 flex-wrap items-center gap-x-3 gap-y-1">
            <span className="text-base leading-snug font-semibold wrap-anywhere">
              {title}
            </span>
            {summary != null && (
              <span className="text-sm font-normal text-muted-foreground wrap-anywhere">
                {summary}
              </span>
            )}
          </span>
          <ChevronDown
            aria-hidden
            className={cn(
              "size-4 shrink-0 text-muted-foreground motion-safe:transition-transform",
              open && "rotate-180",
            )}
          />
        </Button>
      </Heading>
      <div
        id={id}
        hidden={!open}
        onInvalidCapture={(event) => {
          if (!open) {
            setOpen(true);
            const field = event.target;
            if (field instanceof HTMLElement)
              requestAnimationFrame(() => field.focus());
          }
        }}
        className={cn(
          "grid [&[hidden]]:hidden min-w-0 gap-3 border-t p-3 text-sm wrap-anywhere sm:p-4",
          className,
        )}
      >
        {children}
      </div>
    </section>
  );
}
