import { AnswerText } from "./AnswerText";
import { useUpcoming, ChatHistory, Upcoming } from "./ChatExtras";
import { useEffect, useRef, useState } from "react";
import { useMutation } from "@tanstack/react-query";
import {
  MessageSquareText,
  Maximize2,
  Ellipsis,
  ArrowUp,
  UserRound,
  Sparkles,
  Trash2,
  Paperclip,
} from "lucide-react";
import { api } from "./lib/api";
import {
  ChatReport,
  chatForm,
  SetupHelp,
  scrollChat,
  type ReportContext,
  holidays,
  type Answer,
  type Conversation,
} from "./Assistant";
import { Button } from "./components/ui/button";
import { Textarea } from "./components/ui/textarea";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "./components/ui/popover";
import {
  Sheet,
  SheetContent,
  SheetHeader,
  SheetTitle,
  SheetDescription,
  SheetTrigger,
} from "./components/ui/sheet";

function Avatar() {
  return (
    <span
      aria-hidden
      className="grid size-9 shrink-0 place-items-center rounded-full bg-primary text-primary-foreground"
    >
      <MessageSquareText size={20} strokeWidth={2.5} />
    </span>
  );
}
type Props = ReportContext & {
  inHeader?: boolean;
  grade: number;
  base: string;
  week: number;
  onOpenAssistant: (history: Conversation, text: string) => Promise<boolean>;
};
export function QuickChat(props: Props) {
  const { base, week, onOpenAssistant } = props;
  const [loading, lock] = useState(false);
  const [open, toggle] = useState(false),
    [menu, more] = useState(false),
    [text, write] = useState(""),
    [history, update] = useState<Conversation>([]),
    [online, connect] = useState(navigator.onLine);
  const log = useRef<HTMLDivElement>(null);
  const upcoming = useUpcoming(base).data?.items;
  const last = history.at(-1)?.answer;
  const current = last?.week ?? week;
  const ask = useMutation({
    mutationFn: (message: string) =>
      api<Answer>(base + "chat/", chatForm(message, current, history)),
    onSuccess: (answer, question) => {
      update((old) => [...old.slice(-29), { question, answer }]);
      write((old) => (old.trim() === question ? "" : old));
    },
  });
  useEffect(() => {
    const sync = () => connect(navigator.onLine);
    window.addEventListener("online", sync);
    window.addEventListener("offline", sync);
    return () => {
      window.removeEventListener("online", sync);
      window.removeEventListener("offline", sync);
    };
  }, []);
  useEffect(() => {
    if (open)
      requestAnimationFrame(() => {
        const el = log.current;
        if (el) scrollChat(el);
      });
  }, [open, history, ask.status]);
  const busy = loading || ask.isPending || !online;
  const expand = async () => {
    if (await onOpenAssistant(history, text)) toggle(false);
  };
  const send = () => {
    if (!busy && text.trim()) ask.mutate(text.trim());
  };
  const action = (
    {
      notice: "Soạn thông báo",
      results: "Xem kết quả",
      calendar: "Mở lịch và nhắc việc",
      review: "Duyệt phiếu ôn tập",
      files: "Xem tài liệu",
    } as Record<string, string>
  )[last?.tool ?? ""];
  const bubble =
    "rounded-2xl bg-accent px-4 py-3 text-accent-foreground shadow-sm ring-1 ring-foreground/5 whitespace-pre-wrap leading-relaxed wrap-anywhere";
  return (
    <Sheet
      open={open}
      onOpenChange={(v) => {
        if (!loading) toggle(v);
      }}
    >
      <SheetTrigger
        render={
          <Button
            aria-label="Mở trợ lý giáo viên"
            className={
              "relative size-8 rounded-full print:hidden" +
              (props.inHeader
                ? ""
                : " sm:fixed sm:right-5 sm:bottom-5 sm:z-40 sm:size-14 sm:shadow-lg sm:shadow-primary/20")
            }
          />
        }
      >
        <MessageSquareText
          className={props.inHeader ? "size-4!" : "size-4! sm:size-6!"}
        />
        {Array.isArray(upcoming) && upcoming.length > 0 ? (
          <span
            aria-hidden
            className="absolute -top-1 -right-1 flex size-4 items-center justify-center rounded-full border bg-card text-xs font-semibold text-card-foreground"
          >
            {upcoming.length}
          </span>
        ) : (
          !props.inHeader && (
            <Sparkles className="absolute top-2 right-2 hidden size-3! sm:block" />
          )
        )}
      </SheetTrigger>
      <SheetContent
        side="right"
        className="gap-0 overflow-hidden border-0 bg-muted text-foreground p-0 shadow-2xl ring-1 ring-foreground/10 data-[side=right]:inset-y-auto data-[side=right]:right-2 data-[side=right]:bottom-2 data-[side=right]:h-[min(680px,calc(100dvh-1rem))] data-[side=right]:w-[calc(100vw-1rem)] data-[side=right]:max-w-[440px] data-[side=right]:rounded-[26px] data-[side=right]:sm:right-5 data-[side=right]:sm:bottom-5 data-[side=right]:sm:h-[min(680px,calc(100dvh-2.5rem))] data-[side=right]:sm:max-w-[440px]"
      >
        <SheetHeader className="relative flex-row items-center justify-between gap-1 p-2 pr-10">
          <Button
            size="icon-sm"
            variant="ghost"
            title="Mở trang Trợ lý"
            aria-label="Mở trang Trợ lý"
            disabled={loading || ask.isPending}
            onClick={expand}
          >
            <Maximize2 />
          </Button>
          <SheetTitle className="mx-auto flex min-w-0 items-center gap-1.5 rounded-full bg-card text-card-foreground py-1 pr-3 pl-1 text-xs shadow-md ring-1 ring-foreground/5 min-[370px]:text-sm">
            <span className="relative">
              <Avatar />
              <span
                title={online ? "Có kết nối mạng" : "Mất kết nối mạng"}
                className={
                  "absolute top-0 right-0 size-2.5 rounded-full ring-2 ring-card " +
                  (online ? "bg-success-border" : "bg-muted-foreground")
                }
              />
            </span>
            Trợ lý giáo viên
          </SheetTitle>
          <SheetDescription className="sr-only">
            Tra cứu lịch và công việc trong năm học đang chọn.
          </SheetDescription>
          {props.config.year && (
            <ChatHistory
              base={base}
              busy={busy}
              history={history}
              restore={(turns) => {
                update(turns);
                write("");
                ask.reset();
              }}
            />
          )}
          <Popover open={menu} onOpenChange={more}>
            <PopoverTrigger
              render={
                <Button
                  size="icon-sm"
                  variant="ghost"
                  aria-label="Tùy chọn hội thoại"
                />
              }
            >
              <Ellipsis />
            </PopoverTrigger>
            <PopoverContent align="end" className="w-fit">
              <Button
                variant="ghost"
                disabled={loading || ask.isPending}
                onClick={() => {
                  update([]);
                  write("");
                  ask.reset();
                  more(false);
                }}
              >
                <Trash2 />
                Xóa hội thoại
              </Button>
            </PopoverContent>
          </Popover>
        </SheetHeader>
        <div
          ref={log}
          role="log"
          aria-label="Hội thoại nhanh"
          className="min-h-0 flex-1 space-y-5 overflow-y-auto overscroll-contain p-4"
        >
          {!history.length && (
            <div className="flex gap-2">
              <Avatar />
              <div data-slot="assistant-message" className={bubble}>
                Thầy cô cần hỗ trợ gì hôm nay? Em có thể tra học sinh, lớp học,
                thời khóa biểu, đề thi và giúp tạo báo giảng.
                {props.config.year && <Upcoming base={base} />}
              </div>
            </div>
          )}
          {history.map(({ question, answer }, i) => (
            <div key={i} className="space-y-4">
              <div className="flex items-start justify-end gap-2">
                <p className="max-w-[78%] rounded-2xl bg-card text-card-foreground px-4 py-3 whitespace-pre-wrap shadow-sm wrap-anywhere">
                  {question}
                </p>
                <span className="grid size-9 place-items-center rounded-full bg-secondary text-secondary-foreground ring-1 ring-border">
                  <UserRound size={19} />
                </span>
              </div>
              <div className="flex items-start gap-2">
                <Avatar />
                <div className="min-w-0">
                  <div data-slot="assistant-message" className={bubble}>
                    <AnswerText answer={answer} />
                    {holidays(answer).map((h) => (
                      <p key={h}>Gợi ý nghỉ · {h}</p>
                    ))}
                    {answer.links?.map((l) => (
                      <a key={l.url} className="block underline" href={l.url}>
                        Tải {l.label}
                      </a>
                    ))}
                  </div>
                  {answer.summary && (
                    <div className="relative mx-auto -mt-1 flex w-fit items-center gap-1 rounded-full bg-card text-card-foreground px-3 py-1 text-xs shadow-md">
                      <Sparkles size={14} className="text-primary" />
                      {answer.summary.slots.filter((s) => !s.off).length} tiết
                      dạy · {answer.summary.slots.filter((s) => s.off).length}{" "}
                      tiết nghỉ
                    </div>
                  )}
                </div>
              </div>
            </div>
          ))}
          {last && (
            <SetupHelp
              answer={last}
              onNavigate={(page, code, week) => {
                toggle(false);
                props.onNavigate(page, code, week);
              }}
              openFiles={(g, k) => {
                toggle(false);
                props.openFiles(g, k, current);
              }}
            />
          )}
          {last?.tool === "report" && (
            <ChatReport
              {...props}
              grade={last.grade ?? props.grade}
              week={current}
              busy={busy}
              setBusy={(v) => {
                lock(v);
                props.setBusy(v);
              }}
              refresh={() =>
                ask.mutate(
                  "Báo giảng tuần " +
                    current +
                    " khối " +
                    (last.grade ?? props.grade),
                )
              }
              changeGrade={(g) =>
                ask.mutate("Báo giảng tuần " + current + " khối " + g)
              }
              openFiles={(g, k) => {
                toggle(false);
                props.openFiles(g, k, current);
              }}
              onNavigate={(id) => {
                toggle(false);
                props.onNavigate(id, undefined, current);
              }}
            />
          )}
          {ask.isPending && <p role="status">Đang tra cứu…</p>}
          {ask.error && <p role="alert">{ask.error.message}</p>}
          {!online && <p role="status">Mất kết nối mạng</p>}
          {action && (
            <Button
              className="ml-10"
              variant="outline"
              disabled={loading || ask.isPending}
              onClick={expand}
            >
              {action}
            </Button>
          )}
        </div>
        <div className="space-y-3 p-3">
          <div className="grid grid-cols-2 gap-1.5 sm:flex sm:flex-wrap">
            {[
              "Lịch tuần này",
              "Lịch tuần sau",
              "Bài chưa nộp",
              "Tạo báo giảng",
            ].map((q) => (
              <Button
                size="sm"
                variant="outline"
                className="rounded-full px-2 text-xs"
                disabled={busy}
                key={q}
                onClick={() => ask.mutate(q)}
              >
                {q}
              </Button>
            ))}
          </div>
          <div className="flex items-end gap-1 rounded-3xl bg-card text-card-foreground p-2 shadow-sm ring-1 ring-border">
            <Button
              size="icon"
              variant="ghost"
              aria-label="Chuẩn bị tài liệu báo giảng"
              title="Chuẩn bị tài liệu báo giảng"
              disabled={busy}
              onClick={() => ask.mutate("Báo giảng tuần " + current)}
            >
              <Paperclip />
            </Button>
            <Textarea
              className="max-h-28 min-h-8 border-0 shadow-none"
              aria-label="Câu hỏi nhanh"
              placeholder="Nhập câu hỏi…"
              maxLength={2000}
              value={text}
              onChange={(e) => write(e.target.value)}
              onKeyDown={(e) => {
                if (
                  e.key === "Enter" &&
                  !e.shiftKey &&
                  !e.nativeEvent.isComposing
                ) {
                  e.preventDefault();
                  send();
                }
              }}
            />
            <Button
              size="icon"
              className="rounded-full"
              disabled={busy || !text.trim()}
              aria-label="Gửi câu hỏi"
              onClick={send}
            >
              <ArrowUp />
            </Button>
          </div>
        </div>
      </SheetContent>
    </Sheet>
  );
}
