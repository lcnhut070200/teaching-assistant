import { useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Star } from "lucide-react";
import { api } from "./lib/api";
import { Checkbox } from "./components/ui/checkbox";
import { Label } from "./components/ui/label";
import { Button, buttonVariants } from "./components/ui/button";
import { Section, focusInSection } from "./components/shared/Section";
import { Notice } from "./Notice";
import type { SetItem } from "./Practice";
import { BonusEditor } from "./BonusEditor";
import {
  describeScale,
  editable,
  inspect,
  points,
  standard,
  type Rows,
} from "./bonusRules";

export function validBonus(form: HTMLFormElement) {
  const invalid = form.querySelector<HTMLElement>(
    '[data-bonus] [aria-invalid="true"]',
  );
  if (invalid) focusInSection(invalid);
  return !invalid;
}

export function BonusOption({
  base,
  onEdit,
}: {
  base: string;
  onEdit?: () => void;
}) {
  const [enabled, toggle] = useState(false);
  const [rows, setRows] = useState<Rows>(() => editable(standard));
  return (
    <div data-bonus="" className="grid min-w-0 gap-2 sm:max-w-xl">
      <Label className="min-h-10 leading-5">
        <Checkbox
          name="bonus"
          value="1"
          checked={enabled}
          onCheckedChange={(v) => {
            toggle(v);
            onEdit?.();
          }}
        />
        Cộng điểm ôn tập vào sổ theo dõi
      </Label>
      {enabled && (
        <BonusEditor
          base={base}
          rows={rows}
          change={(v) => {
            setRows(v);
            onEdit?.();
          }}
        />
      )}
    </div>
  );
}

type Preview = {
  impact: {
    id: number;
    code: string;
    name: string;
    before: number;
    after: number;
  }[];
  confirmation: string;
};
type Change = {
  enabled: boolean;
  rows: Rows;
  revision?: string;
  confirmation?: string;
};

