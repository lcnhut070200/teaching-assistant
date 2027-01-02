import { useRef, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { BookOpen, Plus, Trash2, Upload } from "lucide-react";
import { api, ApiError } from "./lib/api";
import { Choice } from "./Schedule";
import { Placement } from "./SupplementPlacement";
import { ready, ranges, type Book, type Library } from "./supplementSchedule";
import { Button } from "./components/ui/button";
import { Input } from "./components/ui/input";
import { Label } from "./components/ui/label";
import { Section } from "./components/shared/Section";
import { Disclosure } from "./components/shared/Disclosure";
import { Checkbox } from "./components/ui/checkbox";
import {
  SupplementFiles,
  emptySources,
  uploadProblem,
  type Sources,
} from "./SupplementFiles";
import { Notice } from "./Notice";
import { toast } from "./components/ui/toast";

type Submit = (
  action: string,
  fields: Record<string, string | number>,
  files?: Sources,
) => Promise<Book | undefined>;

function options(values: number[]) {
  return values.map((n) => "Tuần " + n);
}
function summary(book: Book) {
  return (
    "Tuần " +
    ranges(book.lessons.map((l) => l.week)) +
    " · " +
    book.lessons.length +
    " bài"
  );
}
function Contents({ book }: { book: Book }) {
  const [grade, filter] = useState<number>();
  const visible = grade
    ? book.lessons.filter((l) => l.grade === grade)
    : book.lessons;
  const list = [...new Set(visible.map((l) => l.week))];
  const [selected, choose] = useState(
    visible.find((l) => !ready(l))?.week ?? list[0],
  );
  const current = visible.filter((l) => l.week === selected);
  const grades = [...new Set(book.lessons.map((l) => l.grade))].sort();
  return (
    <div className="grid min-w-0 gap-3 text-sm">
      <div className="flex flex-wrap gap-2">
        {grades.length > 1 && (
          <Button
            size="sm"
            variant={!grade ? "default" : "outline"}
            aria-pressed={!grade}
            onClick={() => filter(undefined)}
          >
            Tất cả
          </Button>
        )}
        {grades.map((g) => {
          const group = book.lessons.filter((l) => l.grade === g);
          const missing = group.find((l) => !ready(l));
          return (
            <Button
              key={g}
              size="sm"
              variant={grade === g ? "default" : "outline"}
              aria-pressed={grade === g}
              onClick={() => {
                filter(g);
                choose((missing ?? group[0]).week);
              }}
            >
              Khối {g} · {group.filter(ready).length}/{group.length}
            </Button>
          );
        })}
      </div>
      <div className="flex flex-wrap items-center gap-3">
        <Choice
          label="Xem bài theo tuần"
          options={options(list)}
          value={list.indexOf(selected)}
          change={(i) => choose(list[i])}
        />
        <span className="text-muted-foreground">
          {current.filter(ready).length}/{current.length} bài đủ tài liệu
        </span>
      </div>
      <ul className="divide-y">
        {current.map((b) => (
          <li
            key={b.grade + "-" + b.sequence}
            className="grid grid-cols-[auto_minmax(0,1fr)] items-start gap-3 py-2"
          >
            <span className="rounded-md bg-muted px-2 py-1 text-xs font-semibold">
              Khối {b.grade}
            </span>
            <div>
              <strong>
                Bài {b.sequence} · {b.title || b.theme}
              </strong>
              <p className="text-muted-foreground">
                {[b.kind, b.title && b.theme, b.dates]
                  .filter(Boolean)
                  .join(" · ")}
              </p>
              {!ready(b) && (
                <p className="font-medium text-warning">
                  {b.title ? "Thiếu PPCT" : "Thiếu giáo án"}
                </p>
              )}
              {!!b.replace?.length && (
                <p className="font-medium text-warning">
                  Sẽ thay {b.replace.join(" và ")}
                </p>
              )}
            </div>
          </li>
        ))}
      </ul>
    </div>
  );
}

export function Supplements({
  base,
  refresh,
  busy,
  setBusy,
}: {
  base: string;
  refresh: () => Promise<void>;
  busy: boolean;
  setBusy: (b: boolean) => void;
}) {
  const path = base + "supplements/";
  const query = useQuery({
    queryKey: [path],
    queryFn: () => api<Library>(path),
  });
  const data = query.data;
  const [editing, edit] = useState<number>(),
    [active, open] = useState<number>();
  const linkedSubject = new URLSearchParams(location.search).get("extraName");
  const [files, setFiles] = useState<Sources>(emptySources);
  const [confirmed, confirm] = useState(false);
  const [preview, show] = useState<Book>(),
    [name, rename] = useState(""),
    [error, fail] = useState("");
  const [deleting, remove] = useState(false);
  const [stale, setStale] = useState(false);
  const issueRef = useRef<HTMLDivElement>(null);
  const top = useRef<HTMLDivElement>(null);
  function focus(node: typeof top) {
    requestAnimationFrame(() =>
      node.current?.scrollIntoView({ block: "nearest" }),
    );
  }
  const clear = () => {
    fail("");
    remove(false);
  };
  const subject =
    data?.subjects.find((s) =>
      active ? s.id === active : s.name === linkedSubject,
    ) ?? data?.subjects[0];
  function reset(id?: number) {
    edit(id);
    rename("");
    setStale(false);
    show(undefined);
    setFiles(emptySources);
    confirm(false);
    remove(false);
    fail("");
  }
  const submit: Submit = async (action, fields, files) => {
    setBusy(true);
    fail("");
    setStale(false);
    let saved = false;
    try {
      const form = new FormData();
      form.set("action", action);
      for (const [k, v] of Object.entries(fields)) form.set(k, String(v));
      if (files) {
        for (const [key, value] of Object.entries(files.options))
          form.set(key, value);
        files.ppct.forEach((f) => form.append("ppct", f));
        files.plans.forEach((f) => form.append("plans", f));
      }
      const result = await api<Book & { id: number }>(path, form);
      if (action === "preview") {
        show(result);
        rename((prev) => prev || result.name);
        requestAnimationFrame(() =>
          top.current?.scrollIntoView({ block: "start" }),
        );
        return result;
      }
      saved = true;
      await Promise.all([query.refetch({ throwOnError: true }), refresh()]);
      reset();
      open(result.id);
      toast.add({
        type: "success",
        title:
          action === "delete"
            ? "Đã xóa môn"
            : action === "save"
              ? "Đã lưu tài liệu"
              : action === "remove"
                ? "Đã bỏ lịch"
                : "Đã lưu lịch dạy",
      });
    } catch (e) {
      const status = e instanceof ApiError ? e.status : undefined;
      setStale(
        saved ||
          status === 409 ||
          status === 401 ||
          (status === 0 && action !== "preview"),
      );
      fail(
        saved
          ? "Đã lưu, nhưng chưa tải được lịch mới. Tải lại trang để xem kết quả."
          : status === 0
            ? action === "preview"
              ? "Mất kết nối. Kiểm tra mạng rồi chọn Phân tích tài liệu để thử lại."
              : "Mất kết nối. Kiểm tra mạng và tải lại trang để kiểm tra dữ liệu trước khi thử lại."
            : (e as Error).message,
      );
      focus(issueRef);
    } finally {
      setBusy(false);
    }
  };
  if (query.error && !data)
    return (
      <Notice tone="error" title={query.error.message}>
        <Button
          variant="outline"
          disabled={query.isFetching}
          onClick={() => query.refetch()}
        >
          Thử lại
        </Button>{" "}
        <a href={"/years?year=" + base.split("/")[1]} className="underline">
          Quản lý năm học
        </a>
      </Notice>
    );
  if (!data) return <p role="status">Đang tải môn dạy bổ sung…</p>;
  const upload = editing !== undefined || !subject;
  const issue = uploadProblem(files);
  const replacing = preview?.lessons.filter((l) => l.replace?.length) ?? [];
  const complete = preview?.lessons.filter(ready).length ?? 0;
  const target: Record<string, number> =
    editing && subject ? { id: editing, revision: subject.revision } : {};
  const incomplete = subject?.lessons.filter((l) => !ready(l)).length ?? 0;
  const duplicate = data.subjects.find(
    (s) =>
      s.id !== editing &&
      s.name.trim().toLowerCase() ===
        name.trim().replace(/\s+/g, " ").toLowerCase(),
  );
  const updateButton = subject && (
    <Button variant="outline" disabled={busy} onClick={() => reset(subject.id)}>
      <Upload />
      Cập nhật tài liệu
    </Button>
  );
  return (
    <Section icon={BookOpen} title="Môn dạy bổ sung">
      <div
        ref={top}
        className="grid min-w-0 scroll-mt-24 gap-4 text-sm wrap-anywhere"
      >
        {upload ? (
          <>
            {!preview ? (
              <>
                <p>
                  {editing
                    ? "Thêm tài liệu cho " +
                      subject?.name +
                      ". Các bài khác và lịch đã xếp sẽ được giữ nguyên."
                    : "Chọn PPCT, giáo án hoặc cả hai. Bạn có thể bổ sung từng khối sau khi lưu."}{" "}
                  Mỗi lần tối đa 10 tệp, tổng 30 MB.
                </p>
                <SupplementFiles
                  sources={files}
                  change={(next) => {
                    setFiles(next);
                    fail("");
                  }}
                  busy={busy}
                />
                {issue && <Notice title={issue} tone="warning" />}
                <div className="flex flex-wrap gap-2">
                  <Button
                    disabled={
                      !(files.ppct.length || files.plans.length) ||
                      busy ||
                      !!issue
                    }
                    onClick={() => submit("preview", target, files)}
                  >
                    Phân tích tài liệu
                  </Button>
                  {subject && (
                    <Button
                      variant="outline"
                      disabled={busy}
                      onClick={() => reset()}
                    >
                      Hủy
                    </Button>
                  )}
                </div>
              </>
            ) : (
              <>
                <Notice
                  tone={
                    complete === preview.lessons.length ? "success" : "info"
                  }
                  title={
                    complete === preview.lessons.length
                      ? "Đã ghép đủ " + complete + " giáo án"
                      : complete +
                        "/" +
                        preview.lessons.length +
                        " bài đủ tài liệu"
                  }
                >
                  {summary(preview)}
                  {complete !== preview.lessons.length && (
                    <div>
                      {["PPCT", "giáo án"].map((kind, i) => {
                        const missing = preview.lessons.filter((l) =>
                          i ? !l.title : !l.theme,
                        );
                        return (
                          missing.length > 0 && (
                            <div key={kind}>
                              Thiếu {kind} khối{" "}
                              {[...new Set(missing.map((l) => l.grade))]
                                .sort()
                                .join(", ")}
                              . Sau khi lưu, chọn Cập nhật tài liệu để bổ sung.
                            </div>
                          )
                        );
                      })}
                    </div>
                  )}
                </Notice>
                <div className="grid gap-2">
                  <Label htmlFor="subject-name">Tên môn học</Label>
                  <Input
                    id="subject-name"
                    value={name}
                    maxLength={100}
                    disabled={busy}
                    aria-invalid={!!duplicate}
                    placeholder="Ví dụ Đọc thư viện"
                    onChange={(e) => {
                      rename(e.target.value);
                      clear();
                    }}
                  />
                  {!name.trim() && (
                    <span className="text-muted-foreground">
                      Nhập tên môn để lưu tài liệu.
                    </span>
                  )}
                  {duplicate && (
                    <Notice tone="warning" title="Tên môn đã có">
                      Nhập tên khác hoặc chọn môn đã lưu để cập nhật.
                      <div className="mt-2">
                        <Button
                          disabled={busy}
                          variant="outline"
                          onClick={() => {
                            open(duplicate.id);
                            rename(duplicate.name);
                            edit(duplicate.id);
                            confirm(false);
                            show(undefined);
                            clear();
                          }}
                        >
                          Cập nhật môn đã có
                        </Button>
                      </div>
                    </Notice>
                  )}
                </div>
                <Contents key={preview.revision ?? 0} book={preview} />
                {!!replacing.length && (
                  <>
                    <Notice
                      tone="warning"
                      title={
                        "Sẽ thay tài liệu của " + replacing.length + " bài"
                      }
                    >
                      {replacing
                        .slice(0, 2)
                        .map(
                          (l) =>
                            "Tuần " +
                            l.week +
                            " · Khối " +
                            l.grade +
                            " · Bài " +
                            l.sequence +
                            " (" +
                            l.replace?.join(", ") +
                            ")",
                        )
                        .join(" — ")}
                      {replacing.length > 2 &&
                        " … Chọn khối và tuần ở trên để kiểm tra."}
                    </Notice>
                    <Label className="min-h-10 cursor-pointer leading-snug">
                      <Checkbox
                        checked={confirmed}
                        onCheckedChange={(v) => confirm(v)}
                        disabled={busy}
                      />
                      Tôi đồng ý thay tài liệu trùng và giữ lịch đã xếp
                    </Label>
                  </>
                )}
                <div className="flex flex-wrap gap-2">
                  <Button
                    disabled={
                      !name.trim() ||
                      !!duplicate ||
                      busy ||
                      stale ||
                      (!!replacing.length && !confirmed)
                    }
                    onClick={() =>
                      submit(
                        "save",
                        {
                          name,
                          allowPartial: 1,
                          confirmReplace: confirmed ? 1 : 0,
                          ...(editing
                            ? { id: editing, revision: preview.revision! }
                            : {}),
                        },
                        files,
                      )
                    }
                  >
                    Lưu môn học
                  </Button>
                  <Button
                    variant="outline"
                    disabled={busy}
                    onClick={() => {
                      show(undefined);
                      confirm(false);
                      fail("");
                    }}
                  >
                    Chọn lại tệp
                  </Button>
                </div>
              </>
            )}
          </>
        ) : (
          <>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <Choice
                label="Chọn môn bổ sung"
                className="h-10! max-w-full *:data-[slot=select-value]:truncate"
                options={data.subjects.map((s) => s.name)}
                value={data.subjects.indexOf(subject)}
                change={(i) => {
                  reset();
                  open(data.subjects[i].id);
                }}
                disabled={busy}
              />
              <div className="flex flex-wrap gap-2 max-sm:w-full max-sm:[&>button]:grow">
                {updateButton}
                <Button
                  variant="outline"
                  disabled={busy}
                  onClick={() => reset(0)}
                >
                  <Plus />
                  Thêm môn
                </Button>
              </div>
            </div>
            <Disclosure
              defaultOpen={!!incomplete && subject.lessons.length <= 10}
              key={subject.id + "-" + subject.revision}
              title={
                summary(subject) +
                " · " +
                subject.periods.length +
                " tiết đã xếp toàn môn" +
                (incomplete ? " · " + incomplete + " bài thiếu tài liệu" : "")
              }
            >
              <Contents book={subject} />
              <div className="mt-2 flex flex-wrap gap-2">
                {!!subject.periods.length && !subject.archivedSchedule && (
                  <span className="text-muted-foreground">
                    Để xóa môn, hãy bỏ lịch đã xếp ở từng lớp trước.
                  </span>
                )}
                {subject.archivedSchedule && (
                  <span className="text-muted-foreground">
                    Môn có lịch của lớp đã lưu trữ.{" "}
                    <a
                      className="underline"
                      href={"/classes?year=" + data.year}
                    >
                      Khôi phục lớp
                    </a>{" "}
                    và bỏ lịch trước khi xóa môn.
                  </span>
                )}
                {deleting && (
                  <Notice
                    tone="warning"
                    title={"Xóa môn " + subject.name + "?"}
                  >
                    Sẽ xóa PPCT và giáo án của {subject.lessons.length} bài ở
                    tất cả các khối. Không thể hoàn tác.
                  </Notice>
                )}
                {!subject.periods.length && !subject.archivedSchedule && (
                  <Button
                    variant="destructive"
                    disabled={busy}
                    onClick={() =>
                      deleting
                        ? submit("delete", {
                            id: subject.id,
                            revision: subject.revision,
                          })
                        : remove(true)
                    }
                  >
                    <Trash2 />
                    {deleting ? "Xác nhận xóa môn" : "Xóa môn"}
                  </Button>
                )}
                {deleting && (
                  <Button variant="outline" onClick={() => remove(false)}>
                    Hủy
                  </Button>
                )}
              </div>
            </Disclosure>
            <h3 className="text-base font-semibold">Xếp lịch dạy theo lớp</h3>
            <Placement
              key={subject.id}
              clear={clear}
              subject={subject}
              data={data}
              submit={submit}
              busy={busy || stale}
            />
          </>
        )}
        {busy && <p role="status">Đang xử lý…</p>}
        {(error || stale) && (
          <div ref={issueRef}>
            <Notice
              tone="error"
              title={
                error ||
                "Dữ liệu có thể đã thay đổi. Tải lại trang trước khi tiếp tục."
              }
            >
              {stale && (
                <Button
                  variant="outline"
                  className="mt-2"
                  onClick={() => location.reload()}
                >
                  Tải lại trang
                </Button>
              )}
            </Notice>
          </div>
        )}
      </div>
    </Section>
  );
}
