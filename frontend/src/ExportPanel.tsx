import { Disclosure } from "./components/shared/Disclosure";
import { useState } from "react";
import { useMutation, useQueries, useQueryClient } from "@tanstack/react-query";
import { FileArchive, ClipboardCheck, FileDown } from "lucide-react";
import { Button } from "./components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from "./components/ui/dialog";
import { toast } from "./components/ui/toast";
import { Label } from "./components/ui/label";
import { Checkbox } from "./components/ui/checkbox";
import { Section } from "./components/shared/Section";
import { Notice } from "./Notice";
import { ExportStatus } from "./ExportStatus";
import type { Draft } from "./PlanForm";
import {
  documentStatus,
  quotaIssue,
  rosterChange,
  libraryPlan,
} from "./gradeStatus";
import { api, request } from "./lib/api";

type Job = {
  id: number;
  url: string;
  created: string;
  mode: string;
  activities?: boolean;
  error: string;
  ready: boolean;
  current: boolean;
  markedAt?: string;
};
type Submission = {
  id: number;
  url: string;
  markedAt: string;
  current: boolean;
  mode: string;
};
type Props = {
  page: "week" | "export";
  plans: Record<string, Draft>;
  filesByGrade: Record<string, Record<string, string>>;
  weekly: string;
  template: boolean;
  dirty: boolean;
  navigate: (id: "week" | "timetable") => void;
  openFiles: (grade: number, category: 0 | 1 | 2) => void;
};
export function ExportPanel({
  page,
  plans,
  filesByGrade,
  weekly,
  template,
  dirty,
  navigate,
  openFiles,
}: Props) {
  const client = useQueryClient();
  const [includeActivities, setIncludeActivities] = useState(false);
  const grades = Object.keys(plans)
    .map(Number)
    .sort((a, b) => a - b);
  const key = (g: number) => weekly + "exports/?grade=" + g;
  const queries = useQueries({
    queries: grades.map((g) => ({
      queryKey: [key(g)],
      queryFn: () =>
        api<{ items: Job[]; submission?: Submission | null }>(key(g)),
      enabled: page === "export",
      refetchInterval: (q: { state: { data?: { items: Job[] } } }) =>
        q.state.data?.items.some((j) => j.current && !j.error && !j.ready)
          ? 2500
          : false,
    })),
  });
  const [excluded, setExcluded] = useState<number[]>([]);
  const [errors, setErrors] = useState<
    Record<number, { mode: string; error: string }>
  >({});
  const rows = grades.map((g, i) => {
    const plan = plans[g],
      query = queries[i];
    const needsUpdate = !!plan.annual && !!quotaIssue(g, plan);
    const source = needsUpdate ? libraryPlan(plan)! : plan;
    const ppct = filesByGrade[g]?.ppct;
    const issue = documentStatus(g, ppct, source);
    const clash = plan.schedule.some((row) =>
      plan.blocked?.some((other) =>
        other.slice(0, 3).every((v, i) => row[i] === v),
      ),
    );
    const reason = clash
      ? "Có tiết trùng giờ với khối khác."
      : issue ||
        (needsUpdate
          ? rosterChange(plan) + " Áp dụng lịch năm học trong Xem trước."
          : "");
    const items = query.data?.items ?? [];
    const latest = errors[g] ? undefined : items.find((j) => j.current);
    const submission = query.data?.submission;
    const selected = !dirty && !reason && !excluded.includes(g);
    const fix: "week" | "timetable" | "files" =
      clash || !issue
        ? "week"
        : ppct && quotaIssue(g, source)
          ? "timetable"
          : "files";
    return {
      g,
      plan,
      query,
      reason,
      items,
      latest,

      submission,
      selected,
      category: ppct && source.missing.length ? (1 as const) : (0 as const),
      fix,
    };
  });
  const selected = rows.filter((r) => r.selected);
  const create = useMutation({
    onSuccess: async () => {
      if (grades.some((g) => !plans[g].saved)) {
        await client.invalidateQueries({ queryKey: [weekly + "overview/"] });
        await client.invalidateQueries({
          queryKey: [weekly.split("weeks/")[0]],
        });
      }
    },
    mutationFn: async ({
      mode,
      targets,
    }: {
      mode: string;
      targets: number[];
    }) => {
      await Promise.all(
        targets.map(async (g) => {
          const body = new FormData();
          body.set("mode", mode);
          if (includeActivities) body.set("activities", "1");
          let failure: string | undefined;
          try {
            await api(key(g), body);
          } catch (e) {
            failure = (e as Error).message;
          }
          await client.invalidateQueries({ queryKey: [key(g)] });
          setErrors((old) => {
            const next = { ...old };
            if (failure) next[g] = { mode, error: failure };
            else delete next[g];
            return next;
          });
        }),
      );
    },
  });
  const submit = (mode: string, targets = selected.map((r) => r.g)) => {
    archive.reset();
    create.mutate({ mode, targets });
  };
  const archive = useMutation({
    onError: async () => {
      await Promise.all(
        grades.map((g) => client.invalidateQueries({ queryKey: [key(g)] })),
      );
    },
    mutationFn: async (ids: number[]) => {
      const body = new FormData();
      body.set("ids", JSON.stringify(ids));
      const response = await request(weekly + "archive/", body);
      const url = URL.createObjectURL(await response.blob());
      const link = document.createElement("a");
      link.download = "Bao-giang-Tuan-" + plans[grades[0]].week + ".zip";
      link.href = url;
      link.click();
      setTimeout(() => URL.revokeObjectURL(url), 30000);
    },
  });
  const working = create.isPending || archive.isPending;
  const waiting = selected.some(
    ({ query, latest }) =>
      query.isPending ||
      query.isError ||
      (latest && !latest.ready && !latest.error),
  );
  const ids = selected.flatMap(({ g, latest }) =>
    latest?.ready && !errors[g] ? [latest.id] : [],
  );
  const exporting = page === "export";
  return (
    <Section
      title={exporting ? "Xuất báo giảng" : "Trạng thái theo khối"}
      icon={exporting ? FileDown : ClipboardCheck}
    >
      {exporting && (
        <p className="text-sm">
          Mỗi khối được chọn sẽ có một tệp Word riêng. Chọn từ hai khối để tải
          chung dưới dạng ZIP.
        </p>
      )}
      {dirty && exporting && (
        <Notice tone="warning" title="Lưu thay đổi trước khi xuất Word">
          Trạng thái bên dưới dựa trên dữ liệu đã lưu.
        </Notice>
      )}
      {rows.map(
        ({
          g,
          plan,
          query,
          reason,
          items,
          latest,

          selected,
          fix,
          category,
          submission,
        }) => {
          const submitting =
            create.isPending && create.variables.targets.includes(g);
          const failure = errors[g] ?? (latest?.error ? latest : undefined);
          return (
            <section
              aria-label={"Khối " + g}
              key={g}
              className="grid min-w-0 gap-2 rounded-lg border p-3 text-sm"
            >
              <div className="flex flex-wrap items-center gap-2">
                {exporting && (
                  <Checkbox
                    aria-label={"Chọn khối " + g}
                    disabled={working || !!reason || dirty}
                    checked={selected}
                    onCheckedChange={(checked) =>
                      setExcluded((prev) =>
                        checked ? prev.filter((n) => n !== g) : [...prev, g],
                      )
                    }
                  />
                )}
                <h3 className="font-semibold">Khối {g}</h3>
                <span>
                  {Object.keys(plan.targets).length} lớp ·{" "}
                  {plan.schedule.length} tiết
                  {!!plan.holidays?.length &&
                    " · " + plan.holidays.length + " tiết nghỉ"}
                </span>
                {!reason &&
                  !dirty &&
                  (!exporting ||
                    (!failure &&
                      !latest &&
                      !submitting &&
                      query.isSuccess)) && (
                    <span className="font-semibold text-success">
                      Sẵn sàng xuất
                    </span>
                  )}
              </div>
              {exporting && !reason && rosterChange(plan) && (
                <p>
                  {rosterChange(plan)} Word dùng lịch tuần đã lưu. Để cập nhật,
                  quay lại Xem trước.
                </p>
              )}
              {plan.lessons.some((lesson) => lesson[6]) && (
                <p>
                  Các tiết ngoài Unit chỉ ghi tên trong bảng lịch, không kèm
                  giáo án.
                </p>
              )}
              {!exporting &&
                plan.lessons.map(([n, u, l, a, b, , label], index) => (
                  <p key={index}>
                    {n > 0 && "#" + n + " · "}
                    {label ??
                      "Unit " +
                        u +
                        " · Lesson " +
                        l +
                        " · Activity " +
                        a +
                        "–" +
                        b}
                  </p>
                ))}
              {reason && (exporting || !dirty) && (
                <Notice
                  tone="warning"
                  title={"Khối " + g + " chưa thể xuất Word"}
                >
                  <div>{reason}</div>
                  {fix === "timetable" && plan.saved && (
                    <div>
                      Lịch tuần đã lưu giữ nguyên số tiết khi thay đổi thiết lập
                      năm.
                    </div>
                  )}
                  {(exporting || fix !== "week") && (
                    <Button
                      className="mt-2 text-foreground"
                      variant="outline"
                      onClick={() =>
                        fix === "files" ? openFiles(g, category) : navigate(fix)
                      }
                    >
                      {fix === "files"
                        ? "Mở tài liệu"
                        : fix === "timetable"
                          ? "Điều chỉnh lịch dạy"
                          : "Kiểm tra lịch tuần"}
                    </Button>
                  )}
                </Notice>
              )}
              {exporting && (
                <>
                  {query.isError && (
                    <Notice tone="error" title="Không tải được lịch sử xuất">
                      <Button variant="link" onClick={() => query.refetch()}>
                        Thử lại
                      </Button>
                    </Notice>
                  )}
                  {failure && !submitting && (
                    <ExportStatus
                      grade={g}
                      retry={
                        !reason &&
                        !dirty &&
                        !query.isError &&
                        !working &&
                        (failure.mode !== "template" || template)
                          ? () => submit(failure.mode, [g])
                          : undefined
                      }
                      fallback={
                        failure.mode === "template" &&
                        !reason &&
                        !dirty &&
                        !query.isError &&
                        !working
                          ? () => submit("default", [g])
                          : undefined
                      }
                      error={failure.error}
                      mode={failure.mode}
                      onTemplate={() => openFiles(g, 2)}
                    />
                  )}
                  {(submitting ||
                    (latest && !latest.ready && !latest.error)) && (
                    <p role="status">Đang tạo báo giảng…</p>
                  )}
                  <SubmissionControl
                    grade={g}
                    week={plan.week}
                    weekly={weekly}
                    items={items}
                    latest={submitting ? undefined : latest}
                    submission={submission}
                    disabled={
                      dirty ||
                      working ||
                      query.isError ||
                      query.isFetching ||
                      !!reason
                    }
                  />
                </>
              )}
            </section>
          );
        },
      )}
      {exporting ? (
        <>
          <p role="status">
            Đã chọn {selected.length}/{grades.length} khối.
          </p>
          <div className="flex items-center gap-2 text-sm">
            <Checkbox
              id="word-activities"
              checked={includeActivities}
              disabled={working || waiting}
              onCheckedChange={setIncludeActivities}
            />
            <Label htmlFor="word-activities">
              Kèm phụ lục hoạt động ngoài PPCT của khối và hoạt động chung (nếu
              có)
            </Label>
          </div>
          {selected.length >= 2 && ids.length !== selected.length && (
            <p className="text-sm">
              Để tải ZIP, chờ các tệp hoàn tất hoặc bỏ chọn khối chưa sẵn sàng.
              Bạn vẫn có thể tải riêng từng tệp đã tạo.
            </p>
          )}
          <div className="flex flex-wrap gap-2">
            <Button
              disabled={working || waiting || !selected.length}
              onClick={() => submit("default")}
            >
              Xuất Word mặc định
            </Button>
            {template && (
              <Button
                variant="outline"
                disabled={working || waiting || !selected.length}
                onClick={() => submit("template")}
              >
                Xuất theo mẫu
              </Button>
            )}
            {selected.length >= 2 && (
              <Button
                variant="outline"
                disabled={working || waiting || ids.length !== selected.length}
                onClick={() => archive.mutate(ids)}
              >
                <FileArchive />
                Tải ZIP ({selected.length} khối)
              </Button>
            )}
          </div>
          {archive.error && (
            <Notice tone="error" title="Không tải được ZIP">
              {archive.error.message}
            </Notice>
          )}
        </>
      ) : null}
    </Section>
  );
}
function Download({ job }: { job: Job }) {
  return (
    <div className="flex flex-wrap items-center gap-2 py-1">
      {job.ready ? (
        <a download href={job.url} className="font-semibold underline">
          Tải Word
        </a>
      ) : (
        job.error || "Đang tạo…"
      )}
      <span>
        #{job.id} {job.activities && "· Kèm hoạt động"} ·{" "}
        {job.mode === "template" ? "Theo mẫu" : "Mặc định"} ·{" "}
        {new Date(job.created).toLocaleString("vi-VN")}
      </span>
      {!job.current && <span>Bản cũ</span>}
    </div>
  );
}

