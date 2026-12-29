import { Field, FieldLabel } from "./ui/field";
import { useState } from "react";
import { Button } from "./ui/button";
import { Input } from "./ui/input";
import { Card } from "./ui/card";
import { Badge } from "./ui/badge";
import { FileUploader } from "./shared/FileUploader";
export default { title: "Core/Tài liệu" };
export function Basic() {
  return (
    <Card className="max-w-md p-6">
      <Badge variant="secondary">Xem trước</Badge>
      <Field>
        <FieldLabel htmlFor="class-name">Tên lớp</FieldLabel>
        <Input id="class-name" placeholder="Ví dụ 4C1" />
      </Field>
      <div className="flex flex-wrap gap-3">
        <Button>Lưu</Button>
        <Button variant="outline">Hủy</Button>
        <Button disabled>Đang lưu…</Button>
      </div>
    </Card>
  );
}
function Demo({ multiple = false, word = false, busy = false }) {
  const [files, set] = useState<File[]>([]);
  return (
    <Card className="max-w-xl p-5">
      <FileUploader
        label={word ? "Mẫu Word" : multiple ? "Giáo án" : "PPCT"}
        extension={word ? ".docx" : ".pdf"}
        multiple={multiple}
        busy={busy}
        files={files}
        onFilesChange={set}
      />
    </Card>
  );
}
export const PPCT = () => <Demo />;
export const LessonPlans = () => <Demo multiple />;
export const Template = () => <Demo word />;
export const Processing = () => <Demo busy />;
