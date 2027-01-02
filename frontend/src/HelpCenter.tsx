import { Section } from "./components/shared/Section";
import { EmptyState } from "./components/shared/EmptyState";
import { createContext, useContext, useRef, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import {
  ArrowRight,
  ArrowUpRight,
  BookOpen,
  ChevronRight,
  CircleHelp,
} from "lucide-react";
import { api } from "./lib/api";
import { visit } from "./routes";
import { Button, buttonVariants } from "./components/ui/button";
import { Card } from "./components/ui/card";
import { PageHeader, SearchField } from "./components/layout/PageChrome";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
  SheetTrigger,
} from "./components/ui/sheet";

type Guide = {
  id: string;
  title: string;
  steps: string[];
  image: string;
  group: string;
  keywords: string[];
  target: { label: string; url: string };
};
type Context = { year: number; week: number; grade: number; code: string };

export const GuideContext = createContext<Context | null>(null);

export function normalizeHelp(text: string) {
  return text
    .toLowerCase()
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .replaceAll("đ", "d")
    .replace(/[^\p{L}\d]+/gu, " ")
    .trim();
}

export function searchHelp(items: Guide[], term: string) {
  const words = normalizeHelp(term).split(" ");
  const rank = (item: Guide) => {
    const title = normalizeHelp(item.title);
    const keys = normalizeHelp(item.keywords.join(" "));
    const text = [
      title,
      keys,
      normalizeHelp([item.group, ...item.steps].join(" ")),
    ].join(" ");
    if (!words.every((word) => text.includes(word))) return -1;
    if (title.includes(words.join(" "))) return 3;
    if (keys.includes(words.join(" "))) return 2;
    return 1;
  };
  return items
    .map((item) => ({ item, score: rank(item) }))
    .filter((row) => row.score >= 0)
    .sort((a, b) => b.score - a.score)
    .map((row) => row.item);
}

function urlFor(path: string, context: Context) {
  const url = new URL(path, location.origin);
  const params = url.searchParams;
  const help = url.pathname.startsWith("/help");
  params.set("year", String(context.year));
  if (
    help ||
    ["/week", "/export", "/assistant", "/timetable", "/files"].includes(
      url.pathname,
    )
  )
    params.set("week", String(context.week));
  if (help || url.pathname === "/files")
    params.set("grade", String(context.grade));
  if (
    context.code &&
    (help ||
      ["/students", "/results", "/practice", "/assessments/new"].includes(
        url.pathname,
      ))
  )
    params.set("class", context.code);
  return url.pathname + url.search;
}

function Article({
  item,
  context,
  panel = false,
}: {
  item: Guide;
  context: Context;
  panel?: boolean;
}) {
  const [failed, fail] = useState(false);
  const target = panel ? "_blank" : undefined;
  return (
    <article className="grid min-w-0 gap-5">
      <div>
        <p className="mb-1 text-xs font-semibold tracking-wide text-primary">
          {item.group}
        </p>
        <h2 className="text-xl font-semibold tracking-tight">{item.title}</h2>
      </div>
      <ol className="grid gap-4">
        {item.steps.map((step, index) => (
          <li key={step} className="flex items-start gap-3 leading-relaxed">
            <span
              aria-hidden
              className="grid size-6 shrink-0 place-items-center rounded-full bg-primary/10 text-xs font-semibold text-primary"
            >
              {index + 1}
            </span>
            <span>{step}</span>
          </li>
        ))}
      </ol>
      <div className="flex flex-wrap gap-2">
        <a
          className={buttonVariants({ size: "lg" })}
          target={target}
          rel="noopener noreferrer"
          href={urlFor(item.target.url, context)}
        >
          {item.target.label}{" "}
          {panel ? <ArrowUpRight aria-hidden /> : <ArrowRight aria-hidden />}
        </a>
        {panel && (
          <a
            className={buttonVariants({ variant: "outline", size: "lg" })}
            href={urlFor("/help/" + item.id, context)}
            target="_blank"
            rel="noopener noreferrer"
          >
            Xem bài đầy đủ <BookOpen aria-hidden />
          </a>
        )}
      </div>
      {!failed && (
        <figure className="min-w-0">
          <a
            className="block overflow-hidden rounded-lg border"
            target="_blank"
            rel="noopener noreferrer"
            href={item.image}
          >
            <img
              src={item.image}
              alt={"Phóng to minh họa · " + item.title}
              className="max-h-[32rem] w-full object-contain"
              loading="lazy"
              onError={() => fail(true)}
            />
          </a>
          <figcaption className="mt-2 text-xs text-muted-foreground">
            Ảnh minh họa dùng dữ liệu mẫu. Chọn ảnh để phóng to.
          </figcaption>
        </figure>
      )}
    </article>
  );
}

