import { usePageTitle } from "./usePageTitle";
import { Section } from "./components/shared/Section";
import {
  ListChecks,
  ClipboardList,
  SlidersHorizontal,
  ChartNoAxesColumn,
} from "lucide-react";
import { EmptyState } from "./components/shared/EmptyState";
import { Disclosure } from "./components/shared/Disclosure";
import {
  PublicationSettings,
  publicationDefaults,
  publicationFrom,
  appendPublication,
  type Publication,
} from "./PublicationSettings";
import {
  PageBreadcrumb,
  pageTitle,
  SearchField,
  PageToolbar,
} from "./components/layout/PageChrome";
import { focusClassSettings } from "./routes";
import { examRoute } from "./routes";
import { TaskShare } from "./TaskShare";
import { ExamCopy } from "./ExamCopy";

import {
  Clock3,
  CalendarDays,
  BookOpen,
  CalendarClock,
  ArrowLeft,
  Pencil,
} from "lucide-react";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogTitle,
  DialogHeader,
  DialogFooter,
} from "./components/ui/dialog";
import {
  QuestionEditor,
  type Question,
  blank,
  QuestionCard,
  questionError,
  startedQuestion,
  focusQuestion,
  editableOptions,
} from "./QuestionEditor";
import { toast } from "./components/ui/toast";
import { DateTimeField } from "./components/shared/DateTimeField";
import { Choice } from "./Schedule";
import { useState, useEffect, useRef } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  Plus,
  RefreshCw,
  Send,
  FileDown,
  Upload,
  Save,
  Eye,
  Share2,
} from "lucide-react";
import { api } from "./lib/api";
import { Button } from "./components/ui/button";
import { Badge } from "./components/ui/badge";
import { Input } from "./components/ui/input";
import { Textarea } from "./components/ui/textarea";
import { Label } from "./components/ui/label";
import { Card, CardContent, CardHeader, CardTitle } from "./components/ui/card";
import { Notice } from "./Notice";
import { AssessmentReport } from "./AssessmentReport";
import { ExamDownloads } from "./ExamDownloads";
import { ExamManagement } from "./ExamManagement";
import { FileUploader } from "./components/shared/FileUploader";
import { Checkbox } from "./components/ui/checkbox";
function localTime(value?: string | null) {
  return value
    ? new Date(Date.parse(value) + 7 * 3600000).toISOString().slice(0, 16)
    : "";
}
function timeText(value?: string | null) {
  return value
    ? new Date(value).toLocaleString("vi-VN", {
        timeZone: "Asia/Ho_Chi_Minh",
        dateStyle: "short",
        timeStyle: "short",
      })
    : "Chưa đặt";
}
export type Assessment = Partial<Publication> & {
  id: number;
  classCode?: string;
  targetClass?: string;
  title: string;
  instructions?: string;
  status: "draft" | "published" | "closed" | "expired" | "scheduled";
  startAt?: string | null;
  dueAt?: string | null;
  durationMinutes?: number | null;

  blockTabSwitch?: boolean;
  requireFullscreen?: boolean;

  questions: {
    id: number;
    kind: Question["type"];
    prompt: string;
    points: number;
    explanation?: string;
    options: { id?: number; text: string; correct: boolean }[];
  }[];
  completion?: number;
  submissions?: number;
  attempts?: {
    id: number;
    code: string;
    status: string;
    score?: number;
    maxScore?: number;
    attemptNo?: number;
    retakeExpiresAt?: string | null;

    duration?: number | null;
    violations?: number;
    retakeStatus?: string;
  }[];
};
type Props = {
  base?: string;
  classCode: string;
  initialExam?: number;
  initialEditor?: "manual" | "import";
  initialView?: "settings" | "detail" | "manage" | "edit" | "copy" | "delete";
  onBack?: () => void;
  classes: string[];
  onPublished: (target: string, id: number) => void;
  students?: readonly { code: string; name: string }[];
};

