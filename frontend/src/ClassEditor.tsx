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
  close: (saved?: boolean) => void;
};

export function ClassEditor({ config, year, code, remove, close }: Props) {
  const client = useQueryClient();
  const base = "years/" + year + "/";
  const targets = config.targets ?? {};
  const mutation = useMutation({
    mutationFn: (form: FormData) =>
      api<{ classCode: string }>(base + "classes/", form),
    onSuccess: async ({ classCode }, form) => {
      await client.invalidateQueries({
        predicate: (query) => String(query.queryKey[0]).startsWith(base),
      });
      close(true);
      toast.add({
        type: "success",
        title:
          form.get("action") === "remove"
            ? "Đã gỡ lớp " + classCode + " khỏi năm học."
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
      <ClassForm
        classesOnly
        targets={targets}
        rows={config.schedule ?? []}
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
          restoreName:
            mutation.error instanceof ApiError &&
            mutation.error.field === "restore"
              ? String(mutation.variables?.get("name"))
              : undefined,
          reset: mutation.reset,
          remove: () => submit({ action: "remove", confirmed: code }),
          save: (name, primary, restore) =>
            submit({
              action: code ? "edit" : "create",
              name,
              role: primary ? "homeroom" : "subject",
              restore: restore ? name : "",
            }),
        }}
      />
    </Dialog>
  );
}
