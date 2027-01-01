import { Section } from "./components/shared/Section";
import { School } from "lucide-react";
import { Badge } from "./components/ui/badge";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "./components/ui/select";
import { useState } from "react";
import { useForm } from "@tanstack/react-form";
import { z } from "zod";
import { Pencil, Plus } from "lucide-react";
import type { Slot } from "./Schedule";
import { Button } from "./components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "./components/ui/dialog";
import {
  Field,
  FieldDescription,
  FieldError,
  FieldLabel,
} from "./components/ui/field";
import { Input } from "./components/ui/input";

type Props = {
  available?: string[];
  classYears?: Record<string, number[]>;
  savedTargets?: Record<string, number>;
  homeroom: string;
  setRoom: (code: string) => void;
  manage?: (code: string) => void;
  classesOnly?: boolean;
  targets: Record<string, number>;
  rows: Slot[];
  change: (targets: Record<string, number>, rows: Slot[]) => void;
};

export function Roster({
  targets,
  rows,
  change,
  classesOnly = false,
  available = [],
  classYears,
  savedTargets,
  homeroom,
  setRoom,
  manage,
}: Props) {
  const [editing, setEditing] = useState<string | null>(null);
  const classes = Object.keys(targets).sort((a, b) =>
    a.localeCompare(b, "vi", { numeric: true }),
  );
  const reusable = available.filter(
    (c) => !classes.some((n) => n.toUpperCase() === c.toUpperCase()),
  );
  const grades = [...new Set(classes.map((name) => name[0]))];
  const counts = new Map<string, number>();
  for (const row of rows) counts.set(row[3], (counts.get(row[3]) ?? 0) + 1);
  return (
    <Section title="Lớp học" summary={classes.length + " lớp"} icon={School}>
      <div>
        {classesOnly && (
          <Button
            type="button"
            variant="outline"
            onClick={() => setEditing("")}
          >
            <Plus aria-hidden />
            Thêm lớp
          </Button>
        )}
      </div>
      {(!classesOnly || !classes.length || !manage) && (
        <p className="text-sm text-muted-foreground">
          {!classesOnly
            ? "Chọn tên lớp để nhập số tiết mỗi tuần theo phân phối chương trình. Các lớp cùng khối dùng chung số tiết."
            : classes.length
              ? "Lưu lớp học trước khi thêm học sinh."
              : "Chọn “Thêm lớp” để tạo lớp hoặc dùng lại tên lớp có sẵn."}
        </p>
      )}
      {grades.map((grade) => (
        <div
          key={grade}
          className={
            classesOnly
              ? "grid gap-2 sm:grid-cols-[4rem_minmax(0,1fr)]"
              : "flex flex-wrap items-center gap-2"
          }
        >
          <span
            className={
              classesOnly
                ? "text-sm font-medium sm:pt-4"
                : "text-sm font-medium"
            }
          >
            Khối {grade}
          </span>
          <div
            className={
              classesOnly
                ? "grid min-w-0 gap-2 sm:grid-cols-[repeat(auto-fill,minmax(min(100%,21rem),1fr))]"
                : "contents"
            }
          >
            {classes
              .filter((name) => name[0] === grade)
              .map((name) => {
                const count = counts.get(name) ?? 0;
                const target = targets[name];
                if (classesOnly)
                  return (
                    <div
                      key={name}
                      className="flex flex-wrap gap-2 rounded-xl border p-2 items-center"
                    >
                      <Button
                        type="button"
                        variant="outline"
                        aria-label={"Sửa lớp " + name}
                        onClick={() => setEditing(name)}
                      >
                        {name}
                        <Pencil aria-hidden />
                      </Button>
                      <Badge
                        variant={homeroom === name ? "default" : "secondary"}
                      >
                        {homeroom === name ? "Chủ nhiệm" : "Bộ môn"}
                      </Badge>
                      {manage && (
                        <Button
                          type="button"
                          variant="link"
                          className="ml-auto"
                          onClick={() => manage(name)}
                        >
                          Quản lý học sinh
                        </Button>
                      )}
                    </div>
                  );
                return (
                  <Button
                    type="button"
                    key={name}
                    variant={count === target ? "secondary" : "outline"}
                    aria-label={"Sửa lớp " + name}
                    aria-describedby={
                      classesOnly ? undefined : "roster-" + name
                    }
                    onClick={() => setEditing(name)}
                  >
                    {name}{" "}
                    {!classesOnly && (
                      <span id={"roster-" + name} className="tabular-nums">
                        {target ? `${count}/${target}` : "Chưa xếp lịch"}
                      </span>
                    )}
                    <Pencil aria-hidden />
                  </Button>
                );
              })}
          </div>
        </div>
      ))}
      <Dialog
        open={editing !== null}
        onOpenChange={(open) => {
          if (!open) setEditing(null);
        }}
      >
        {editing !== null && (
          <ClassForm
            classesOnly={classesOnly}
            savedTargets={savedTargets}
            targets={targets}
            rows={rows}
            change={change}
            available={reusable}
            classYears={classYears}
            homeroom={homeroom}
            setRoom={setRoom}
            original={editing}
            close={() => setEditing(null)}
          />
        )}
      </Dialog>
    </Section>
  );
}

