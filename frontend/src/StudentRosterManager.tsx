import { Tabs, TabsList, TabsTrigger, TabsContent } from "./components/ui/tabs";
import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Download, Pencil, Trash2, Undo2 } from "lucide-react";
import { api } from "./lib/api";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "./components/ui/dialog";
import { Button } from "./components/ui/button";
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
import { Announcements } from "./Announcements";
import { Choice } from "./Schedule";
import { FileUploader } from "./components/shared/FileUploader";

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
      <div className="flex flex-wrap items-center justify-between gap-4">
        <h1 className="text-2xl font-semibold">Quản lý lớp học</h1>
        {classCode && (
          <Choice
            label="Lớp học"
            options={classes.map((c) => "Lớp " + c)}
            value={classes.indexOf(classCode)}
            change={(i) => onClassChange(classes[i])}
          />
        )}
      </div>
      {classCode ? (
        <ClassRoster
          key={classCode}
          base={base}
          classCode={classCode}
          onOpenPractice={onOpenPractice}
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
}: {
  base: string;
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
  const [student, setStudent] = useState(empty);
  const [manual, setManual] = useState(false);
  const [edit, setEdit] = useState(false);
  const [replace, setReplace] = useState(false);
  const [approved, setApproved] = useState(false);
  const [preview, setPreview] = useState<Preview>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [pending, setPending] = useState<"undo" | "clear">();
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
    setPreview(undefined);
    setApproved(false);
    setError("");
    setNotice("");
    setPending(undefined);
    setRemoval(undefined);
  }
  function switchMode(next: boolean, item?: Student) {
    reset();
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
  const problems =
    preview?.rows.filter((r) => r.issues.length || r.warnings?.length) ?? [];
  const removals =
    preview?.rows.filter((r) => r.status === "removed").length ?? 0;
  return (
    <>
      <Tabs defaultValue={["news","assign"].find(t=>t===new URL(location.href).searchParams.get("section"))??"roster"} onValueChange={value=>{const url=new URL(location.href);url.searchParams.set("section",value);history.replaceState(history.state,"",url)}} className="min-w-0 gap-4">
        <TabsList
          aria-label={"Quản lý lớp " + classCode}
          className="w-full min-h-11"
        >
          <TabsTrigger value="roster">Học sinh</TabsTrigger>
          <TabsTrigger value="assign">Bài tập</TabsTrigger>
          <TabsTrigger value="news">Thông báo</TabsTrigger>
        </TabsList>
        <TabsContent
          value="roster"
          keepMounted
          className="grid min-w-0 gap-4 [&[hidden]]:hidden"
        >
          <h2 className="font-semibold text-lg">
            Quản lý học sinh · Lớp {classCode}
          </h2>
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
          {error && !removal && (
            <Notice tone="error" title="Không thể cập nhật danh sách">
              {error}
            </Notice>
          )}
          {notice && <Notice tone="success" title={notice} />}
          <Card className="min-w-0">
            <CardHeader className="flex flex-wrap items-center justify-between gap-3">
              <CardTitle>
                {preview
                  ? "Xem trước"
                  : edit
                    ? "Chỉnh sửa học sinh"
                    : manual
                      ? "Thêm học sinh"
                      : "Nhập danh sách Excel"}{" "}
                · {classCode}
              </CardTitle>
              {!preview && (
                <Button
                  variant="outline"
                  disabled={busy}
                  onClick={() => switchMode(!manual)}
                >
                  {manual ? "Nhập từ Excel" : "Nhập thủ công"}
                </Button>
              )}
            </CardHeader>
            <CardContent className="grid min-w-0 gap-4">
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
                              [...r.issues, ...(r.warnings ?? [])].join(" · "),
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
                              setStudent({ ...student, [key]: e.target.value })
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
                          sinh và nhóm. Không nhập ngày sinh, địa chỉ hoặc định
                          danh cá nhân. Định dạng mã là văn bản để giữ số 0 ở
                          đầu.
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
            </CardContent>
          </Card>
          <Card className="min-w-0">
            <CardHeader className="flex flex-wrap items-center justify-between gap-3">
              <CardTitle>
                Danh sách lớp {classCode} · {data.students.length}
              </CardTitle>
              {!preview && !pending && (
                <div className="flex flex-wrap gap-2">
                  {data.canUndo && (
                    <Button
                      variant="outline"
                      disabled={busy}
                      onClick={() => setPending("undo")}
                    >
                      <Undo2 />
                      Hoàn tác
                    </Button>
                  )}
                  {data.students.length > 0 && (
                    <Button
                      variant="outline"
                      disabled={busy}
                      onClick={() => setPending("clear")}
                    >
                      Xóa danh sách
                    </Button>
                  )}
                </div>
              )}
            </CardHeader>
            <CardContent>
              {pending && !preview && (
                <Notice
                  tone="warning"
                  title={
                    pending === "undo"
                      ? "Hoàn tác thay đổi danh sách gần nhất? Liên kết sẽ đổi và bài nộp của học sinh mới thêm sẽ bị xóa."
                      : "Xóa vĩnh viễn danh sách, bài tập và mọi bài nộp của lớp " +
                        classCode +
                        "?"
                  }
                >
                  <div className="flex gap-2">
                    <Button
                      variant="outline"
                      disabled={busy}
                      onClick={() => setPending(undefined)}
                    >
                      Hủy
                    </Button>
                    <Button disabled={busy} onClick={() => submit(pending)}>
                      Xác nhận
                    </Button>
                  </div>
                </Notice>
              )}
              {data.students.length ? (
                <ul className="max-h-96 divide-y overflow-auto">
                  {data.students.map((s) => (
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
                          disabled={busy || !!preview}
                          aria-label={"Sửa " + s.name}
                          onClick={() => {
                            switchMode(true, s);
                            window.scrollTo(0, 0);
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
              ) : (
                <p className="text-sm text-muted-foreground">
                  Chưa có học sinh.
                </p>
              )}
            </CardContent>
          </Card>
        </TabsContent>
        <TabsContent value="news" keepMounted>
          {!data.students.length && (
            <p>Thêm học sinh để gửi thông báo cho lớp.</p>
          )}
          {!!data.students.length && (
            <Announcements
              key={data.version}
              base={base}
              classCode={classCode}
            />
          )}
        </TabsContent>
        <TabsContent value="assign" keepMounted>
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
