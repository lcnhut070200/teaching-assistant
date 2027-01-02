import { BonusOption, validBonus } from "./PracticeBonus";
import { Section } from "./components/shared/Section";
import { ClipboardList } from "lucide-react";
import { EmptyState } from "./components/shared/EmptyState";
import { HelpPanel } from "./HelpCenter";
import { SearchField } from "./components/layout/PageChrome";
import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api } from "./lib/api";
import type { SetItem } from "./Practice";
import { Button, buttonVariants } from "./components/ui/button";
import { Card, CardContent } from "./components/ui/card";
import { Input } from "./components/ui/input";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from "./components/ui/dialog";
import { Notice } from "./Notice";
import { DateTimeField } from "./components/shared/DateTimeField";

export function AssignSet({
  base,
  classCode,
  openBank,
}: {
  base: string;
  classCode: string;
  openBank: () => void;
}) {
  const [open, setOpen] = useState(false);
  const [search, setSearch] = useState("");
  const [selected, select] = useState<SetItem>();
  const [message, notify] = useState("");
  const client = useQueryClient();
  const path = base + "practice/?class=" + encodeURIComponent(classCode);
  const query = useQuery({
    queryKey: [path],
    queryFn: () => api<{ sets: SetItem[] }>(path),
  });
  const assign = useMutation({
    mutationFn: (body: FormData) => api<{ sets: SetItem[] }>(path, body),
    onSuccess: (result) => {
      client.setQueryData([path], result);
      notify(
        "Đã giao “" +
          selected?.title +
          "” cho lớp " +
          classCode +
          ". Học sinh dùng liên kết riêng của lớp để làm bài.",
      );
      setOpen(false);
      void client.invalidateQueries({
        predicate: (q) =>
          ["practice/", "assessments/", "assignments/?"].some((s) =>
            String(q.queryKey[0]).startsWith(base + s),
          ),
      });
    },
  });
  const assigned =
    query.data?.sets.filter((s) => s.classCode === classCode) ?? [];
  const sets =
    query.data?.sets.filter((s) =>
      s.title.toLocaleLowerCase().includes(search.trim().toLocaleLowerCase()),
    ) ?? [];
  return (
    <>
      <Section
        title="Đề đã giao"
        icon={ClipboardList}
        summary={assigned.length + " đề"}
      >
        <Button
          className="sm:w-fit"
          onClick={() => {
            select(undefined);
            setSearch("");
            assign.reset();
            notify("");
            setOpen(true);
          }}
        >
          Chọn từ Kho đề
        </Button>
        {message && (
          <Notice title="Đã giao đề" tone="success">
            {message}
          </Notice>
        )}
        {query.isPending ? (
          <p role="status">Đang tải đề đã giao…</p>
        ) : query.isError ? (
          <Button variant="outline" onClick={() => void query.refetch()}>
            Thử tải lại đề đã giao
          </Button>
        ) : assigned.length ? (
          <div className="grid gap-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <Button
                variant="outline"
                disabled={query.isFetching}
                onClick={() => void query.refetch()}
              >
                Cập nhật danh sách
              </Button>
            </div>
            {assigned.map((s) => (
              <Card key={s.mode + s.id} size="sm">
                <CardContent className="grid min-w-0 gap-1">
                  <a
                    className={buttonVariants({
                      variant: "link",
                      className:
                        "h-auto w-fit max-w-full whitespace-normal px-0 text-left wrap-anywhere",
                    })}
                    href={`/${s.mode === "practice" ? "practice" : "assessments"}/${s.id}?${new URLSearchParams({ year: base.split("/")[1], class: classCode })}`}
                  >
                    {s.title}
                  </a>
                  <p className="text-sm text-muted-foreground">
                    {s.mode === "practice" ? "Ôn tập" : "Đề thi"} ·{" "}
                    {s.status === "closed"
                      ? "Đã đóng"
                      : s.status === "expired"
                        ? "Hết hạn"
                        : "Đang giao"}
                  </p>
                  <a
                    className={buttonVariants({
                      variant: "link",
                      className: "h-auto w-fit px-0 text-sm",
                    })}
                    href={`/${s.mode === "practice" ? "practice" : "assessments"}/${s.id}?${new URLSearchParams({ year: base.split("/")[1], class: classCode, view: "settings" })}`}
                  >
                    Mở thiết lập
                  </a>
                </CardContent>
              </Card>
            ))}
          </div>
        ) : (
          <EmptyState
            compact
            kind="exams"
            title="Chưa có đề nào được giao cho lớp này."
            description="Chọn đề thi hoặc đề ôn đã công bố trong Kho đề."
            help={<HelpPanel inline topic="assign" />}
          />
        )}
      </Section>
      <Dialog
        open={open}
        onOpenChange={(v) => {
          if (!assign.isPending) setOpen(v);
        }}
      >
        <DialogContent mobileFull className="max-h-[90dvh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>Giao đề cho lớp {classCode}</DialogTitle>
            <DialogDescription>
              {selected
                ? "Kiểm tra nội dung và hạn làm bài. Lượt làm và điểm cũ được giữ riêng."
                : "Chọn đề ôn tập hoặc đề kiểm tra đã công bố trong năm học."}
            </DialogDescription>
          </DialogHeader>
          {selected ? (
            <form
              className="grid gap-4"
              onSubmit={(e) => {
                e.preventDefault();
                if (assign.isPending || !validBonus(e.currentTarget)) return;
                const body = new FormData(e.currentTarget);
                body.set("action", "assign");
                body.set("id", String(selected.id));
                body.set("mode", selected.mode);
                assign.mutate(body);
              }}
            >
              <strong className="wrap-anywhere">
                {selected.title} ·{" "}
                {selected.mode === "practice"
                  ? "Ôn tập nhiều lượt"
                  : "Kiểm tra một lượt"}
              </strong>
              <p className="wrap-anywhere">{selected.instructions}</p>
              <ol className="grid gap-2 max-h-52 overflow-auto list-decimal pl-6">
                {selected.questions.map((q, i) => (
                  <li key={i} className="wrap-anywhere">
                    {q.prompt} ({q.points} điểm)
                    {q.options.map((o, j) => (
                      <div key={j} className="text-sm">
                        {o.text}
                        {o.correct ? " ✓ Đúng" : ""}
                      </div>
                    ))}
                  </li>
                ))}
              </ol>
              {selected.mode === "practice" && <BonusOption base={base} />}
              <DateTimeField
                name="dueAt"
                label="Hạn làm bài (tùy chọn, giờ Việt Nam)"
                disabled={assign.isPending}
              />
              {assign.error && (
                <Notice tone="error" title="Chưa giao được đề">
                  {assign.error.message}
                </Notice>
              )}
              <DialogFooter>
                <Button
                  type="button"
                  variant="outline"
                  disabled={assign.isPending}
                  onClick={() => {
                    assign.reset();
                    select(undefined);
                  }}
                >
                  Chọn đề khác
                </Button>
                <Button disabled={assign.isPending} type="submit">
                  Giao đề cho lớp {classCode}
                </Button>
              </DialogFooter>
            </form>
          ) : (
            <>
              {!!query.data?.sets.length && (
                <SearchField
                  aria-label="Tìm đề"
                  placeholder="Tìm theo tên đề"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                />
              )}
              {query.isFetching ? (
                <p role="status">Đang tải đề…</p>
              ) : query.error ? (
                <Button onClick={() => void query.refetch()}>
                  Thử tải lại
                </Button>
              ) : !sets.length ? (
                <EmptyState
                  compact
                  kind={search ? "filter" : "exams"}
                  title={
                    search
                      ? "Không tìm thấy đề."
                      : "Kho đề chưa có đề đã công bố."
                  }
                >
                  {search && (
                    <Button variant="outline" onClick={() => setSearch("")}>
                      Xóa tìm kiếm
                    </Button>
                  )}
                </EmptyState>
              ) : (
                sets.map((s) => {
                  const active =
                    s.classCode === classCode && s.status === "published";
                  return (
                    <div
                      key={s.mode + s.id}
                      className="flex items-center gap-3 justify-between border-b pb-2"
                    >
                      <div className="min-w-0 wrap-anywhere">
                        <strong>{s.title}</strong>
                        <p className="text-sm">
                          {s.mode === "practice" ? "Ôn tập" : "Kiểm tra"} · Lớp{" "}
                          {s.classCode} · {s.questions.length} câu
                        </p>
                      </div>
                      {active ? (
                        <span className="text-sm text-success shrink-0">
                          Đang giao
                        </span>
                      ) : (
                        <Button variant="outline" onClick={() => select(s)}>
                          Chọn đề
                        </Button>
                      )}
                    </div>
                  );
                })
              )}
              <Button variant="link" onClick={openBank}>
                Mở Kho đề để tạo đề mới
              </Button>
            </>
          )}
        </DialogContent>
      </Dialog>
    </>
  );
}
