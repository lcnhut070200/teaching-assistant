import { Notebook } from "./Notebook";
import { usePageTitle } from "./usePageTitle";
import { Section } from "./components/shared/Section";
import { UsersRound } from "lucide-react";
import { WeeklyCalendar } from "./WeeklyCalendar";
import { EmptyState } from "./components/shared/EmptyState";
import { HelpPanel } from "./HelpCenter";
import { pageTabs, SearchField } from "./components/layout/PageChrome";
import { Tabs, TabsList, TabsTrigger, TabsContent } from "./components/ui/tabs";
import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "./components/ui/popover";
import {
  Ellipsis,
  Download,
  Pencil,
  Trash2,
  Undo2,
  Shuffle,
} from "lucide-react";
import { api } from "./lib/api";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "./components/ui/dialog";
import { Button, buttonVariants } from "./components/ui/button";
import { Input } from "./components/ui/input";
import { Label } from "./components/ui/label";
import { Checkbox } from "./components/ui/checkbox";

import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "./components/ui/table";
import { Notice } from "./Notice";
import { Assignments } from "./Assignments";
import { Choice } from "./Schedule";
import { FileUploader } from "./components/shared/FileUploader";
import { visit } from "./routes";
import { StudentLink } from "./StudentLink";
import { TaskShare } from "./TaskShare";
import { PageHeader } from "./components/layout/PageChrome";

type Student = {
  code: string;
  name: string;
  group: string;
  gender: string;
  birthDate: string;
};
const genders = ["Chưa cung cấp", "Nam", "Nữ", "Khác"];
const displayDate = (value: string) =>
  value?.split("-").reverse().join("/") ?? "";
function studentInfo(s: Student) {
  return [s.code, s.group].filter(Boolean).join(" · ");
}
function StudentDetails({
  student: s,
}: {
  student: Pick<Student, "gender" | "birthDate">;
}) {
  return (
    <dl className="flex flex-wrap gap-x-5 gap-y-1 text-sm whitespace-nowrap">
      <div className="flex gap-1">
        <dt className="text-muted-foreground">Giới tính</dt>
        <dd>{s.gender || "Chưa cập nhật"}</dd>
      </div>
      <div className="flex gap-1">
        <dt className="text-muted-foreground">Ngày sinh</dt>
        <dd>{displayDate(s.birthDate) || "Chưa cập nhật"}</dd>
      </div>
    </dl>
  );
}
const labels = {
  added: "Thêm mới",
  changed: "Cập nhật",
  unchanged: "Giữ nguyên",
  removed: "Loại khỏi lớp",
  error: "Cần sửa",
};
type Row = Student & {
  row: number | null;
  status: keyof typeof labels;
  issues: string[];
  warnings: string[];
};
type Preview = {
  femaleMarker?: boolean;
  skippedDetails?: boolean;
  skippedExample?: boolean;
  blankMale?: boolean;
  sheet?: string;
  rows: Row[];
  token: string;
  header?: number;
  columns?: Partial<Record<keyof Student, string>>;
};
type Data = {
  students: (Student & { id: number })[];
  version: number;
  canUndo: boolean;
};
const empty = { code: "", name: "", group: "", gender: "", birthDate: "" };

export function StudentRosterManager({
  base,
  classes,
  classCode,
  onClassChange,
  onSetup,
  onOpenPractice,
}: {
  base: string;
  classes: string[];
  classCode: string;
  onClassChange: (code: string) => void;
  onSetup: () => void;
  onOpenPractice?: () => void;
}) {
  return (
    <section className="grid min-w-0 gap-5">
      <PageHeader
        breadcrumb={["Trang chủ", "Lớp học", "Quản lý lớp học"]}
        title={
          classCode ? "Quản lý lớp học · Lớp " + classCode : "Quản lý lớp học"
        }
        actions={
          classCode && (
            <Choice
              label="Lớp học"
              options={classes.map((c) => "Lớp " + c)}
              value={classes.indexOf(classCode)}
              change={(i) => onClassChange(classes[i])}
            />
          )
        }
      />
      {classCode ? (
        <ClassRoster
          key={base + classCode}
          classes={classes}
          base={base}
          classCode={classCode}
          onOpenPractice={onOpenPractice}
        />
      ) : (
        <EmptyState
          kind="classes"
          title="Chưa có lớp học"
          description="Tạo lớp trước khi thêm học sinh hoặc nhập danh sách Excel."
          help={<HelpPanel inline topic="classes" />}
        >
          <Button onClick={onSetup}>Quản lý lớp học</Button>
        </EmptyState>
      )}
    </section>
  );
}

