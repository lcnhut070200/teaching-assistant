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
import { Card, CardContent, CardHeader, CardTitle } from "./components/ui/card";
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
import { ClassSharing } from "./ClassSharing";
import { PageHeader } from "./components/layout/PageChrome";

type Student = { code: string; name: string; group: string };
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
type Preview = { rows: Row[]; token: string };
type Data = { students: Student[]; version: number; canUndo: boolean };
const empty = { code: "", name: "", group: "" };

export function StudentRosterManager({
  base,
  classes,
  classCode,
  onClassChange,
  onSetup,
  onOpenPractice,
  onOpenPicker,
}: {
  base: string;
  classes: string[];
  classCode: string;
  onClassChange: (code: string) => void;
  onSetup: () => void;
  onOpenPractice?: () => void;
  onOpenPicker?: () => void;
}) {
  return (
    <section className="grid min-w-0 gap-5">
      <PageHeader
        breadcrumb={["Trang chủ", "Lớp học", "Quản lý lớp học"]}
        title="Quản lý lớp học"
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
          key={classCode}
          base={base}
          classCode={classCode}
          onOpenPractice={onOpenPractice}
          onOpenPicker={onOpenPicker}
        />
      ) : (
        <Notice tone="info" title="Chưa có lớp học">
          Tạo lớp trước khi thêm học sinh hoặc nhập danh sách Excel.
          <Button variant="link" onClick={onSetup}>
            Năm học
          </Button>
        </Notice>
      )}
    </section>
  );
}

