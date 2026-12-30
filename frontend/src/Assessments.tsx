import { DateTimeField } from "./components/shared/DateTimeField";
import { Choice } from "./Schedule";
import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Copy, Plus, RefreshCw, Send, X, FileDown, Upload } from "lucide-react";
import { api } from "./lib/api";
import { Button } from "./components/ui/button";
import { Input } from "./components/ui/input";
import { Textarea } from "./components/ui/textarea";
import { Label } from "./components/ui/label";
import { Card, CardContent, CardHeader, CardTitle } from "./components/ui/card";
import { Notice } from "./Notice";
import { AssessmentReport } from "./AssessmentReport";
import { PaperResults } from "./PaperResults";
import { FileUploader } from "./components/shared/FileUploader";
import { Checkbox } from "./components/ui/checkbox";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "./components/ui/select";

type Question = {
  type: "single_choice" | "multiple_choice" | "short_text";
  prompt: string;
  points: number;
  options: string[];
  correct: number[];
};
type Assessment = {
  id: number;
  title: string;
  instructions?: string;
  status: "draft" | "published" | "closed" | "expired";
  questions: (Question & { id: number })[];
  completion?: number;
  submissions?: number;
  attempts?: {
    code: string;
    status: string;
    score?: number;
    maxScore?: number;
    attemptNo?: number;
    retakeExpiresAt?: string | null;

    retakeStatus?: string;
  }[];
};
type Props = {
  base?: string;
  classCode: string;
  initialExam?: number;
  students?: readonly { code: string; name: string }[];
  onShare?: () => void;
};

const blank = (): Question => ({
  type: "single_choice",
  prompt: "",
  points: 1,
  options: ["", ""],
  correct: [],
});