function ClassRoster({
  classes,
  base,
  classCode,
  onOpenPractice,
}: {
  base: string;
  classes: string[];
  classCode: string;
  onOpenPractice?: () => void;
}) {
  const path = base + "students/?class=" + encodeURIComponent(classCode);
  const client = useQueryClient();
  const query = useQuery({
    queryKey: [path],
    queryFn: () => api<Data>(path),
    gcTime: 0,
  });
  const [files, setFiles] = useState<File[]>([]);
  const [sheets, setSheets] = useState<string[]>([]);
  const [sheet, setSheet] = useState("");
  function changeFile(next: File[]) {
    setFiles(next);
    setSheets([]);
    setSheet("");
    setError("");
  }
  const [details, setDetails] = useState(false);
  const [student, setStudent] = useState(empty);
  const [manual, setManual] = useState(false);
  const [edit, setEdit] = useState(false);
  const [replace, setReplace] = useState(false);
  const [approved, setApproved] = useState(false);
  const [preview, setPreview] = useState<Preview>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [toolsOpen, setToolsOpen] = useState(false);
  const [pending, setPending] = useState<"undo" | "clear">();
  const [section, setSection] = useState(() => {
    const value = new URL(location.href).searchParams.get("section");
    return ["roster", "assign", "schedule", "notebook"].includes(value ?? "")
      ? value!
      : "roster";
  });
  const tabTitle =
    section === "notebook"
      ? "Sổ theo dõi"
      : section === "assign"
        ? "Bài tập"
        : section === "schedule"
          ? "Thời khóa biểu"
          : "Học sinh";
  usePageTitle(tabTitle + " lớp " + classCode);
  const [focusId, focus] = useState(() => {
    const match = /^#student-(\d+)$/.exec(location.hash);
    return match ? Number(match[1]) : undefined;
  });
  const [search, updateSearch] = useState("");
  function setSearch(value: string) {
    if (focusId) {
      focus(undefined);
      const url = new URL(location.href);
      url.hash = "";
      visit(url, true);
    }
    updateSearch(value);
  }
  const [editing, setEditing] = useState(false);
  function selectTab(value: string) {
    setSection(value);
    const url = new URL(location.href);
    url.searchParams.set("section", value);
    url.searchParams.delete("links");
    visit(url);
  }
  const [removal, setRemoval] = useState<{
    student: Student;
    version: number;
  }>();
  const data = query.data;
  if (!data)
    return query.error ? (
      <Notice tone="error" title="Không thể tải danh sách">
        {query.error.message}
        <Button onClick={() => query.refetch()}>Thử lại</Button>
      </Notice>
    ) : (
      <p role="status">Đang tải danh sách…</p>
    );
  function reset() {
    setToolsOpen(false);
    setPreview(undefined);
    setApproved(false);
    setError("");
    setNotice("");
    setPending(undefined);
    setRemoval(undefined);
  }
  function switchMode(next: boolean, item?: Student) {
    reset();
    setEditing(true);
    setManual(next);
    setDetails(false);
    setStudent(
      item
        ? {
            code: item.code,
            name: item.name,
            group: item.group,
            gender: item.gender ?? "",
            birthDate: displayDate(item.birthDate),
          }
        : empty,
    );
    setEdit(!!item);
    setReplace(false);
    changeFile([]);
  }
  async function submit(
    action: "preview" | "confirm" | "undo" | "clear" | "remove",
    blankMale = false,
  ) {
    if (!data || busy) return;
    setBusy(true);
    if (action === "preview") setApproved(false);
    setNotice("");
    setError("");
    try {
      const b = new FormData();
      b.set("action", action);
      b.set("class", classCode);
      b.set("version", String(data.version));
      if (action === "preview") {
        b.set("mode", replace && !manual ? "replace" : "merge");
        if (manual) {
          Object.entries(student).forEach(([key, value]) => b.set(key, value));
          if (edit) b.set("edit", "1");
        } else {
          if (!files.length || (sheets.length && !sheet)) return;
          if (details) b.set("details", "1");
          if (blankMale) b.set("blankMale", "1");
          b.set("file", files[0]);
          if (sheet) b.set("sheet", sheet);
        }
        const result = await api<Preview | { sheets: string[] }>(path, b);
        if ("sheets" in result) {
          setSheets(result.sheets);
          const matches = result.sheets.filter(
            (name) => name.trim().toUpperCase() === classCode.toUpperCase(),
          );
          setSheet(matches.length === 1 ? matches[0] : "");
          return;
        }
        setPreview({ ...result, blankMale });
        return;
      }
      if (action === "confirm" && preview && approved) {
        b.set("token", preview.token);
        b.set("approved", "yes");
      }
      if (action === "remove" && removal) {
        b.set("version", String(removal.version));
        b.set("student_code", removal.student.code);
        b.set("approved", "yes");
      }
      const updated = await api<Data>(path, b);
      client.setQueryData([path], updated);
      void client.invalidateQueries({ queryKey: [base], exact: true });
      switchMode(false);
      setEditing(false);
      setSearch("");
      setNotice(
        action === "remove"
          ? "Đã xóa học sinh khỏi lớp. Bạn có thể hoàn tác trước lần thay đổi danh sách tiếp theo."
          : action === "undo"
            ? "Đã khôi phục danh sách trước đó."
            : action === "clear"
              ? "Đã xóa danh sách."
              : "Đã cập nhật danh sách lớp " + classCode + ".",
      );
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  const normalize = (s: string) =>
    s
      .toLocaleLowerCase("vi")
      .normalize("NFD")
      .replace(/\p{M}/gu, "")
      .replaceAll("đ", "d");
  const term = normalize(search.trim());
  const filtered = data.students.filter((s) =>
    focusId
      ? s.id === focusId
      : normalize([s.name, s.code, s.group].join(" ")).includes(term),
  );
  const problems =
    preview?.rows.filter((r) => r.issues.length || r.warnings?.length) ?? [];
  const removals =
    preview?.rows.filter((r) => r.status === "removed").length ?? 0;
  return (
    <>
      <Tabs value={section} onValueChange={selectTab} className="min-w-0 gap-4">
        <TabsList
          aria-label={"Quản lý lớp " + classCode}
          className={pageTabs + " grid-cols-2 sm:grid-cols-4"}
        >
          <TabsTrigger value="roster">Học sinh</TabsTrigger>
          <TabsTrigger value="notebook">Sổ theo dõi</TabsTrigger>
          <TabsTrigger value="assign">Bài tập</TabsTrigger>
          <TabsTrigger value="schedule">Thời khóa biểu</TabsTrigger>
        </TabsList>
        <TabsContent
          value="roster"
          keepMounted
          className="grid min-w-0 gap-4 [&[hidden]]:hidden"
        >
          <Dialog
            open={!!removal}
            onOpenChange={(open) => {
              if (!open && !busy) setRemoval(undefined);
            }}
          >
            <DialogContent showCloseButton={!busy}>
              <DialogHeader>
                <DialogTitle>Xóa học sinh khỏi lớp {classCode}?</DialogTitle>
                <DialogDescription className="wrap-anywhere">
                  {removal?.student.name} ({removal?.student.code}) sẽ mất quyền
                  truy cập qua liên kết riêng. Bài nộp của em vẫn được lưu. Các
                  học sinh khác giữ nguyên liên kết.
                </DialogDescription>
              </DialogHeader>
              {error && (
                <Notice tone="error" title="Chưa thể xóa">
                  {error}
                </Notice>
              )}
              <DialogFooter>
                <Button
                  variant="outline"
                  disabled={busy}
                  onClick={() => setRemoval(undefined)}
                >
                  Hủy
                </Button>
                <Button
                  variant="destructive"
                  disabled={busy}
                  onClick={() => submit("remove")}
                >
                  Xóa khỏi lớp
                </Button>
              </DialogFooter>
            </DialogContent>
          </Dialog>
          {error && !removal && !editing && !pending && (
            <Notice tone="error" title="Không thể cập nhật danh sách">
              {error}
            </Notice>
          )}
          {notice && <Notice tone="success" title={notice} />}
          <Dialog
            open={editing}
            onOpenChange={(open) => {
              if (!open && !busy) {
                reset();
                setEditing(false);
              }
            }}
          >
            <DialogContent
              mobileFull
              showCloseButton={!busy}
              className="max-h-[90dvh] overflow-y-auto sm:max-w-3xl"
            >
              <DialogHeader>
                <DialogTitle>
                  {preview
                    ? "Xem trước"
                    : edit
                      ? "Chỉnh sửa học sinh"
                      : manual
                        ? "Thêm học sinh"
                        : "Nhập danh sách Excel"}{" "}
                  · {classCode}
                </DialogTitle>
                <DialogDescription>
                  Kiểm tra thông tin trước khi xác nhận. Danh sách hiện tại vẫn
                  được giữ cho đến khi bạn xác nhận.
                </DialogDescription>
              </DialogHeader>
              {error && (
                <Notice tone="error" title="Không thể cập nhật danh sách">
                  {error}
                </Notice>
              )}
              <div className="grid min-w-0 gap-4">
                {preview ? (
                  <>
                    <p role="status" className="text-sm">
                      {Object.entries(labels)
                        .map(([key, title]) => [
                          title,
                          preview.rows.filter((r) => r.status === key).length,
                        ])
                        .filter(([, n]) => n)
                        .map(([title, n]) => title + " " + n)
                        .join(" · ")}
                    </p>
                    {preview.columns && (
                      <div className="grid gap-1 text-sm text-muted-foreground">
                        <p>
                          {preview.sheet && (
                            <strong>
                              Trang tính “{preview.sheet}” → Lớp {classCode}{" "}
                              ·{" "}
                            </strong>
                          )}
                          Tiêu đề dòng {preview.header} · Họ tên ở cột{" "}
                          {preview.columns.name}
                          {preview.columns.code &&
                            " · Mã HS ở cột " + preview.columns.code}
                          {preview.columns.group &&
                            " · Nhóm ở cột " + preview.columns.group}
                          {preview.columns.gender &&
                            " · Giới tính ở cột " + preview.columns.gender}
                          {preview.columns.birthDate &&
                            " · Ngày sinh ở cột " + preview.columns.birthDate}
                          . Các cột khác được bỏ qua.
                        </p>
                        {preview.skippedExample && (
                          <p>Đã bỏ qua dòng ví dụ của file mẫu.</p>
                        )}
                        {preview.skippedDetails && (
                          <Notice
                            tone="warning"
                            title="Chưa nhập giới tính và ngày sinh"
                          >
                            Tệp có thông tin này. Nếu được phép nhập, chọn Hủy
                            xem trước, bật “Nhập thêm giới tính và ngày sinh”
                            rồi xem trước lại.
                          </Notice>
                        )}
                        {details && !preview.columns.birthDate && (
                          <p>
                            Không tìm thấy cột ngày sinh. Dùng tiêu đề “Ngày
                            sinh” và nhập đủ ngày/tháng/năm.
                          </p>
                        )}
                        {details &&
                          !preview.columns.gender &&
                          !preview.columns.birthDate?.includes("(Nam)") && (
                            <p>
                              Không tìm thấy cột giới tính. Dùng tiêu đề “Giới
                              tính” hoặc “Nữ”.
                            </p>
                          )}
                        {preview.femaleMarker && (
                          <div className="grid gap-2 rounded-md border p-3">
                            <p>
                              Cột Nữ có dấu X, dấu tích hoặc chữ Nữ được hiểu là
                              Nữ. Mặc định ô trống giữ thông tin cũ.
                            </p>
                            <Label>
                              <Checkbox
                                disabled={busy}
                                checked={!!preview.blankMale}
                                onCheckedChange={(value) =>
                                  void submit("preview", value)
                                }
                              />
                              Ô trống trong cột Nữ là Nam
                            </Label>
                          </div>
                        )}
                        {!preview.columns.code && (
                          <Notice
                            tone="warning"
                            title="Không tìm thấy cột mã học sinh"
                          >
                            Mỗi dòng sẽ được cấp mã mới. Nếu đang cập nhật lớp,
                            hãy kiểm tra mã để tránh thêm trùng hoặc loại nhầm
                            học sinh.
                          </Notice>
                        )}
                      </div>
                    )}
                    {!preview.token && (
                      <Notice tone="error" title="Chưa thể nhập danh sách">
                        Sửa các dòng có lỗi rồi xem trước lại. Chưa có thay đổi
                        nào được lưu.
                      </Notice>
                    )}
                    {removals > 0 && (
                      <Notice
                        tone="warning"
                        title={removals + " học sinh sẽ bị loại khỏi lớp"}
                      >
                        Kiểm tra kỹ những học sinh không còn trong tệp.
                      </Notice>
                    )}
                    {problems.length > 0 && (
                      <Button
                        variant="outline"
                        className="w-fit"
                        onClick={() => {
                          const text = problems
                            .map(
                              (r) =>
                                "Dòng " +
                                r.row +
                                " · " +
                                [...r.issues, ...(r.warnings ?? [])].join(
                                  " · ",
                                ),
                            )
                            .join("\n");
                          const a = document.createElement("a");
                          a.href = URL.createObjectURL(
                            new Blob([text], {
                              type: "text/plain;charset=utf-8",
                            }),
                          );
                          a.download = "kiem-tra.txt";
                          a.click();
                          setTimeout(() => URL.revokeObjectURL(a.href), 1000);
                        }}
                      >
                        <Download />
                        Tải báo cáo kiểm tra
                      </Button>
                    )}
                    <div className="max-h-96 min-w-0 overflow-auto">
                      <Table className="max-sm:block">
                        <TableHeader className="max-sm:sr-only">
                          <TableRow>
                            <TableHead>Dòng</TableHead>
                            <TableHead>Học sinh</TableHead>
                            <TableHead>Nhóm</TableHead>
                            <TableHead>Trạng thái</TableHead>
                          </TableRow>
                        </TableHeader>
                        <TableBody className="max-sm:block">
                          {preview.rows.map((r, i) => (
                            <TableRow
                              key={i}
                              className="max-sm:grid max-sm:grid-cols-2 max-sm:py-2 max-sm:[&>td]:py-1"
                            >
                              <TableCell>
                                <span className="sm:hidden">Dòng </span>
                                {r.row ?? "—"}
                              </TableCell>
                              <TableCell className="whitespace-normal wrap-anywhere max-sm:col-span-2 max-sm:row-start-2">
                                <strong className="font-medium">
                                  {r.name}
                                </strong>
                                <div className="text-muted-foreground">
                                  {r.code}
                                  <StudentDetails student={r} />
                                </div>
                              </TableCell>
                              <TableCell className="whitespace-normal wrap-anywhere max-sm:col-start-2 max-sm:row-start-1 max-sm:text-right">
                                <span className="sm:hidden">Nhóm </span>
                                {r.group || "—"}
                              </TableCell>
                              <TableCell className="min-w-36 whitespace-normal wrap-anywhere max-sm:col-span-2">
                                {labels[r.status]}
                                <div className="text-error">
                                  {r.issues.join(" · ")}
                                </div>
                                <div className="text-warning">
                                  {r.warnings?.join(" · ")}
                                </div>
                              </TableCell>
                            </TableRow>
                          ))}
                        </TableBody>
                      </Table>
                    </div>
                    {preview.token && (
                      <Label>
                        <Checkbox
                          checked={approved}
                          disabled={busy}
                          onCheckedChange={setApproved}
                        />
                        Tôi có quyền quản lý dữ liệu lớp này và đã kiểm tra các
                        thay đổi{removals ? " gồm cả học sinh bị loại" : ""}.
                      </Label>
                    )}
                    <div className="flex flex-wrap gap-2">
                      <Button variant="outline" disabled={busy} onClick={reset}>
                        Hủy xem trước
                      </Button>
                      <Button
                        disabled={busy || !approved || !preview.token}
                        onClick={() => submit("confirm")}
                      >
                        Xác nhận nhập
                      </Button>
                    </div>
                  </>
                ) : (
                  <form
                    className="grid gap-4"
                    onSubmit={(e) => {
                      e.preventDefault();
                      void submit("preview");
                    }}
                  >
                    {manual ? (
                      <div className="grid gap-3 sm:grid-cols-2">
                        {(["name", "code", "group"] as const).map((key, i) => (
                          <div
                            key={key}
                            className={
                              i === 0
                                ? "grid gap-2 sm:col-span-2"
                                : "grid gap-2"
                            }
                          >
                            <Label htmlFor={"student-" + key}>
                              {["Họ và tên", "Mã học sinh", "Nhóm"][i]}
                            </Label>
                            <Input
                              id={"student-" + key}
                              required={!i}
                              maxLength={i ? 64 : 150}
                              placeholder={
                                i === 1 ? "Tự tạo nếu để trống" : undefined
                              }
                              value={student[key]}
                              disabled={busy || (edit && key === "code")}
                              onChange={(e) =>
                                setStudent({
                                  ...student,
                                  [key]: e.target.value,
                                })
                              }
                            />
                          </div>
                        ))}
                        <div className="grid gap-2">
                          <Label htmlFor="student-gender">Giới tính</Label>
                          <Choice
                            id="student-gender"
                            label="Giới tính"
                            className="w-full"
                            options={genders}
                            value={Math.max(0, genders.indexOf(student.gender))}
                            disabled={busy}
                            change={(i) =>
                              setStudent({
                                ...student,
                                gender: i ? genders[i] : "",
                              })
                            }
                          />
                        </div>
                        <div className="grid gap-2">
                          <Label htmlFor="student-birth">Ngày sinh</Label>
                          <Input
                            id="student-birth"
                            placeholder="Ngày/tháng/năm"
                            value={student.birthDate}
                            maxLength={10}
                            disabled={busy}
                            onChange={(e) =>
                              setStudent({
                                ...student,
                                birthDate: e.target.value,
                              })
                            }
                          />
                        </div>
                        <p className="text-sm text-muted-foreground sm:col-span-2">
                          Giới tính và ngày sinh là tùy chọn. Chỉ nhập khi được
                          phép. Hai trường này sẽ có trong danh sách Excel tải
                          về.
                        </p>
                      </div>
                    ) : (
                      <>
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <p className="text-sm text-muted-foreground">
                            Chỉ tải lên khi đã được phép và có đủ sự đồng ý cần
                            thiết. Với tệp nhiều trang, chọn một trang sau khi
                            nhấn Xem trước. Tối đa 500 học sinh mỗi lần nhập.
                            Cần cột Họ và tên trong 20 dòng đầu. Mã học sinh và
                            Nhóm là tùy chọn. Hệ thống tự tạo mã nếu thiếu. Mặc
                            định bỏ qua các cột khác. Nên bỏ dữ liệu nhạy cảm
                            trước khi tải lên. Đặt mã ở dạng văn bản để giữ số 0
                            đầu.
                          </p>
                          <a
                            href={"/api/" + path + "&template=1"}
                            className="inline-flex items-center gap-2 text-sm underline underline-offset-4"
                          >
                            <Download size={15} />
                            Tải mẫu Excel
                          </a>
                          <p className="text-sm">
                            Dòng chữ xám nghiêng là ví dụ. Thay toàn bộ dòng đó
                            hoặc nhập tiếp bên dưới. Hệ thống bỏ qua dòng ví dụ
                            còn nguyên.
                          </p>
                        </div>
                        <FileUploader
                          extension=".xlsx"
                          maxMB={5}
                          label="Danh sách Excel"
                          files={files}
                          onFilesChange={changeFile}
                          busy={busy}
                        />
                        {sheets.length > 0 && (
                          <div className="grid min-w-0 gap-2">
                            <Label htmlFor="roster-sheet">
                              Trang tính cho lớp {classCode}
                            </Label>
                            <Choice
                              id="roster-sheet"
                              label="Trang tính"
                              className="w-full min-w-0"
                              options={["Chọn trang tính…", ...sheets]}
                              value={sheets.indexOf(sheet) + 1}
                              disabled={busy}
                              change={(i) => {
                                setSheet(sheets[i - 1] ?? "");
                                setError("");
                              }}
                            />
                            <p
                              role="status"
                              className="text-sm text-muted-foreground"
                            >
                              Tìm thấy {sheets.length} trang tính.{" "}
                              {sheet
                                ? "Nhấn Xem trước để kiểm tra trang “" +
                                  sheet +
                                  "” trước khi nhập vào lớp " +
                                  classCode +
                                  "."
                                : "Chọn một trang để xem trước. Các trang khác sẽ được bỏ qua."}
                            </p>
                          </div>
                        )}
                        <Label>
                          <Checkbox
                            checked={details}
                            disabled={busy}
                            onCheckedChange={setDetails}
                          />
                          Nhập thêm giới tính và ngày sinh (nếu có)
                        </Label>
                        {details && (
                          <p className="text-sm text-muted-foreground">
                            Chỉ nhập khi được phép. Ví dụ Nguyễn Văn A · Nam ·
                            04/03/2017. Chấp nhận cột Nữ đánh dấu X hoặc ngày
                            sinh chia thành hai cột Nam và Nữ. Ô trống giữ thông
                            tin cũ.
                          </p>
                        )}
                        {data.students.length > 0 && (
                          <Label>
                            <Checkbox
                              checked={replace}
                              disabled={busy}
                              onCheckedChange={setReplace}
                            />
                            Thay thế danh sách và loại học sinh không có trong
                            tệp. Bài nộp và lượt trả bài của các em sẽ bị xóa ở
                            lần cập nhật danh sách tiếp theo nếu không hoàn tác.
                          </Label>
                        )}
                      </>
                    )}
                    <Button
                      className="w-fit"
                      disabled={
                        busy ||
                        (!manual &&
                          (!files.length || (sheets.length > 0 && !sheet)))
                      }
                      type="submit"
                    >
                      {busy ? "Đang kiểm tra…" : "Xem trước"}
                    </Button>
                  </form>
                )}
              </div>
            </DialogContent>
          </Dialog>
          <Section
            title="Danh sách học sinh"
            icon={UsersRound}
            summary={`${data.students.length} học sinh`}
          >
            {!preview && (
              <div className="grid w-full grid-cols-1 gap-2 min-[380px]:grid-cols-2 sm:flex sm:flex-wrap">
                {data.students.length > 0 && (
                  <Button
                    variant="outline"
                    onClick={() => selectTab("notebook")}
                  >
                    <Shuffle aria-hidden /> Gọi học sinh
                  </Button>
                )}
                <Button disabled={busy} onClick={() => switchMode(false)}>
                  Nhập từ Excel
                </Button>
                <Button
                  variant="outline"
                  disabled={busy}
                  onClick={() => switchMode(true)}
                >
                  Thêm học sinh
                </Button>
                {data.students.length > 0 && (
                  <a
                    className={buttonVariants({
                      variant: "outline",
                      className: "max-sm:w-full",
                    })}
                    href={"/api/" + path + "&xlsx=1"}
                    download
                  >
                    <Download aria-hidden />
                    Tải danh sách Excel
                  </a>
                )}
                <TaskShare
                  key={data.version}
                  kind="class"
                  code={classCode}
                  base={base}
                  title={"Lớp " + classCode}
                  triggerLabel="Chia sẻ lớp"
                />
                {(data.canUndo || data.students.length > 0) && (
                  <Popover open={toolsOpen} onOpenChange={setToolsOpen}>
                    <PopoverTrigger
                      render={<Button variant="outline" disabled={busy} />}
                    >
                      <Ellipsis aria-hidden /> Thao tác khác
                    </PopoverTrigger>
                    <PopoverContent
                      align="end"
                      aria-label="Thao tác với danh sách"
                      className="w-52 gap-1"
                    >
                      {data.canUndo && (
                        <Button
                          variant="ghost"
                          className="justify-start"
                          onClick={() => {
                            reset();
                            setPending("undo");
                          }}
                        >
                          <Undo2 aria-hidden />
                          Hoàn tác
                        </Button>
                      )}
                      {data.students.length > 0 && (
                        <Button
                          variant="destructive"
                          className="justify-start"
                          onClick={() => {
                            reset();
                            setPending("clear");
                          }}
                        >
                          <Trash2 aria-hidden />
                          Xóa danh sách
                        </Button>
                      )}
                    </PopoverContent>
                  </Popover>
                )}
              </div>
            )}

            <Dialog
              open={!!pending}
              onOpenChange={(open) => {
                if (!open && !busy) reset();
              }}
            >
              <DialogContent showCloseButton={!busy}>
                <DialogHeader>
                  <DialogTitle>
                    {pending === "clear"
                      ? "Xóa danh sách lớp " + classCode + "?"
                      : "Hoàn tác thay đổi danh sách lớp " + classCode + "?"}
                  </DialogTitle>
                  <DialogDescription>
                    {pending === "clear"
                      ? "Bạn sẽ xóa vĩnh viễn danh sách " +
                        data.students.length +
                        " học sinh, sổ theo dõi, bài tập và mọi bài nộp của lớp này. Không thể hoàn tác."
                      : "Danh sách sẽ trở về trước lần thay đổi gần nhất. Liên kết sẽ đổi. Bài nộp và các lượt trả bài của học sinh mới thêm sẽ bị xóa."}
                  </DialogDescription>
                </DialogHeader>
                {error && (
                  <Notice tone="error" title="Không thể cập nhật danh sách">
                    {error}
                  </Notice>
                )}
                <DialogFooter>
                  <Button variant="outline" disabled={busy} onClick={reset}>
                    Hủy
                  </Button>
                  <Button
                    variant={pending === "clear" ? "destructive" : "default"}
                    disabled={busy}
                    onClick={() => pending && submit(pending)}
                  >
                    {pending === "clear" ? "Xóa vĩnh viễn" : "Xác nhận"}
                  </Button>
                </DialogFooter>
              </DialogContent>
            </Dialog>
            {data.students.length ? (
              <>
                {focusId && (
                  <Button variant="link" onClick={() => setSearch("")}>
                    Xem cả lớp
                  </Button>
                )}
                <SearchField
                  aria-label="Tìm học sinh"
                  placeholder="Tìm theo tên, mã học sinh hoặc nhóm…"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                />
                {filtered.length === 0 && (
                  <EmptyState
                    compact
                    kind="filter"
                    title="Không tìm thấy học sinh."
                  >
                    <Button variant="outline" onClick={() => setSearch("")}>
                      Xóa tìm kiếm
                    </Button>
                  </EmptyState>
                )}
                {filtered.some((s) => !s.gender || !s.birthDate) && (
                  <p className="text-sm text-muted-foreground">
                    Chọn Sửa để bổ sung hồ sơ. Để cập nhật nhiều em, tải danh
                    sách Excel, giữ nguyên mã học sinh và chọn nhập thêm giới
                    tính, ngày sinh khi nhập lại.
                  </p>
                )}
                <ul className="max-h-96 divide-y overflow-auto">
                  {filtered.map((s) => (
                    <li
                      ref={
                        focusId === s.id
                          ? (row) => {
                              row?.scrollIntoView({ block: "center" });
                            }
                          : undefined
                      }
                      id={"student-" + s.id}
                      key={s.code}
                      className="flex flex-wrap items-center justify-between gap-2 py-2 text-sm"
                    >
                      <div className="wrap-anywhere max-sm:w-full">
                        <strong className="font-medium">{s.name}</strong>
                        <p className="text-muted-foreground">
                          {studentInfo(s)}
                        </p>
                        <StudentDetails student={s} />
                      </div>
                      <div className="flex flex-wrap gap-1">
                        <StudentLink
                          base={base}
                          code={classCode}
                          student={s}
                          disabled={busy || !!preview || !!pending}
                        />
                        <Button
                          variant="ghost"
                          disabled={busy || !!preview || !!pending}
                          aria-label={"Sửa " + s.name}
                          onClick={() => {
                            switchMode(true, s);
                          }}
                        >
                          <Pencil />
                          Sửa
                        </Button>
                        <Button
                          variant="destructive"
                          disabled={busy || !!preview || !!pending}
                          aria-label={"Xóa " + s.name + " (" + s.code + ")"}
                          onClick={() => {
                            setError("");
                            setRemoval({ student: s, version: data.version });
                          }}
                        >
                          <Trash2 aria-hidden /> Xóa
                        </Button>
                      </div>
                    </li>
                  ))}
                </ul>
              </>
            ) : (
              <EmptyState
                compact
                kind="classes"
                title="Chưa có học sinh."
                description="Chọn Nhập từ Excel để thêm cả lớp hoặc Thêm học sinh để nhập từng em."
                help={<HelpPanel inline topic="students" />}
              />
            )}
          </Section>
        </TabsContent>
        <TabsContent value="notebook">
          {data.students.length ? (
            <Notebook key={data.version} base={base} code={classCode} />
          ) : (
            <EmptyState
              kind="classes"
              title="Chưa có học sinh trong lớp"
              description="Thêm học sinh để bắt đầu gọi trả bài và theo dõi kết quả."
            >
              <Button onClick={() => selectTab("roster")}>
                Mở danh sách học sinh
              </Button>
            </EmptyState>
          )}
        </TabsContent>
        <TabsContent value="assign" keepMounted>
          <Assignments
            onAddStudents={() => selectTab("roster")}
            key={data.version}
            base={base}
            classCode={classCode}
            students={data.students}
            onOpenPractice={onOpenPractice}
          />
        </TabsContent>
        <TabsContent value="schedule">
          <WeeklyCalendar
            key={base + classCode}
            base={base}
            classes={classes}
            code={classCode}
          />
        </TabsContent>
      </Tabs>
    </>
  );
}
