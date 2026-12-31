import {
  PageHeader,
  PageBreadcrumb,
  pageTitle,
} from "./components/layout/PageChrome";
import { LibraryHeader, LibraryFilters, LibraryEntry } from "./LibraryLayout";
import { focusClassSettings } from "./routes";
import { LibraryStats } from "./LibraryStats";
import { PracticeStats } from "./PracticeStats";
import { PracticeActions } from "./PracticeActions";
import {
  QuestionEditor,
  type Question,
  blank,
  editableOptions,
  questionError,
  startedQuestion,
  focusQuestion,
  type EditRow,
} from "./QuestionEditor";
import { visit } from "./routes";
import { Badge } from "./components/ui/badge";
import {
  Dialog,
  DialogContent,
  DialogTitle,
  DialogHeader,
  DialogDescription,
} from "./components/ui/dialog";
import { toast } from "./components/ui/toast";
import { DateTimeField } from "./components/shared/DateTimeField";
import { useState, useEffect, useRef } from "react";
import {
  BookOpen,
  Upload,
  RefreshCw,
  Send,
  Layers,
  CircleCheck,
  Users,
  RotateCcw,
} from "lucide-react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api } from "./lib/api";
import { Button } from "./components/ui/button";
import { Input } from "./components/ui/input";
import { Textarea } from "./components/ui/textarea";
import { Label } from "./components/ui/label";
import { Checkbox } from "./components/ui/checkbox";
import { Card, CardContent, CardHeader, CardTitle } from "./components/ui/card";
import { Notice } from "./Notice";
import {
  Empty,
  EmptyHeader,
  EmptyTitle,
  EmptyDescription,
} from "./components/ui/empty";
import { FileUploader } from "./components/shared/FileUploader";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "./components/ui/select";

type SourceQuestion = Omit<Question, "type" | "correct" | "options"> & {
  kind: Question["type"];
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
    type: kind,
    points,
    explanation,
    options: editableOptions({ kind, options }),
    correct: options.flatMap((o, i) => (o.correct ? [i] : [])),
  };
}
export type SetItem = {
  sortTime: number;
  id: number;
  title: string;
  instructions: string;
  status: "draft" | "published" | "closed" | "expired";
  mode: "practice" | "assessment";
  classCode: string;
  dueAt: string | null;
  submitted: number;
  total: number;
  attempts: number;
  questions: SourceQuestion[];
};
type Props = {
  initialCreate?: boolean;
  initialItem?: string;
  base: string;
  classes: string[];
  initialClass?: string;
  onClassChange: (code: string) => void;
};
function payload(q: Question) {
  return {
    kind: q.type,
    prompt: q.prompt,
    points: q.points,
    explanation: q.explanation,
    options: q.options.map((text, i) => ({
      text,
      correct: q.correct.includes(i),
    })),
  };
}

