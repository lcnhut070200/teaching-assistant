import { useState } from "react";
import { ArchivePreview, type ArchiveEntry } from "./ClassArchive";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import type { Year } from "./PlanForm";
import { ClassForm } from "./Roster";
import { Dialog } from "./components/ui/dialog";
import { toast } from "./components/ui/toast";
import { api, ApiError } from "./lib/api";

type Props = {
  config: Year;
  year: number;
  code: string;
  remove: boolean;
  archive?: ArchiveEntry;
  blocked?: boolean;
  close: (saved?: boolean) => void;
};

export function ClassEditor({
  config,
  year,
  code,
  remove,
  close,
  archive,
  blocked,
}: Props) {
  const client = useQueryClient();
  const base = "years/" + year + "/";
  const targets = config.targets ?? {};
  const [conflict, setConflict] = useState<{
    name: string;
    primary: boolean;
    items: ArchiveEntry[];
  }>();
  const mutation = useMutation({
    mutationFn: (form: FormData) =>
      api<{ classCode: string }>(base + "classes/", form),
    onError: async (error) => {
      if (error instanceof ApiError && error.field === "restore")
        await client.invalidateQueries({ queryKey: [base] });
    },
    onSuccess: async ({ classCode }, form) => {
      client.removeQueries({
        predicate: (q) =>
          !q.isActive() &&
          String(q.queryKey[0]).startsWith(base) &&
          q.queryKey[0] !== base,
      });
      // The old class link and the restored snapshot disappear on success.
      // Their observers are still mounted until the class list updates.
      const obsolete = new Set<string>();
      if (code && (form.get("action") === "remove" || code !== classCode))
        obsolete.add(base + "class-access/?class=" + encodeURIComponent(code));
      if (form.get("restore"))
        obsolete.add(base + "classes/archives/" + form.get("restore") + "/");
      await client.invalidateQueries({
        predicate: ({ queryKey }) =>
          String(queryKey[0]).startsWith(base) &&
          !obsolete.has(String(queryKey[0])),
      });
      close(true);
      toast.add({
        type: "success",
        title:
          form.get("action") === "remove"
            ? "Đã lưu trữ lớp " + classCode + "."
            : form.get("restore")
              ? "Đã khôi phục lớp " + classCode + ". Hãy gửi lại liên kết mới."
              : "Đã lưu lớp " + classCode + ".",
      });
    },
  });
  function submit(values: Record<string, string>) {
    if (mutation.isPending) return;
    const form = new FormData();
    form.set("original", code);
    for (const [key, value] of Object.entries(values)) form.set(key, value);
    mutation.mutate(form);
  }
  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open && !mutation.isPending) close();
      }}
    >
      {archive || conflict ? (
        <ArchivePreview
          year={year}
          config={config}
          items={archive ? [archive] : conflict!.items}
          freshName={conflict?.name}
          primary={conflict?.primary}
          busy={mutation.isPending}
          error={mutation.error?.message}
          blocked={blocked}
          close={() => close()}
          save={(entry, primary, fresh) =>
            submit({
              action: "create",
              name: fresh ? conflict!.name : entry.code,
              role: primary ? "homeroom" : "subject",
              ...(fresh
                ? { fresh: conflict!.name }
                : {
                    restore: String(entry.id),
                    version: String(entry.version),
                  }),
            })
          }
        />
      ) : (
        <ClassForm
          classesOnly
          targets={targets}
          rows={config.schedule ?? []}
          classYears={config.classYears}
          available={config.availableClasses?.filter(
            (c) =>
              !Object.keys(targets).some(
                (name) => name.toUpperCase() === c.toUpperCase(),
              ),
          )}
          homeroom={config.homeroomClass ?? ""}
          original={code}
          close={() => close()}
          direct={{
            deleting: remove,
            busy: mutation.isPending,
            error: mutation.error?.message,
            reset: mutation.reset,
            remove: () => submit({ action: "remove", confirmed: code }),
            save: (name, primary) => {
              const items = config.archives?.filter(
                (x) => x.code.toUpperCase() === name.toUpperCase(),
              );
              if (!code && items?.length) {
                mutation.reset();
                setConflict({ name, primary, items });
                return;
              }
              submit({
                action: code ? "edit" : "create",
                name,
                role: primary ? "homeroom" : "subject",
              });
            },
          }}
        />
      )}
    </Dialog>
  );
}