function GuideContent({
  context,
  topic,
  panel = false,
}: {
  context: Context;
  topic: string;
  panel?: boolean;
}) {
  const [term, search] = useState("");
  const [selected, select] = useState(topic);
  const path = "years/" + context.year + "/help/";
  const query = useQuery({
    queryKey: [path],
    queryFn: () => api<{ items: Guide[] }>(path),
    staleTime: 60000,
  });
  if (query.isError)
    return (
      <p role="alert">
        Không tải được hướng dẫn.{" "}
        <Button variant="outline" onClick={() => query.refetch()}>
          Thử lại
        </Button>
      </p>
    );
  if (!query.data) return <p role="status">Đang tải hướng dẫn…</p>;
  const items = query.data.items;
  const current = items.find((item) => item.id === selected);
  function open(id: string, replace = false) {
    select(id);
    if (!panel) {
      const url = new URL(
        urlFor("/help" + (id ? "/" + id : ""), context),
        location.origin,
      );
      visit(url, replace);
      window.scrollTo(0, 0);
    }
  }
  if (panel && current)
    return <Article item={current} context={context} panel />;
  const matches = searchHelp(items, term);
  const groups = [...new Set(matches.map((item) => item.group))];
  return (
    <div
      className={
        panel
          ? "grid gap-4"
          : "grid min-w-0 items-start gap-5 lg:grid-cols-[20rem_minmax(0,1fr)]"
      }
    >
      <div className={current ? "hidden min-w-0 lg:block" : "min-w-0"}>
        {selected && !current && (
          <p role="status">Không tìm thấy bài hướng dẫn này.</p>
        )}
        <SearchField
          aria-label="Tìm hướng dẫn"
          placeholder="Tìm đề thi, TKB, nhập Excel…"
          value={term}
          onChange={(e) => {
            if (selected) open("", true);
            search(e.target.value);
          }}
        />
        {term && (
          <p className="mt-3 text-sm text-muted-foreground" role="status">
            {matches.length} bài phù hợp
          </p>
        )}
        {!matches.length && (
          <EmptyState
            compact
            kind="filter"
            title="Không tìm thấy hướng dẫn"
            description="Thử từ khóa ngắn hơn, ví dụ “học sinh” hoặc “báo giảng”."
          >
            <Button variant="outline" onClick={() => search("")}>
              Xóa tìm kiếm
            </Button>
          </EmptyState>
        )}
        <nav className="mt-4 grid gap-4" aria-label="Danh mục hướng dẫn">
          {groups.map((group) => (
            <Section
              key={group + term}
              title={group}
              icon={BookOpen}
              className="gap-1 p-1 sm:p-1"
            >
              {matches
                .filter((item) => item.group === group)
                .map((item) => (
                  <Button
                    key={item.id}
                    variant={selected === item.id ? "secondary" : "ghost"}
                    aria-current={selected === item.id ? "page" : undefined}
                    className="h-auto min-h-10 w-full justify-between py-2 text-left whitespace-normal"
                    onClick={() => open(item.id)}
                  >
                    {item.title}
                    <ChevronRight
                      aria-hidden
                      className="text-muted-foreground"
                    />
                  </Button>
                ))}
            </Section>
          ))}
        </nav>
      </div>
      {!panel && matches.length > 0 && (
        <Card
          className={
            current ? "min-w-0 gap-4 p-5 sm:p-7" : "hidden min-w-0 p-7 lg:flex"
          }
        >
          {selected && (
            <Button className="w-fit" variant="link" onClick={() => open("")}>
              ← Tất cả hướng dẫn
            </Button>
          )}

          {(current || matches[0]) && (
            <Article
              key={(current || matches[0]).id}
              item={current || matches[0]}
              context={context}
            />
          )}
        </Card>
      )}
    </div>
  );
}

export function HelpCenter({
  context,
  topic,
}: {
  context: Context;
  topic: string;
}) {
  return (
    <section className="grid min-w-0 gap-5">
      <PageHeader
        breadcrumb={["Trang chủ", "Hướng dẫn sử dụng"]}
        title="Hướng dẫn sử dụng"
        description="Tìm theo công việc hoặc từ khóa, có dấu hoặc không dấu."
      />
      <GuideContent context={context} topic={topic} />
    </section>
  );
}

export function HelpPanel({
  topic,
  context,
  inline = false,
}: {
  topic: string;
  context?: Context;
  inline?: boolean;
}) {
  const [open, toggle] = useState(false);
  const title = useRef<HTMLHeadingElement>(null);
  const shared = useContext(GuideContext);
  const ctx = context ?? shared;
  if (!ctx) return null;
  const section =
    open && !inline && topic === "students"
      ? new URLSearchParams(location.search).get("section")
      : null;
  const currentTopic =
    section === "schedule"
      ? "timetable"
      : section === "assign" || section === "notebook"
        ? section
        : topic;
  return (
    <Sheet open={open} onOpenChange={toggle}>
      <SheetTrigger
        render={
          <Button
            type="button"
            variant={inline ? "link" : "ghost"}
            size={inline ? "sm" : "icon"}
            title="Hướng dẫn sử dụng"
            aria-label={inline ? "Xem hướng dẫn" : "Hướng dẫn trang này"}
          />
        }
      >
        <CircleHelp aria-hidden />
        {inline && "Xem hướng dẫn"}
      </SheetTrigger>
      <SheetContent
        initialFocus={title}
        className="gap-0 data-[side=right]:w-full data-[side=right]:sm:max-w-lg"
      >
        <SheetHeader className="border-b pr-12">
          <SheetTitle ref={title} className="outline-none" tabIndex={-1}>
            Hướng dẫn sử dụng
          </SheetTitle>
          <SheetDescription>
            Đóng bảng để tiếp tục công việc. Các liên kết mở trong thẻ mới.
          </SheetDescription>
        </SheetHeader>
        <div className="min-h-0 overflow-y-auto overscroll-contain p-5">
          {open && (
            <GuideContent
              key={currentTopic}
              topic={currentTopic}
              context={ctx}
              panel
            />
          )}
        </div>
        <div className="mt-auto border-t p-4">
          <a
            className={buttonVariants({ variant: "outline" })}
            href={urlFor("/help", ctx)}
            target="_blank"
            rel="noopener noreferrer"
          >
            Tất cả hướng dẫn <ArrowUpRight aria-hidden />
          </a>
        </div>
      </SheetContent>
    </Sheet>
  );
}
