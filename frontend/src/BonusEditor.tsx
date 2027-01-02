import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Plus, Trash2, Bookmark } from "lucide-react";
import { api } from "./lib/api";
import { Button } from "./components/ui/button";
import { Input } from "./components/ui/input";
import { Label } from "./components/ui/label";
import {
  Select,
  SelectTrigger,
  SelectValue,
  SelectContent,
  SelectItem,
} from "./components/ui/select";
import { Notice } from "./Notice";
import {
  standard,
  editable,
  inspect,
  describeScale,
  type Scale,
  type Rows,
} from "./bonusRules";

type Preset = { id: number; name: string; rules: Scale };
type Library = { presets: Preset[] };
export function BonusEditor({
  base,
  rows,
  change,
}: {
  base: string;
  rows: Rows;
  change: (rows: Rows) => void;
}) {
  const path = base + "bonus-presets/";
  const client = useQueryClient();
  const presets = useQuery({
    queryKey: [path],
    queryFn: () => api<Library>(path),
  });
  const [mode, setMode] = useState(() =>
    JSON.stringify(inspect(rows).scale) === JSON.stringify(standard)
      ? "default"
      : "custom",
  );
  const [naming, setNaming] = useState(false);
  const [name, setName] = useState("");
  const [deleting, setDeleting] = useState(false);
  const [message, notify] = useState("");
  const { scale, error, i: bad } = inspect(rows);
  const selected = presets.data?.presets.find((p) => String(p.id) === mode);
  const save = useMutation({
    mutationFn: (action: "save" | "delete") => {
      const body = new FormData();
      body.set("action", action);
      body.set("name", name);
      body.set("bonusRules", JSON.stringify(rows));
      if (selected) body.set("id", String(selected.id));
      return api<Library>(path, body);
    },
    onSuccess: (data, action) => {
      client.setQueryData([path], data);
      setDeleting(false);
      setNaming(false);
      setName("");
      setMode(
        action === "save"
          ? String(
              data.presets.find(
                (p) => p.name === name.trim().replace(/\s+/g, " "),
              )?.id ?? "custom",
            )
          : "custom",
      );
      notify(
        action === "save"
          ? "Đã lưu mẫu để dùng cho các bài khác."
          : "Đã xóa mẫu. Các bài đã giao vẫn giữ nguyên thang điểm.",
      );
    },
  });
  function update(next: Rows) {
    save.reset();
    notify("");
    change(next);
  }
  function pick(value: string | null) {
    if (!value) return;
    const p = presets.data?.presets.find((p) => String(p.id) === value);
    setMode(value);
    setNaming(false);
    setDeleting(false);
    update(
      value === "default" ? editable(standard) : p ? editable(p.rules) : rows,
    );
  }
  return (
    <div className="grid min-w-0 gap-3 text-sm">
      <Input type="hidden" name="bonusRules" value={JSON.stringify(rows)} />
      <div className="flex min-w-0 items-end gap-2">
        <div className="grid min-w-0 flex-1 gap-1.5">
          <span className="font-medium">Thang điểm cộng</span>
          <Select value={mode} onValueChange={pick} disabled={save.isPending}>
            <SelectTrigger
              aria-label="Thang điểm cộng"
              className="w-full min-w-0 data-[size=default]:h-10"
            >
              <SelectValue className="min-w-0">
                <span className="truncate">
                  {mode === "default"
                    ? "Mặc định"
                    : mode === "custom"
                      ? "Tùy chỉnh"
                      : (selected?.name ?? "Mẫu đã chọn")}
                </span>
              </SelectValue>
            </SelectTrigger>
            <SelectContent alignItemWithTrigger={false}>
              <SelectItem value="default">Mặc định</SelectItem>
              <SelectItem value="custom">Tùy chỉnh</SelectItem>
              {presets.data?.presets.map((p) => (
                <SelectItem key={p.id} value={String(p.id)}>
                  <span className="wrap-anywhere">Mẫu · {p.name}</span>
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        {selected && (
          <Button
            type="button"
            variant="destructive"
            aria-label="Xóa mẫu đã lưu"
            size="icon"
            disabled={save.isPending}
            onClick={() => setDeleting(true)}
          >
            <Trash2 />
          </Button>
        )}
      </div>
      {deleting && selected && (
        <Notice tone="warning" title={"Xóa mẫu “" + selected.name + "”?"}>
          Các bài đã giao vẫn giữ nguyên thang điểm.
          <div className="mt-2 flex flex-wrap gap-2">
            <Button
              type="button"
              variant="outline"
              onClick={() => setDeleting(false)}
            >
              Hủy
            </Button>
            <Button
              type="button"
              variant="destructive"
              disabled={save.isPending}
              onClick={() => save.mutate("delete")}
            >
              Xóa mẫu
            </Button>
          </div>
        </Notice>
      )}
      {mode === "custom" && (
        <>
          <p className="text-muted-foreground">
            Nhập các mức tăng dần. Bắt đầu từ 0 nếu muốn cộng điểm cho mọi em đã
            nộp bài.
          </p>
          <div className="grid grid-cols-[minmax(0,1fr)_minmax(0,1fr)_auto] items-center gap-2">
            <span className="font-medium">Từ điểm /10</span>
            <span className="font-medium">Cộng thêm</span>
            <span />
            {rows.map((row, i) => (
              <div key={i} className="contents">
                {row.map((v, j) => (
                  <Input
                    key={j}
                    className="h-10 tabular-nums"
                    disabled={save.isPending}
                    inputMode="decimal"
                    onKeyDown={(e) => {
                      if (e.key === "Enter") e.preventDefault();
                    }}
                    aria-invalid={bad === i}
                    aria-label={
                      (j ? "Điểm cộng mức " : "Từ điểm mức ") + (i + 1)
                    }
                    value={v}
                    onChange={(e) => {
                      const next: Rows = rows.map((r) => [...r]);
                      next[i][j] = e.target.value;
                      update(next);
                    }}
                  />
                ))}
                <Button
                  type="button"
                  size="icon"
                  variant="destructive"
                  aria-label={"Xóa mức " + (i + 1)}
                  disabled={rows.length === 1 || save.isPending}
                  onClick={() => update(rows.filter((_, index) => index !== i))}
                >
                  <Trash2 />
                </Button>
              </div>
            ))}
          </div>
          {error && (
            <p role="alert" className="text-error">
              {error}
            </p>
          )}
          <div className="flex flex-wrap gap-2">
            <Button
              type="button"
              variant="outline"
              disabled={rows.length >= 100 || save.isPending}
              onClick={() => update([...rows, ["", ""]])}
            >
              <Plus />
              Thêm mức điểm
            </Button>
            <Button
              type="button"
              variant="outline"
              disabled={save.isPending}
              onClick={() => pick("default")}
            >
              Khôi phục mặc định
            </Button>
          </div>
        </>
      )}
      {scale && (
        <div className="grid gap-1 rounded-lg bg-muted p-3">
          <strong className="tabular-nums">{describeScale(scale)}</strong>
          <p>
            Chỉ tính mức cao nhất của lượt tốt nhất trên thang 10. Làm lại chỉ
            cộng phần tăng thêm.
          </p>
        </div>
      )}
      {selected && !deleting && (
        <Button
          className="w-fit"
          type="button"
          variant="outline"
          disabled={save.isPending}
          onClick={() => pick("custom")}
        >
          Tùy chỉnh cho bài này
        </Button>
      )}
      {mode === "custom" &&
        (naming ? (
          <div className="grid gap-2">
            <Label className="grid gap-2">
              Tên mẫu
              <Input
                className="h-10"
                maxLength={60}
                disabled={save.isPending}
                placeholder="Ví dụ, Bài tập về nhà"
                value={name}
                onChange={(e) => {
                  setName(e.target.value);
                  save.reset();
                }}
                onKeyDown={(e) => {
                  if (e.key === "Enter") e.preventDefault();
                }}
              />
            </Label>
            <div className="flex flex-wrap gap-2">
              <Button
                type="button"
                variant="outline"
                disabled={!scale || !name.trim() || save.isPending}
                onClick={() => save.mutate("save")}
              >
                Lưu mẫu
              </Button>
              <Button
                type="button"
                variant="ghost"
                disabled={save.isPending}
                onClick={() => {
                  setNaming(false);
                  save.reset();
                }}
              >
                Hủy lưu mẫu
              </Button>
            </div>
          </div>
        ) : (
          <Button
            className="w-fit"
            type="button"
            variant="outline"
            disabled={!scale}
            onClick={() => setNaming(true)}
          >
            <Bookmark />
            Lưu làm mẫu
          </Button>
        ))}
      {presets.isError && (
        <Notice tone="warning" title="Chưa tải được mẫu">
          <Button
            type="button"
            variant="outline"
            onClick={() => void presets.refetch()}
          >
            Thử lại
          </Button>
        </Notice>
      )}
      {save.error && (
        <Notice tone="error" title="Chưa cập nhật được mẫu">
          {save.error.message}
        </Notice>
      )}
      {message && <p role="status">{message}</p>}
    </div>
  );
}