type Direct = {
  save: (name: string, primary: boolean) => void;
  remove: () => void;
  deleting: boolean;
  busy: boolean;
  error?: string;
  reset: () => void;
};

type ClassFormProps = Omit<Props, "setRoom" | "change"> & {
  original: string;
  close: () => void;
} & (
    | { direct: Direct; setRoom?: never; change?: never }
    | { direct?: undefined; setRoom: Props["setRoom"]; change: Props["change"] }
  );

export function ClassForm({
  direct,
  savedTargets,
  classesOnly,
  targets,
  rows,
  change,
  original,
  homeroom,
  setRoom,
  available = [],
  classYears,
  close,
}: ClassFormProps) {
  const [primary, setPrimary] = useState(!!original && original === homeroom);
  const locked = !!homeroom && homeroom !== original;
  const [deleting, setDeleting] = useState(direct?.deleting ?? false);
  const busy = direct?.busy ?? false;
  const savedName =
    !!classesOnly && !direct && Object.hasOwn(savedTargets ?? {}, original);
  const count = rows.filter((row) => row[3] === original).length;
  const quotaFor = (grade: string) =>
    Object.entries(targets).find(([name]) => name[0] === grade)?.[1];
  const schema = z.object({
    name: z
      .string()
      .trim()
      .regex(
        /^[1-5][\p{L}\p{N}_.-]{1,15}$/u,
        "Nhập tên lớp bắt đầu bằng khối 1–5, ví dụ 4C1.",
      )
      .refine(
        (name) =>
          !Object.keys(targets).some(
            (other) =>
              other !== original && other.toUpperCase() === name.toUpperCase(),
          ),
        "Tên lớp đã có trong danh sách.",
      ),
    quota: classesOnly
      ? z.string()
      : z
          .string()
          .regex(/^(?:[0-9]|[1-5]\d|60)$/, "Nhập số nguyên từ 0 đến 60."),
  });
  const form = useForm({
    defaultValues: {
      name: original,
      quota: targets[original] !== undefined ? String(targets[original]) : "",
    },
    validators: { onChange: schema },
    onSubmitInvalid: () =>
      requestAnimationFrame(() =>
        document
          .querySelector<HTMLInputElement>(
            '[role="dialog"] input[aria-invalid=true]',
          )
          ?.focus(),
      ),
    onSubmit: ({ value }) => {
      const name = savedName ? original : value.name.trim();
      if (direct) {
        if (!busy) direct.save(name, primary);
        return;
      }
      const next = { ...targets };
      if (classesOnly && !locked) setRoom(primary ? name : "");
      delete next[original];
      next[name] = classesOnly ? (targets[name] ?? 0) : Number(value.quota);
      if (!classesOnly)
        for (const other of Object.keys(next))
          if (other[0] === name[0]) next[other] = next[name];
      change(
        next,
        !classesOnly && next[name] === 0
          ? rows.filter((row) => row[3][0] !== name[0])
          : rows.map((row) =>
              row[3] === original ? [row[0], row[1], row[2], name] : row,
            ),
      );
      close();
    },
  });
  function remove() {
    if (direct) return direct.remove();
    if (original === homeroom) setRoom("");
    const next = { ...targets };
    delete next[original];
    change(
      next,
      rows.filter((row) => row[3] !== original),
    );
    close();
  }
  if (deleting)
    return (
      <DialogContent showCloseButton={!busy}>
        <DialogHeader>
          <DialogTitle>Lưu trữ lớp {original}?</DialogTitle>
          <DialogDescription>
            {direct
              ? "Lớp sẽ được gỡ khỏi năm học. Học sinh không thể dùng liên kết cũ. Danh sách học sinh và kết quả vẫn được lưu. "
              : "Khi lưu thay đổi, lớp đã lưu sẽ chuyển vào kho lưu trữ. Liên kết học sinh cũ sẽ ngừng hoạt động. "}
            Các tiết của lớp trong báo giảng tuần sẽ được gỡ.{" "}
            {count > 0 && `Lịch năm học sẽ bỏ ${count} tiết của lớp này.`}
          </DialogDescription>
        </DialogHeader>
        {direct?.error && (
          <p className="text-sm text-destructive" role="alert">
            {direct.error}
          </p>
        )}
        <DialogFooter>
          <Button
            type="button"
            variant="outline"
            disabled={busy}
            onClick={() => {
              if (direct?.deleting) return close();
              direct?.reset();
              setDeleting(false);
            }}
          >
            Hủy
          </Button>
          <Button
            type="button"
            variant="destructive"
            disabled={busy}
            onClick={remove}
          >
            Xác nhận lưu trữ
          </Button>
        </DialogFooter>
      </DialogContent>
    );
  return (
    <DialogContent
      mobileFull
      showCloseButton={!busy}
      className="max-h-[90dvh] overflow-y-auto"
    >
      <DialogHeader>
        <DialogTitle>
          {original ? "Sửa lớp " + original : "Thêm lớp"}
        </DialogTitle>
        <DialogDescription>
          {classesOnly
            ? "Chữ số đầu của tên lớp xác định khối. Ví dụ, 4C1 thuộc khối 4."
            : "Các lớp cùng khối có cùng số tiết mỗi tuần."}
        </DialogDescription>
      </DialogHeader>
      <form
        className="grid gap-4"
        noValidate
        onSubmit={(e) => {
          e.preventDefault();
          e.stopPropagation();
          void form.handleSubmit();
        }}
      >
        {classesOnly && !original && available.length > 0 && (
          <Field>
            <FieldLabel htmlFor="reuse">
              Dùng lại tên lớp từ năm học khác
            </FieldLabel>
            <Select
              disabled={busy}
              onValueChange={(v) => {
                direct?.reset();
                if (v) form.setFieldValue("name", String(v));
              }}
            >
              <SelectTrigger id="reuse">
                <SelectValue placeholder="Chọn tên lớp (tùy chọn)" />
              </SelectTrigger>
              <SelectContent>
                {available.map((c) => (
                  <SelectItem key={c} value={c}>
                    {c}
                    {classYears?.[c]?.length
                      ? " · " +
                        classYears[c].map((y) => y + "–" + (y + 1)).join(", ")
                      : ""}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <FieldDescription>
              Chỉ lấy tên lớp. Danh sách học sinh và lịch dạy được giữ riêng
              theo năm.
            </FieldDescription>
          </Field>
        )}
        <form.Subscribe selector={(s) => s.submissionAttempts}>
          {(attempts) => (
            <>
              {(classesOnly ? (["name"] as const) : (["quota"] as const)).map(
                (key) => (
                  <form.Field key={key} name={key}>
                    {(field) => {
                      const id = "class-" + key;
                      const meta = field.state.meta;
                      const message =
                        meta.isBlurred || attempts
                          ? meta.errors[0]?.message
                          : undefined;
                      const isName = key === "name";
                      return (
                        <Field data-invalid={!!message}>
                          <FieldLabel htmlFor={id}>
                            {isName ? "Tên lớp" : "Số tiết mỗi tuần"}
                          </FieldLabel>
                          <Input
                            disabled={busy}
                            readOnly={savedName}
                            required
                            id={id}
                            inputMode={isName ? "text" : "numeric"}
                            placeholder={isName ? "Ví dụ 4C1" : "Từ 0 đến 60"}
                            value={field.state.value}
                            aria-invalid={!!message}
                            aria-describedby={
                              [
                                savedName ? "class-rename-help" : "",
                                !isName ? "quota-help" : "",
                                message ? id + "-error" : "",
                              ]
                                .filter(Boolean)
                                .join(" ") || undefined
                            }
                            onBlur={(event) => {
                              // Keep footer actions in place between pointer down and click.
                              if (
                                event.relatedTarget?.closest(
                                  '[data-slot="dialog-footer"]',
                                )
                              )
                                return;
                              field.handleBlur();
                              if (meta.isDirty) void field.validate("change");
                            }}
                            onChange={(event) => {
                              direct?.reset();
                              const value = event.target.value;
                              if (
                                isName &&
                                field.state.value.trim()[0] !== value.trim()[0]
                              ) {
                                const quota = quotaFor(value.trim()[0]);
                                form.setFieldValue(
                                  "quota",
                                  quota ? String(quota) : "",
                                );
                              }
                              field.handleChange(value);
                            }}
                          />
                          {savedName && (
                            <FieldDescription id="class-rename-help">
                              Để đổi tên và giữ danh sách học sinh cùng lịch
                              dạy, mở Lớp học rồi chọn biểu tượng bút chì trên
                              thẻ lớp.
                            </FieldDescription>
                          )}
                          {!isName && (
                            <FieldDescription id="quota-help">
                              {field.state.value === "0"
                                ? `Khi lưu, lịch chung sẽ bỏ ${rows.filter((row) => row[3][0] === original[0]).length} tiết của khối ${original[0]}. Lớp, học sinh và các tuần đã lưu được giữ lại.`
                                : "Áp dụng cho tất cả lớp cùng khối trong lịch chung."}{" "}
                              Nếu chỉ nghỉ một tuần, vào Xem trước và chọn
                              “Không dạy tuần này”.
                            </FieldDescription>
                          )}
                          {message && (
                            <FieldError id={id + "-error"}>
                              {message}
                            </FieldError>
                          )}
                        </Field>
                      );
                    }}
                  </form.Field>
                ),
              )}
            </>
          )}
        </form.Subscribe>
        {classesOnly && (
          <Field>
            <FieldLabel htmlFor="class-role">Loại lớp</FieldLabel>
            <Select
              disabled={busy}
              value={primary ? "Lớp chủ nhiệm" : "Lớp bộ môn"}
              onValueChange={(v) => setPrimary(v === "Lớp chủ nhiệm")}
            >
              <SelectTrigger id="class-role">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="Lớp bộ môn">Lớp bộ môn</SelectItem>
                <SelectItem disabled={locked} value="Lớp chủ nhiệm">
                  Lớp chủ nhiệm
                </SelectItem>
              </SelectContent>
            </Select>
            <FieldDescription>
              {locked
                ? "Bạn đang chủ nhiệm lớp " +
                  homeroom +
                  ". Hãy chuyển lớp đó sang bộ môn trước khi đổi lớp chủ nhiệm."
                : "Mỗi năm học, bạn có thể chủ nhiệm tối đa một lớp."}
            </FieldDescription>
          </Field>
        )}
        {direct?.error && (
          <p role="alert" className="text-sm text-destructive">
            {direct.error}
          </p>
        )}
        <DialogFooter>
          {original && classesOnly && (
            <Button
              type="button"
              variant="destructive"
              className="sm:mr-auto"
              disabled={busy}
              onClick={() => {
                direct?.reset();
                setDeleting(true);
              }}
            >
              Lưu trữ lớp
            </Button>
          )}
          <Button
            type="button"
            variant="outline"
            disabled={busy}
            onClick={close}
          >
            Hủy
          </Button>
          <Button
            type="button"
            disabled={busy}
            onClick={() => void form.handleSubmit()}
          >
            {busy ? "Đang lưu…" : direct ? "Lưu lớp học" : "Áp dụng"}
          </Button>
        </DialogFooter>
      </form>
    </DialogContent>
  );
}