function ClassRoster({
  base,
  classCode,
  onOpenPractice,
  onOpenPicker,
}: {
  base: string;
  classCode: string;
  onOpenPractice?: () => void;
  onOpenPicker?: () => void;
}) {
  const path = base + "students/?class=" + encodeURIComponent(classCode);
  const client = useQueryClient();
  const query = useQuery({
    queryKey: [path],
    queryFn: () => api<Data>(path),
    gcTime: 0,
  });
  const [files, setFiles] = useState<File[]>([]);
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
    return ["roster", "assign"].includes(value ?? "") ? value! : "roster";
  });
  const [search, setSearch] = useState("");
  const [editing, setEditing] = useState(false);
  function selectTab(value: string) {
    setSection(value);
    const url = new URL(location.href);
    url.searchParams.set("section", value);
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
    setStudent(item ?? empty);
    setEdit(!!item);
    setReplace(false);
    setFiles([]);
  }
  async function submit(
    action: "preview" | "confirm" | "undo" | "clear" | "remove",
  ) {
    if (!data || busy) return;
    setBusy(true);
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
        } else b.set("file", files[0]);
        const result = await api<Preview>(path, b);
        setApproved(false);
        setPreview(result);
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
    normalize([s.name, s.code, s.group].join(" ")).includes(term),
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
          className={pageTabs + " grid-cols-2"}
        >
          <TabsTrigger value="roster">Học sinh</TabsTrigger>
          <TabsTrigger value="assign">Bài tập</TabsTrigger>
        </TabsList>
        <TabsContent
          value="roster"
          keepMounted
          className="grid min-w-0 gap-4 [&[hidden]]:hidden"
        >
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h2 className="font-semibold text-lg">
              Lớp {classCode} · {data.students.length} học sinh
            </h2>
            {onOpenPicker && data.students.length > 0 && (
              <Button variant="outline" onClick={onOpenPicker}>
                <Shuffle aria-hidden /> Gọi học sinh
              </Button>
            )}
          </div>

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
                      <Table>
                        <TableHeader>
                          <TableRow>
                            <TableHead>Dòng</TableHead>
                            <TableHead>Học sinh</TableHead>
                            <TableHead>Nhóm</TableHead>
                            <TableHead>Trạng thái</TableHead>
                          </TableRow>
                        </TableHeader>
                        <TableBody>
                          {preview.rows.map((r, i) => (
                            <TableRow key={i}>
                              <TableCell>{r.row ?? "—"}</TableCell>
                              <TableCell className="whitespace-normal wrap-anywhere">
                                {r.name}
                                <div className="text-muted-foreground">
                                  {r.code}
                                </div>
                              </TableCell>
                              <TableCell>{r.group || "—"}</TableCell>
                              <TableCell className="min-w-36 whitespace-normal">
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
                      <div className="grid gap-3 sm:grid-cols-3">
                        {(["name", "code", "group"] as const).map((key, i) => (
                          <div key={key} className="grid gap-2">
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
                      </div>
                    ) : (
                      <>
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <p className="text-sm text-muted-foreground">
                            Chỉ tải lên khi đã được phép và có đủ sự đồng ý cần
                            thiết. Tối đa 500 học sinh. Chỉ nhập họ tên, mã học
                            sinh và nhóm. Không nhập ngày sinh, địa chỉ hoặc
                            định danh cá nhân. Định dạng mã là văn bản để giữ số
                            0 ở đầu.
                          </p>
                          <a
                            href={"/api/" + path + "&template=1"}
                            className="inline-flex items-center gap-2 text-sm underline underline-offset-4"
                          >
                            <Download size={15} />
                            Tải mẫu Excel
                          </a>
                        </div>
                        <FileUploader
                          extension=".xlsx"
                          maxMB={5}
                          label="Danh sách Excel"
                          files={files}
                          onFilesChange={setFiles}
                          busy={busy}
                        />
                        {data.students.length > 0 && (
                          <Label>
                            <Checkbox
                              checked={replace}
                              disabled={busy}
                              onCheckedChange={setReplace}
                            />
                            Thay thế danh sách và loại học sinh không có trong
                            tệp. Bài nộp của các em sẽ bị xóa sau lần nhập tiếp
                            theo nếu không hoàn tác.
                          </Label>
                        )}
                      </>
                    )}
                    <Button
                      className="w-fit"
                      disabled={busy || (!manual && !files.length)}
                      type="submit"
                    >
                      {busy ? "Đang kiểm tra…" : "Xem trước"}
                    </Button>
                  </form>
                )}
              </div>
            </DialogContent>
          </Dialog>
          <Card className="min-w-0">
            <CardHeader className="flex flex-wrap items-center justify-between gap-3">
              <CardTitle>Danh sách học sinh</CardTitle>
              {!preview && (
                <div className="grid w-full grid-cols-1 gap-2 min-[380px]:grid-cols-2 sm:flex sm:w-auto sm:flex-wrap sm:justify-end">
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
            </CardHeader>
            <CardContent className="grid min-w-0 gap-2">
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
                          " học sinh, bài tập và mọi bài nộp của lớp này. Không thể hoàn tác."
                        : "Danh sách sẽ trở về trước lần thay đổi gần nhất. Liên kết sẽ đổi và bài nộp của học sinh mới thêm sẽ bị xóa."}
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
                  <SearchField
                    aria-label="Tìm học sinh"
                    placeholder="Tìm theo tên, mã học sinh hoặc nhóm…"
                    value={search}
                    onChange={(e) => setSearch(e.target.value)}
                  />
                  {filtered.length === 0 && (
                    <p role="status">
                      Không tìm thấy học sinh.{" "}
                      <Button variant="link" onClick={() => setSearch("")}>
                        Xóa tìm kiếm
                      </Button>
                    </p>
                  )}
                  <ul className="max-h-96 divide-y overflow-auto">
                    {filtered.map((s) => (
                      <li
                        key={s.code}
                        className="flex items-center justify-between gap-2 py-2 text-sm"
                      >
                        <div className="wrap-anywhere">
                          {s.name}
                          <p className="text-muted-foreground">
                            {s.code}
                            {s.group ? " · " + s.group : ""}
                          </p>
                        </div>
                        <div className="flex shrink-0 gap-1">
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
                <p className="text-sm text-muted-foreground">
                  Chưa có học sinh. Chọn Nhập từ Excel để thêm cả lớp hoặc Thêm
                  học sinh để nhập từng em.
                </p>
              )}
            </CardContent>
          </Card>
          <ClassSharing
            base={base}
            classCode={classCode}
            version={data.version}
          />
        </TabsContent>
        <TabsContent value="assign" keepMounted>
          {!data.students.length && (
            <Button variant="link" onClick={() => selectTab("roster")}>
              Quay lại thêm học sinh
            </Button>
          )}
          <Assignments
            key={data.version}
            base={base}
            classCode={classCode}
            students={data.students}
            onOpenPractice={onOpenPractice}
          />
        </TabsContent>
      </Tabs>
    </>
  );
}
