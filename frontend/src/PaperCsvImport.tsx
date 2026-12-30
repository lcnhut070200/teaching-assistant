import { useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import type { PaperData } from "./PaperResults";
import { api } from "./lib/api";
import { FileUploader } from "./components/shared/FileUploader";
import { Button } from "./components/ui/button";
import { Checkbox } from "./components/ui/checkbox";
import { Card, CardContent, CardHeader, CardTitle } from "./components/ui/card";
import {
  Table,
  TableBody,
  TableCell,
  TableRow,
  TableHeader,
  TableHead,
} from "./components/ui/table";
import { Label } from "./components/ui/label";
import { Notice } from "./Notice";
type Row = {
  row: number;
  code: string;
  name: string;
  score: number | string;
  maxScore: number;
  comment: string;
  errors: string[];
  existing: boolean;
  answers: { question: number; answer: string }[];
};
type Data = { rows: Row[]; token: string; ready: boolean };
type Props = {
  path: string;
  students: readonly { code: string }[];
  total: number;
  dirty: boolean;
  disabled: boolean;
  busy: boolean;
  setBusy: (value: boolean) => void;
  onSuccess: () => void;
};

function downloadTemplate(students: Props["students"], total: number) {
  const rows = students.map(({ code }) => {
    const safeCode = /^[=+@-]/.test(code.trim()) ? "" : code;
    return '"' + safeCode.replaceAll('"', '""') + '",,' + total + ",";
  });
  const url = URL.createObjectURL(
    new Blob(
      ["\ufeffstudent_code,score,max_score,comment\r\n", rows.join("\r\n")],
      { type: "text/csv;charset=utf-8" },
    ),
  );
  const a = document.createElement("a");
  a.href = url;
  a.download = "mau-diem-bai-giay.csv";
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function PaperCsvImport({
  path,
  students,
  total,
  dirty,
  disabled,
  busy,
  setBusy,
  onSuccess,
}: Props) {
  const client = useQueryClient();
  const [files, setFiles] = useState<File[]>([]);
  const [preview, setPreview] = useState<Data>();
  const [approved, setApproved] = useState(false);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState(false);
  const valid =
    !!preview?.ready &&
    !!preview.token &&
    !!preview.rows.length &&
    preview.rows.every((r) => !r.errors.length);
  const updates = preview?.rows.filter((r) => r.existing).length ?? 0;
  function reset(next: File[]) {
    setFiles(next);
    setApproved(false);
    setSuccess(false);
    setError("");
    setPreview(undefined);
  }
  async function post(action: "preview_csv" | "confirm_csv") {
    if (disabled || dirty || !files.length) return;
    setBusy(true);
    setError("");
    setSuccess(false);
    try {
      const b = new FormData();
      b.set("action", action);
      if (action === "preview_csv") {
        b.set("file", files[0]);
        setPreview(await api<Data>(path, b));
        setApproved(false);
      } else if (valid && approved) {
        b.set("token", preview.token);
        b.set("approved", "yes");
        const data = await api<PaperData>(path, b);
        client.setQueryData([path], data);
        onSuccess();
        reset([]);
        setSuccess(true);
      }
    } catch (e) {
      setError((e as Error).message);
      setApproved(false);
    } finally {
      setBusy(false);
    }
  }
  return (
    <Card className="min-w-0" role="region" aria-label="Nhập điểm từ CSV">
      <CardHeader>
        <CardTitle>Nhập điểm từ CSV</CardTitle>
      </CardHeader>
      <CardContent className="grid gap-3 min-w-0">
        {dirty && (
          <Notice tone="warning" title="Có thay đổi chưa lưu">
            Lưu hoặc hủy thay đổi nhập tay trước khi nhập CSV.
          </Notice>
        )}
        {!preview && (
          <FileUploader
            label="Tệp điểm CSV"
            extension=".csv"
            maxMB={2}
            files={files}
            onFilesChange={reset}
            busy={busy}
          />
        )}
        {error && (
          <Notice tone="error" title="Không thể nhập CSV">
            {error}
          </Notice>
        )}
        {success && <Notice tone="success" title="Đã nhập điểm từ CSV." />}
        {preview && (
          <>
            <p className="wrap-anywhere" role="status">
              {files[0].name} ·{preview.rows.length} dòng ·{" "}
              {preview.ready ? "Sẵn sàng xác nhận" : "Có lỗi cần sửa"}
            </p>
            {!valid ? (
              <Notice tone="error" title="Chưa thể nhập điểm">
                Hủy xem trước, sửa các dòng lỗi rồi chọn lại tệp. Chưa có điểm
                nào được lưu.
              </Notice>
            ) : (
              updates > 0 && (
                <Notice
                  tone="warning"
                  title={updates + " dòng sẽ thay thế điểm đã lưu"}
                >
                  Nhận xét trống sẽ xóa nhận xét cũ.
                </Notice>
              )
            )}
            <div className="min-w-0 max-h-64 overflow-auto" tabIndex={0}>
              <Table>
                <TableHeader>
                  <TableRow>
                    {[
                      "Dòng",
                      "Mã",
                      "Học sinh",
                      "Điểm",
                      "Nhận xét và câu trả lời",
                      "Trạng thái",
                    ].map((h) => (
                      <TableHead key={h}>{h}</TableHead>
                    ))}
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {preview.rows.map((r) => (
                    <TableRow key={r.row}>
                      <TableCell>{r.row}</TableCell>
                      <TableCell>{r.code}</TableCell>
                      <TableCell>{r.name}</TableCell>
                      <TableCell>
                        {r.score}/{r.maxScore}
                      </TableCell>
                      <TableCell className="min-w-36 max-w-72 whitespace-pre-wrap wrap-anywhere">
                        {r.comment || "—"}
                        {r.answers.map((a) => (
                          <p key={a.question}>
                            answer_{a.question} · {a.answer || "—"}
                          </p>
                        ))}
                      </TableCell>
                      <TableCell className="min-w-36 max-w-72 whitespace-normal wrap-anywhere">
                        {r.errors.length ? (
                          <span className="text-destructive">
                            {r.errors.join(" · ")}
                          </span>
                        ) : r.existing ? (
                          "Cập nhật"
                        ) : (
                          "Thêm mới"
                        )}
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
            <Label className="flex items-center gap-2">
              <Checkbox
                checked={approved}
                disabled={!valid || disabled || dirty}
                onCheckedChange={(v) => setApproved(v === true)}
              />{" "}
              Tôi đã kiểm tra các dòng và đồng ý lưu điểm.
            </Label>
            <Button
              onClick={() => void post("confirm_csv")}
              disabled={!valid || !approved || disabled || dirty}
            >
              Xác nhận nhập điểm
            </Button>
            <Button
              variant="outline"
              disabled={busy}
              onClick={() => reset(files)}
            >
              Hủy xem trước
            </Button>
          </>
        )}
        {!preview && (
          <p className="text-sm text-muted-foreground">
            CSV UTF-8, tối đa 2 MB và 500 dòng. Nhập điểm nguyên từ 0 đến{" "}
            {total}. Xóa dòng chưa nhập điểm. Giữ mã học sinh dạng văn bản trong
            Excel để không mất số 0 ở đầu. Không dùng công thức trong tệp.
          </p>
        )}
        {!preview && (
          <>
            <Button
              onClick={() => void post("preview_csv")}
              disabled={!files.length || disabled || dirty}
            >
              Xem trước CSV
            </Button>
            <Button
              variant="link"
              onClick={() => downloadTemplate(students, total)}
            >
              Tải mẫu CSV
            </Button>
          </>
        )}
      </CardContent>
    </Card>
  );
}
