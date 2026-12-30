import { DateTimeField } from "./components/shared/DateTimeField";
import { useState } from "react";
import { BookOpen, Plus, RefreshCw, Send, X } from "lucide-react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api } from "./lib/api";
import { Button } from "./components/ui/button";
import { Input } from "./components/ui/input";
import { Textarea } from "./components/ui/textarea";
import { Label } from "./components/ui/label";
import { Checkbox } from "./components/ui/checkbox";
import { Card, CardContent, CardHeader, CardTitle } from "./components/ui/card";
import { Notice } from "./Notice";
import { FileUploader } from "./components/shared/FileUploader";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "./components/ui/select";

type Question = {
  kind: "single_choice" | "multiple_choice" | "short_text";
  prompt: string;
  points: number;
  options: string[];
  correct: number[];
  explanation?: string;
};
type SourceQuestion = Omit<Question, "correct" | "options"> & {
  options: { text: string; correct: boolean }[];
};
function editable({
  prompt,
  kind,
  points,
  explanation,
  options,
}: SourceQuestion): Question {
  return {
    prompt,
    kind,
    points,
    explanation,
    options: options.map((o) => o.text),
    correct: options.flatMap((o, i) => (o.correct ? [i] : [])),
  };
}
export type SetItem = {
  id: number;
  title: string;
  instructions: string;
  status: "published" | "closed" | "expired";
  mode: "practice" | "assessment";
  classCode: string;
  dueAt: string | null;
  submitted: number;
  total: number;
  attempts: number;
  questions: SourceQuestion[];
};
type Props = {
  base: string;
  classes: string[];
  initialClass?: string;
  onClassChange: (code: string) => void;
};
const blank = (): Question => ({
  kind: "single_choice",
  prompt: "",
  points: 1,
  options: ["", ""],
  correct: [],
});
function payload(q: Question) {
  return {
    ...q,
    options: q.options.map((text, i) => ({
      text,
      correct: q.correct.includes(i),
    })),
  };
}

