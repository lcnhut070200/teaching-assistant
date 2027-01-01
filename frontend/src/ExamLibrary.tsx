import { EmptyState } from "./components/shared/EmptyState";
import { HelpPanel } from "./HelpCenter";
import { LibraryHeader, LibraryFilters, LibraryEntry } from "./LibraryLayout";
import { route, examRoute } from "./routes";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "./components/ui/dialog";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { TaskShare } from "./TaskShare";
import { ExamCopy } from "./ExamCopy";
import { useState } from "react";
import { LibraryStats } from "./LibraryStats";
import { Layers, CircleCheck, Clock3, Pencil } from "lucide-react";
import { useQuery } from "@tanstack/react-query";
import { api } from "./lib/api";
import { Button } from "./components/ui/button";
import { Notice } from "./Notice";
import { Assessments } from "./Assessments";

type Item = {
  id: number;
  sortTime: number;
  title: string;
  status: string;
  classCode: string;
  questions: number;
  submissions: number;
  startAt?: string | null;
  durationMinutes?: number | null;
  targetClass?: string;
  dueAt?: string | null;
};
type Props = {
  shortcut?: string;
  onOpenExams: () => void;
  base: string;
  classCode: string;
  classes: string[];
};

export function ExamLibrary({
  shortcut = "",
  onOpenExams,
  base,
  classCode,
  classes,
}: Props) {
  const [selectedAction, setSelectedAction] = useState<{
    item: Item;
    kind: "close" | "delete";
  }>();
  const client = useQueryClient();
  const changeStatus = useMutation({
    mutationFn: async ({
      item,
      kind,
    }: {
      item: Item;
      kind: "close" | "delete";
    }) => {
      const path =
        base + "assessments/?class=" + encodeURIComponent(item.classCode || "");
      const body = new FormData();
      body.set("action", kind);
      body.set("id", String(item.id));
      const data = await api(path, body);
      client.setQueryData([path], data);
    },
    onSuccess: async () => {
      await client.invalidateQueries({
        queryKey: [base + "assessments/library"],
      });
      setSelectedAction(undefined);
    },
  });
  const [search, setSearch] = useState("");
  const [status, setStatus] = useState(0);
  const [filterClass, updateFilter] = useState(classCode);
  function setFilterClass(next: string) {
    updateFilter(next);
    examRoute("", next, base.split("/")[1], true);
  }
  const [sort, setSort] = useState(0);

  const initial = route();
  const [action, setAction] = useState<
    "manage" | "detail" | "edit" | "settings"
  >(
    initial?.view === "manage" ||
      initial?.view === "edit" ||
      initial?.view === "settings"
      ? initial.view
      : "detail",
  );
  const [detail, setDetail] = useState<
    Pick<Item, "id" | "classCode"> | undefined
  >(() =>
    initial?.id
      ? { id: initial.id, classCode }
      : /^exam-\d+$/.test(shortcut)
        ? { id: Number(shortcut.slice(5)), classCode }
        : undefined,
  );
  const query = useQuery({
    queryKey: [base + "assessments/library"],
    queryFn: () => api<{ items: Item[] }>(base + "assessments/?all=1"),
  });
  const all = query.data?.items ?? [];
  const group = (x: Item) =>
    x.status === "scheduled"
      ? 4
      : x.status === "published"
        ? 1
        : x.status === "draft"
          ? 2
          : 3;
  const items = all
    .filter(
      (x) =>
        (!filterClass || (x.classCode || x.targetClass) === filterClass) &&
        (!status || group(x) === status) &&
        x.title
          .toLocaleLowerCase("vi")
          .includes(search.trim().toLocaleLowerCase("vi")),
    )
    .sort((a, b) =>
      sort === 5
        ? (a.status === "scheduled" ? Date.parse(a.startAt!) : Infinity) -
          (b.status === "scheduled" ? Date.parse(b.startAt!) : Infinity)
        : sort === 4
          ? b.title.localeCompare(a.title, "vi")
          : sort === 1
            ? a.sortTime - b.sortTime
            : sort === 2
              ? a.title.localeCompare(b.title, "vi")
              : sort === 3
                ? b.questions - a.questions
                : b.sortTime - a.sortTime,
    );
  const selected = detail?.classCode ?? filterClass;
  const [creating, setCreating] = useState<"manual" | "import" | undefined>(
    initial?.child === "new"
      ? "manual"
      : initial?.child === "import" || shortcut === "import"
        ? "import"
        : undefined,
  );
  const browsing = !detail && !creating;
  return (
    <section className="grid min-w-0 gap-5" aria-label="Thư viện đề thi">
      <Dialog
        open={!!selectedAction}
        onOpenChange={(open) => {
          if (!open && !changeStatus.isPending) {
            setSelectedAction(undefined);
            changeStatus.reset();
          }
        }}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle>
              {selectedAction?.kind === "delete"
                ? "Xóa bản nháp?"
                : "Đóng đề thi?"}
            </DialogTitle>
            <DialogDescription className="wrap-anywhere">
              “{selectedAction?.item.title}” ·{" "}
              {selectedAction?.kind === "delete"
                ? "Bạn sẽ xóa vĩnh viễn bản nháp này."
                : "Học sinh sẽ không thể nộp thêm bài."}
            </DialogDescription>
          </DialogHeader>
          {changeStatus.error && (
            <p role="alert">{changeStatus.error.message}</p>
          )}
          <DialogFooter>
            <Button
              variant="outline"
              disabled={changeStatus.isPending}
              onClick={() => {
                setSelectedAction(undefined);
                changeStatus.reset();
              }}
            >
              Hủy
            </Button>
            {selectedAction && (
              <Button
                variant="destructive"
                disabled={changeStatus.isPending}
                onClick={() => {
                  const { item, kind } = selectedAction;
                  changeStatus.mutate({ item, kind });
                }}
              >
                {selectedAction.kind === "delete" ? "Xóa bản nháp" : "Đóng đề"}
              </Button>
            )}
          </DialogFooter>
        </DialogContent>
      </Dialog>
      {browsing && (
        <LibraryHeader
          title={filterClass ? "Đề thi" : "Danh sách đề thi của tôi"}
          base={base}
          onImport={() => setCreating("import")}
          onCreate={() => setCreating("manual")}
        />
      )}
      {!browsing ? null : query.isError ? (
        <Notice tone="error" title="Không tải được thống kê đề thi">
          <Button variant="outline" onClick={() => query.refetch()}>
            Thử lại
          </Button>
        </Notice>
      ) : query.isPending ? (
        <p role="status">Đang tải đề thi…</p>
      ) : (
        <LibraryStats
          metrics={[
            ["Tổng số đề", all.length, Layers, "Đề trong thư viện"],
            [
              "Đang mở thi",
              all.filter((x) => group(x) === 1).length,
              CircleCheck,
              "Học sinh có thể làm bài",
            ],
            [
              "Bản nháp",
              all.filter((x) => group(x) === 2).length,
              Pencil,
              "Chưa mở cho học sinh",
            ],
            [
              "Đã đóng thi",
              all.filter((x) => group(x) === 3).length,
              Clock3,
              "Đã hết hạn hoặc ngừng nhận bài",
            ],
          ]}
        />
      )}
      {detail || creating ? (
        <>
          <Assessments
            key={selected + ":" + (detail?.id ?? "list")}
            initialExam={detail?.id}
            initialView={detail ? action : "detail"}
            onBack={() => {
              setDetail(undefined);
              setCreating(undefined);
              setAction("detail");
              if (shortcut) onOpenExams();
              else examRoute("", filterClass, base.split("/")[1]);
              window.scrollTo(0, 0);
            }}
            initialEditor={creating}
            classes={classes}
            onPublished={(target, id) => {
              setDetail({ classCode: target, id });
              setAction("detail");
              setCreating(undefined);

              examRoute(String(id), target, base.split("/")[1], true);
            }}
            base={base}
            classCode={selected}
          />
        </>
      ) : (
        <>
          {all.length > 0 && (
            <LibraryFilters
              {...{
                classes,
                filterClass,
                setFilterClass,
                search,
                setSearch,
                status,
                setStatus,
                sort,
                setSort,
              }}
            />
          )}
          {query.isSuccess && !items.length && (
            <EmptyState
              kind={all.length ? "filter" : "exams"}
              title={
                all.length
                  ? "Không có đề phù hợp với bộ lọc."
                  : "Chưa có đề thi"
              }
              description={
                all.length
                  ? "Thử đổi từ khóa, lớp hoặc trạng thái."
                  : "Bạn có thể nhập đề hoặc lưu bản nháp trước khi tạo lớp."
              }
              help={!all.length && <HelpPanel inline topic="assessments" />}
            >
              {all.length ? (
                <Button
                  variant="outline"
                  onClick={() => {
                    setSearch("");
                    setStatus(0);
                    setFilterClass("");
                  }}
                >
                  Xóa bộ lọc
                </Button>
              ) : (
                <>
                  <Button onClick={() => setCreating("import")}>
                    Nhập đề ngay
                  </Button>
                  <Button
                    variant="outline"
                    onClick={() => setCreating("manual")}
                  >
                    Soạn thủ công
                  </Button>
                </>
              )}
            </EmptyState>
          )}
          <div className="grid min-w-0 gap-4">
            {items.map((x) => {
              const status = group(x);
              const open = (mode: typeof action) => {
                setAction(mode);
                setDetail(x);
                window.scrollTo(0, 0);
              };
              const assigned = x.classCode || x.targetClass;
              const date = (v: string) =>
                new Date(v).toLocaleString("vi-VN", {
                  timeZone: "Asia/Ho_Chi_Minh",
                  dateStyle: "short",
                  timeStyle: "short",
                });
              return (
                <LibraryEntry
                  key={x.classCode + "-" + x.id}
                  title={x.title}
                  active={status === 1}
                  status={
                    x.status === "expired"
                      ? "Hết hạn"
                      : ["", "Đang mở", "Bản nháp", "Đã đóng", "Sắp diễn ra"][
                          status
                        ]
                  }
                  classCode={assigned}
                  summary={
                    (x.durationMinutes
                      ? x.durationMinutes + " phút"
                      : "Không giới hạn thời lượng") +
                    " · " +
                    x.questions +
                    " câu hỏi"
                  }
                  schedule={
                    (x.startAt
                      ? "Mở lúc " + date(x.startAt)
                      : status === 2
                        ? "Mở khi giáo viên công bố"
                        : "Không hẹn giờ mở") +
                    " · " +
                    (x.dueAt ? "Hạn nộp " + date(x.dueAt) : "Chưa đặt hạn")
                  }
                  onDetail={() => open("detail")}
                >
                  {status === 2 && (
                    <Button variant="outline" onClick={() => open("edit")}>
                      Soạn câu hỏi
                    </Button>
                  )}
                  {status !== 2 && (
                    <TaskShare
                      kind="assessments"
                      base={base}
                      code={x.classCode}
                      id={x.id}
                      title={x.title}
                    />
                  )}
                  <ExamCopy
                    label="Soạn bản sao"
                    base={base}
                    id={x.id}
                    classCode={x.classCode || ""}
                    classes={classes}
                  />
                  {(status === 1 || status === 4) && (
                    <Button
                      variant="destructive"
                      onClick={() =>
                        setSelectedAction({ item: x, kind: "close" })
                      }
                    >
                      Đóng đề
                    </Button>
                  )}
                  {status === 2 && !x.classCode && (
                    <Button
                      variant="destructive"
                      onClick={() =>
                        setSelectedAction({ item: x, kind: "delete" })
                      }
                    >
                      Xóa
                    </Button>
                  )}
                </LibraryEntry>
              );
            })}
          </div>
        </>
      )}
    </section>
  );
}
