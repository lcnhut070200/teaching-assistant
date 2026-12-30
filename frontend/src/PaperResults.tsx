import { useEffect, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Save } from "lucide-react";
import { Button } from "./components/ui/button";
import { Input } from "./components/ui/input";
import { Textarea } from "./components/ui/textarea";
import { Label } from "./components/ui/label";
import { Card, CardContent, CardHeader, CardTitle } from "./components/ui/card";
import { Notice } from "./Notice";
import { PrintPaper } from "./PrintPaper";
import { PaperCsvImport } from "./PaperCsvImport";
import { api } from "./lib/api";

type Answer = { question: number; answer: string };
export type PaperData = {
  key: { answers: Answer[]; updated: string } | null;
  results: {
    code: string;
    score: number;
    comment: string;
    answers: Answer[];
    updated: string;
  }[];
};
type Props = {
  base: string;
  classCode: string;
  assessmentId: number;
  title: string;
  questions: { id: number; prompt: string; points: number }[];
  students: readonly { code: string; name: string }[];
};
type Row = { score: string; comment: string; version: string };
export function PaperResults({
  base,
  classCode,
  assessmentId,
  title,
  questions,
  students,
}: Props) {
  const path = `${base}paper/?class=${encodeURIComponent(classCode)}&id=${assessmentId}`;
  const client = useQueryClient();
  const query = useQuery({
    queryKey: [path],
    queryFn: () => api<PaperData>(path),
    gcTime: 0,
    refetchOnReconnect: false,
  });
  const [keyVersion, setKeyVersion] = useState("");
  const [draftKey, setDraftKey] = useState<Map<number, string>>();
  const [drafts, setDrafts] = useState(new Map<string, Row>());
  const [confirm, setConfirm] = useState("");
  const dirty = !!draftKey || drafts.size > 0;
  useEffect(() => {
    if (!dirty) return;
    const warn = (event: BeforeUnloadEvent) => event.preventDefault();
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [dirty]);
  const save = useMutation({
    mutationFn: (body: FormData) => api<PaperData>(path, body),
    onSuccess: (data, body) => {
      client.setQueryData([path], data);
      if (body.get("action") === "save_key") setDraftKey(undefined);
      else
        setDrafts((prev) => {
          const next = new Map(prev);
          next.delete(String(body.get("code")));
          return next;
        });
      setConfirm("");
    },
  });
  const total = questions.reduce((n, q) => n + q.points, 0);
  const [importing, setImporting] = useState(false);
  const busy = importing || save.isPending || query.isFetching;
  if (query.isPending) return <p role="status">Đang tải bài giấy…</p>;
  if (!query.data)
    return (
      <Notice tone="error" title="Không tải được bài giấy">
        {query.error.message}{" "}
        <Button variant="outline" onClick={() => void query.refetch()}>
          Thử lại
        </Button>
      </Notice>
    );
  const { key, results } = query.data;
  const answers =
    draftKey ?? new Map(key?.answers.map((a) => [a.question, a.answer]));
  const complete =
    questions.length > 0 && questions.every((q) => answers.get(q.id)?.trim());
  const saved = new Map(results.map((r) => [r.code, r]));
  const edit = () => {
    save.reset();
    setConfirm("");
  };
  const send = (body: FormData, existing: boolean) => {
    const target = JSON.stringify([body.get("action"), body.get("code")]);
    if (existing && confirm !== target) {
      setConfirm(target);
      return;
    }
    setConfirm("");
    save.mutate(body);
  };
  const status = (code: string | null) => {
    const action = code === null ? "save_key" : "save_result";
    if (confirm === JSON.stringify([action, code]))
      return (
        <Notice tone="warning" title="Dữ liệu đã lưu sẽ được thay thế">
          Kiểm tra lại và nhấn lưu lần nữa để xác nhận.
        </Notice>
      );
    if (!save.variables || save.variables.get("code") !== code) return null;
    if (save.error)
      return (
        <Notice tone="error" title="Không thể lưu">
          {save.error.message}
        </Notice>
      );
    if (save.isSuccess)
      return (
        <Notice
          tone="success"
          title={code === null ? "Đã lưu đáp án." : "Đã lưu điểm bài giấy."}
        />
      );
    return null;
  };
  return (
    <section className="grid min-w-0 gap-4" aria-label="Bài giấy">
      <Card className="min-w-0">
        <CardHeader>
          <CardTitle className="wrap-anywhere">Bài giấy · {title}</CardTitle>
        </CardHeader>
        <CardContent className="grid min-w-0 gap-3">
          <Notice tone="info" title="Kết quả bài giấy tách biệt">
            Điểm bài giấy không thay đổi bài làm, báo cáo hoặc tệp CSV trực
            tuyến.
          </Notice>
          <PrintPaper
            title={title}
            classCode={classCode}
            questions={questions}
            answerKey={draftKey ? null : (key?.answers ?? null)}
          />
          <h3 className="font-semibold">Đáp án dành cho giáo viên</h3>
          <p className="text-sm text-muted-foreground">
            Nhập đủ đáp án và lưu để in. Điểm do giáo viên nhập thủ công.
          </p>
          {questions.map((q, i) => (
            <div key={q.id} className="grid gap-1">
              <Label htmlFor={`key-${q.id}`}>Đáp án câu {i + 1}</Label>
              <p className="text-sm text-muted-foreground wrap-anywhere">
                {q.prompt}
              </p>
              <Input
                id={`key-${q.id}`}
                disabled={busy}
                value={answers.get(q.id) ?? ""}
                maxLength={2000}
                onChange={(e) => {
                  edit();
                  if (!draftKey) setKeyVersion(key?.updated ?? "");
                  setDraftKey(new Map(answers).set(q.id, e.target.value));
                }}
              />
            </div>
          ))}
          {status(null)}
          <div className="flex flex-wrap gap-2">
            <Button
              disabled={!complete || !draftKey || busy}
              onClick={() => {
                const body = new FormData();
                body.set("action", "save_key");
                body.set("version", keyVersion);
                body.set(
                  "answers",
                  JSON.stringify(
                    questions.map(({ id }) => ({
                      question: id,
                      answer: answers.get(id)?.trim(),
                    })),
                  ),
                );
                send(body, !!key);
              }}
            >
              <Save aria-hidden /> Lưu đáp án
            </Button>
            {draftKey && (
              <Button
                disabled={busy}
                variant="outline"
                onClick={() => {
                  edit();
                  setDraftKey(undefined);
                }}
              >
                Hủy sửa đáp án
              </Button>
            )}
          </div>
        </CardContent>
      </Card>
      <Card className="min-w-0">
        <CardHeader>
          <CardTitle>
            Nhập điểm bài giấy · {results.length}/{students.length}
          </CardTitle>
        </CardHeader>
        <CardContent className="grid min-w-0 gap-3">
          {!students.length ? (
            <Notice tone="info" title="Lớp chưa có học sinh">
              Nhập danh sách học sinh trước khi nhập điểm.
            </Notice>
          ) : (
            <p className="text-sm text-muted-foreground">
              Nhập điểm nguyên từ 0 đến {total}. Lưu riêng từng dòng trước khi
              rời trang.
            </p>
          )}
          {students.map(({ code, name }) => {
            const previous = saved.get(code);
            const row = drafts.get(code) ?? {
              score: previous ? String(previous.score) : "",
              version: previous?.updated ?? "",
              comment: previous?.comment ?? "",
            };
            const valid = /^\d+$/.test(row.score) && Number(row.score) <= total;
            const change = (patch: Partial<Row>) => {
              edit();
              setDrafts(new Map(drafts).set(code, { ...row, ...patch }));
            };
            const identity = `${name} (${code})`;
            return (
              <div
                role="group"
                aria-label={identity}
                className="grid min-w-0 gap-3 rounded-lg border p-3"
                key={code}
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <strong className="wrap-anywhere">{identity}</strong>
                  <span className="text-sm text-muted-foreground">
                    {drafts.has(code)
                      ? "Chưa lưu"
                      : previous
                        ? "Đã lưu"
                        : "Chưa nhập"}
                  </span>
                </div>
                <div className="grid min-w-0 items-end gap-3 md:grid-cols-[7rem_1fr_auto]">
                  <Label className="grid gap-1">
                    Điểm / {total}
                    <Input
                      type="number"
                      step={1}
                      min={0}
                      max={total}
                      aria-label={`Điểm bài giấy ${name}`}
                      disabled={busy}
                      aria-invalid={!!row.score && !valid}
                      value={row.score}
                      onChange={(e) => change({ score: e.target.value })}
                    />
                  </Label>
                  <Label className="grid min-w-0 gap-1">
                    Nhận xét
                    <Textarea
                      className="min-h-9"
                      aria-label={`Nhận xét bài giấy ${name}`}
                      disabled={busy}
                      value={row.comment}
                      maxLength={1000}
                      onChange={(e) => change({ comment: e.target.value })}
                    />
                  </Label>
                  <Button
                    disabled={!valid || busy || !drafts.has(code)}
                    onClick={() => {
                      const body = new FormData();
                      body.set("action", "save_result");
                      body.set("code", code);
                      body.set("version", row.version);
                      body.set("score", row.score);
                      body.set("maxScore", String(total));
                      body.set(
                        "answers",
                        JSON.stringify(previous?.answers ?? []),
                      );
                      body.set("comment", row.comment);
                      send(body, !!previous);
                    }}
                  >
                    Lưu điểm bài giấy
                  </Button>
                </div>
                {!valid && drafts.has(code) && (
                  <p role="alert" className="text-sm text-destructive">
                    Nhập điểm nguyên từ 0 đến {total}.
                  </p>
                )}
                {status(code)}
                {drafts.has(code) && (
                  <Button
                    className="w-fit"
                    variant="outline"
                    disabled={busy}
                    onClick={() => {
                      edit();
                      const next = new Map(drafts);
                      next.delete(code);
                      setDrafts(next);
                    }}
                  >
                    Hủy thay đổi
                  </Button>
                )}
              </div>
            );
          })}
        </CardContent>
      </Card>
      <PaperCsvImport
        path={path}
        students={students}
        total={total}
        dirty={dirty}
        disabled={busy}
        busy={importing}
        setBusy={setImporting}
        onSuccess={edit}
      />
    </section>
  );
}
