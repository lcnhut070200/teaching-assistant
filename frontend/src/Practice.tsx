import { usePageTitle } from "./usePageTitle";
import { Section, focusInSection } from "./components/shared/Section";
import {
  ListChecks,
  ClipboardList,
  ChartColumn,
  CalendarClock,
} from "lucide-react";
import { EmptyState } from "./components/shared/EmptyState";
import { HelpPanel } from "./HelpCenter";
import { Disclosure } from "./components/shared/Disclosure";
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
  QuestionCard,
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

import { Notice } from "./Notice";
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
  const hasSets = query.data?.sets.some((item) => item.mode === "practice");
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
  usePageTitle(
    current
      ? (stats ? "Thống kê ôn tập" : "Ôn tập") + " · " + current.title
      : undefined,
  );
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
        setFeedback("Đã tạo bản nháp. Hãy thêm câu hỏi.");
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
      focusInSection(document.getElementById("practice-title"));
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
            <div className="grid min-w-0 gap-4 rounded-xl border bg-card p-4 sm:p-6">
              <div
                data-slot="detail-header"
                className="flex min-w-0 flex-wrap items-start justify-between gap-3"
              >
                <div className="grid min-w-0 grow basis-64 gap-2">
                  <div className="flex flex-wrap gap-2">
                    <Badge>
                      {
                        {
                          published: "Đang mở ôn",
                          expired: "Hết hạn",
                          closed: "Đã đóng",
                          draft: "Bản nháp",
                        }[item.status]
                      }
                    </Badge>
                    <Badge variant="outline">Lớp {item.classCode}</Badge>
                  </div>
                  <h1 className={pageTitle}>Ôn tập · {item.title}</h1>
                </div>
                <div
                  tabIndex={-1}
                  ref={focusClassSettings}
                  className="flex min-w-0 flex-wrap gap-2 max-sm:w-full max-sm:[&>button]:grow"
                >
                  <PracticeActions
                    item={item}
                    base={base}
                    copy={() => copy(item)}
                    removed={() => go("", true)}
                  />
                </div>
              </div>
              <div className="flex flex-wrap gap-x-6 gap-y-2 text-sm text-muted-foreground [&>p]:flex [&>p]:items-center [&>p]:gap-2 [&_svg]:size-4 [&_svg]:shrink-0 [&_svg]:text-primary">
                <p>
                  <BookOpen aria-hidden />
                  {item.questions.length} câu hỏi
                </p>
                <p>
                  <CalendarClock aria-hidden />
                  Hạn nộp{" "}
                  {item.dueAt
                    ? new Date(item.dueAt).toLocaleString("vi-VN", {
                        timeZone: "Asia/Ho_Chi_Minh",
                        dateStyle: "short",
                        timeStyle: "short",
                      })
                    : "chưa đặt"}
                </p>
              </div>
              {item.instructions && (
                <p className="whitespace-pre-wrap">{item.instructions}</p>
              )}
              <p className="text-sm text-muted-foreground">
                Chọn Soạn bản sao để sửa câu hỏi hoặc giao thêm lớp mà vẫn giữ
                kết quả cũ.
              </p>
            </div>
            <Section
              title="Tiến độ ôn tập"
              icon={ChartColumn}
              summary={
                item.submitted + "/" + item.total + " học sinh hoàn thành"
              }
            >
              <div className="flex flex-wrap items-center justify-between gap-3">
                <p>{item.attempts} lượt ôn</p>
                <Button onClick={() => go(item.id + "/stats")}>
                  Thống kê ({item.attempts})
                </Button>
              </div>
            </Section>
            <Section
              title="Nội dung câu hỏi ôn tập"
              icon={ListChecks}
              summary={item.questions.length + " câu"}
            >
              {item.questions.map((q, i) => (
                <QuestionCard key={i} index={i} {...q} />
              ))}
            </Section>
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
            <Section title="Tải đề lên" summary="Word hoặc PDF" icon={Upload}>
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
            </Section>
          ) : (
            <>
              {warnings.map((warning, n) => (
                <Notice key={n} tone="warning" title="Cần kiểm tra">
                  {warning}
                </Notice>
              ))}
              {!setup && !!query.data?.bank.length && (
                <Disclosure
                  title={<> Ngân hàng câu hỏi ({query.data.bank.length}) </>}
                >
                  <div className="grid max-h-80 gap-2 overflow-auto">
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
                  </div>
                </Disclosure>
              )}
              <div className="grid min-w-0 gap-4">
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
                  <Section title="Thông tin bộ đề" icon={ClipboardList}>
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
                  </Section>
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
                        <Section title="Giao bài cho học sinh" icon={Send}>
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
                        </Section>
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
        {hasSets && (
          <LibraryFilters
            practice
            {...{
              classes,
              search,
              setSearch,
              status,
              setStatus,
              sort,
              setSort,
            }}
            filterClass={initialClass}
            setFilterClass={(code) => {
              onClassChange(code);
              setSelectedClasses(code ? [code] : []);
              setApproved(false);
            }}
          />
        )}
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
                onDetail={() =>
                  item.status === "draft"
                    ? openDraft(item)
                    : go(String(item.id))
                }
                detailLabel={
                  item.status === "draft" ? "Chỉnh sửa bản nháp" : "Mở chi tiết"
                }
                disabled={item.status === "draft" && mutation.isPending}
              >
                <PracticeActions
                  compact
                  item={item}
                  base={base}
                  copy={() => copy(item)}
                  removed={() => {}}
                />
              </LibraryEntry>
            </article>
          ))}
          {query.isSuccess && !visible.length && (
            <EmptyState
              kind={hasSets ? "filter" : "practice"}
              title={
                hasSets ? "Không tìm thấy đề phù hợp." : "Chưa có đề ôn tập"
              }
              description={
                hasSets
                  ? "Thử đổi từ khóa, lớp hoặc trạng thái."
                  : "Bạn có thể tạo bản nháp ngay và công bố sau khi có lớp học."
              }
              help={!hasSets && <HelpPanel inline topic="practice" />}
            >
              {hasSets ? (
                <Button
                  variant="outline"
                  onClick={() => {
                    setFocus("");
                    setSearch("");
                    setStatus(0);
                    if (initialClass) onClassChange("");
                  }}
                >
                  Xóa bộ lọc
                </Button>
              ) : (
                <>
                  <Button onClick={() => startNewComposer(true)}>
                    Nhập đề ngay
                  </Button>
                  <Button variant="outline" onClick={() => startNewComposer()}>
                    Soạn thủ công
                  </Button>
                </>
              )}
            </EmptyState>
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
