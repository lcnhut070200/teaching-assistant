import { Disclosure } from "./components/shared/Disclosure";
import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { ArchiveRestore, Eye } from "lucide-react";
import { api } from "./lib/api";
import { Button } from "./components/ui/button";
import {
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from "./components/ui/dialog";
import { EmptyState } from "./components/shared/EmptyState";
import { Choice } from "./Schedule";
import { HelpPanel } from "./HelpCenter";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "./components/ui/table";
import type { Year } from "./PlanForm";

export type ArchiveEntry = {
  id: number;
  version: number;
  code: string;
  date: string | null;
  primary: boolean;
  pupils: number;
};
type Snapshot = {
  pupils: { student_code: string; display_name: string; group: string }[];
  results: {
    kind: string;
    student: string;
    name: string;
    title: string;
    score: string;
  }[];
  exams: number;
  practice: number;
  schedule: [number, number, number, string][];
};
function stamp(item: ArchiveEntry) {
  return item.date
    ? new Date(item.date).toLocaleString("vi-VN", {
        dateStyle: "short",
        timeStyle: "short",
        timeZone: "Asia/Ho_Chi_Minh",
      })
    : "Chưa ghi nhận ngày";
}

export function ArchiveList({
  items,
  open,
}: {
  items: ArchiveEntry[];
  open: (entry: ArchiveEntry) => void;
}) {
  if (!items.length)
    return (
      <EmptyState
        kind="classes"
        title="Chưa có lớp lưu trữ"
        description="Các lớp được lưu trữ trong năm học này sẽ xuất hiện ở đây."
        help={<HelpPanel inline topic="classes" />}
      />
    );
  return (
    <div className="grid gap-3">
      {items.map((item) => (
        <div
          key={item.id}
          className="flex flex-wrap items-center justify-between gap-3 rounded-xl border bg-card p-4 text-card-foreground"
        >
          <div>
            <h2 className="font-semibold">
              Lớp {item.code} · {item.pupils} học sinh
            </h2>
            <p className="mt-1 text-sm text-muted-foreground">
              Bản lưu #{item.id} · {stamp(item)}
            </p>
          </div>
          <Button variant="outline" onClick={() => open(item)}>
            <Eye aria-hidden />
            Xem chi tiết
          </Button>
        </div>
      ))}
    </div>
  );
}

type Props = {
  year: number;
  config: Year;
  items: ArchiveEntry[];
  freshName?: string;
  primary?: boolean;
  busy: boolean;
  error?: string;
  blocked?: boolean;
  close: () => void;
  save: (item: ArchiveEntry, primary: boolean, fresh: boolean) => void;
};

export function ArchivePreview({
  year,
  config,
  items,
  freshName,
  primary,
  busy,
  error,
  blocked,
  close,
  save,
}: Props) {
  const [index, pick] = useState(0);
  const entry = items[index];
  const [role, choose] = useState<boolean>();
  const homeroom = !config.homeroomClass && (role ?? primary ?? entry.primary);
  const path = "years/" + year + "/classes/archives/" + entry.id + "/";
  const { data, isError, refetch } = useQuery({
    queryKey: [path, entry.version],
    queryFn: () => api<Snapshot>(path),
    retry: false,
    gcTime: 0,
  });
  const occupied = Object.keys(config.targets ?? {}).some(
    (c) => c.toUpperCase() === entry.code.toUpperCase(),
  );
  return (
    <DialogContent
      mobileFull
      className="max-h-[90dvh] overflow-y-auto sm:max-w-2xl"
      showCloseButton={!busy}
    >
      <DialogHeader>
        <DialogTitle>
          {freshName ? "Đã có bản lưu của lớp " : "Lớp đã lưu trữ · "}
          {entry.code}
        </DialogTitle>
        <DialogDescription>
          Năm học {year} – {year + 1} · Bản lưu #{entry.id} · {stamp(entry)}
        </DialogDescription>
      </DialogHeader>
      {items.length > 1 && (
        <Choice
          label="Chọn bản lưu"
          options={items.map(
            (x) =>
              "#" + x.id + " · " + stamp(x) + " · " + x.pupils + " học sinh",
          )}
          value={index}
          change={(i) => {
            pick(i);
            choose(undefined);
          }}
          disabled={busy}
        />
      )}
      {isError ? (
        <div role="alert">
          Không tải được bản lưu.{" "}
          <Button variant="link" onClick={() => void refetch()}>
            Thử lại
          </Button>
        </div>
      ) : !data ? (
        <p role="status">Đang tải bản lưu…</p>
      ) : (
        <>
          <p className="font-medium">
            {data.pupils.length} học sinh · {data.exams} đề thi ·{" "}
            {data.practice} đề ôn · {data.results.length} lượt nộp
          </p>
          {data.pupils.length ? (
            <div className="max-h-52 overflow-auto rounded-lg border">
              <Table aria-label="Danh sách học sinh đã lưu trữ">
                <TableHeader>
                  <TableRow>
                    <TableHead>Mã HS</TableHead>
                    <TableHead>Họ tên</TableHead>
                    <TableHead>Nhóm</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {data.pupils.map((p) => (
                    <TableRow key={p.student_code}>
                      <TableCell>{p.student_code}</TableCell>
                      <TableCell className="whitespace-normal wrap-anywhere">
                        {p.display_name}
                      </TableCell>
                      <TableCell>{p.group || "—"}</TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
          ) : (
            <EmptyState
              kind="classes"
              compact
              title="Bản lưu chưa có học sinh"
            />
          )}
          {data.results.length > 0 && (
            <Disclosure
              title={<>Xem kết quả học tập ({data.results.length})</>}
            >
              <div className="mt-2 max-h-52 overflow-auto">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Học sinh</TableHead>
                      <TableHead>Bài</TableHead>
                      <TableHead>Kết quả</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {data.results.map((r, i) => (
                      <TableRow key={i}>
                        <TableCell className="whitespace-normal">
                          {r.name} ({r.student})
                        </TableCell>
                        <TableCell className="whitespace-normal wrap-anywhere">
                          {r.kind} · {r.title}
                        </TableCell>
                        <TableCell>{r.score}</TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </div>
            </Disclosure>
          )}
          {occupied ? (
            <p role="status">
              Đã có lớp {entry.code} đang hoạt động. Hãy đổi tên hoặc lưu trữ
              lớp đó trước khi khôi phục.
            </p>
          ) : blocked ? (
            <p>
              Hãy lưu hoặc hủy thay đổi trong thiết lập trước khi khôi phục.
            </p>
          ) : (
            <>
              <div className="flex flex-wrap items-center gap-2">
                Loại lớp
                <Choice
                  label="Loại lớp"
                  options={["Lớp bộ môn", "Lớp chủ nhiệm"]}
                  value={homeroom ? 1 : 0}
                  change={(i) => choose(i === 1)}
                  disabled={busy || !!config.homeroomClass}
                />
                {config.homeroomClass && (
                  <span>Bạn đang chủ nhiệm lớp {config.homeroomClass}.</span>
                )}
              </div>
              <p className="text-muted-foreground">
                Khôi phục sẽ mở lại danh sách, bài đã giao, kết quả và sự kiện.
                Hãy gửi liên kết mới cho học sinh và xếp lại lịch dạy.
              </p>
              {data.schedule.length > 0 && (
                <Disclosure title="Lịch dạy trước khi lưu trữ">
                  <ul className="grid gap-1 pt-2">
                    {data.schedule.map(([d, session, period]) => (
                      <li key={[d, session, period].join("-")}>
                        Thứ {d + 2} · {session ? "Chiều" : "Sáng"} · Tiết{" "}
                        {period}
                      </li>
                    ))}
                  </ul>
                </Disclosure>
              )}
              {freshName && (
                <p>
                  Tạo lớp mới sẽ giữ nguyên các bản lưu và bắt đầu với danh sách
                  trống.
                </p>
              )}
            </>
          )}
        </>
      )}
      {error && (
        <p role="alert" className="text-destructive">
          {error}
        </p>
      )}
      <DialogFooter className="flex-wrap">
        <Button variant="ghost" disabled={busy} onClick={close}>
          Hủy
        </Button>
        {freshName && !occupied && (
          <Button
            variant="outline"
            disabled={busy || blocked}
            onClick={() => save(entry, homeroom, true)}
          >
            Tạo lớp mới
          </Button>
        )}
        {!occupied && !blocked && (
          <Button
            disabled={busy || !data || isError}
            onClick={() => save(entry, homeroom, false)}
          >
            <ArchiveRestore aria-hidden />
            Khôi phục lớp
          </Button>
        )}
      </DialogFooter>
    </DialogContent>
  );
}
