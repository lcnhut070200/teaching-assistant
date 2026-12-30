import { Empty, EmptyHeader, EmptyMedia, EmptyTitle } from "../ui/empty";
import { Input } from "../ui/input";
import { FieldError, FieldDescription } from "../ui/field";
import { Spinner } from "../ui/spinner";
import { Item } from "../ui/item";
import { useId, useState } from "react";
import { FileText, X, CloudUpload } from "lucide-react";
import { Button } from "../ui/button";
import { cn } from "../../lib/utils";

type Props = {
  label: string;
  extension: ".docx,.pdf" | ".pdf" | ".docx" | ".xlsx" | ".csv";
  multiple?: boolean;
  maxMB?: number;
  busy?: boolean;
  files: File[];
  onFilesChange: (files: File[]) => void;
};

export function FileUploader({
  label,
  extension,
  multiple = false,
  maxMB = 25,
  busy = false,
  files,
  onFilesChange,
}: Props) {
  const id = useId();
  const [error, setError] = useState("");
  const [drag, setDrag] = useState(false);
  function choose(next: File[]) {
    if (busy || !next.length) return;
    if (!multiple && next.length > 1) return setError("Chỉ chọn một tệp.");
    const wrong = next.find(
      (f) =>
        !extension
          .split(",")
          .some((ext) => f.name.toLowerCase().endsWith(ext)) ||
        !f.size ||
        f.size > maxMB * 1024 * 1024,
    );
    if (wrong)
      return setError(
        wrong.name +
          " không hợp lệ. Chọn tệp " +
          extension +
          " có nội dung, tối đa " +
          maxMB +
          " MB.",
      );
    const all = multiple ? [...files, ...next] : next;
    if (new Set(all.map((f) => f.name)).size < all.length)
      return setError(
        "Tên tệp đã có trong danh sách. Hãy đổi tên hoặc bỏ tệp cũ.",
      );
    setError("");
    onFilesChange(all);
  }
  return (
    <div aria-busy={busy} className="min-w-0">
      <Empty
        className={cn(
          "relative border border-input transition-colors focus-within:border-ring focus-within:ring-3 focus-within:ring-ring/50",
          !busy && "hover:bg-muted/50",
          drag && "bg-muted border-primary",
          error && "border-destructive",
        )}
        onDragOver={(e) => {
          e.preventDefault();
          if (!busy) setDrag(true);
        }}
        onDragLeave={() => setDrag(false)}
        onDrop={(e) => {
          e.preventDefault();
          setDrag(false);
          choose(Array.from(e.dataTransfer.files));
        }}
      >
        <Input
          type="file"
          aria-label={label}
          aria-describedby={error ? id + " " + id + "-error" : id}
          aria-invalid={!!error}
          disabled={busy}
          accept={extension}
          multiple={multiple}
          className="absolute inset-0 size-full cursor-pointer opacity-0 disabled:opacity-0"
          onChange={(e) => {
            choose(Array.from(e.target.files ?? []));
            e.target.value = "";
          }}
        />
        <EmptyHeader>
          <EmptyMedia variant="icon">
            {busy ? <Spinner aria-hidden /> : <CloudUpload />}
          </EmptyMedia>
          <EmptyTitle role="status">
            {busy ? (
              "Đang xử lý…"
            ) : (
              <>
                <span className="text-primary underline underline-offset-4">
                  {files.length && !multiple ? "Thay tệp" : "Chọn tệp"}
                </span>{" "}
                hoặc kéo thả vào đây
              </>
            )}
          </EmptyTitle>
          <FieldDescription id={id}>
            {extension
              .split(",")
              .map((ext) => ext.slice(1).toUpperCase())
              .join(" / ")}{" "}
            · {multiple ? "Nhiều tệp" : "Một tệp"} · Tối đa {maxMB} MB/tệp
          </FieldDescription>
        </EmptyHeader>
      </Empty>
      {error && (
        <FieldError id={id + "-error"} className="mt-2 wrap-anywhere">
          {error}
        </FieldError>
      )}
      <ul aria-live="polite">
        {files.map((f, i) => (
          <Item
            render={<li />}
            variant="outline"
            key={f.name}
            className="mt-3 flex-nowrap gap-3 p-2"
          >
            <FileText size={18} className="shrink-0 text-primary" />
            <span className="grow wrap-anywhere">{f.name}</span>
            <Button
              type="button"
              disabled={busy}
              variant="ghost"
              size="icon"
              aria-label={"Bỏ " + f.name}
              onClick={() => {
                setError("");
                onFilesChange(files.filter((_, index) => index !== i));
              }}
            >
              <X />
            </Button>
          </Item>
        ))}
      </ul>
    </div>
  );
}