export function Practice({
  initialCreate = false,
  initialItem = "",
  base,
  classes,
  initialClass = "",
  onClassChange,
}: Props) {
  // Drafts belong to the teacher. Published sets belong to a class and year.
  const path = `${base}practice/`;
  const client = useQueryClient();
  const query = useQuery({
    queryKey: [path],
    queryFn: () => api<{ sets: SetItem[]; bank: SourceQuestion[] }>(path),
  });
  const [screen, setScreen] = useState(
    () =>
      location.pathname.split("/").slice(2).join("/") ||
      (initialCreate ? "import" : initialItem),
  );
  function go(next: string, replace = false) {
    const url = new URL(location.href);
    url.pathname = "/practice" + (next ? "/" + next : "");
    url.searchParams.delete("open");
    url.searchParams.set("year", base.split("/")[1]);
    visit(url, replace);
    setScreen(next);
    window.scrollTo(0, 0);
  }
  const [creating, setCreating] = useState(
    screen === "new" || screen === "import",
  );
  const [search, setSearch] = useState("");
  const [focus, setFocus] = useState("");
  const [status, setStatus] = useState(0);
  const [sort, setSort] = useState(0);
  const sets = (query.data?.sets ?? []).filter(
    (item) =>
      item.mode === "practice" &&
      (!initialClass || item.classCode === initialClass),
  );
  const visible = sets.filter(
    (item) =>
      (!focus ||
        (String(item.id) === focus && item.classCode === initialClass)) &&
      (!status ||
        item.status ===
          ["", "published", "draft", "closed", "expired"][status]) &&
      item.title
        .toLocaleLowerCase("vi")
        .includes(search.trim().toLocaleLowerCase("vi")),
  );
  const visibleSorted = [...visible].sort((a, b) =>
    sort === 1
      ? a.sortTime - b.sortTime
      : sort === 2
        ? a.title.localeCompare(b.title, "vi")
        : sort === 3
          ? b.questions.length - a.questions.length
          : sort === 4
            ? b.title.localeCompare(a.title, "vi")
            : b.sortTime - a.sortTime,
  );
  const current = sets.find(
    (item) =>
      item.status !== "draft" && String(item.id) === screen.split("/")[0],
  );
  const stats = screen.endsWith("/stats");
  const [help, setHelp] = useState(false);
  const [title, setTitle] = useState("");
  const [instructions, setInstructions] = useState("");

  const [deadlineKey, resetDeadline] = useState(0);
  const [mode, setMode] = useState<"practice" | "assessment">("practice");
  const [selectedClasses, setSelectedClasses] = useState<string[]>(
    initialClass ? [initialClass] : [],
  );
  const [questions, setQuestions] = useState<Question[]>([blank()]);
  const [adding, setAdding] = useState(true);
  const [editRow, setEditRow] = useState<EditRow>();
  const [tried, setTried] = useState(false);
  const included = questions.filter(
    (q, i) => !adding || i < questions.length - 1 || startedQuestion(q),
  );
  function resetEditor(rows: Question[]) {
    setQuestions(rows.length ? rows : [blank()]);
    setAdding(!rows.length);
    setEditRow(undefined);
    setTried(false);
    setApproved(false);
  }
  function validateQuestions() {
    const index = included.findIndex((q) => questionError(q));
    if (index < 0) return true;
    setTried(true);
    if (!adding || index < questions.length - 1)
      setEditRow({ index, original: questions[index] });
    focusQuestion(index);
    return false;
  }
  const [imported, setImported] = useState<File[]>([]);
  const [uploading, setUploading] = useState(screen === "import");
  const setup = screen === "new";
  const [discard, setDiscard] = useState(false);
  const [warnings, setWarnings] = useState<string[]>([]);
  const [error, setError] = useState("");
  const [feedback, setFeedback] = useState("");
  const [draftId, setDraftId] = useState<number>();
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
      api<{ sets: SetItem[]; bank: SourceQuestion[]; draftId?: number }>(
        path,
        body,
      ),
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
      const draft = body.get("action") === "draft";
      if (setup && draft && data.draftId) {
        setDraftId(data.draftId);
        go("draft/" + data.draftId, true);
        toast.add({
          type: "success",
          title: "Đã tạo bản nháp. Hãy thêm câu hỏi.",
        });
        return;
      }
      const message = draft
        ? mode === "practice"
          ? "Đã lưu bản nháp. Bạn có thể chỉnh sửa và giao cho lớp sau."
          : "Đã lưu bản nháp trong Đề thi."
        : mode === "practice"
          ? "Đã tạo bộ đề ôn tập."
          : "Đã tạo bài kiểm tra. Mở Đề thi để quản lý.";
      setDraftId(undefined);
      setCreating(false);
      go("", true);
      setFocus("");
      setSearch("");
      setStatus(0);
      if (initialClass && (draft || !selectedClasses.includes(initialClass))) {
        toast.add({ type: "success", title: message });
        onClassChange("");
      }
      setMode("practice");
      setSelectedClasses(initialClass ? [initialClass] : []);
      setFeedback(message);
      window.scrollTo(0, 0);
      setWarnings([]);
      setImported([]);
      setUploading(false);
      resetDeadline((k) => k + 1);
      setTitle("");
      setInstructions("");

      resetEditor([]);
      setApproved(false);
    },
    onError: (e) => setError((e as Error).message),
  });
  const preview = useMutation({
    mutationFn: async () => {
      const body = new FormData();
      body.set("file", imported[0]!);
      return api<{ questions: SourceQuestion[]; warnings: string[] }>(
        `${base}assessments/import/`,
        body,
      );
    },
    onSuccess: (data) => {
      setUploading(false);
      if (!title.trim()) setTitle(imported[0].name.replace(/\.[^.]+$/, ""));
      resetEditor(data.questions.map(editable));
      if (data.questions.some((q) => q.kind === "short_text"))
        changeMode("assessment");
      else changeMode("practice");
      setApproved(false);
      setWarnings(data.warnings);
      setFeedback("Đã xem trước đề. Kiểm tra và chỉnh sửa trước khi công bố.");
    },
    onError: (e) => setError((e as Error).message),
  });
  function changeMode(next: "practice" | "assessment") {
    setMode(next);
    setApproved(false);
    if (next === "assessment" && selectedClasses.length > 1)
      setSelectedClasses([]);
  }
  function openDraft(item: SetItem, duplicate = false, replace = false) {
    setDraftId(duplicate ? undefined : item.id);
    setTitle(duplicate ? item.title.slice(0, 185) + " (bản sao)" : item.title);
    setInstructions(item.instructions);
    setMode(item.mode);
    resetEditor(item.questions.map(editable));
    setSelectedClasses([]);
    setApproved(false);
    resetDeadline((k) => k + 1);
    setWarnings([]);
    setImported([]);
    setUploading(false);
    setFeedback("");
    setError("");
    setCreating(true);
    go(
      (item.status !== "draft" ? "copy/" : duplicate ? "clone/" : "draft/") +
        item.id,
      replace,
    );
  }
  function startNewComposer(importMode = false) {
    setDraftId(undefined);
    setTitle("");
    setInstructions("");
    setMode("practice");
    setSelectedClasses(initialClass ? [initialClass] : []);
    resetEditor([]);
    setImported([]);
    setUploading(importMode);
    setWarnings([]);
    setError("");
    setFeedback("");
    setApproved(false);
    resetDeadline((k) => k + 1);
    setCreating(true);
    go(importMode ? "import" : "new");
  }
  function content(action: "draft" | "create") {
    const body = new FormData();
    body.set("action", action);
    if (draftId !== undefined) body.set("draftId", String(draftId));
    body.set("title", title.trim());
    body.set("instructions", instructions.trim());
    body.set("questions", JSON.stringify(included.map(payload)));
    body.set("mode", mode);
    return body;
  }
  function saveDraft() {
    if (mutation.isPending || preview.isPending) return;
    setFeedback("");
    if (!title.trim()) {
      setError("Nhập tên bộ đề để lưu bản nháp.");
      document.getElementById("practice-title")?.focus();
      return;
    }
    setError("");
    if (validateQuestions()) mutation.mutate(content("draft"));
  }
  function create(e: React.FormEvent) {
    e.preventDefault();
    setError("");
    if (
      !approved ||
      !included.length ||
      !selectedClasses.length ||
      preview.isPending ||
      mutation.isPending
    )
      return;
    if (!validateQuestions()) return;
    if (!included.length) {
      setError("Thêm ít nhất một câu hỏi trước khi công bố.");
      return;
    }
    if (mode === "practice" && included.some((q) => q.type === "short_text")) {
      setError("Đổi câu tự luận sang trắc nghiệm trước khi mở ôn tập.");
      return;
    }
    const body = content("create");
    body.set("classes", JSON.stringify(selectedClasses));
    body.set(
      "dueAt",
      String(
        new FormData(e.currentTarget as HTMLFormElement).get("dueAt") ?? "",
      ),
    );
    mutation.mutate(body);
  }
  function copy(item: SetItem) {
    openDraft(item, true);
  }
  function leaveEditor() {
    setCreating(false);
    setDiscard(false);
    setError("");
    setFeedback("");
    go("");
  }
  const source = query.data?.sets.find(
    (x) => x.status === "draft" && x.id === draftId,
  );
  const dirty =
    creating &&
    (title !== (source?.title ?? "") ||
      instructions !== (source?.instructions ?? "") ||
      mode !== "practice" ||
      JSON.stringify(questions) !==
        JSON.stringify(
          source?.questions.length ? source.questions.map(editable) : [blank()],
        ));
  useEffect(() => {
    if (!dirty) return;
    function warn(e: BeforeUnloadEvent) {
      e.preventDefault();
      e.returnValue = true;
    }
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [dirty]);
  const restored = useRef(false);
  useEffect(() => {
    if (!query.data || restored.current) return;
    restored.current = true;
    const [kind, key] = screen.split("/");
    if (["draft", "clone", "copy"].includes(kind)) {
      const item = query.data.sets.find(
        (x) =>
          x.mode === "practice" &&
          (kind !== "copy" || !initialClass || x.classCode === initialClass) &&
          x.id === Number(key) &&
          (x.status === "draft") === (kind !== "copy"),
      );
      if (item) {
        openDraft(item, kind !== "draft", true);
      } else {
        setError("Không tìm thấy bộ đề.");
        go("", true);
      }
    } else if (initialCreate || initialItem) go(screen, true);
  }, [query.data]);
  const back = (
    <Button variant="link" className="w-fit px-0" onClick={() => go("")}>
      Danh sách đề ôn
    </Button>
  );
  if (current && !creating) {
    const item = current;
    return (
      <section className="grid min-w-0 gap-5 wrap-anywhere">
        <PageBreadcrumb
          items={[
            "Trang chủ",
            { label: "Danh sách đề ôn", onClick: () => go("") },
            ...(stats
              ? [
                  { label: item.title, onClick: () => go(String(item.id)) },
                  "Thống kê",
                ]
              : [item.title]),
          ]}
        />
        {stats ? (
          <PracticeStats
            base={base}
            id={item.id}
            back={() => go(String(item.id))}
          />
        ) : (
          <>
            <Card>
              <CardHeader>
                <Badge>
                  Lớp {item.classCode} ·{" "}
                  {
                    {
                      published: "Đang mở ôn",
                      expired: "Hết hạn",
                      closed: "Đã đóng",
                      draft: "Bản nháp",
                    }[item.status]
                  }
                </Badge>
                <h1 className={pageTitle}>{item.title}</h1>
                <p>
                  {item.questions.length} câu hỏi · {item.submitted}/
                  {item.total} học sinh hoàn thành · {item.attempts} lượt ôn
                </p>
                <p className="whitespace-pre-wrap">{item.instructions}</p>
              </CardHeader>
              <CardContent
                tabIndex={-1}
                ref={focusClassSettings}
                className="flex flex-wrap gap-2"
              >
                <Button onClick={() => go(item.id + "/stats")}>
                  Thống kê ({item.attempts})
                </Button>
                <PracticeActions
                  item={item}
                  base={base}
                  copy={() => copy(item)}
                  removed={() => go("", true)}
                />
              </CardContent>
            </Card>
            <p className="text-sm text-muted-foreground">
              Chọn Soạn bản sao để chỉnh sửa câu hỏi hoặc giao thêm lớp.{" "}
              {item.attempts > 0 &&
                "Đề có lượt làm được giữ lại để bảo toàn kết quả."}
            </p>
            <h2 className="font-semibold">
              Danh sách câu hỏi ({item.questions.length} câu)
            </h2>
            {item.questions.map((q, i) => (
              <Card key={i}>
                <CardHeader>
                  <CardTitle>
                    Câu {i + 1} · {q.points} điểm
                  </CardTitle>
                  <p className="whitespace-pre-wrap">{q.prompt}</p>
                </CardHeader>
                <CardContent className="grid gap-2 sm:grid-cols-2">
                  {q.options.map((o, n) => (
                    <p
                      className={
                        o.correct
                          ? "rounded-lg p-2 bg-success-surface text-success"
                          : "rounded-lg border p-2"
                      }
                      key={n}
                    >
                      {String.fromCharCode(65 + n)}. {o.text}
                      {o.correct && " ✓"}
                    </p>
                  ))}
                  {q.explanation && (
                    <p className="sm:col-span-2">Giải thích: {q.explanation}</p>
                  )}
                </CardContent>
              </Card>
            ))}
          </>
        )}
      </section>
    );
  }
  if (!creating && /^\d+/.test(screen) && query.isSuccess)
    return (
      <>
        {back}
        <p role="alert">Không tìm thấy bộ đề trong năm học này.</p>
      </>
    );
  return (
    <section className="grid min-w-0 gap-5 wrap-anywhere">
      {!creating ? (
        <LibraryHeader
          practice
          title="Đề ôn tập"
          base={base}
          onImport={() => startNewComposer(true)}
          onCreate={() => startNewComposer()}
        />
      ) : (
        <PageHeader
          breadcrumb={[
            {
              label: "Danh sách đề ôn",
              disabled: mutation.isPending || preview.isPending,
              onClick: () => (dirty ? setDiscard(true) : leaveEditor()),
            },
            uploading ? "Nhập đề" : setup ? "Thông tin đề" : "Soạn câu hỏi",
          ]}
          title={
            uploading
              ? "Nhập đề ôn tập từ Word hoặc PDF"
              : setup
                ? "Khởi tạo đề ôn tập mới"
                : title || "Soạn câu hỏi"
          }
          actions={
            <>
              <Button variant="outline" onClick={() => setHelp(true)}>
                Hướng dẫn
              </Button>
              {creating && setup && (
                <Button
                  variant="outline"
                  onClick={() => {
                    setUploading(true);
                    go("import");
                  }}
                >
                  <Upload aria-hidden /> Nhập đề Word/PDF
                </Button>
              )}
              {creating && !setup && !uploading && (
                <Button
                  variant="outline"
                  disabled={mutation.isPending}
                  onClick={() => {
                    setUploading(true);
                    setFeedback("");
                    setError("");
                  }}
                >
                  {imported.length ? "Đổi tệp" : "Nhập đề Word/PDF"}
                </Button>
              )}
            </>
          }
        />
      )}
      <Dialog open={discard} onOpenChange={setDiscard}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Bỏ thay đổi chưa lưu?</DialogTitle>
            <DialogDescription>
              Những thay đổi từ lần lưu gần nhất sẽ mất.
            </DialogDescription>
          </DialogHeader>
          <Button variant="outline" onClick={() => setDiscard(false)}>
            Tiếp tục soạn
          </Button>
          <Button variant="destructive" onClick={leaveEditor}>
            Bỏ thay đổi
          </Button>
        </DialogContent>
      </Dialog>
      <Dialog open={help} onOpenChange={setHelp}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Hướng dẫn ôn tập</DialogTitle>
            <DialogDescription>
              Soạn đề hoặc chọn file Word, PDF và xem trước. Kiểm tra đáp án,
              thêm lời giải rồi lưu bản nháp. Chọn lớp và công bố khi sẵn sàng.
              Học sinh dùng liên kết riêng để làm lại nhiều lần.
            </DialogDescription>
          </DialogHeader>
        </DialogContent>
      </Dialog>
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
        <Notice
          tone="success"
          title={feedback.startsWith("Đã xem trước") ? "Xem trước" : "Đã lưu"}
        >
          {feedback}
        </Notice>
      )}
      {creating && (
        <div className="grid min-w-0 gap-5">
          {uploading ? (
            <Card>
              <CardHeader>
                <CardTitle>1. Tải tệp lên · 2. Kiểm tra câu hỏi</CardTitle>
              </CardHeader>
              <CardContent className="grid gap-3">
                <FileUploader
                  label="Chọn file đề Word hoặc PDF"
                  extension=".docx,.pdf"
                  files={imported}
                  onFilesChange={setImported}
                  busy={preview.isPending}
                  maxMB={5}
                />
                <p className="text-sm text-muted-foreground">
                  Dùng tệp có văn bản, đánh số câu hỏi và ghi các lựa chọn A, B,
                  C, D kèm đáp án.
                </p>
                {questions.some((q) => q.prompt || q.options.some(Boolean)) && (
                  <Notice
                    tone="warning"
                    title="Xem trước sẽ thay thế câu hỏi đang soạn"
                  >
                    Lưu bản nháp trước nếu cần giữ nội dung hiện tại.
                  </Notice>
                )}
                {screen !== "import" && (
                  <Button
                    variant="outline"
                    disabled={preview.isPending}
                    onClick={() => setUploading(false)}
                  >
                    Quay lại soạn đề
                  </Button>
                )}
                <Button
                  type="button"
                  variant="outline"
                  disabled={!imported.length || preview.isPending}
                  onClick={() => {
                    setError("");
                    setApproved(false);
                    preview.mutate();
                  }}
                >
                  <BookOpen aria-hidden />
                  {preview.isPending ? "Đang đọc đề…" : "Xem trước đề nhập"}
                </Button>
              </CardContent>
            </Card>
          ) : (
            <>
              {warnings.map((warning, n) => (
                <Notice key={n} tone="warning" title="Cần kiểm tra">
                  {warning}
                </Notice>
              ))}
              {!setup && !!query.data?.bank.length && (
                <details>
                  <summary className="cursor-pointer">
                    Ngân hàng câu hỏi ({query.data.bank.length})
                  </summary>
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
                              if (item.kind === "short_text")
                                changeMode("assessment");
                              const next = editable(item);
                              setQuestions((old) =>
                                adding
                                  ? [
                                      ...old.slice(0, -1),
                                      next,
                                      old[old.length - 1],
                                    ]
                                  : [...old, next],
                              );
                            }}
                          >
                            Dùng câu hỏi
                          </Button>
                        </div>
                      ))}
                    </CardContent>
                  </Card>
                </details>
              )}
              <div className="grid min-w-0 gap-4">
                {setup && (
                  <h2 className="text-xl font-semibold">Thông tin bộ đề</h2>
                )}
                <form
                  className="grid min-w-0 gap-4"
                  onSubmit={
                    setup
                      ? (e) => {
                          e.preventDefault();
                          saveDraft();
                        }
                      : create
                  }
                >
                  {setup && (
                    <div className="flex flex-wrap gap-2">
                      {[
                        "Giữa học kỳ 1",
                        "Cuối học kỳ 1",
                        "Giữa học kỳ 2",
                        "Cuối học kỳ 2",
                        "Chuyên đề",
                      ].map((name) => (
                        <Button
                          type="button"
                          key={name}
                          variant="outline"
                          size="sm"
                          onClick={() => setTitle("Ôn tập " + name)}
                        >
                          + {name}
                        </Button>
                      ))}
                    </div>
                  )}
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
                  {setup ? (
                    <Button
                      type="submit"
                      disabled={!title.trim() || mutation.isPending}
                    >
                      Tạo đề và chuyển sang soạn câu hỏi
                    </Button>
                  ) : (
                    <>
                      <div className="grid gap-2">
                        <Label>Loại bộ đề</Label>
                        <Select
                          value={mode}
                          onValueChange={(value) => {
                            if (value === "assessment" || value === "practice")
                              changeMode(value);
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
                      <QuestionEditor
                        {...{
                          title,
                          questions,
                          setQuestions,
                          adding,
                          setAdding,
                          editRow,
                          setEditRow,
                          tried,
                          setTried,
                        }}
                        practice={mode === "practice"}
                        onDirty={() => setApproved(false)}
                      />
                      <div className="flex flex-wrap gap-2">
                        <Button
                          type="button"
                          disabled={preview.isPending || mutation.isPending}
                          onClick={saveDraft}
                        >
                          Lưu bản nháp
                        </Button>
                      </div>
                      <p className="text-sm text-muted-foreground">
                        Bản nháp chỉ lưu nội dung đề. Lớp và hạn làm bài được áp
                        dụng khi công bố.
                      </p>
                      {classes.length > 0 && (
                        <>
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
                            <p className="text-sm font-medium">
                              {mode === "practice"
                                ? "Lớp được giao (có thể chọn nhiều lớp)"
                                : "Lớp nhận bài (chọn một lớp)"}
                            </p>
                            {mode === "assessment" ? (
                              <Select
                                value={selectedClasses[0] ?? null}
                                onValueChange={(value) =>
                                  setSelectedClasses(value ? [value] : [])
                                }
                              >
                                <SelectTrigger aria-label="Lớp nhận bài">
                                  <SelectValue placeholder="Chọn một lớp" />
                                </SelectTrigger>
                                <SelectContent>
                                  {classes.map((code) => (
                                    <SelectItem key={code} value={code}>
                                      Lớp {code}
                                    </SelectItem>
                                  ))}
                                </SelectContent>
                              </Select>
                            ) : (
                              classes.map((code) => (
                                <Label
                                  key={code}
                                  className="flex items-center gap-2"
                                >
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
                              ))
                            )}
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
                          <Button
                            type="submit"
                            disabled={
                              preview.isPending ||
                              mutation.isPending ||
                              !included.length ||
                              !selectedClasses.length ||
                              !approved
                            }
                          >
                            <Send aria-hidden />
                            Công bố bộ đề
                          </Button>
                        </>
                      )}
                    </>
                  )}
                </form>
              </div>
            </>
          )}
        </div>
      )}
      {focus && !creating && (
        <Button variant="outline" onClick={() => setFocus("")}>
          Xem các đề ôn tập khác
        </Button>
      )}
      <div hidden={creating} className="grid min-w-0 gap-5 [&[hidden]]:hidden">
        {query.isPending ? (
          <p role="status">Đang tải đề ôn…</p>
        ) : (
          query.isSuccess && (
            <LibraryStats
              metrics={[
                ["Tổng số đề ôn", sets.length, Layers, "Bao gồm cả bản nháp"],
                [
                  "Đang mở ôn",
                  sets.filter((x) => x.status === "published").length,
                  CircleCheck,
                  "Học sinh được giao có thể làm bài",
                ],
                [
                  "Lượt người tham gia ôn",
                  sets.reduce((n, x) => n + x.submitted, 0),
                  Users,
                  "Mỗi học sinh tính một lần cho mỗi đề",
                ],
                [
                  "Tổng lượt ôn",
                  sets.reduce((n, x) => n + x.attempts, 0),
                  RotateCcw,
                  "Bao gồm các lần làm lại",
                ],
              ]}
            />
          )
        )}
        <LibraryFilters
          practice
          {...{ classes, search, setSearch, status, setStatus, sort, setSort }}
          filterClass={initialClass}
          setFilterClass={(code) => {
            onClassChange(code);
            setSelectedClasses(code ? [code] : []);
            setApproved(false);
          }}
        />
        <div className="grid min-w-0 gap-4">
          {visibleSorted.map((item) => (
            <article
              key={(item.status === "draft" ? "draft" : "practice") + item.id}
            >
              <LibraryEntry
                title={item.title}
                classCode={item.classCode}
                active={item.status === "published"}
                status={
                  {
                    draft: "Bản nháp",
                    published: "Đang mở ôn",
                    expired: "Hết hạn",
                    closed: "Đã đóng",
                  }[item.status]
                }
                summary={
                  "Không giới hạn lượt ôn · " +
                  item.questions.length +
                  " câu hỏi"
                }
                schedule={
                  item.status === "draft"
                    ? "Mở khi giáo viên công bố"
                    : item.dueAt
                      ? "Hạn nộp " +
                        new Date(item.dueAt).toLocaleString("vi-VN", {
                          timeZone: "Asia/Ho_Chi_Minh",
                          dateStyle: "short",
                          timeStyle: "short",
                        })
                      : "Chưa đặt hạn"
                }
                primary={
                  <div className="grid gap-2">
                    {item.status === "draft" ? (
                      <Button
                        size="lg"
                        disabled={mutation.isPending}
                        onClick={() => openDraft(item)}
                      >
                        Chỉnh sửa bản nháp
                      </Button>
                    ) : (
                      <Button size="lg" onClick={() => go(String(item.id))}>
                        <Users aria-hidden />
                        Chi tiết & quản lý
                      </Button>
                    )}
                    <p className="text-sm text-muted-foreground">
                      {item.status === "draft"
                        ? "Kiểm tra đề và chọn lớp trước khi mở ôn."
                        : "Mở thống kê để xem tiến độ và lượt ôn."}
                    </p>
                  </div>
                }
              >
                {item.status !== "draft" && (
                  <Button
                    variant="outline"
                    onClick={() => go(item.id + "/stats")}
                  >
                    Thống kê ({item.attempts})
                  </Button>
                )}
                <PracticeActions
                  item={item}
                  base={base}
                  copy={() => copy(item)}
                  removed={() => {}}
                />
              </LibraryEntry>
            </article>
          ))}
          {query.isSuccess && !visible.length && (
            <Empty role="status" className="min-h-48 border">
              <EmptyHeader>
                <EmptyTitle>
                  {sets.length
                    ? "Không tìm thấy đề phù hợp."
                    : "Chưa có đề ôn tập"}
                </EmptyTitle>
                <EmptyDescription>
                  {sets.length
                    ? "Thử đổi từ khóa, lớp hoặc trạng thái để xem các đề khác."
                    : "Bạn có thể tạo bản nháp ngay và công bố sau khi có lớp học."}
                </EmptyDescription>
              </EmptyHeader>
            </Empty>
          )}
        </div>
        <Button
          className="justify-self-center"
          variant="ghost"
          disabled={query.isFetching}
          onClick={() => void query.refetch()}
        >
          <RefreshCw aria-hidden /> Cập nhật danh sách
        </Button>
      </div>
    </section>
  );
}
export default Practice;