/** Teacher assessment authoring. The API accepts GET /assessments/?class=CODE and FormData actions create, publish, close. */
export function Assessments({
  base = "",
  classCode,
  initialExam,
  students = [],
  onShare,
}: Props) {
  const [focusId, setFocusId] = useState(initialExam);
  const [reportId, setReportId] = useState<number>();
  const [paperId, setPaperId] = useState<number>();
  const path = `${base}assessments/?class=${encodeURIComponent(classCode)}`;
  const client = useQueryClient();
  const query = useQuery({
    queryKey: [path],
    queryFn: () =>
      api<{ assessments: Assessment[]; students: Props["students"] }>(path),
  });
  const [title, setTitle] = useState("");
  const [instructions, setInstructions] = useState("");
  const [questions, setQuestions] = useState<Question[]>([blank()]);
  const [feedback, setFeedback] = useState("");
  const [editing, setEditing] = useState<number | undefined>();
  const [grantError, setGrantError] = useState("");
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState("all");
  const [editor, setEditor] = useState<"manual" | "import">();
  const [sort, setSort] = useState(0);
  const [imported, setImported] = useState<File[]>([]);
  const [importError, setImportError] = useState("");
  const preview = useMutation({
    mutationFn: async (file: File) => {
      const body = new FormData();
      body.set("file", file);
      return api<{
        questions: {
          prompt: string;
          kind: Question["type"];
          points: number;
          options: { text: string; correct: boolean }[];
        }[];
        warnings: string[];
      }>(`${base}assessments/import/`, body);
    },
    onSuccess: (data) => {
      setQuestions(
        data.questions.map((q) => ({
          type: q.kind,
          prompt: q.prompt,
          points: q.points,
          options: q.options.map((o) => o.text),
          correct: q.options.flatMap((o, i) => (o.correct ? [i] : [])),
        })),
      );
      setImportError(data.warnings.join(" "));
      setFeedback("Đã đọc đề. Kiểm tra và chỉnh sửa trước khi lưu bản nháp.");
      window.scrollTo({ top: 0, behavior: "smooth" });
    },
    onError: (error) => setImportError((error as Error).message),
  });
  const [retakeBusy, setRetakeBusy] = useState(false);
  async function grantRetake(id: number, code: string, form: HTMLFormElement) {
    const body = new FormData(form);
    const expiry = String(body.get("expiresAt") || "");
    setGrantError("");
    setFeedback("");
    if (expiry) {
      const date = new Date(expiry + "+07:00");
      if (!(date.getTime() > Date.now()))
        return setGrantError("Chọn hạn làm lại trong tương lai.");
      body.set("expiresAt", date.toISOString());
    } else body.delete("expiresAt");
    body.set("action", "grant_retake");
    body.set("id", String(id));
    body.set("code", code);
    form.dataset.requestId ??= crypto.randomUUID();
    body.set("requestId", form.dataset.requestId);
    setRetakeBusy(true);
    try {
      await client.cancelQueries({ queryKey: [path] });
      const data = await api<{
        assessments: Assessment[];
        students: Props["students"];
      }>(path, body);
      client.setQueryData([path], data);
      delete form.dataset.requestId;
      setFeedback("Đã cho phép học sinh làm lại bài.");
    } catch (error) {
      setGrantError((error as Error).message);
    } finally {
      setRetakeBusy(false);
    }
  }
  const mutation = useMutation({
    mutationFn: (body: FormData) =>
      api<{ assessments: Assessment[]; students: Props["students"] }>(
        path,
        body,
      ),
    onSuccess: (data, body) => {
      client.setQueryData([path], data);
      if (!editing) {
        setTitle("");
        setInstructions("");
        setQuestions([blank()]);
      }
      setFocusId(undefined);
      void client.invalidateQueries({
        queryKey: [base + "assessments/library"],
      });
      setEditing(undefined);
      setFeedback("Đã cập nhật bài kiểm tra.");
      setEditor(undefined);
      setImported([]);
      setImportError("");
      setSearch("");
      setStatusFilter("all");
      if (body.get("action") === "publish")
        setFeedback("Đã mở bài cho lớp " + classCode + ".");
    },
  });
  const busy = retakeBusy || query.isFetching || mutation.isPending;
  const submit = (action: string, id?: number) => {
    const body = new FormData();
    body.set("action", action);
    if (id) body.set("id", String(id));
    if (action === "create" || action === "update") {
      body.set("title", title.trim());
      body.set("instructions", instructions.trim());
      body.set(
        "questions",
        JSON.stringify(
          questions.map((q) => ({
            prompt: q.prompt,
            kind: q.type,
            points: q.points,
            options:
              q.type === "short_text"
                ? []
                : q.options.map((text, i) => ({
                    text,
                    correct: q.correct.includes(i),
                  })),
          })),
        ),
      );
    }
    mutation.mutate(body);
  };
  const visible = (query.data?.assessments ?? [])
    .filter(
      (item) =>
        (!focusId || item.id === focusId) &&
        (statusFilter === "all" || item.status === statusFilter) &&
        item.title
          .toLocaleLowerCase()
          .includes(search.trim().toLocaleLowerCase()),
    )
    .sort((a, b) =>
      sort === 2
        ? a.title.localeCompare(b.title, "vi")
        : sort === 1
          ? a.id - b.id
          : b.id - a.id,
    );
  const update = (index: number, patch: Partial<Question>) =>
    setQuestions((all) =>
      all.map((q, i) => (i === index ? { ...q, ...patch } : q)),
    );
  return (
    <Card>
      <CardHeader>
        <CardTitle>Kiểm tra · Lớp {classCode}</CardTitle>
      </CardHeader>
      <CardContent className="grid gap-5">
        {query.isPending && <p role="status">Đang tải bài kiểm tra…</p>}
        {query.error && (
          <Notice tone="error" title="Không tải được bài kiểm tra">
            <Button
              variant="outline"
              onClick={() => {
                void query.refetch();
                if (reportId)
                  void client.invalidateQueries({
                    queryKey: [base + "assessments/" + reportId + "/report/"],
                  });
              }}
            >
              <RefreshCw aria-hidden /> Thử lại
            </Button>
          </Notice>
        )}
        {grantError && (
          <Notice tone="error" title="Chưa cấp lượt làm lại">
            {grantError}
          </Notice>
        )}
        {feedback && (
          <Notice tone="success" title="Đã lưu">
            {feedback}{" "}
            {feedback.startsWith("Đã mở") && onShare && (
              <Button variant="link" onClick={onShare}>
                Chia sẻ liên kết lớp {classCode}
              </Button>
            )}
          </Notice>
        )}
        {mutation.error && (
          <Notice tone="error" title="Không thể cập nhật">
            {mutation.error.message}
          </Notice>
        )}
        {!editor && (
          <div className="flex flex-wrap gap-2">
            {(["manual", "import"] as const).map((mode) => (
              <Button
                key={mode}
                variant={mode === "manual" ? "outline" : "default"}
                onClick={() => {
                  setTitle("");
                  setInstructions("");
                  setQuestions([blank()]);
                  setFeedback("");
                  setEditing(undefined);
                  setEditor(mode);
                }}
              >
                {mode === "manual" ? "Soạn đề thủ công" : "Nhập đề Word/PDF"}
              </Button>
            ))}
          </div>
        )}
        {editor && (
          <form
            className="grid gap-3 rounded-lg border p-4"
            onSubmit={(e) => {
              e.preventDefault();
              if (title.trim() && questions.every((q) => q.prompt.trim()))
                submit(editing ? "update" : "create", editing);
            }}
          >
            <Button
              type="button"
              variant="outline"
              disabled={busy || preview.isPending}
              onClick={() => {
                if (
                  (title || instructions || questions.some((q) => q.prompt)) &&
                  !window.confirm(
                    "Bỏ các thay đổi chưa lưu và quay lại danh sách?",
                  )
                )
                  return;
                setEditor(undefined);
                setImported([]);
                setEditing(undefined);
                setFeedback("");
                setImportError("");
              }}
            >
              Quay lại danh sách
            </Button>
            <h3 className="font-semibold">
              {editing ? "Chỉnh sửa bản nháp" : "Tạo bản nháp"}
            </h3>
            {editor === "import" && (
              <div className="grid gap-2 rounded border bg-muted/30 p-3">
                <p className="text-sm font-medium">
                  Bắt đầu nhanh từ file Word/PDF
                </p>
                <FileUploader
                  label="Chọn file đề"
                  extension=".docx,.pdf"
                  files={imported}
                  onFilesChange={setImported}
                  maxMB={5}
                  busy={preview.isPending}
                />
                <div className="flex flex-wrap gap-2">
                  <Button
                    type="button"
                    variant="outline"
                    disabled={!imported[0] || preview.isPending}
                    onClick={() => {
                      setImportError("");
                      preview.mutate(imported[0]);
                    }}
                  >
                    <Upload aria-hidden />{" "}
                    {preview.isPending ? "Đang đọc đề…" : "Xem trước đề nhập"}
                  </Button>
                  <Button
                    type="button"
                    variant="ghost"
                    onClick={() => {
                      window.location.href =
                        "/api/" + base + "assessments/template/";
                    }}
                  >
                    <FileDown aria-hidden /> Tải mẫu
                  </Button>
                </div>
                {importError && (
                  <Notice tone="warning" title="Cần kiểm tra file">
                    {importError}
                  </Notice>
                )}
              </div>
            )}
            <Label htmlFor="assessment-title">Tên bài kiểm tra</Label>
            <Input
              id="assessment-title"
              value={title}
              maxLength={200}
              required
              onChange={(e) => setTitle(e.target.value)}
            />
            <Label htmlFor="assessment-instructions">
              Hướng dẫn (tùy chọn)
            </Label>
            <Textarea
              id="assessment-instructions"
              value={instructions}
              onChange={(e) => setInstructions(e.target.value)}
            />
            {questions.map((q, i) => (
              <div className="grid gap-2 rounded border p-3" key={i}>
                <div className="flex items-center justify-between">
                  <strong>Câu {i + 1}</strong>
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    aria-label={`Xóa câu ${i + 1}`}
                    onClick={() =>
                      setQuestions((all) => all.filter((_, n) => n !== i))
                    }
                  >
                    <X aria-hidden /> Xóa câu
                  </Button>
                </div>
                <Textarea
                  aria-label={`Nội dung câu ${i + 1}`}
                  value={q.prompt}
                  required
                  onChange={(e) => update(i, { prompt: e.target.value })}
                />
                <Select
                  value={q.type}
                  onValueChange={(value) =>
                    update(i, {
                      type: value as Question["type"],
                      options:
                        value === "short_text"
                          ? []
                          : q.options.length
                            ? q.options
                            : ["", ""],
                      correct: [],
                    })
                  }
                >
                  <SelectTrigger aria-label={`Loại câu ${i + 1}`}>
                    <SelectValue>
                      {
                        {
                          single_choice: "Một đáp án",
                          multiple_choice: "Nhiều đáp án",
                          short_text: "Trả lời ngắn",
                        }[q.type]
                      }
                    </SelectValue>
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="single_choice">Một đáp án</SelectItem>
                    <SelectItem value="multiple_choice">
                      Nhiều đáp án
                    </SelectItem>
                    <SelectItem value="short_text">Trả lời ngắn</SelectItem>
                  </SelectContent>
                </Select>
                <Label htmlFor={`points-${i}`}>Điểm</Label>
                <Input
                  id={`points-${i}`}
                  type="number"
                  min={1}
                  max={100}
                  value={q.points}
                  onChange={(e) =>
                    update(i, {
                      points: Math.max(1, Number(e.target.value) || 1),
                    })
                  }
                />
                {(q.type === "single_choice" || q.type === "multiple_choice") &&
                  q.options.map((option, n) => (
                    <div className="flex gap-2" key={n}>
                      <Input
                        placeholder={`Đáp án ${n + 1}`}
                        aria-label={`Đáp án ${n + 1} câu ${i + 1}`}
                        value={option}
                        onChange={(e) =>
                          update(i, {
                            options: q.options.map((v, x) =>
                              x === n ? e.target.value : v,
                            ),
                          })
                        }
                      />
                      <Label className="flex items-center gap-1 text-sm">
                        <Checkbox
                          name={`correct-${i}`}
                          checked={q.correct.includes(n)}
                          onCheckedChange={(checked) =>
                            update(i, {
                              correct:
                                q.type === "single_choice"
                                  ? checked
                                    ? [n]
                                    : []
                                  : checked
                                    ? [...q.correct, n]
                                    : q.correct.filter((x) => x !== n),
                            })
                          }
                        />{" "}
                        đúng
                      </Label>
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon"
                        aria-label={`Xóa đáp án ${n + 1} câu ${i + 1}`}
                        disabled={q.options.length <= 2}
                        onClick={() =>
                          update(i, {
                            options: q.options.filter((_, x) => x !== n),
                            correct: q.correct
                              .filter((x) => x !== n)
                              .map((x) => (x > n ? x - 1 : x)),
                          })
                        }
                      >
                        <X aria-hidden />
                      </Button>
                    </div>
                  ))}
                {(q.type === "single_choice" ||
                  q.type === "multiple_choice") && (
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() => update(i, { options: [...q.options, ""] })}
                  >
                    <Plus aria-hidden /> Thêm đáp án
                  </Button>
                )}
              </div>
            ))}
            <div className="flex flex-wrap gap-2">
              <Button
                type="button"
                variant="outline"
                onClick={() => setQuestions((all) => [...all, blank()])}
              >
                <Plus aria-hidden /> Thêm câu hỏi
              </Button>
              <Button
                type="submit"
                disabled={busy || preview.isPending || !title.trim()}
              >
                <Send aria-hidden />{" "}
                {editing ? "Cập nhật bản nháp" : "Lưu bản nháp"}
              </Button>
            </div>
          </form>
        )}
        <div hidden={!!editor} className="grid gap-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="font-semibold">Bài kiểm tra của lớp</h3>
            <Button
              variant="outline"
              size="sm"
              onClick={() => {
                void query.refetch();
                if (reportId)
                  void client.invalidateQueries({
                    queryKey: [base + "assessments/" + reportId + "/report/"],
                  });
              }}
              disabled={busy}
            >
              <RefreshCw aria-hidden /> Cập nhật
            </Button>
          </div>
          {focusId ? (
            <Button variant="outline" onClick={() => setFocusId(undefined)}>
              Tất cả đề của lớp
            </Button>
          ) : (
            <>
              <div className="grid gap-2 sm:grid-cols-[1fr_180px]">
                <Input
                  aria-label="Tìm bài kiểm tra"
                  placeholder="Tìm theo tên bài kiểm tra…"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                />
                <Select
                  value={statusFilter}
                  onValueChange={(value) => setStatusFilter(value ?? "all")}
                >
                  <SelectTrigger aria-label="Lọc trạng thái">
                    <SelectValue>
                      {
                        (
                          {
                            all: "Tất cả trạng thái",
                            draft: "Bản nháp",
                            published: "Đang mở",
                            closed: "Đã đóng",
                            expired: "Đã hết hạn",
                          } as Record<string, string>
                        )[statusFilter]
                      }
                    </SelectValue>
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="all">Tất cả trạng thái</SelectItem>
                    <SelectItem value="draft">Bản nháp</SelectItem>
                    <SelectItem value="published">Đang mở</SelectItem>
                    <SelectItem value="closed">Đã đóng</SelectItem>
                    <SelectItem value="expired">Đã hết hạn</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <Choice
                label="Sắp xếp đề"
                options={["Mới nhất", "Cũ nhất", "Tên A–Z"]}
                value={sort}
                change={setSort}
              />
            </>
          )}
          {query.data && !visible.length && (
            <p>
              {query.data.assessments.length
                ? "Không tìm thấy bài phù hợp. Hãy thay đổi bộ lọc."
                : "Lớp chưa có bài kiểm tra. Chọn soạn thủ công hoặc nhập đề từ tệp."}
            </p>
          )}
          {visible.map((item) => (
            <article className="rounded-lg border p-4" key={item.id}>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h4 className="font-medium">{item.title}</h4>
                  <p className="text-sm text-muted-foreground">
                    {item.questions.length} câu ·{" "}
                    {item.status === "draft"
                      ? "Bản nháp"
                      : item.status === "published"
                        ? "Đang mở"
                        : item.status === "expired"
                          ? "Đã hết hạn"
                          : "Đã đóng"}
                  </p>
                </div>
                <div className="flex flex-wrap gap-2">
                  {item.status !== "draft" && (
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() =>
                        setReportId(reportId === item.id ? undefined : item.id)
                      }
                    >
                      Báo cáo
                    </Button>
                  )}
                  {item.status !== "draft" && (
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={() =>
                        setPaperId(paperId === item.id ? undefined : item.id)
                      }
                    >
                      {paperId === item.id
                        ? "Đóng bài giấy"
                        : "Mở nhập bài giấy"}
                    </Button>
                  )}
                  {item.status === "draft" && (
                    <>
                      <Button
                        size="sm"
                        variant="outline"
                        disabled={busy}
                        onClick={() => {
                          setEditor("manual");
                          setEditing(item.id);
                          setTitle(item.title);
                          setInstructions(item.instructions ?? "");
                          setQuestions(
                            item.questions.map((q) => ({
                              ...q,
                              type:
                                (q as Question & { kind?: Question["type"] })
                                  .kind ?? q.type,
                              options: (q.options ?? []).map((option) =>
                                typeof option === "string"
                                  ? option
                                  : ((option as { text?: string }).text ?? ""),
                              ),
                              correct: (q.options ?? [])
                                .map((option, n) =>
                                  (option as { correct?: boolean }).correct
                                    ? n
                                    : -1,
                                )
                                .filter((n) => n >= 0),
                            })),
                          );
                        }}
                      >
                        Chỉnh sửa
                      </Button>
                      <Button
                        size="sm"
                        disabled={busy}
                        onClick={() => submit("publish", item.id)}
                      >
                        Mở cho học sinh
                      </Button>
                    </>
                  )}
                  <Button
                    size="sm"
                    variant="outline"
                    disabled={busy}
                    onClick={() => {
                      setEditing(undefined);
                      setEditor("manual");
                      setTitle(item.title.slice(0, 190) + " (bản sao)");
                      setInstructions(item.instructions ?? "");
                      setQuestions(
                        item.questions.map((q) => ({
                          ...q,
                          type:
                            (q as Question & { kind?: Question["type"] })
                              .kind ?? q.type,
                          options: (q.options ?? []).map((option) =>
                            typeof option === "string"
                              ? option
                              : ((option as { text?: string }).text ?? ""),
                          ),
                          correct: (q.options ?? [])
                            .map((option, n) =>
                              (option as { correct?: boolean }).correct
                                ? n
                                : -1,
                            )
                            .filter((n) => n >= 0),
                        })),
                      );
                      window.scrollTo({ top: 0, behavior: "smooth" });
                    }}
                  >
                    <Copy aria-hidden /> Sao chép
                  </Button>
                  {item.status === "published" && (
                    <Button
                      size="sm"
                      variant="outline"
                      disabled={busy}
                      onClick={() => submit("close", item.id)}
                    >
                      Đóng bài
                    </Button>
                  )}
                </div>
              </div>
              <AttemptList
                item={item}
                students={query.data?.students ?? students}
                busy={busy}
                grant={grantRetake}
              />
              {paperId === item.id && (
                <div className="mt-4 border-t pt-4">
                  <PaperResults
                    base={base}
                    classCode={classCode}
                    assessmentId={item.id}
                    title={item.title}
                    questions={item.questions}
                    students={query.data?.students ?? students}
                  />
                </div>
              )}
              {reportId === item.id && (
                <div className="mt-4 border-t pt-4">
                  <AssessmentReport
                    base={base}
                    assessmentId={item.id}
                    listPath={path}
                  />
                </div>
              )}
            </article>
          ))}
        </div>
      </CardContent>
    </Card>
  );
}
export default Assessments;

