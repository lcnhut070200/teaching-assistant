import { Disclosure } from "./components/shared/Disclosure";
import { AssignSet } from "./AssignSet";
import { useId, useState } from "react";
import { useQuery, useQueryClient, useMutation } from "@tanstack/react-query";
import { ChevronDown, Copy, RefreshCw, Trash2 } from "lucide-react";
import { api } from "./lib/api";
import { Button } from "./components/ui/button";
import { Input } from "./components/ui/input";
import { Label } from "./components/ui/label";
import { Card, CardHeader, CardTitle, CardContent } from "./components/ui/card";
import {
  Dialog,
  DialogContent,
  DialogTitle,
  DialogDescription,
  DialogFooter,
  DialogClose,
} from "./components/ui/dialog";
import { Notice } from "./Notice";

type Props = {
  base: string;
  classCode: string;
  students: readonly { code: string; name: string }[];
  onOpenPractice?: () => void;
};
type Data = {
  join: string;
  credentials?: { code: string; token: string }[];
  assignments: {
    id: number;
    title: string;
    prompt: string;
    submissions: { code: string; answer: string }[];
  }[];
};
type Change = {
  action: "rotate" | "delete";
  id?: number;
  title: string;
  description: string;
};

export function Assignments(props: Props) {
  if (!props.students.length)
    return (
      <p className="text-muted-foreground">
        Thêm học sinh vào lớp để bắt đầu giao bài.
      </p>
    );
  return <Teacher key={props.base + ":" + props.classCode} {...props} />;
}
function Teacher({ base, classCode, students, onOpenPractice }: Props) {
  const client = useQueryClient();
  const path = base + "assignments/?class=" + encodeURIComponent(classCode);
  const queryKey = [path, ...students.map((s) => s.code)];
  const query = useQuery({
    queryKey,
    queryFn: () => api<Data>(path),
    gcTime: 0,
  });
  const panelId = useId();
  const [privateOpen, showPrivate] = useState(false);
  const [change, setChange] = useState<Change>();
  const [feedback, setFeedback] = useState("");
  const [fallback, setFallback] = useState("");
  const mutate = useMutation({
    mutationFn: (body: FormData) => api<Data>(path, body),
    onMutate: () => {
      setFeedback("");
      setFallback("");
    },
    onSuccess: (data, body) => {
      client.setQueryData(queryKey, data);
      setChange(undefined);
      const action = body.get("action");
      if (action === "rotate")
        void client.invalidateQueries({
          queryKey: [
            base + "class-access/?class=" + encodeURIComponent(classCode),
          ],
        });
      setFeedback(
        action === "rotate"
          ? "Đã đổi liên kết. Hãy gửi lại cho học sinh."
          : "Đã xóa bài tập.",
      );
    },
    onError: () => setChange(undefined),
  });
  const busy = mutate.isPending || query.isFetching;
  const data = query.data;
  const names = new Map(students.map((s) => [s.code, s.name]));
  async function copy(code?: string, token?: string) {
    if (!data?.join) return;
    const hash = new URLSearchParams({ join: data.join });
    if (token) hash.set("token", token);
    const url = location.origin + "/#" + hash.toString();
    setFeedback("");
    setFallback("");
    try {
      await navigator.clipboard.writeText(url);
      setFeedback(
        code
          ? "Đã sao chép liên kết riêng cho " +
              names.get(code) +
              " (" +
              code +
              ")."
          : "Đã sao chép liên kết chung.",
      );
    } catch {
      setFallback(url);
    }
  }
  return (
    <Card>
      <CardHeader>
        <CardTitle>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2>Bài tập · Lớp {classCode}</h2>
          </div>
        </CardTitle>
      </CardHeader>
      <CardContent className="grid gap-4">
        {query.isPending && <p role="status">Đang tải bài tập…</p>}
        {query.error && (
          <Notice tone="error" title="Không tải được bài tập">
            {query.error.message}
            <Button
              variant="outline"
              disabled={busy}
              onClick={() => void query.refetch()}
            >
              Thử lại
            </Button>
          </Notice>
        )}
        {data && (
          <>
            {onOpenPractice && (
              <AssignSet
                base={base}
                classCode={classCode}
                openBank={onOpenPractice}
              />
            )}
            {mutate.error && (
              <Notice tone="error" title="Không thể cập nhật">
                {mutate.error.message}
              </Notice>
            )}
            <Card className="bg-primary/5">
              <CardContent className="grid gap-3">
                <h3 className="font-medium">Liên kết làm bài</h3>
                <p className="text-sm text-muted-foreground">
                  Cả lớp có thể đọc đề qua liên kết chung. Chỉ gửi liên kết
                  riêng cho đúng học sinh để em xem và nộp bài của mình.
                </p>
                {data.join && (
                  <Input
                    aria-label="Liên kết chung của lớp"
                    readOnly
                    value={
                      location.origin +
                      "/#" +
                      new URLSearchParams({ join: data.join })
                    }
                    onFocus={(e) => e.target.select()}
                  />
                )}
                <div className="flex flex-wrap gap-2">
                  {data.join && (
                    <Button
                      variant="outline"
                      disabled={busy}
                      onClick={() => void copy()}
                    >
                      <Copy aria-hidden />
                      Sao chép liên kết chung
                    </Button>
                  )}
                  <Button
                    variant="outline"
                    disabled={busy}
                    onClick={() =>
                      setChange({
                        action: "rotate",
                        title: "Tạo lại liên kết?",
                        description:
                          "Tất cả liên kết lớp và liên kết riêng hiện tại sẽ hết hiệu lực. Hãy gửi lại liên kết mới.",
                      })
                    }
                  >
                    {data.join ? "Đổi tất cả liên kết" : "Tạo liên kết"}
                  </Button>
                </div>
                {data.join && (
                  <Button
                    aria-controls={panelId}
                    aria-expanded={privateOpen}
                    onClick={() => showPrivate(!privateOpen)}
                  >
                    {privateOpen
                      ? "Ẩn liên kết riêng"
                      : "Lấy liên kết riêng cho học sinh"}
                    <ChevronDown
                      aria-hidden
                      className={privateOpen ? "rotate-180" : ""}
                    />
                  </Button>
                )}
                <ul
                  id={panelId}
                  hidden={!privateOpen || !data.join}
                  className="mt-3 max-h-64 overflow-auto"
                  aria-label="Liên kết riêng"
                >
                  {(data.credentials ?? []).map((c) => (
                    <li
                      key={c.code}
                      className="flex flex-wrap items-center justify-between gap-2 border-t py-2"
                    >
                      <span className="wrap-anywhere">
                        {names.get(c.code)} · {c.code}
                      </span>
                      <Button
                        size="sm"
                        variant="secondary"
                        disabled={busy || !c.token || !data.join}
                        aria-label={
                          "Sao chép liên kết riêng cho " +
                          names.get(c.code) +
                          " " +
                          c.code
                        }
                        onClick={() => void copy(c.code, c.token)}
                      >
                        <Copy aria-hidden />
                        Sao chép liên kết riêng
                      </Button>
                    </li>
                  ))}
                </ul>
              </CardContent>
            </Card>
            {feedback && <Notice tone="success" title={feedback} />}
            {fallback && (
              <div className="grid gap-2">
                <Label htmlFor="link-copy">Sao chép thủ công</Label>
                <Input
                  id="link-copy"
                  value={fallback}
                  readOnly
                  onFocus={(e) => e.target.select()}
                />
                <Button variant="outline" onClick={() => setFallback("")}>
                  Ẩn liên kết
                </Button>
              </div>
            )}
            {data.assignments.length > 0 && (
              <>
                <h3 className="font-semibold">Bài tự luận đã giao trước đây</h3>
                <Button
                  type="button"
                  variant="outline"
                  className="w-fit"
                  disabled={busy}
                  onClick={() => void query.refetch()}
                >
                  <RefreshCw aria-hidden />
                  Cập nhật bài nộp
                </Button>
              </>
            )}
            {data.assignments.map((a) => (
              <article className="grid gap-2 border-t pt-3" key={a.id}>
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h3 className="font-medium wrap-anywhere">{a.title}</h3>
                  <Button
                    variant="destructive"
                    disabled={busy}
                    onClick={() =>
                      setChange({
                        action: "delete",
                        id: a.id,
                        title: "Xóa bài tập?",
                        description:
                          "Bài “" +
                          a.title +
                          "” và mọi bài nộp liên quan sẽ bị xóa vĩnh viễn.",
                      })
                    }
                  >
                    <Trash2 aria-hidden />
                    Xóa bài tập
                  </Button>
                </div>
                <p className="whitespace-pre-wrap wrap-anywhere">{a.prompt}</p>
                <Disclosure
                  title={
                    <>
                      {" "}
                      Bài đã nộp · {a.submissions.length}/{students.length}{" "}
                    </>
                  }
                >
                  {a.submissions.length === 0 && <p>Chưa có bài nộp.</p>}
                  {a.submissions.map((s) => (
                    <div
                      key={s.code}
                      className="mt-2 rounded-lg bg-muted p-3 wrap-anywhere"
                    >
                      <p className="font-medium">
                        {names.get(s.code)} · {s.code}
                      </p>
                      <p className="whitespace-pre-wrap">{s.answer}</p>
                    </div>
                  ))}
                </Disclosure>
              </article>
            ))}
          </>
        )}
        <Dialog
          open={!!change}
          onOpenChange={(open) => {
            if (!open) setChange(undefined);
          }}
        >
          {change && (
            <DialogContent>
              <DialogTitle>{change.title}</DialogTitle>
              <DialogDescription className="wrap-anywhere">
                {change.description}
              </DialogDescription>
              <DialogFooter>
                <DialogClose render={<Button variant="outline" />}>
                  Hủy
                </DialogClose>
                <Button
                  variant="destructive"
                  disabled={busy}
                  onClick={() => {
                    const body = new FormData();
                    body.set("action", change.action);
                    if (change.id) body.set("id", String(change.id));
                    mutate.mutate(body);
                  }}
                >
                  Xác nhận
                </Button>
              </DialogFooter>
            </DialogContent>
          )}
        </Dialog>
      </CardContent>
    </Card>
  );
}
export default Assignments;