/** Teacher assessment authoring. The API accepts GET /assessments/?class=CODE and FormData actions create, publish, close. */
export function Assessments({
  base = "",
  classCode: sourceClass,
  initialExam,
  initialEditor,
  initialView = "detail",
  onBack,
  classes,
  onPublished,
  students = [],
}: Props) {
  const [confirm, setConfirm] = useState<
    "delete" | "close" | "discard" | undefined
  >(initialView === "delete" ? "delete" : undefined);
  const [review, setReview] = useState(false);
  const [authorStep, setAuthorStep] = useState<0 | 1>(
    initialEditor === "manual" ? 0 : 1,
  );
  const [accountDrafts, setAccountDrafts] = useState(!sourceClass);
  const classCode = accountDrafts ? "" : sourceClass;
  const [publishing, setPublishing] = useState<number>();
  const [target, setTarget] = useState("");
  const [focusId, setFocusId] = useState(initialExam);
  const [detailMode, setDetailMode] = useState<"detail" | "manage">(
    initialView === "manage" ? "manage" : "detail",
  );
  const [reportId, setReportId] = useState<number>();
  useEffect(() => {
    if (!reportId) return;
    const panel = document.getElementById("report-" + reportId);
    if (panel && panel.getBoundingClientRect().top > window.innerHeight - 160)
      panel.scrollIntoView({ block: "start" });
  }, [reportId]);
  const path = `${base}assessments/?class=${encodeURIComponent(classCode)}`;
  const client = useQueryClient();
  const [editor, setEditor] = useState(initialEditor);
  const query = useQuery({
    queryKey: [path],
    refetchInterval:
      detailMode === "manage" && classCode && !editor ? 5000 : false,
    queryFn: () =>
      api<{ assessments: Assessment[]; students: Props["students"] }>(path),
  });
  const [title, setTitle] = useState("");
  const [instructions, setInstructions] = useState("");
  const [startAt, setStartAt] = useState(() =>
    localTime(new Date().toISOString()),
  );
  const [dueAt, setDueAt] = useState(() =>
    localTime(new Date(Date.now() + 7 * 86400000).toISOString()),
  );
  const [durationMinutes, setDurationMinutes] = useState(45);
  const [targetClass, setTargetClass] = useState("");
  const [publication, setPublication] = useState(publicationDefaults);
  const [questions, setQuestions] = useState<Question[]>([blank()]);
  const [editRow, setEditRow] = useState<{
    index: number;
    original: Question;
  }>();
  const [tried, setTried] = useState(false);
  const [adding, setAdding] = useState(true);
  const count = questions.length - Number(adding);
  const [feedback, setFeedback] = useState("");
  const [editing, setEditing] = useState<number | undefined>();
  const [grantError, setGrantError] = useState("");
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState("all");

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
          options: { id?: number; text: string; correct: boolean }[];
        }[];
        warnings: string[];
      }>(`${base}assessments/import/`, body);
    },
    onSuccess: (data) => {
      setReview(true);
      setQuestions(
        data.questions.map((q) => ({
          type: q.kind,
          prompt: q.prompt,
          points: q.points,
          options: editableOptions(q),
          correct: q.options.flatMap((o, i) => (o.correct ? [i] : [])),
        })),
      );
      setEditRow(undefined);
      setAdding(false);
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
  const draftPath = base + "assessments/?class=";
  const mutation = useMutation({
    mutationFn: (body: FormData) =>
      api<{
        assessments: Assessment[];
        students: Props["students"];
        publishedClass?: string;
        savedId?: number;
        publishedId?: number;
      }>(body.get("action") === "create" ? draftPath : path, body),
    onSuccess: (data, body) => {
      const created = body.get("action") === "create";
      editorDirty.current = false;
      setReleaseMessage("");
      client.setQueryData([created ? draftPath : path], data);
      if (created) setAccountDrafts(true);
      setPublishing(undefined);
      if (body.has("releaseOnly") && data.savedId) {
        setEditing(data.savedId);
        setFocusId(data.savedId);
        setReleaseMessage("Đã tạo bản nháp và lưu cài đặt công bố kết quả.");
        void client.invalidateQueries({
          queryKey: [base + "assessments/library"],
        });
        return;
      }
      if (body.has("stay") && (data.savedId || editing)) {
        const id = data.savedId ?? editing!;
        setEditing(id);
        setFocusId(id);
        setEditRow(undefined);
        setFeedback("Đã lưu tất cả thay đổi.");
        setTried(false);
        if (!metadataOnly) {
          setQuestions([
            ...questions.filter((q, n) => n < count || startedQuestion(q)),
            blank(),
          ]);
          setAdding(true);
        }
        if (editor === "import") setEditor("manual");
        void client.invalidateQueries({
          queryKey: [base + "assessments/library"],
        });
        return;
      }
      if (body.get("continue") && data.savedId) {
        setEditing(data.savedId);
        setFocusId(data.savedId);
        setAuthorStep(1);
        setFeedback("Đã lưu thông tin đề. Hãy thêm câu hỏi.");
        window.scrollTo(0, 0);
        void client.invalidateQueries({
          queryKey: [base + "assessments/library"],
        });
        return;
      }
      if (!editing) {
        setTitle("");
        setInstructions("");
        setQuestions([blank()]);
        setAdding(true);
        setEditRow(undefined);
      }
      if (data.savedId) {
        setFocusId(data.savedId);
        setDetailMode("detail");
      }
      setReview(false);
      if (body.get("action") === "close") setConfirm(undefined);
      if (body.get("action") === "delete") {
        setConfirm(undefined);
        onBack?.();
      }
      window.scrollTo(0, 0);
      void client.invalidateQueries({
        queryKey: [base + "assessments/library"],
      });
      setEditing(undefined);
      setFeedback(
        created
          ? "Đã lưu bản nháp trong Đề thi. Học sinh chưa thể xem đề."
          : "Đã cập nhật bài kiểm tra.",
      );
      setEditor(undefined);
      setImported([]);
      setImportError("");
      setSearch("");
      setStatusFilter("all");
      if (body.get("action") === "publish") {
        const destination = data.publishedClass || classCode || target;
        setFeedback("Đã mở bài cho lớp " + destination + ".");
        if (!classCode) {
          void client.invalidateQueries({
            queryKey: [
              base + "assessments/?class=" + encodeURIComponent(destination),
            ],
          });
          toast.add({
            type: "success",
            title: "Đã mở bài cho lớp " + destination,
          });
          setAccountDrafts(false);
          onPublished(destination, data.publishedId!);
        }
      }
    },
  });
  const [releaseMessage, setReleaseMessage] = useState("");
  const release = useMutation({
    mutationFn: async () => {
      const body = new FormData();
      body.set("id", String(editing));
      body.set("action", "release");
      appendPublication(body, publication);
      return api(path, body);
    },
    onSuccess: (data) => {
      client.setQueryData([path], data);
      setReleaseMessage("Đã lưu cài đặt công bố kết quả.");
    },
  });
  const busy =
    retakeBusy || query.isFetching || mutation.isPending || release.isPending;
  const submit = (
    action: string,
    id?: number,
    proceed: boolean | "stay" = false,
  ) => {
    const included = questions.filter(
      (q, n) => n < count || startedQuestion(q),
    );
    if (action === "create" || action === "update") {
      setTried(true);
      const index = included.findIndex((q) => questionError(q));
      if (index >= 0) {
        setAuthorStep(1);
        if (!editRow && index < count)
          setEditRow({ index, original: questions[index] });
        focusQuestion(index);
        return;
      }
    }
    const body = new FormData();
    body.set("action", action);
    if (proceed) body.set(proceed === "stay" ? "stay" : "continue", "1");
    if (id) body.set("id", String(id));
    if (action === "publish" && !classCode) body.set("classCode", target);
    if (action === "create" || action === "update") {
      body.set("title", title.trim());
      body.set("instructions", instructions.trim());
      body.set("startAt", startAt);
      body.set("dueAt", dueAt);
      body.set(
        "durationMinutes",
        durationMinutes ? String(durationMinutes) : "",
      );
      body.set("targetClass", targetClass);
      appendPublication(body, publication);
      body.set(
        "questions",
        JSON.stringify(
          included.map((q) => ({
            prompt: q.prompt,
            explanation: q.explanation ?? "",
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
  const focused = (query.data?.assessments ?? []).find(
    (item) => item.id === focusId,
  );
  usePageTitle(
    focused && !editor
      ? (detailMode === "manage" ? "Quản lý thi" : "Đề thi") +
          " · " +
          focused.title
      : undefined,
  );
  function editFocused(item: Assessment, copy = false) {
    editorDirty.current = false;
    setReleaseMessage("");
    setEditor("manual");
    setAuthorStep(1);
    setEditing(copy ? undefined : item.id);
    setTitle(copy ? item.title.slice(0, 188) + " (bản sao)" : item.title);
    setInstructions(item.instructions ?? "");
    setStartAt(copy ? "" : localTime(item.startAt));
    setDueAt(copy ? "" : localTime(item.dueAt));
    setDurationMinutes(item.durationMinutes ?? 0);
    setTargetClass(
      !copy && classes.includes(item.targetClass ?? "")
        ? (item.targetClass ?? "")
        : "",
    );
    setPublication(copy ? publicationDefaults : publicationFrom(item));
    setQuestions(
      item.questions.length
        ? item.questions.map((q) => ({
            prompt: q.prompt,
            points: q.points,
            type: q.kind,
            explanation: q.explanation,
            options: editableOptions(q),
            correct: q.options.flatMap((o, i) => (o.correct ? [i] : [])),
          }))
        : [blank()],
    );
    setEditRow(undefined);
    setAdding(!item.questions.length);
    setFeedback("");
    window.scrollTo(0, 0);
  }
  const entered = useRef(false);
  useEffect(() => {
    if (!focused || entered.current) return;
    entered.current = true;
    if (
      initialView === "copy" ||
      ((initialView === "edit" || initialView === "settings") &&
        focused.status === "draft")
    ) {
      editFocused(focused, initialView === "copy");
      if (initialView === "settings") setAuthorStep(0);
    }
  }, [focused, initialView]);
  function leave() {
    if (editor && focusId) {
      setEditor(undefined);
      setEditing(undefined);
      setReview(false);
      setImported([]);
      setFeedback("");
      setImportError("");
    } else onBack?.();
    setConfirm(undefined);
  }
  const steps =
    editor === "import"
      ? ["Tải đề lên", "Kiểm tra đề và đáp án"]
      : ["Thông tin đề thi", "Soạn câu hỏi"];
  const upload = editor === "import" && !review;
  const metadataOnly = editor === "manual" && authorStep === 0;
  const editorDirty = useRef(false);
  useEffect(() => {
    if (!editor) return;
    const warn = (event: BeforeUnloadEvent) => {
      if (editorDirty.current) {
        event.preventDefault();
        event.returnValue = true;
      }
    };
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [editor]);
  const [previewOpen, setPreviewOpen] = useState(false);
  const [discardToList, setDiscardToList] = useState(false);
  const screen = editor
    ? editing
      ? editing + (metadataOnly ? "/settings" : "/edit")
      : editor === "import"
        ? "import"
        : "new"
    : focusId
      ? String(focusId) + (detailMode === "manage" ? "/manage" : "")
      : "";
  useEffect(() => {
    if (
      !entered.current &&
      initialExam &&
      (initialView === "edit" || initialView === "settings")
    )
      return;
    examRoute(screen, classCode, base.split("/")[1]);
  }, [screen, classCode, base]);
  function exitEditor(list: boolean) {
    setDiscardToList(list);
    if (editorDirty.current || imported.length) setConfirm("discard");
    else if (list) onBack?.();
    else leave();
  }
  const labels = {
    published: "Đang mở",
    scheduled: "Sắp diễn ra",
    closed: "Đã đóng",
    expired: "Hết hạn",
    draft: "Bản nháp",
  };
  if (focused && detailMode === "manage" && !editor) {
    const item = focused;
    return (
      <>
        {(query.error || grantError) && (
          <Notice
            tone="error"
            title={grantError || "Cập nhật thất bại. Dữ liệu có thể đã cũ."}
          />
        )}
        {feedback && <p role="status">{feedback}</p>}
        <ExamManagement
          item={item}
          base={base}
          classCode={classCode}
          back={() => onBack?.()}
          detail={() => setDetailMode("detail")}
          refresh={async () => {
            const result = await query.refetch();
            await client.invalidateQueries({
              queryKey: [base + "assessments/" + item.id + "/report/"],
            });
            return result.isSuccess;
          }}
          renderList={(filter) => (
            <AttemptList
              filter={filter}
              item={item}
              students={query.data?.students ?? students}
              busy={busy}
              grant={grantRetake}
            />
          )}
          students={query.data?.students ?? students}
        />
      </>
    );
  }
  return (
    <Card
      className={
        editor
          ? "overflow-visible bg-transparent py-0 ring-0"
          : focusId
            ? "w-full min-w-0 bg-transparent py-0 ring-0"
            : undefined
      }
    >
      <Dialog
        open={!!confirm}
        onOpenChange={(open) => {
          if (!open && !mutation.isPending) setConfirm(undefined);
        }}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle>
              {confirm === "delete"
                ? "Xóa bản nháp?"
                : confirm === "close"
                  ? "Đóng đề thi?"
                  : "Bỏ thay đổi chưa lưu?"}
            </DialogTitle>
            <DialogDescription>
              {confirm === "delete"
                ? "Bạn sẽ xóa vĩnh viễn bản nháp “" +
                  (focused?.title ?? "") +
                  "”."
                : confirm === "close"
                  ? "Học sinh sẽ không thể nộp thêm bài sau khi đề được đóng."
                  : "Những nội dung chưa lưu sẽ mất."}
            </DialogDescription>
          </DialogHeader>
          {mutation.error && (
            <Notice tone="error" title={mutation.error.message} />
          )}
          <DialogFooter>
            <Button
              variant="outline"
              disabled={mutation.isPending}
              onClick={() => setConfirm(undefined)}
            >
              Hủy
            </Button>
            <Button
              variant="destructive"
              disabled={
                mutation.isPending ||
                (confirm === "delete" &&
                  (!focused || !!classCode || focused.status !== "draft"))
              }
              onClick={() =>
                confirm === "delete"
                  ? submit("delete", focused?.id)
                  : confirm === "close"
                    ? submit("close", focused?.id)
                    : discardToList
                      ? onBack?.()
                      : leave()
              }
            >
              {confirm === "delete"
                ? "Xóa bản nháp"
                : confirm === "close"
                  ? "Đóng đề"
                  : "Bỏ thay đổi"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
      {!editor &&
        (focused ? (
          <div className="flex flex-wrap items-center justify-between gap-2">
            <PageBreadcrumb
              items={[
                "Trang chủ",
                { label: "Danh sách đề", onClick: () => onBack?.() },
                focused.title,
              ]}
            />
            <Button
              variant="ghost"
              aria-label="Quay lại thư viện đề thi"
              onClick={onBack}
            >
              <ArrowLeft />
              Quay lại
            </Button>
          </div>
        ) : (
          <CardHeader className="border-b">
            <Button variant="link" className="w-fit px-0" onClick={onBack}>
              Quay lại thư viện đề thi
            </Button>
            <CardTitle>Đề thi của lớp</CardTitle>
          </CardHeader>
        ))}
      <CardContent
        className={
          editor
            ? "grid w-full min-w-0 gap-4 px-0"
            : focusId
              ? "grid min-w-0 gap-5 rounded-xl border bg-card p-4 sm:p-6"
              : "grid gap-5"
        }
      >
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
          </Notice>
        )}
        {mutation.error && (
          <Notice tone="error" title="Không thể cập nhật">
            {mutation.error.message}
          </Notice>
        )}
        {!editor && !focusId && (
          <div className="flex flex-wrap gap-2">
            {(["manual", "import"] as const).map((mode) => (
              <Button
                key={mode}
                variant={mode === "manual" ? "outline" : "default"}
                onClick={() => {
                  setTitle("");
                  setInstructions("");
                  setQuestions([blank()]);
                  setAdding(true);
                  setEditRow(undefined);
                  setAuthorStep(mode === "manual" ? 0 : 1);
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
            className="grid min-w-0 gap-5"
            onChangeCapture={() => {
              editorDirty.current = true;
              setFeedback("");
            }}
            onSubmit={(e) => {
              e.preventDefault();
              if (!upload && title.trim())
                submit(editing ? "update" : "create", editing, metadataOnly);
            }}
          >
            <PageBreadcrumb
              items={[
                {
                  label: "Danh sách đề",
                  onClick: () => exitEditor(true),
                  disabled: busy || preview.isPending,
                },
                ...(editing
                  ? [
                      {
                        label: focused?.title || title,
                        onClick: () => exitEditor(false),
                      },
                    ]
                  : []),
                upload
                  ? "Nhập đề"
                  : metadataOnly
                    ? "Thông tin đề"
                    : "Soạn câu hỏi",
              ]}
            />
            <h1 className={pageTitle}>
              {editor === "import"
                ? "Tạo bài kiểm tra từ tệp"
                : metadataOnly
                  ? editing
                    ? "Thông tin đề thi"
                    : "Khởi tạo đề thi mới"
                  : title}
            </h1>
            <PageToolbar className="justify-between">
              <Button
                type="button"
                variant="ghost"
                disabled={busy || preview.isPending}
                onClick={() => exitEditor(true)}
              >
                <ArrowLeft />
                Quay lại danh sách
              </Button>
              {metadataOnly && !editing && (
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => setEditor("import")}
                >
                  <Upload />
                  Nhập đề Word/PDF
                </Button>
              )}
              {!metadataOnly && editor === "manual" && (
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => {
                    setAuthorStep(0);
                    window.scrollTo(0, 0);
                  }}
                >
                  Sửa thông tin đề
                </Button>
              )}
              {!upload && (
                <div
                  role="group"
                  aria-label="Thao tác đề thi"
                  className="flex flex-wrap gap-2"
                >
                  {editing ? (
                    <TaskShare
                      kind="assessments"
                      base={base}
                      code={classCode}
                      id={editing}
                      title={title}
                      draft
                    />
                  ) : (
                    <>
                      <p className="w-full text-sm text-muted-foreground">
                        Lưu đề lần đầu để lấy liên kết và chia sẻ.
                      </p>
                      <Button type="button" variant="outline" disabled>
                        <Share2 />
                        Chia sẻ
                      </Button>
                    </>
                  )}
                  <Button
                    type="button"
                    variant="outline"
                    onClick={() => setPreviewOpen(true)}
                  >
                    <Eye />
                    Xem đề thi
                  </Button>
                  <Button
                    type="button"
                    disabled={busy || !title.trim()}
                    onClick={() =>
                      submit(editing ? "update" : "create", editing, "stay")
                    }
                  >
                    <Save />
                    Lưu tất cả
                  </Button>
                </div>
              )}
            </PageToolbar>
            <Dialog open={previewOpen} onOpenChange={setPreviewOpen}>
              <DialogContent
                mobileFull
                className="max-h-[85dvh] overflow-auto sm:max-w-2xl wrap-anywhere"
              >
                <DialogHeader>
                  <DialogTitle>{title || "Đề chưa đặt tên"}</DialogTitle>
                  <DialogDescription>
                    Xem trước nội dung hiện tại ·{" "}
                    {durationMinutes
                      ? durationMinutes + " phút"
                      : "Không giới hạn thời gian"}
                  </DialogDescription>
                </DialogHeader>
                <p className="whitespace-pre-wrap">{instructions}</p>
                {!count && !questions.some(startedQuestion) && (
                  <EmptyState compact kind="exams" title="Chưa có câu hỏi." />
                )}
                {questions
                  .filter((q, i) => i < count || startedQuestion(q))
                  .map((q, i) => (
                    <div key={i} className="grid gap-2 border-t pt-3">
                      <strong className="whitespace-pre-wrap">
                        Câu {i + 1}. {q.prompt} ({q.points} điểm)
                      </strong>
                      {q.options.map((value, n) => (
                        <p key={n}>
                          {String.fromCharCode(65 + n)}. {value}
                        </p>
                      ))}
                    </div>
                  ))}
                <Button type="button" onClick={() => setPreviewOpen(false)}>
                  Tiếp tục soạn
                </Button>
              </DialogContent>
            </Dialog>
            {editor === "import" && (
              <div className="flex flex-wrap gap-2">
                {steps.map((step, i) => (
                  <Badge
                    key={step}
                    variant={i === Number(review) ? "default" : "outline"}
                  >
                    {i + 1}. {step}
                  </Badge>
                ))}
              </div>
            )}
            {upload && (
              <Section title="Tải đề lên" summary="Word hoặc PDF" icon={Upload}>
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
              </Section>
            )}
            {!upload && (
              <>
                {editor === "import" && (
                  <Button
                    type="button"
                    variant="outline"
                    onClick={() => setReview(false)}
                  >
                    Chọn lại tệp
                  </Button>
                )}
                {importError && (
                  <Notice tone="warning" title="Kiểm tra đề nhập">
                    {importError}
                  </Notice>
                )}
                <Section title="Thông tin đề thi" icon={ClipboardList}>
                  <div className="grid gap-2">
                    <Label htmlFor="assessment-title">Tên bài kiểm tra *</Label>
                    <Input
                      id="assessment-title"
                      placeholder="Ví dụ: Kiểm tra 15 phút – Phân số"
                      value={title}
                      maxLength={200}
                      required
                      onChange={(e) => setTitle(e.target.value)}
                    />
                  </div>
                  <div className="grid gap-2 sm:max-w-sm">
                    <p className="font-medium">Lớp giao đề</p>
                    <Choice
                      label="Lớp giao đề"
                      className="w-full"
                      options={[
                        "Chọn khi mở đề",
                        ...classes.map((c) => "Lớp " + c),
                      ]}
                      value={classes.indexOf(targetClass) + 1}
                      change={(i) => {
                        editorDirty.current = true;
                        setTargetClass(classes[i - 1] ?? "");
                      }}
                      disabled={!classes.length}
                    />
                  </div>
                  {!classes.length && (
                    <p className="text-muted-foreground">
                      Bạn có thể soạn trước và chọn một lớp khi mở đề.
                    </p>
                  )}
                  {(metadataOnly || editor === "import") && (
                    <div className="grid gap-2">
                      <Label htmlFor="duration">Thời gian làm bài (phút)</Label>
                      <div className="flex flex-wrap gap-2">
                        <Input
                          className="w-24"
                          id="duration"
                          type="number"
                          min={1}
                          max={1440}
                          value={durationMinutes || ""}
                          onChange={(e) =>
                            setDurationMinutes(Number(e.target.value))
                          }
                          placeholder="Tự chọn"
                        />
                        {[15, 45, 60, 90].map((n) => (
                          <Button
                            type="button"
                            key={n}
                            variant={
                              durationMinutes === n ? "default" : "outline"
                            }
                            aria-pressed={durationMinutes === n}
                            onClick={() => {
                              editorDirty.current = true;
                              setDurationMinutes(n);
                            }}
                          >
                            {n} phút
                          </Button>
                        ))}
                      </div>
                      {!durationMinutes && <p>Không giới hạn thời lượng.</p>}
                    </div>
                  )}
                </Section>
                {(metadataOnly || editor === "import") && (
                  <Section
                    title="Thời gian mở đề và hạn nộp"
                    icon={CalendarClock}
                  >
                    <div className="grid gap-3 sm:grid-cols-2">
                      <DateTimeField
                        name="startAt"
                        label="Bắt đầu cho phép làm bài"
                        initial={startAt}
                        onValueChange={setStartAt}
                      />
                      <DateTimeField
                        name="dueAt"
                        label="Hạn chót đóng đề"
                        initial={dueAt}
                        onValueChange={setDueAt}
                      />
                    </div>
                    <p className="text-sm text-muted-foreground">
                      Giờ Việt Nam. Có thể lưu nháp khi chưa có lớp. Để trống
                      ngày bắt đầu để cho phép làm bài ngay khi mở đề.
                    </p>
                  </Section>
                )}
                <Section
                  title="Công bố kết quả"
                  icon={SlidersHorizontal}
                  className="sm:grid-cols-2 [&>p]:col-span-full"
                >
                  <p className="text-sm text-muted-foreground">
                    {editing
                      ? "Lưu riêng các tùy chọn này mà không thay đổi câu hỏi đang soạn."
                      : metadataOnly
                        ? "Nhập tên đề trước. Lưu cài đặt lần đầu sẽ tạo bản nháp."
                        : "Quyền xem kết quả được lưu cùng bản nháp."}
                  </p>
                  <PublicationSettings
                    value={publication}
                    disabled={busy}
                    onChange={(next) => {
                      setPublication(next);
                      setReleaseMessage("");
                    }}
                  />
                  {(editing || metadataOnly) && (
                    <div className="col-span-full flex flex-wrap items-center gap-2">
                      <Button
                        type="button"
                        variant="outline"
                        disabled={busy || (!editing && !title.trim())}
                        onClick={() => {
                          setReleaseMessage("");
                          if (editing) release.mutate();
                          else {
                            const body = new FormData();
                            body.set("action", "create");
                            body.set("releaseOnly", "1");
                            body.set("title", title.trim());
                            body.set("targetClass", targetClass);
                            body.set("startAt", startAt);
                            body.set("dueAt", dueAt);
                            body.set(
                              "durationMinutes",
                              String(durationMinutes || ""),
                            );
                            appendPublication(body, publication);
                            mutation.mutate(body);
                          }
                        }}
                      >
                        Lưu cài đặt công bố kết quả
                      </Button>
                      {releaseMessage && <p role="status">{releaseMessage}</p>}
                      {release.error && (
                        <p role="alert">{release.error.message}</p>
                      )}
                    </div>
                  )}
                </Section>
                {metadataOnly && (
                  <div className="grid gap-2">
                    <Button
                      size="lg"
                      type="submit"
                      disabled={busy || !title.trim()}
                    >
                      {editing
                        ? "Lưu và tiếp tục soạn câu hỏi"
                        : "Tạo đề thi và chuyển sang soạn câu hỏi"}
                    </Button>
                    <Button
                      type="button"
                      variant="outline"
                      disabled={busy || !title.trim()}
                      onClick={() =>
                        submit(editing ? "update" : "create", editing)
                      }
                    >
                      Lưu bản nháp
                    </Button>
                  </div>
                )}
                {!metadataOnly && (
                  <>
                    <div className="grid gap-2">
                      <Label htmlFor="assessment-instructions">
                        Hướng dẫn (tùy chọn)
                      </Label>
                      <Textarea
                        id="assessment-instructions"
                        value={instructions}
                        onChange={(e) => setInstructions(e.target.value)}
                      />
                    </div>
                    <QuestionEditor
                      base={base}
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
                      onDirty={() => {
                        editorDirty.current = true;
                      }}
                    />
                    <div className="flex flex-wrap gap-2">
                      <Button
                        type="submit"
                        disabled={busy || preview.isPending || !title.trim()}
                      >
                        <Send aria-hidden />{" "}
                        {editing ? "Cập nhật bản nháp" : "Lưu bản nháp"}
                      </Button>
                    </div>
                  </>
                )}
              </>
            )}{" "}
          </form>
        )}
        {!editor && (
          <div className="grid min-w-0 gap-4">
            {!focusId && !!query.data?.assessments.length && (
              <div className="flex flex-wrap gap-2">
                <SearchField
                  aria-label="Tìm bài kiểm tra"
                  placeholder="Tìm theo tên bài kiểm tra"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                />
                <Choice
                  label="Lọc trạng thái"
                  options={["Tất cả trạng thái", ...Object.values(labels)]}
                  value={Object.keys(labels).indexOf(statusFilter) + 1}
                  change={(i) =>
                    setStatusFilter(Object.keys(labels)[i - 1] ?? "all")
                  }
                />
                <Choice
                  label="Sắp xếp đề"
                  options={["Mới nhất", "Cũ nhất", "Tên A–Z"]}
                  value={sort}
                  change={setSort}
                />
              </div>
            )}
            {query.data && !visible.length && (
              <EmptyState
                kind={query.data.assessments.length ? "filter" : "exams"}
                title={
                  query.data.assessments.length
                    ? "Không tìm thấy bài phù hợp."
                    : "Chưa có đề thi."
                }
                description={
                  query.data.assessments.length
                    ? "Hãy thay đổi bộ lọc."
                    : "Chọn soạn thủ công hoặc nhập đề từ tệp."
                }
              />
            )}
            {visible.map((item) => (
              <article
                key={item.id}
                className="grid min-w-0 gap-4 wrap-anywhere"
              >
                <div
                  data-slot="detail-header"
                  className="flex min-w-0 flex-wrap items-start justify-between gap-3"
                >
                  <div className="grid min-w-0 grow basis-64 gap-2">
                    <div className="flex flex-wrap gap-2">
                      <Badge>{labels[item.status]}</Badge>
                      <Badge variant="outline">
                        {classCode || item.targetClass
                          ? "Lớp " + (classCode || item.targetClass)
                          : "Chưa giao"}
                      </Badge>
                    </div>
                    {focusId ? (
                      <h1 className={pageTitle}>Đề thi · {item.title}</h1>
                    ) : (
                      <h2 className="text-xl font-semibold">{item.title}</h2>
                    )}
                  </div>
                  <div className="flex min-w-0 flex-wrap gap-2 max-sm:w-full max-sm:[&>button]:grow">
                    {item.status === "draft" ? (
                      <Button disabled={busy} onClick={() => editFocused(item)}>
                        <Pencil />
                        Soạn câu hỏi
                      </Button>
                    ) : (
                      <Button
                        onClick={() => {
                          setFocusId(item.id);
                          setDetailMode("manage");
                          window.scrollTo(0, 0);
                        }}
                      >
                        Quản lý thi
                      </Button>
                    )}
                    <ExamCopy
                      base={base}
                      id={item.id}
                      classCode={classCode}
                      classes={classes}
                    />
                    <TaskShare
                      kind="assessments"
                      base={base}
                      code={classCode}
                      id={item.id}
                      title={item.title}
                      draft={item.status === "draft"}
                    />
                    {item.status === "draft" && focusId && !classCode && (
                      <Button
                        variant="destructive"
                        onClick={() => setConfirm("delete")}
                      >
                        Xóa
                      </Button>
                    )}
                    {item.status !== "draft" && (
                      <>
                        {" "}
                        <Button
                          variant={
                            reportId === item.id ? "secondary" : "outline"
                          }
                          aria-expanded={reportId === item.id}
                          aria-controls={
                            reportId === item.id
                              ? "report-" + item.id
                              : undefined
                          }
                          onClick={() =>
                            setReportId(
                              reportId === item.id ? undefined : item.id,
                            )
                          }
                        >
                          {reportId === item.id ? "Ẩn báo cáo" : "Báo cáo"}
                        </Button>
                        {(item.status === "published" ||
                          item.status === "scheduled") && (
                          <Button
                            variant="destructive"
                            disabled={busy}
                            onClick={() => {
                              setFocusId(item.id);
                              setConfirm("close");
                            }}
                          >
                            Đóng đề
                          </Button>
                        )}
                      </>
                    )}
                  </div>
                </div>
                <div className="flex flex-wrap gap-x-6 gap-y-2 text-sm text-muted-foreground [&>p]:flex [&>p]:items-center [&>p]:gap-2 [&_svg]:size-4 [&_svg]:shrink-0 [&_svg]:text-primary">
                  <p>
                    <Clock3 />
                    Thời lượng{" "}
                    <strong>
                      {item.durationMinutes
                        ? item.durationMinutes + " phút"
                        : "Không giới hạn"}
                    </strong>
                  </p>
                  <p>
                    <BookOpen />
                    {item.questions.length} câu hỏi ·{" "}
                    {item.questions.reduce((sum, q) => sum + q.points, 0)} điểm
                  </p>
                  <p>
                    <CalendarDays />
                    Bắt đầu{" "}
                    {item.startAt ? timeText(item.startAt) : "khi mở đề"}
                  </p>
                  <p>
                    <CalendarClock />
                    Hạn đóng {timeText(item.dueAt)}
                  </p>
                </div>
                {item.instructions && <p>{item.instructions}</p>}
                {item.status === "draft" && (
                  <Button
                    className="w-fit px-0"
                    variant="link"
                    disabled={busy}
                    onClick={() => {
                      editFocused(item);
                      setAuthorStep(0);
                    }}
                  >
                    <Pencil />
                    Đổi thời gian
                  </Button>
                )}
                {reportId === item.id && (
                  <div id={"report-" + item.id} className="border-t pt-4">
                    <AssessmentReport
                      base={base}
                      assessmentId={item.id}
                      listPath={path}
                    />
                  </div>
                )}
                {focusId && (
                  <ExamDownloads
                    base={base}
                    classCode={classCode}
                    id={item.id}
                    mode="original"
                  />
                )}
                {item.status === "draft" && (
                  <Section title="Giao bài cho học sinh" icon={Send}>
                    <p className="text-muted-foreground">
                      Đề đã lưu nháp. Khi mở đề, học sinh có thể làm bài theo
                      lịch đã đặt.
                    </p>
                    {publishing === item.id ? (
                      <>
                        {" "}
                        {classes.length ? (
                          <>
                            <p className="text-sm font-medium">
                              Chọn lớp nhận đề
                            </p>
                            <Choice
                              label="Lớp nhận đề"
                              options={[
                                "Chọn lớp",
                                ...classes.map((c) => "Lớp " + c),
                              ]}
                              value={classes.indexOf(target) + 1}
                              change={(i) => setTarget(classes[i - 1] ?? "")}
                              disabled={busy}
                            />
                            <Button
                              disabled={!target || busy}
                              onClick={() => submit("publish", item.id)}
                            >
                              {target ? "Mở đề cho lớp " + target : "Mở đề"}
                            </Button>
                          </>
                        ) : (
                          <Notice tone="info" title="Đề đã được lưu riêng">
                            Mở Lớp học để tạo lớp và thêm học sinh, sau đó quay
                            lại Đề thi để giao bản nháp này.
                          </Notice>
                        )}
                        <Button
                          variant="outline"
                          disabled={busy}
                          onClick={() => setPublishing(undefined)}
                        >
                          Hủy
                        </Button>
                      </>
                    ) : (
                      <Button
                        disabled={busy}
                        onClick={() => {
                          if (classCode) return submit("publish", item.id);
                          mutation.reset();
                          setTarget(
                            classes.includes(item.targetClass ?? "")
                              ? item.targetClass!
                              : sourceClass ||
                                  (classes.length === 1 ? classes[0] : ""),
                          );
                          setPublishing(item.id);
                        }}
                      >
                        Mở cho học sinh
                      </Button>
                    )}
                  </Section>
                )}
                {focusId && (
                  <div tabIndex={-1} ref={focusClassSettings}>
                    <Section title="Công bố kết quả" icon={SlidersHorizontal}>
                      <PublishedSettings
                        key={JSON.stringify([item.id, publicationFrom(item)])}
                        item={item}
                        busy={busy}
                        save={(body) => mutation.mutate(body)}
                      />
                    </Section>
                  </div>
                )}
                {focusId && (
                  <Section
                    title="Nội dung câu hỏi đề thi"
                    icon={ListChecks}
                    summary={item.questions.length + " câu"}
                  >
                    {item.status === "draft" && (
                      <Button
                        type="button"
                        variant="link"
                        onClick={() => {
                          editFocused(item);
                          requestAnimationFrame(() =>
                            document
                              .querySelector('[aria-label="Soạn câu hỏi"]')
                              ?.scrollIntoView(),
                          );
                        }}
                      >
                        <Plus />
                        Thêm và sửa câu hỏi
                      </Button>
                    )}
                    {item.questions.map((q, i) => (
                      <QuestionCard key={q.id} index={i} {...q} />
                    ))}
                  </Section>
                )}
                <AttemptList
                  filter="all"
                  item={item}
                  students={query.data?.students ?? students}
                  busy={busy}
                  grant={grantRetake}
                />
              </article>
            ))}
          </div>
        )}
      </CardContent>
    </Card>
  );
}
export default Assessments;

function AttemptList({
  filter,
  item,
  students,
  busy,
  grant,
}: {
  filter: "all" | "live" | "scores";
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
  const visible = attempts.filter((a) =>
    filter === "live" ? a.status === "in_progress" : a.status !== "in_progress",
  );
  const byStudent = new Map<string, typeof attempts>();
  for (const attempt of visible) {
    const group = byStudent.get(attempt.code);
    if (group) group.push(attempt);
    else byStudent.set(attempt.code, [attempt]);
  }
  const names = new Map(
    students.map((student) => [student.code, student.name]),
  );
  function mark(attempt: (typeof attempts)[number]) {
    const state =
      attempt.status === "in_progress"
        ? unfinished
        : attempt.status === "needs_review"
          ? "Chờ chấm"
          : attempt.score == null
            ? "Chưa có điểm"
            : attempt.score + "/" + attempt.maxScore + " điểm";
    return (
      <span key={attempt.id} className="flex flex-wrap items-center gap-2">
        <Badge variant="secondary">
          Lần {attempt.attemptNo ?? 1} · {state}
        </Badge>
        {!!attempt.violations && (
          <Badge variant="destructive">{attempt.violations} lần vi phạm</Badge>
        )}
      </span>
    );
  }
  const rows = Array.from(byStudent.values(), (group) => {
    const a = group[0];

    const current = latest.get(a.code) === a;
    const available = a.retakeStatus === "available";
    const name = names.get(a.code) ?? a.code;
    return (
      <li
        className="grid min-w-0 gap-2 py-3 first:pt-0 last:pb-0"
        key={a.code + ":" + a.attemptNo}
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="grid min-w-0 gap-1">
            <strong className="wrap-anywhere">{name}</strong>
            <span className="text-xs text-muted-foreground">
              {a.code}
              {!current && " · " + unfinished + " lượt mới"}
            </span>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {group.map(mark)}
          </div>
        </div>
        {current &&
          a.status === "submitted" &&
          item.status === "published" &&
          (available ? (
            <p className="mt-2 text-sm text-muted-foreground">
              Đã cấp lượt làm lại
              {a.retakeExpiresAt
                ? " · Hạn " +
                  new Date(a.retakeExpiresAt).toLocaleString("vi-VN", {
                    timeZone: "Asia/Ho_Chi_Minh",
                  })
                : ""}
            </p>
          ) : (
            <form
              className="grid min-w-0 gap-2"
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
                <span className="text-sm text-muted-foreground">
                  Lượt làm lại đã hết hạn
                </span>
              )}
              <Disclosure
                title={
                  <>
                    Tùy chọn làm lại
                    <span className="sr-only">
                      {" "}
                      cho {name} ({a.code})
                    </span>
                  </>
                }
              >
                <div className="grid gap-3">
                  <DateTimeField
                    name="expiresAt"
                    disabled={busy}
                    label="Hạn bắt đầu (giờ Việt Nam)"
                  />
                  <Label className="grid">
                    Lý do (tùy chọn)
                    <Textarea name="reason" maxLength={500} disabled={busy} />
                  </Label>
                  <Label>
                    <Checkbox name="shareReason" value="1" disabled={busy} />
                    Chia sẻ lý do với học sinh
                  </Label>
                </div>

                <Button
                  type="submit"
                  className="mt-3"
                  variant="outline"
                  disabled={busy}
                >
                  Cho làm lại
                </Button>
              </Disclosure>
            </form>
          ))}
      </li>
    );
  });
  const list = rows.length ? (
    <ul className="max-h-[32rem] min-w-0 divide-y overflow-auto px-1 text-sm">
      {rows}
    </ul>
  ) : (
    <EmptyState
      compact
      kind="results"
      title={
        filter === "live" ? "Không có học sinh đang thi." : "Chưa có bài nộp."
      }
    />
  );
  if (filter !== "all") return list;
  return (
    <Section
      title="Tiến độ nộp bài"
      icon={ChartNoAxesColumn}
      summary={`Đã nộp: ${submitted.size}/${students.length}`}
    >
      {!students.length ? (
        <EmptyState compact kind="classes" title="Lớp chưa có học sinh." />
      ) : missing.length ? (
        <Disclosure
          title={
            <span className="flex flex-wrap items-center gap-x-3 gap-y-1">
              <span>Chưa nộp bài ({missing.length})</span>
              <span className="font-normal text-muted-foreground">
                Chưa bắt đầu {missing.length - started} · {unfinished} {started}
              </span>
            </span>
          }
        >
          <ul className="max-h-72 divide-y overflow-auto">
            {missing.map((s) => (
              <li
                className="flex flex-wrap items-center justify-between gap-2 py-2"
                key={s.code}
              >
                <span>
                  {s.name} ({s.code})
                </span>
                <Badge variant={latest.has(s.code) ? "secondary" : "outline"}>
                  {latest.has(s.code) ? unfinished : "Chưa bắt đầu"}
                </Badge>
              </li>
            ))}
          </ul>
        </Disclosure>
      ) : (
        <p className="text-sm text-success">Cả lớp đã nộp bài.</p>
      )}
      {visible.length > 0 && (
        <Disclosure
          defaultOpen
          title={
            <>
              Bài đã nộp ({byStudent.size} học sinh · {visible.length} lượt)
            </>
          }
        >
          {list}
        </Disclosure>
      )}
    </Section>
  );
}

function PublishedSettings({
  item,
  busy,
  save,
}: {
  item: Assessment;
  busy: boolean;
  save: (body: FormData) => void;
}) {
  const [value, setValue] = useState(() => publicationFrom(item));
  return (
    <form
      className="grid gap-4"
      onSubmit={(event) => {
        event.preventDefault();
        const body = new FormData();
        body.set("id", String(item.id));
        body.set("action", "release");
        appendPublication(body, value);
        save(body);
      }}
    >
      <PublicationSettings value={value} disabled={busy} onChange={setValue} />
      <Button
        type="submit"
        className="w-full sm:w-fit max-w-full min-h-10 h-auto whitespace-normal"
        disabled={busy}
      >
        Lưu cài đặt công bố kết quả
      </Button>
    </form>
  );
}