function AttemptList({
  item,
  students,
  busy,
  grant,
}: {
  item: Assessment;
  students: NonNullable<Props["students"]>;
  busy: boolean;
  grant: (id: number, code: string, form: HTMLFormElement) => Promise<void>;
}) {
  if (item.status === "draft") return null;
  const attempts = [...(item.attempts ?? [])].sort(
    (a, b) =>
      a.code.localeCompare(b.code, "vi", { numeric: true }) ||
      (b.attemptNo ?? 1) - (a.attemptNo ?? 1),
  );
  const latest = new Map<string, (typeof attempts)[number]>();
  for (const a of attempts) if (!latest.has(a.code)) latest.set(a.code, a);
  // A pending retake must not erase the first completed submission.
  const submitted = new Set(
    attempts.filter((a) => a.status !== "in_progress").map((a) => a.code),
  );
  const missing = students.filter((s) => !submitted.has(s.code));
  const unfinished = item.status === "published" ? "Đang làm" : "Dở dang";
  const started = missing.filter((s) => latest.has(s.code)).length;
  return (
    <>
      <div className="mt-2 grid gap-1 text-sm">
        <p>
          Đã nộp: {submitted.size}/{students.length}
        </p>
        {!students.length ? (
          <p>Lớp chưa có học sinh.</p>
        ) : missing.length ? (
          <details>
            <summary className="cursor-pointer font-medium">
              Chưa nộp: {missing.length} · Chưa bắt đầu:{" "}
              {missing.length - started} · {unfinished}: {started}
            </summary>
            <ul className="mt-2 grid gap-1 wrap-anywhere">
              {missing.map((s) => (
                <li key={s.code}>
                  {s.name} ({s.code}) ·{" "}
                  {latest.has(s.code) ? unfinished : "Chưa bắt đầu"}
                </li>
              ))}
            </ul>
          </details>
        ) : (
          <p>Cả lớp đã nộp bài.</p>
        )}
      </div>
      <ul className="mt-2 grid gap-2 text-sm">
        {attempts.map((a) => {
          const current = latest.get(a.code) === a;
          const available = a.retakeStatus === "available";
          const name = students.find((s) => s.code === a.code)?.name ?? a.code;
          return (
            <li
              className="grid gap-2 border-t pt-2"
              key={a.code + ":" + a.attemptNo}
            >
              <span>
                {name} ({a.code}) · Lần {a.attemptNo ?? 1}:{" "}
                {a.status === "in_progress"
                  ? unfinished
                  : a.score + "/" + a.maxScore}{" "}
                · {current ? "Hiện tại" : "Lần trước"}
                {a.status === "needs_review" ? " · Chờ chấm" : ""}
              </span>
              {current &&
                a.status === "submitted" &&
                item.status === "published" &&
                (available ? (
                  <span>
                    Đã cấp lượt làm lại
                    {a.retakeExpiresAt
                      ? " · Hạn " +
                        new Date(a.retakeExpiresAt).toLocaleString("vi-VN", {
                          timeZone: "Asia/Ho_Chi_Minh",
                        })
                      : ""}
                  </span>
                ) : (
                  <form
                    className="flex flex-wrap items-center gap-3"
                    onChange={(e) => {
                      delete e.currentTarget.dataset.requestId;
                    }}
                    onSubmit={(e) => {
                      e.preventDefault();
                      if (!busy) void grant(item.id, a.code, e.currentTarget);
                    }}
                  >
                    <Input type="hidden" name="attemptNo" value={a.attemptNo} />
                    {a.retakeStatus === "expired" && (
                      <span>Lượt làm lại đã hết hạn</span>
                    )}
                    <details>
                      <summary className="cursor-pointer">
                        Tùy chọn làm lại
                      </summary>
                      <div className="grid gap-2 py-2">
                        <DateTimeField
                          name="expiresAt"
                          disabled={busy}
                          label="Hạn bắt đầu (giờ Việt Nam)"
                        />
                        <Label className="grid">
                          Lý do (tùy chọn)
                          <Textarea
                            name="reason"
                            maxLength={500}
                            disabled={busy}
                          />
                        </Label>
                      </div>
                    </details>
                    <Button
                      type="submit"
                      size="sm"
                      variant="outline"
                      disabled={busy}
                    >
                      Cho làm lại
                    </Button>
                  </form>
                ))}
            </li>
          );
        })}
      </ul>
    </>
  );
}
