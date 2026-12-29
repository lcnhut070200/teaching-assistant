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
  targets: Record<string, number>;
  rows: Slot[];
  change: (targets: Record<string, number>, rows: Slot[]) => void;
};

export function Roster({ targets, rows, change }: Props) {
  const [editing, setEditing] = useState<string | null>(null);
  const classes = Object.keys(targets).sort((a, b) =>
    a.localeCompare(b, "vi", { numeric: true }),
  );
  const grades = [...new Set(classes.map((name) => name[0]))];
  const counts = new Map<string, number>();
  for (const row of rows) counts.set(row[3], (counts.get(row[3]) ?? 0) + 1);
  return (
    <section className="grid gap-2" aria-labelledby="roster-title">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 id="roster-title" className="text-base font-semibold">
          Lớp học · {classes.length}
        </h2>
        <Button type="button" variant="outline" onClick={() => setEditing("")}>
          <Plus aria-hidden />
          Thêm lớp
        </Button>
      </div>
      <p className="text-sm text-muted-foreground">
        {classes.length
          ? "Mỗi lớp hiển thị số tiết đã xếp trên số tiết cần dạy mỗi tuần."
          : "Chọn “Thêm lớp” để nhập tên lớp và số tiết cần dạy mỗi tuần."}
      </p>
      {grades.map((grade) => (
        <div key={grade} className="flex flex-wrap items-center gap-2">
          <span className="text-sm font-medium">Khối {grade}</span>
          {classes
            .filter((name) => name[0] === grade)
            .map((name) => {
              const count = counts.get(name) ?? 0;
              const target = targets[name];
              return (
                <Button
                  type="button"
                  key={name}
                  variant={count === target ? "secondary" : "outline"}
                  aria-label={"Sửa lớp " + name}
                  aria-describedby={"roster-" + name}
                  onClick={() => setEditing(name)}
                >
                  {name}{" "}
                  <span id={"roster-" + name} className="tabular-nums">
                    {count}/{target}
                  </span>
                  <Pencil aria-hidden />
                </Button>
              );
            })}
        </div>
      ))}
      <Dialog
        open={editing !== null}
        onOpenChange={(open) => {
          if (!open) setEditing(null);
        }}
      >
        {editing !== null && (
          <ClassEditor
            targets={targets}
            rows={rows}
            change={change}
            original={editing}
            close={() => setEditing(null)}
          />
        )}
      </Dialog>
    </section>
  );
}

function ClassEditor({
  targets,
  rows,
  change,
  original,
  close,
}: Props & { original: string; close: () => void }) {
  const [deleting, setDeleting] = useState(false);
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
        "Tên lớp đã có trong lịch.",
      ),
    quota: z
      .string()
      .regex(/^(?:[1-9]|[1-5]\d|60)$/, "Nhập số nguyên từ 1 đến 60."),
  });
  const form = useForm({
    defaultValues: {
      name: original,
      quota: original ? String(targets[original]) : "",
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
      const name = value.name.trim();
      const next = { ...targets };
      delete next[original];
      next[name] = Number(value.quota);
      for (const other of Object.keys(next))
        if (other[0] === name[0]) next[other] = next[name];
      change(
        next,
        rows.map((row) =>
          row[3] === original ? [row[0], row[1], row[2], name] : row,
        ),
      );
      close();
    },
  });
  function remove() {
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
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Xóa lớp {original}?</DialogTitle>
          <DialogDescription>
            Thao tác này cũng xóa {count} tiết đã xếp của lớp trong lịch thiết
            lập.
          </DialogDescription>
        </DialogHeader>
        <DialogFooter>
          <Button
            type="button"
            variant="outline"
            onClick={() => setDeleting(false)}
          >
            Hủy
          </Button>
          <Button type="button" variant="destructive" onClick={remove}>
            Xác nhận xóa
          </Button>
        </DialogFooter>
      </DialogContent>
    );
  return (
    <DialogContent className="max-h-[90dvh] overflow-y-auto">
      <DialogHeader>
        <DialogTitle>
          {original ? "Sửa lớp " + original : "Thêm lớp"}
        </DialogTitle>
        <DialogDescription>
          Chữ số đầu của tên lớp xác định khối. Các lớp cùng khối có cùng số
          tiết mỗi tuần.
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
        <form.Subscribe selector={(s) => s.submissionAttempts}>
          {(attempts) => (
            <>
              {(["name", "quota"] as const).map((key) => (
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
                          required
                          id={id}
                          inputMode={isName ? "text" : "numeric"}
                          placeholder={isName ? "Ví dụ 4C1" : "Từ 1 đến 60"}
                          value={field.state.value}
                          aria-invalid={!!message}
                          aria-describedby={
                            [
                              !isName ? "quota-help" : "",
                              message ? id + "-error" : "",
                            ]
                              .filter(Boolean)
                              .join(" ") || undefined
                          }
                          onBlur={() => {
                            field.handleBlur();
                            void field.validate("change");
                          }}
                          onChange={(event) => {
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
                        {!isName && (
                          <FieldDescription id="quota-help">
                            Thay đổi số tiết sẽ áp dụng cho mọi lớp trong khối
                            này.
                          </FieldDescription>
                        )}
                        {message && (
                          <FieldError id={id + "-error"}>{message}</FieldError>
                        )}
                      </Field>
                    );
                  }}
                </form.Field>
              ))}
            </>
          )}
        </form.Subscribe>
        <DialogFooter>
          {original && (
            <Button
              type="button"
              variant="destructive"
              className="sm:mr-auto"
              onClick={() => (count ? setDeleting(true) : remove())}
            >
              Xóa lớp
            </Button>
          )}
          <Button type="button" variant="outline" onClick={close}>
            Hủy
          </Button>
          <Button type="button" onClick={() => void form.handleSubmit()}>
            Áp dụng
          </Button>
        </DialogFooter>
      </form>
    </DialogContent>
  );
}