function SubmissionControl({
  grade,
  week,
  weekly,
  items,
  latest,
  submission,
  disabled,
}: {
  grade: number;
  week: number;
  weekly: string;
  items: Job[];
  latest?: Job;
  submission?: Submission | null;
  disabled: boolean;
}) {
  const client = useQueryClient();
  const [choice, setChoice] = useState<{ id: number; previous: number }>();
  const mutation = useMutation({
    mutationFn: async ({ id, previous }: { id: number; previous: number }) => {
      const body = new FormData();
      body.set("exportId", String(id));
      body.set("previous", String(previous));
      return api(weekly + "submission/?grade=" + grade, body);
    },
    onSuccess: (_, { id }) =>
      toast.add({
        type: "success",
        title: "Khối " + grade + " · Tuần " + week,
        description: id
          ? "Đã đánh dấu bản #" + id + " là bản đã nộp."
          : "Đã bỏ đánh dấu.",
      }),
    onSettled: async () => {
      await Promise.all(
        [
          weekly + "exports/?grade=" + grade,
          weekly.split("weeks/")[0] + "submissions/",
        ].map((path) => client.invalidateQueries({ queryKey: [path] })),
      );
    },
  });
  const select = (id: number) =>
    setChoice({ id, previous: submission?.id ?? 0 });
  function version(job: Job) {
    return (
      <div key={job.id} className="flex flex-wrap items-center gap-2">
        <Download job={job} />
        {job.id === submission?.id ? (
          <span className="font-medium">Bản đã nộp</span>
        ) : (
          <>
            {job.markedAt && (
              <span>
                Từng đánh dấu lúc{" "}
                {new Date(job.markedAt).toLocaleString("vi-VN")}
              </span>
            )}
            {job.ready && job.current && !job.error && (
              <Button
                variant="outline"
                disabled={disabled || mutation.isPending}
                onClick={() => select(job.id)}
              >
                {submission ? "Đánh dấu nộp lại" : "Đánh dấu đã nộp"}
              </Button>
            )}
          </>
        )}
      </div>
    );
  }
  const history = items.filter((j) => j !== latest);
  return (
    <>
      {submission && (
        <Notice
          tone={submission.current ? "success" : "warning"}
          title={
            submission.current
              ? "Đã nộp bản #" + submission.id
              : "Dữ liệu đã thay đổi sau khi nộp bản #" + submission.id
          }
        >
          <span className="wrap-anywhere">
            Tuan-{week}-Khoi-{grade}-{submission.mode}.docx · Đánh dấu lúc{" "}
            {new Date(submission.markedAt).toLocaleString("vi-VN")}
          </span>
          <div className="flex flex-wrap items-center gap-3">
            <a download href={submission.url} className="font-medium underline">
              Tải bản đã nộp
            </a>
            <Button
              variant="outline"
              className="text-foreground"
              disabled={mutation.isPending}
              onClick={() => select(0)}
            >
              Bỏ đánh dấu
            </Button>
          </div>
        </Notice>
      )}
      {latest?.ready && version(latest)}
      {history.length > 0 && (
        <Disclosure title={<> Lịch sử xuất </>}>
          {history.map(version)}
        </Disclosure>
      )}
      {mutation.error && (
        <Notice tone="error" title="Không cập nhật được trạng thái nộp">
          {mutation.error.message}
        </Notice>
      )}
      <Dialog
        open={!!choice}
        onOpenChange={(open) => {
          if (!open) setChoice(undefined);
        }}
      >
        <DialogContent>
          <DialogTitle>
            {choice?.id
              ? "Xác nhận đã nộp bản #" + choice.id
              : "Bỏ đánh dấu bản #" + choice?.previous + "?"}
          </DialogTitle>
          <DialogDescription>
            Khối {grade} · Tuần {week}.{" "}
            {choice?.id
              ? (choice.previous
                  ? "Bản này sẽ thay bản #" +
                    choice.previous +
                    " trong danh sách đã nộp. "
                  : "") +
                "Chỉ ghi nhận tệp bạn đã nộp cho trường. Hệ thống không gửi tệp."
              : "Tệp Word vẫn có trong lịch sử xuất gần đây nếu chưa quá 20 phiên bản."}
          </DialogDescription>
          <DialogFooter>
            <Button variant="outline" onClick={() => setChoice(undefined)}>
              Hủy
            </Button>
            <Button
              disabled={!!choice?.id && disabled}
              onClick={() => {
                if (choice) mutation.mutate(choice);
                setChoice(undefined);
              }}
            >
              Xác nhận
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
