import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Plus, RefreshCw, Send, X } from "lucide-react";
import { api } from "./lib/api";
import { Button } from "./components/ui/button";
import { Input } from "./components/ui/input";
import { Textarea } from "./components/ui/textarea";
import { Label } from "./components/ui/label";
import { Card, CardContent, CardHeader, CardTitle } from "./components/ui/card";
import { Notice } from "./Notice";
import { AssessmentReport } from "./AssessmentReport";
import { Checkbox } from "./components/ui/checkbox";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "./components/ui/select";

type Question = {
  type: "single_choice" | "multiple_choice" | "short_text";
  prompt: string;
  points: number;
  options: string[];
  correct: number[];
};
type Assessment = {
  id: number;
  title: string;
  instructions?: string;
  status: "draft" | "published" | "closed";
  questions: Question[];
  completion?: number;
  submissions?: number;
  attempts?: {
    code?: string;
    status: string;
    score?: number;
    maxScore?: number;
  }[];
};
type Props = {
  base?: string;
  classCode: string;
  students?: readonly { code: string; name: string }[];
};

const blank = (): Question => ({
  type: "single_choice",
  prompt: "",
  points: 1,
  options: ["", ""],
  correct: [],
});

/** Teacher assessment authoring. The API accepts GET /assessments/?class=CODE and FormData actions create, publish, close. */
export function Assessments({ base = "", classCode, students = [] }: Props) {
  const [reportId, setReportId] = useState<number>();
  const path = `${base}assessments/?class=${encodeURIComponent(classCode)}`;
  const client = useQueryClient();
  const query = useQuery({
    queryKey: [path],
    queryFn: () => api<{ assessments: Assessment[] }>(path),
  });
  const [title, setTitle] = useState("");
  const [instructions, setInstructions] = useState("");
  const [questions, setQuestions] = useState<Question[]>([blank()]);
  const [feedback, setFeedback] = useState("");
  const [editing, setEditing] = useState<number | undefined>();
  const mutation = useMutation({
    mutationFn: (body: FormData) =>
      api<{ assessments: Assessment[] }>(path, body),
    onSuccess: (data) => {
      client.setQueryData([path], data);
      if (!editing) {
        setTitle("");
        setInstructions("");
        setQuestions([blank()]);
      }
      setEditing(undefined);
      setFeedback("Đã cập nhật bài kiểm tra.");
    },
  });
  const busy = query.isFetching || mutation.isPending;
  const submit = (action: string, id?: number) => {
    const body = new FormData();
    body.set("action", action);
    if (id) body.set("id", String(id));
    if (action === "create" || action === "update") {
      body.set("title", title.trim());
      body.set("instructions", instructions.trim());
      body.set(
        "questions",
        JSON.stringify(
          questions.map((q) => ({
            prompt: q.prompt,
            kind: q.type,
            points: q.points,
            options:
              q.type === "short_text"
                ? []
                : q.options.map((text, i) => ({
                    text,
                    correct: q.correct.includes(i),
                  })),
          })),
        ),
      );
    }
    mutation.mutate(body);
  };
  const update = (index: number, patch: Partial<Question>) =>
    setQuestions((all) =>
      all.map((q, i) => (i === index ? { ...q, ...patch } : q)),
    );
  return (
    <Card>
      <CardHeader>
        <CardTitle>Kiểm tra · Lớp {classCode}</CardTitle>
      </CardHeader>
      <CardContent className="grid gap-5">
        {query.isPending && <p role="status">Đang tải bài kiểm tra…</p>}
        {query.error && (
          <Notice tone="error" title="Không tải được bài kiểm tra">
            <Button variant="outline" onClick={() => void query.refetch()}>
              <RefreshCw aria-hidden /> Thử lại
            </Button>
          </Notice>
        )}
        {feedback && (
          <Notice tone="success" title="Đã lưu">
            {feedback}
          </Notice>
        )}
        {mutation.error && (
          <Notice tone="error" title="Không thể cập nhật">
            {mutation.error.message}
          </Notice>
        )}
        <form
          className="grid gap-3 rounded-lg border p-4"
          onSubmit={(e) => {
            e.preventDefault();
            if (title.trim() && questions.every((q) => q.prompt.trim()))
              submit("create");
          }}
        >
          <h3 className="font-semibold">Tạo bản nháp</h3>
          <Label htmlFor="assessment-title">Tên bài kiểm tra</Label>
          <Input
            id="assessment-title"
            value={title}
            maxLength={200}
            required
            onChange={(e) => setTitle(e.target.value)}
          />
          <Label htmlFor="assessment-instructions">Hướng dẫn (tùy chọn)</Label>
          <Textarea
            id="assessment-instructions"
            value={instructions}
            onChange={(e) => setInstructions(e.target.value)}
          />
          {questions.map((q, i) => (
            <div className="grid gap-2 rounded border p-3" key={i}>
              <div className="flex items-center justify-between">
                <strong>Câu {i + 1}</strong>
                {questions.length > 1 && (
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon"
                    aria-label="Xóa câu hỏi"
                    onClick={() =>
                      setQuestions((all) => all.filter((_, n) => n !== i))
                    }
                  >
                    <X aria-hidden />
                  </Button>
                )}
              </div>
              <Textarea
                aria-label={`Nội dung câu ${i + 1}`}
                value={q.prompt}
                required
                onChange={(e) => update(i, { prompt: e.target.value })}
              />
              <Select
                value={q.type}
                onValueChange={(value) =>
                  update(i, {
                    type: value as Question["type"],
                    options:
                      value === "short_text"
                        ? []
                        : q.options.length
                          ? q.options
                          : ["", ""],
                    correct: [],
                  })
                }
              >
                <SelectTrigger aria-label={`Loại câu ${i + 1}`}>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="single_choice">Một đáp án</SelectItem>
                  <SelectItem value="multiple_choice">Nhiều đáp án</SelectItem>
                  <SelectItem value="short_text">Trả lời ngắn</SelectItem>
                </SelectContent>
              </Select>
              <Label htmlFor={`points-${i}`}>Điểm</Label>
              <Input
                id={`points-${i}`}
                type="number"
                min={1}
                max={100}
                value={q.points}
                onChange={(e) =>
                  update(i, {
                    points: Math.max(1, Number(e.target.value) || 1),
                  })
                }
              />
              {(q.type === "single_choice" || q.type === "multiple_choice") &&
                q.options.map((option, n) => (
                  <div className="flex gap-2" key={n}>
                    <Input
                      placeholder={`Đáp án ${n + 1}`}
                      aria-label={`Đáp án ${n + 1} câu ${i + 1}`}
                      value={option}
                      onChange={(e) =>
                        update(i, {
                          options: q.options.map((v, x) =>
                            x === n ? e.target.value : v,
                          ),
                        })
                      }
                    />
                    <Label className="flex items-center gap-1 text-sm">
                      <Checkbox
                        name={`correct-${i}`}
                        checked={q.correct.includes(n)}
                        onCheckedChange={(checked) =>
                          update(i, {
                            correct:
                              q.type === "single_choice"
                                ? checked
                                  ? [n]
                                  : []
                                : checked
                                  ? [...q.correct, n]
                                  : q.correct.filter((x) => x !== n),
                          })
                        }
                      />{" "}
                      đúng
                    </Label>
                  </div>
                ))}
              {(q.type === "single_choice" || q.type === "multiple_choice") && (
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => update(i, { options: [...q.options, ""] })}
                >
                  <Plus aria-hidden /> Thêm đáp án
                </Button>
              )}
            </div>
          ))}
          <div className="flex flex-wrap gap-2">
            <Button
              type="button"
              variant="outline"
              onClick={() => setQuestions((all) => [...all, blank()])}
            >
              <Plus aria-hidden /> Thêm câu hỏi
            </Button>
            <Button type="submit" disabled={busy || !title.trim()}>
              <Send aria-hidden />{" "}
              {editing ? "Cập nhật bản nháp" : "Lưu bản nháp"}
            </Button>
          </div>
        </form>
        <div className="grid gap-3">
          <div className="flex items-center justify-between">
            <h3 className="font-semibold">Bài kiểm tra của lớp</h3>
            <Button
              variant="outline"
              size="sm"
              onClick={() => void query.refetch()}
              disabled={busy}
            >
              <RefreshCw aria-hidden /> Cập nhật
            </Button>
          </div>
          {(query.data?.assessments ?? []).map((item) => (
            <article className="rounded-lg border p-4" key={item.id}>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h4 className="font-medium">{item.title}</h4>
                  <p className="text-sm text-muted-foreground">
                    {item.questions.length} câu ·{" "}
                    {item.status === "draft"
                      ? "Bản nháp"
                      : item.status === "published"
                        ? "Đang mở"
                        : "Đã đóng"}
                  </p>
                </div>
                <div className="flex gap-2">
                  {item.status !== "draft" && (
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() =>
                        setReportId(reportId === item.id ? undefined : item.id)
                      }
                    >
                      Báo cáo
                    </Button>
                  )}
                  {item.status === "draft" && (
                    <>
                      <Button
                        size="sm"
                        variant="outline"
                        disabled={busy}
                        onClick={() => {
                          setEditing(item.id);
                          setTitle(item.title);
                          setInstructions(item.instructions ?? "");
                          setQuestions(
                            item.questions.map((q) => ({
                              ...q,
                              type:
                                (q as Question & { kind?: Question["type"] })
                                  .kind ?? q.type,
                              options: (q.options ?? []).map((option) =>
                                typeof option === "string"
                                  ? option
                                  : ((option as { text?: string }).text ?? ""),
                              ),
                              correct: (q.options ?? [])
                                .map((option, n) =>
                                  (option as { correct?: boolean }).correct
                                    ? n
                                    : -1,
                                )
                                .filter((n) => n >= 0),
                            })),
                          );
                        }}
                      >
                        Chỉnh sửa
                      </Button>
                      <Button
                        size="sm"
                        disabled={busy}
                        onClick={() => submit("publish", item.id)}
                      >
                        Mở cho học sinh
                      </Button>
                    </>
                  )}
                  {item.status === "published" && (
                    <Button
                      size="sm"
                      variant="outline"
                      disabled={busy}
                      onClick={() => submit("close", item.id)}
                    >
                      Đóng bài
                    </Button>
                  )}
                </div>
              </div>
              <p className="mt-2 text-sm">
                Đã nộp:{" "}
                {item.submissions ??
                  item.attempts?.filter((a) => a.status !== "in_progress")
                    .length ??
                  0}{" "}
                · Hoàn thành:{" "}
                {item.completion ??
                  item.attempts?.filter((a) => a.status === "submitted")
                    .length ??
                  0}
              </p>
              {item.attempts?.length ? (
                <ul className="mt-2 grid gap-1 text-sm">
                  {item.attempts.map((a, i) => (
                    <li key={i}>
                      {students.find((s) => s.code === a.code)?.name ??
                        a.code ??
                        "Học sinh"}
                      : {a.score ?? 0}/{a.maxScore ?? 0}
                    </li>
                  ))}
                </ul>
              ) : null}
              {reportId === item.id && (
                <div className="mt-4 border-t pt-4">
                  <AssessmentReport base={base} assessmentId={item.id} />
                </div>
              )}
            </article>
          ))}
        </div>
      </CardContent>
    </Card>
  );
}
export default Assessments;
