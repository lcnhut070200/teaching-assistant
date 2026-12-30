import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api } from "./lib/api";
import type { SetItem } from "./Practice";
import { Button } from "./components/ui/button";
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
  const assignmentPath =
    base + "assignments/?class=" + encodeURIComponent(classCode);
  const query = useQuery({
    queryKey: [path],
    queryFn: () => api<{ sets: SetItem[] }>(path),
    enabled: open,
  });
  const assign = useMutation({
    mutationFn: (body: FormData) => api(assignmentPath, body),
    onSuccess: () => {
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
          ["practice/?", "assessments/?", "assignments/?"].some((s) =>
            String(q.queryKey[0]).startsWith(base + s),
          ),
      });
    },
  });
  const sets =
    query.data?.sets.filter((s) =>
      s.title.toLocaleLowerCase().includes(search.trim().toLocaleLowerCase()),
    ) ?? [];
  return (
    <>
      <Button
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
      <Dialog
        open={open}
        onOpenChange={(v) => {
          if (!assign.isPending) setOpen(v);
        }}
      >
        <DialogContent className="max-h-[90dvh] overflow-y-auto">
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
                if (assign.isPending) return;
                const body = new FormData(e.currentTarget);
                body.set("action", "create");
                body.set("classes", JSON.stringify([classCode]));
                body.set("title", selected.title);
                body.set("instructions", selected.instructions);
                body.set(
                  "prompt",
                  selected.questions
                    .map(
                      (q, i) =>
                        `${i + 1}. ${q.prompt}\n${q.options.map((o) => o.text).join("\n")}`,
                    )
                    .join("\n\n"),
                );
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
              <Input
                aria-label="Tìm đề"
                placeholder="Tìm theo tên đề"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
              />
              {query.isFetching ? (
                <p role="status">Đang tải đề…</p>
              ) : query.error ? (
                <Button onClick={() => void query.refetch()}>
                  Thử tải lại
                </Button>
              ) : !sets.length ? (
                <p>
                  {search
                    ? "Không tìm thấy đề."
                    : "Kho đề chưa có đề đã công bố."}
                </p>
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