export function BonusSettings({ item, base }: { item: SetItem; base: string }) {
  const client = useQueryClient();
  const initial = item.bonusRules ?? standard;
  const [edit, setEdit] = useState<Change>();
  const [preview, setPreview] = useState<Preview & Change>();
  const [message, setMessage] = useState("");
  const mutation = useMutation({
    mutationFn: async (change: Change) => {
      const body = new FormData();
      body.set("action", "bonus");
      body.set("id", String(item.id));
      body.set("bonus", change.enabled ? "1" : "0");
      body.set("bonusRules", JSON.stringify(change.rows));
      if (change.revision) body.set("revision", change.revision);
      if (change.confirmation) body.set("confirmation", change.confirmation);
      return api<Preview | { sets: SetItem[] }>(base + "practice/", body);
    },
    onSuccess: (data, change) => {
      if ("impact" in data) {
        setPreview({ ...change, ...data });
        setMessage(
          change.confirmation
            ? "Kết quả vừa thay đổi. Hãy kiểm tra lại trước khi áp dụng."
            : "",
        );
        return;
      }
      setPreview(undefined);
      setEdit(undefined);
      setMessage(
        change.enabled
          ? "Đã lưu thang điểm cho lớp " + item.classCode + "."
          : "Đã tắt điểm cộng. Các lượt nộp được giữ nguyên.",
      );
      client.setQueryData([base + "practice/"], data);
      void client.invalidateQueries({
        predicate: (q) =>
          ["practice/", "notebook/"].some((s) =>
            String(q.queryKey[0]).startsWith(base + s),
          ),
      });
    },
  });
  const pending = mutation.isPending;
  const current = {
    rows: editable(initial),
    enabled: !item.bonusEnabled,
    revision: item.bonusRevision,
  };
  const up = preview?.impact.filter((p) => p.after > p.before).length ?? 0;
  const down = preview?.impact.filter((p) => p.after < p.before).length ?? 0;
  const submit = (change: Change) => {
    setMessage("");
    mutation.mutate(change);
  };
  return (
    <Section
      title="Điểm cộng ôn tập"
      summary={item.bonusEnabled ? "Đang bật" : "Đang tắt"}
      icon={Star}
    >
      {preview ? (
        <div className="grid gap-3">
          <Notice
            tone="warning"
            title={
              "Kiểm tra " +
              preview.impact.length +
              " học sinh đã nộp · " +
              item.classCode
            }
          >
            {message && <strong>{message}</strong>}
            <p>
              {preview.enabled
                ? describeScale(inspect(preview.rows).scale!)
                : "Tắt điểm cộng của bài này."}
            </p>
            <p>
              {up} tăng · {down} giảm · {preview.impact.length - up - down} giữ
              nguyên. Điểm bài làm gốc được giữ nguyên.
            </p>
          </Notice>
          <ul
            tabIndex={0}
            className="max-h-60 divide-y overflow-y-auto rounded-lg focus-visible:outline-2 focus-visible:outline-ring"
            aria-label="Điểm cộng trước và sau"
          >
            {preview.impact.map((p) => (
              <li
                key={p.id}
                className="flex flex-wrap items-center justify-between gap-2 py-2"
              >
                <span>
                  {p.name} · {p.code}
                </span>
                <strong className={p.after < p.before ? "text-error" : ""}>
                  +{points(p.before)} → +{points(p.after)}
                  {p.after < p.before ? " (giảm)" : ""}
                </strong>
              </li>
            ))}
          </ul>
          <div className="flex flex-wrap gap-2">
            <Button
              variant="outline"
              disabled={pending}
              onClick={() => {
                setPreview(undefined);
                setMessage("");
                mutation.reset();
              }}
            >
              Hủy
            </Button>
            <Button disabled={pending} onClick={() => submit(preview)}>
              Áp dụng và tính lại
            </Button>
          </div>
        </div>
      ) : edit ? (
        <div className="grid min-w-0 gap-3 sm:max-w-xl">
          <BonusEditor
            base={base}
            rows={edit.rows}
            change={(rows) => setEdit({ ...edit, rows })}
          />
          <p>
            {item.bonusEnabled ? "Áp dụng" : "Bật điểm cộng"} riêng cho lớp{" "}
            {item.classCode}, kể cả các lượt đã nộp.
          </p>
          <div className="flex flex-wrap gap-2">
            <Button
              variant="outline"
              disabled={pending}
              onClick={() => {
                setEdit(undefined);
                mutation.reset();
              }}
            >
              Hủy
            </Button>
            <Button
              disabled={pending || !inspect(edit.rows).scale}
              onClick={() => submit(edit)}
            >
              {item.submitted ? "Xem thay đổi" : "Lưu và áp dụng"}
            </Button>
          </div>
        </div>
      ) : (
        <>
          <p>
            <strong>
              {item.bonusEnabled ? "Lượt tốt nhất /10" : "Khi bật"}
            </strong>{" "}
            · {describeScale(initial)}
          </p>
          <p className="text-muted-foreground">
            Chỉ cộng phần tăng thêm khi tiến bộ. Tắt để loại bài này khỏi tổng
            và giữ nguyên các lượt nộp.
          </p>
          <div className="flex flex-wrap gap-2">
            <Button
              className="max-sm:grow"
              variant="outline"
              disabled={pending}
              onClick={() => {
                setMessage("");
                mutation.reset();
                setEdit({ ...current, enabled: true });
              }}
            >
              Chỉnh thang điểm
            </Button>
            <Button
              className="max-sm:grow"
              variant={item.bonusEnabled ? "destructive" : "outline"}
              disabled={pending}
              onClick={() => submit(current)}
            >
              {item.bonusEnabled ? "Tắt điểm cộng" : "Bật điểm cộng"}
            </Button>
            <a
              className={buttonVariants({
                variant: "outline",
                className: "max-sm:grow",
              })}
              href={
                "/students?" +
                new URLSearchParams({
                  year: base.split("/")[1],
                  class: item.classCode,
                  section: "notebook",
                })
              }
            >
              Mở sổ theo dõi
            </a>
          </div>
        </>
      )}
      {mutation.error && (
        <Notice tone="error" title="Chưa lưu được cài đặt">
          {mutation.error.message}
        </Notice>
      )}
      {message && !preview && <p role="status">{message}</p>}
    </Section>
  );
}