export function Practice({
  base,
  classes,
  initialClass = "",
  onClassChange,
}: Props) {
  // The library is global for the academic year. Class selection is only used when publishing.
  const path = `${base}practice/`;
  const client = useQueryClient();
  const query = useQuery({
    queryKey: [path],
    queryFn: () => api<{ sets: SetItem[]; bank: SourceQuestion[] }>(path),
    enabled: !!classes.length,
  });
  const [creating, setCreating] = useState(false);
  const [search, setSearch] = useState("");
  const [status, setStatus] = useState("");
  const sets = (query.data?.sets ?? []).filter(
    (item) =>
      item.mode === "practice" &&
      (!initialClass || item.classCode === initialClass),
  );
  const visible = sets.filter(
    (item) =>
      (!status || item.status === status) &&
      item.title
        .toLocaleLowerCase("vi")
        .includes(search.trim().toLocaleLowerCase("vi")),
  );
  const counters = [
    ["Tổng số đề ôn", sets.length],
    ["Đang mở ôn", sets.filter((item) => item.status === "published").length],
    ["Lượt người tham gia ôn", sets.reduce((n, item) => n + item.submitted, 0)],
    ["Tổng lượt ôn", sets.reduce((n, item) => n + item.attempts, 0)],
  ] as const;
  const [title, setTitle] = useState("");
  const [instructions, setInstructions] = useState("");

  const [deadlineKey, resetDeadline] = useState(0);
  const [mode, setMode] = useState<"practice" | "assessment">("practice");
  const [selectedClasses, setSelectedClasses] = useState<string[]>(
    initialClass ? [initialClass] : [],
  );
  const [questions, setQuestions] = useState<Question[]>([blank()]);
  const [imported, setImported] = useState<File[]>([]);
  const [importedPdf, setImportedPdf] = useState<File[]>([]);
  const [warnings, setWarnings] = useState<string[]>([]);
  const [error, setError] = useState("");
  const [feedback, setFeedback] = useState("");
  const [confirmed, confirmDraft] = useState("");
  const draftKey = JSON.stringify([
    title,
    instructions,
    mode,

    selectedClasses,
    questions,
  ]);
  const approved = confirmed === draftKey;
  function setApproved(value: boolean) {
    confirmDraft(value ? draftKey : "");
  }
  const mutation = useMutation({
    mutationFn: (body: FormData) =>
      api<{ sets: SetItem[]; bank: SourceQuestion[] }>(path, body),
    onSuccess: (data, body) => {
      client.setQueryData([path], data);
      void client.invalidateQueries({
        predicate: (q) =>
          ["assessments/", "practice/?"].some((prefix) =>
            String(q.queryKey[0]).startsWith(base + prefix),
          ),
      });
      if (body.get("action") === "close") {
        setFeedback("Đã đóng bộ đề.");
        return;
      }
      setCreating(false);
      setSearch("");
      setStatus("");
      if (initialClass && !selectedClasses.includes(initialClass))
        onClassChange("");
      setWarnings([]);
      setImported([]);
      setImportedPdf([]);
      resetDeadline((k) => k + 1);
      setTitle("");
      setInstructions("");

      setQuestions([blank()]);
      setApproved(false);
      setFeedback(
        mode === "practice"
          ? "Đã tạo bộ đề ôn tập."
          : "Đã tạo bài kiểm tra. Mở Đề thi để quản lý.",
      );
    },
    onError: (e) => setError((e as Error).message),
  });
  const preview = useMutation({
    mutationFn: async () => {
      const body = new FormData();
      body.set("file", (imported[0] ?? importedPdf[0])!);
      return api<{ questions: SourceQuestion[]; warnings: string[] }>(
        `${base}assessments/import/`,
        body,
      );
    },
    onSuccess: (data) => {
      setQuestions(data.questions.map(editable));
      if (data.questions.some((q) => q.kind === "short_text"))
        setMode("assessment");
      setApproved(false);
      setWarnings(data.warnings);
      setFeedback("Đã xem trước đề. Kiểm tra và chỉnh sửa trước khi công bố.");
    },
    onError: (e) => setError((e as Error).message),
  });
  function update(i: number, patch: Partial<Question>) {
    setApproved(false);
    setQuestions((all) =>
      all.map((q, n) => (n === i ? { ...q, ...patch } : q)),
    );
  }
  function create(e: React.FormEvent) {
    e.preventDefault();
    setError("");
    if (
      !approved ||
      !questions.length ||
      !selectedClasses.length ||
      preview.isPending ||
      mutation.isPending
    )
      return;
    if (mode === "practice" && questions.some((q) => q.kind === "short_text")) {
      setError(
        "Đề có câu trả lời ngắn. Chọn Bài kiểm tra một lượt hoặc đổi sang câu trắc nghiệm.",
      );
      return;
    }
    if (
      !title.trim() ||
      !questions.every(
        (q) =>
          q.prompt.trim() &&
          (q.kind === "short_text"
            ? mode === "assessment"
            : q.options.every((o) => o.trim()) && q.correct.length),
      )
    ) {
      setError("Điền tên, nội dung, lựa chọn và đáp án đúng cho từng câu.");
      return;
    }
    const body = new FormData();
    body.set("action", "create");
    body.set("title", title.trim());
    body.set("instructions", instructions.trim());
    body.set("questions", JSON.stringify(questions.map(payload)));
    body.set("classes", JSON.stringify(selectedClasses));
    body.set(
      "dueAt",
      String(
        new FormData(e.currentTarget as HTMLFormElement).get("dueAt") ?? "",
      ),
    );
    body.set("mode", mode);
    mutation.mutate(body);
  }
  function close(id: number, itemMode: SetItem["mode"]) {
    const body = new FormData();
    setError("");
    setFeedback("");
    body.set("action", "close");
    body.set("id", String(id));
    body.set("mode", itemMode);
    mutation.mutate(body);
  }
  return (
    <section className="grid gap-5">
      <div>
        <h1 className="text-2xl font-semibold">Ôn tập</h1>
        <p className="text-muted-foreground">
          Học sinh có thể làm lại nhiều lần và xem giải thích sau khi nộp.
        </p>
      </div>
      {!classes.length ? (
        <Notice tone="info" title="Chưa có lớp học">
          Thiết lập lớp học trước khi tạo bộ đề.
        </Notice>
      ) : (
        <>
          {query.error && (
            <Notice title="Không tải được bộ đề" tone="error">
              {query.error.message}
            </Notice>
          )}
          {error && (
            <Notice tone="error" title="Không thể tạo bộ đề">
              {error}
            </Notice>
          )}
          {feedback && (
            <Notice tone="success" title="Đã lưu">
              {feedback}
            </Notice>
          )}
          <Button
            className="justify-self-start"
            variant={creating ? "outline" : "default"}
            aria-expanded={creating}
            disabled={preview.isPending || mutation.isPending}
            onClick={() => {
              setCreating(!creating);
              setFeedback("");
              setError("");
            }}
          >
            {!creating && <Plus aria-hidden />}
            {creating ? "Ẩn trình soạn đề" : "Tạo đề ôn tập"}
          </Button>
          <div hidden={!creating} className="grid gap-5 [&[hidden]]:hidden">
            <Card>
              <CardHeader>
                <CardTitle>Nhập đề từ Word hoặc PDF</CardTitle>
              </CardHeader>
              <CardContent className="grid gap-3">
                <FileUploader
                  label="Chọn file đề DOCX"
                  extension=".docx"
                  files={imported}
                  onFilesChange={(files) => {
                    setImported(files);
                    setImportedPdf([]);
                  }}
                  maxMB={5}
                />
                <FileUploader
                  label="Chọn file đề PDF"
                  extension=".pdf"
                  files={importedPdf}
                  onFilesChange={(files) => {
                    setImportedPdf(files);
                    setImported([]);
                  }}
                  maxMB={5}
                />
                <Button
                  type="button"
                  variant="outline"
                  disabled={
                    (!imported.length && !importedPdf.length) ||
                    preview.isPending
                  }
                  onClick={() => {
                    setError("");
                    setApproved(false);
                    preview.mutate();
                  }}
                >
                  <BookOpen aria-hidden />
                  {preview.isPending ? "Đang đọc đề…" : "Xem trước đề nhập"}
                </Button>
                {warnings.map((warning, n) => (
                  <Notice key={n} tone="warning" title="Cần kiểm tra">
                    {warning}
                  </Notice>
                ))}
              </CardContent>
            </Card>
            {!!query.data?.bank.length && (
              <Card>
                <CardHeader>
                  <CardTitle>Ngân hàng câu hỏi</CardTitle>
                </CardHeader>
                <CardContent className="grid gap-2">
                  {query.data.bank.map((item, index) => (
                    <div
                      className="flex items-center justify-between gap-2 rounded border p-2"
                      key={`${item.prompt}-${index}`}
                    >
                      <p className="truncate text-sm">{item.prompt}</p>
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        onClick={() => {
                          setApproved(false);
                          if (item.kind === "short_text") setMode("assessment");
                          setQuestions((old) =>
                            old.length === 1 &&
                            !old[0].prompt &&
                            !old[0].options.some(Boolean) &&
                            !old[0].explanation
                              ? [editable(item)]
                              : [...old, editable(item)],
                          );
                        }}
                      >
                        Dùng câu hỏi
                      </Button>
                    </div>
                  ))}
                </CardContent>
              </Card>
            )}
            <Card>
              <CardHeader>
                <CardTitle>
                  {mode === "practice" ? "Tạo đề ôn tập" : "Tạo bài kiểm tra"}
                </CardTitle>
              </CardHeader>
              <CardContent>
                <form className="grid gap-4" onSubmit={create}>
                  <div className="grid gap-2">
                    <Label htmlFor="practice-title">Tên bộ đề</Label>
                    <Input
                      id="practice-title"
                      value={title}
                      required
                      onChange={(e) => setTitle(e.target.value)}
                      placeholder="Ôn tập Unit 3"
                    />
                  </div>
                  <div className="grid gap-2">
                    <Label htmlFor="practice-instructions">Hướng dẫn</Label>
                    <Textarea
                      id="practice-instructions"
                      value={instructions}
                      onChange={(e) => setInstructions(e.target.value)}
                    />
                  </div>
                  <div className="grid gap-2">
                    <Label>Loại bộ đề</Label>
                    <Select
                      value={mode}
                      onValueChange={(value) => {
                        if (value) setMode(value as "practice" | "assessment");
                      }}
                    >
                      <SelectTrigger aria-label="Loại bộ đề">
                        <SelectValue>
                          {mode === "practice"
                            ? "Ôn tập nhiều lượt"
                            : "Bài kiểm tra một lượt"}
                        </SelectValue>
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="practice">
                          Ôn tập nhiều lượt
                        </SelectItem>
                        <SelectItem value="assessment">
                          Bài kiểm tra một lượt
                        </SelectItem>
                      </SelectContent>
                    </Select>
                  </div>
                  <div className="grid gap-2">
                    <DateTimeField
                      key={deadlineKey}
                      name="dueAt"
                      label="Hạn làm bài (tùy chọn, giờ Việt Nam)"
                      onEdit={() => setApproved(false)}
                    />
                  </div>
                  <div
                    className="grid gap-2"
                    role="group"
                    aria-label="Lớp được giao"
                  >
                    <p className="text-sm font-medium">Lớp được giao</p>
                    {classes.map((code) => (
                      <Label key={code} className="flex items-center gap-2">
                        <Checkbox
                          checked={selectedClasses.includes(code)}
                          onCheckedChange={(checked) =>
                            setSelectedClasses((old) =>
                              checked
                                ? [...new Set([...old, code])]
                                : old.filter((x) => x !== code),
                            )
                          }
                        />
                        Lớp {code}
                      </Label>
                    ))}
                  </div>
                  {questions.map((q, i) => (
                    <div className="grid gap-2 rounded-lg border p-3" key={i}>
                      <div className="flex flex-wrap gap-2 justify-between">
                        <strong>Câu {i + 1}</strong>
                        <Label>
                          Điểm
                          <Input
                            aria-label={`Điểm câu ${i + 1}`}
                            type="number"
                            className="w-20"
                            min={1}
                            max={100}
                            required
                            value={q.points || ""}
                            onChange={(e) =>
                              update(i, { points: Number(e.target.value) })
                            }
                          />
                        </Label>
                        <Button
                          type="button"
                          variant="ghost"
                          size="sm"
                          aria-label={`Xóa câu ${i + 1}`}
                          onClick={() =>
                            setQuestions((old) => old.filter((_, n) => n !== i))
                          }
                        >
                          <X aria-hidden /> Xóa câu
                        </Button>
                      </div>
                      <Textarea
                        aria-label={`Nội dung câu ${i + 1}`}
                        value={q.prompt}
                        onChange={(e) => update(i, { prompt: e.target.value })}
                      />
                      <Select
                        value={q.kind}
                        onValueChange={(value) =>
                          update(i, {
                            kind: value as Question["kind"],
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
                              }[q.kind]
                            }
                          </SelectValue>
                        </SelectTrigger>
                        <SelectContent>
                          <SelectItem value="single_choice">
                            Một đáp án
                          </SelectItem>
                          <SelectItem value="multiple_choice">
                            Nhiều đáp án
                          </SelectItem>
                          {mode === "assessment" && (
                            <SelectItem value="short_text">
                              Trả lời ngắn
                            </SelectItem>
                          )}
                        </SelectContent>
                      </Select>
                      {q.kind === "short_text" ? (
                        <p className="text-sm text-muted-foreground">
                          Câu trả lời ngắn sẽ được giáo viên chấm sau khi học
                          sinh nộp.
                        </p>
                      ) : (
                        <>
                          {q.options.map((o, n) => (
                            <div className="flex gap-2" key={n}>
                              <Input
                                aria-label={`Đáp án ${n + 1} câu ${i + 1}`}
                                value={o}
                                placeholder={`Lựa chọn ${n + 1}`}
                                onChange={(e) =>
                                  update(i, {
                                    options: q.options.map((x, j) =>
                                      j === n ? e.target.value : x,
                                    ),
                                  })
                                }
                              />
                              <Label className="flex items-center gap-1">
                                <Checkbox
                                  checked={q.correct.includes(n)}
                                  onCheckedChange={(checked) =>
                                    update(i, {
                                      correct:
                                        q.kind === "multiple_choice"
                                          ? checked
                                            ? [...q.correct, n]
                                            : q.correct.filter((x) => x !== n)
                                          : checked
                                            ? [n]
                                            : [],
                                    })
                                  }
                                />
                                Đúng
                              </Label>
                              <Button
                                type="button"
                                variant="ghost"
                                size="icon"
                                aria-label={`Xóa đáp án ${n + 1} câu ${i + 1}`}
                                disabled={q.options.length <= 2}
                                onClick={() =>
                                  update(i, {
                                    options: q.options.filter(
                                      (_, x) => x !== n,
                                    ),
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
                          <Button
                            type="button"
                            variant="outline"
                            size="sm"
                            onClick={() =>
                              update(i, { options: [...q.options, ""] })
                            }
                          >
                            <Plus aria-hidden />
                            Thêm lựa chọn
                          </Button>
                        </>
                      )}
                      <div className="grid gap-2">
                        <Label htmlFor={`explanation-${i}`}>
                          Giải thích (tùy chọn)
                        </Label>
                        <Textarea
                          id={`explanation-${i}`}
                          value={q.explanation ?? ""}
                          onChange={(e) =>
                            update(i, { explanation: e.target.value })
                          }
                        />
                      </div>
                    </div>
                  ))}
                  <div className="flex flex-wrap gap-2">
                    <Button
                      type="button"
                      variant="outline"
                      onClick={() => setQuestions((old) => [...old, blank()])}
                    >
                      <Plus aria-hidden />
                      Thêm câu
                    </Button>
                    <Button
                      type="submit"
                      disabled={
                        preview.isPending ||
                        mutation.isPending ||
                        !questions.length ||
                        !selectedClasses.length ||
                        !approved
                      }
                    >
                      <Send aria-hidden />
                      Công bố bộ đề
                    </Button>
                  </div>
                  <div className="flex items-center gap-2">
                    <Checkbox
                      id="practice-confirm"
                      checked={approved}
                      onCheckedChange={setApproved}
                    />
                    <Label htmlFor="practice-confirm">
                      Tôi đã kiểm tra câu hỏi, đáp án và lớp được giao.
                    </Label>
                  </div>
                </form>
              </CardContent>
            </Card>
          </div>
          <div hidden={creating} className="grid gap-4 [&[hidden]]:hidden">
            <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
              {counters.map(([label, value]) => (
                <Card key={label}>
                  <CardContent>
                    <p className="text-sm text-muted-foreground">{label}</p>
                    <p className="text-2xl font-semibold">{value}</p>
                  </CardContent>
                </Card>
              ))}
            </div>
            <p className="text-sm text-muted-foreground">
              Mỗi học sinh được tính một lần cho mỗi đề đã làm. Tổng lượt ôn
              tính cả các lần làm lại.
            </p>
            <div className="grid gap-3 sm:grid-cols-3">
              <Input
                aria-label="Tìm đề ôn"
                placeholder="Tìm theo tên đề…"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
              />
              <Select
                value={initialClass || "*"}
                onValueChange={(v) => {
                  if (v) {
                    const code = v === "*" ? "" : v;
                    onClassChange(code);
                    setSelectedClasses(code ? [code] : []);
                    setApproved(false);
                  }
                }}
              >
                <SelectTrigger className="w-full" aria-label="Lọc lớp ôn tập">
                  <SelectValue>
                    {initialClass ? "Lớp " + initialClass : "Tất cả lớp"}
                  </SelectValue>
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="*">Tất cả lớp</SelectItem>
                  {classes.map((code) => (
                    <SelectItem key={code} value={code}>
                      Lớp {code}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              <Select
                value={status || "*"}
                onValueChange={(v) => setStatus(v === "*" ? "" : (v ?? ""))}
              >
                <SelectTrigger
                  className="w-full"
                  aria-label="Lọc trạng thái ôn tập"
                >
                  <SelectValue>
                    {status === "published"
                      ? "Đang mở"
                      : status === "closed"
                        ? "Đã đóng"
                        : status === "expired"
                          ? "Hết hạn"
                          : "Tất cả trạng thái"}
                  </SelectValue>
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="*">Tất cả trạng thái</SelectItem>
                  <SelectItem value="published">Đang mở</SelectItem>
                  <SelectItem value="closed">Đã đóng</SelectItem>
                  <SelectItem value="expired">Hết hạn</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <Card>
              <CardHeader>
                <CardTitle>
                  Danh sách đề ôn{" "}
                  <Button
                    className="ml-2"
                    variant="ghost"
                    size="icon"
                    aria-label="Cập nhật danh sách"
                    onClick={() => void query.refetch()}
                  >
                    <RefreshCw aria-hidden />
                  </Button>
                </CardTitle>
              </CardHeader>
              <CardContent className="grid gap-3">
                {visible.map((item) => (
                  <article
                    className="rounded-lg border p-3"
                    key={`${item.mode}-${item.id}`}
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="min-w-0 wrap-anywhere">
                        <h3 className="font-medium">{item.title}</h3>
                        <p className="text-sm text-muted-foreground">
                          Lớp {item.classCode} ·{" "}
                          {item.mode === "practice" ? "Ôn tập" : "Kiểm tra"} ·{" "}
                          {item.questions.length} câu · {item.submitted}/
                          {item.total} học sinh hoàn thành · {item.attempts}{" "}
                          lượt làm ·{" "}
                          {item.status === "closed"
                            ? "Đã đóng"
                            : item.status === "expired"
                              ? "Hết hạn"
                              : "Đang mở"}
                          {item.dueAt
                            ? ` · Hạn: ${new Date(item.dueAt).toLocaleString("vi-VN", { timeZone: "Asia/Ho_Chi_Minh" })}`
                            : ""}
                        </p>
                      </div>
                      {item.status === "published" && (
                        <Button
                          size="sm"
                          variant="outline"
                          disabled={mutation.isPending}
                          onClick={() => close(item.id, item.mode)}
                        >
                          Đóng bộ đề
                        </Button>
                      )}
                    </div>
                  </article>
                ))}
                {query.isSuccess && !visible.length && (
                  <p className="text-sm text-muted-foreground">
                    {sets.length
                      ? "Không tìm thấy đề phù hợp."
                      : "Chưa có đề ôn tập."}
                  </p>
                )}
              </CardContent>
            </Card>
          </div>
        </>
      )}
    </section>
  );
}
export default Practice;
