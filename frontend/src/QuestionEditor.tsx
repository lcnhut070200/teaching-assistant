import { QuestionBank } from "./QuestionBank";
import { Section, focusInSection } from "./components/shared/Section";
import { ListChecks } from "lucide-react";
import { Check, ArrowUp, ArrowDown, Plus } from "lucide-react";
import { Button } from "./components/ui/button";
import { Badge } from "./components/ui/badge";
import { Input } from "./components/ui/input";
import { Textarea } from "./components/ui/textarea";
import { Label } from "./components/ui/label";
import { Card, CardContent, CardHeader, CardTitle } from "./components/ui/card";
import { Checkbox } from "./components/ui/checkbox";
import type { ReactNode, Dispatch, SetStateAction } from "react";
import { RadioGroup, RadioGroupItem } from "./components/ui/radio-group";
import { ToggleGroup, ToggleGroupItem } from "./components/ui/toggle-group";
const questionTypes = [
  ["single_choice", "Một đáp án"],
  ["multiple_choice", "Nhiều đáp án"],
  ["boolean", "Đúng / Sai"],
  ["short_text", "Tự luận"],
] as const;
function isBoolean(q: Question) {
  return (
    q.type === "single_choice" &&
    q.options.length === 2 &&
    q.options[0] === "Đúng" &&
    q.options[1] === "Sai"
  );
}

export type Question = {
  type: "single_choice" | "multiple_choice" | "short_text";
  prompt: string;
  points: number;
  options: string[];
  correct: number[];
  explanation?: string;
};
export function editableOptions(q: {
  kind: Question["type"];
  options: { text: string }[];
}) {
  const values = q.options.map((o) => o.text);
  if (
    q.kind !== "short_text" &&
    questionTypeLabel(q.kind, q.options) !== "Đúng / Sai"
  )
    while (values.length < 4) values.push("");
  return values;
}
export function questionTypeLabel(
  kind: Question["type"],
  options: { text: string }[],
) {
  if (kind === "multiple_choice") return "Nhiều đáp án";
  if (kind === "short_text") return "Tự luận";
  if (
    options.length === 2 &&
    options[0]?.text === "Đúng" &&
    options[1]?.text === "Sai"
  )
    return "Đúng / Sai";
  return "Một đáp án";
}
function AnswerSelection({
  single,
  selected,
  change,
  children,
}: {
  single: boolean;
  selected?: number;
  change: (n: number) => void;
  children: React.ReactNode;
}) {
  if (!single)
    return (
      <div role="group" aria-label="Các đáp án đúng" className="grid gap-2">
        {children}
      </div>
    );
  return (
    <RadioGroup
      aria-label="Đáp án đúng"
      value={selected == null ? "" : String(selected)}
      onValueChange={(v) => change(Number(v))}
    >
      {children}
    </RadioGroup>
  );
}
export function questionError(q: Question) {
  if (!q.prompt.trim()) return "Nhập nội dung câu hỏi.";
  if (q.type === "short_text") return "";
  if (!isBoolean(q)) {
    if (q.options.length > 4)
      return "Câu này có hơn 4 đáp án. Hãy chia lại câu hỏi trước khi lưu.";
    const missing = q.options.flatMap((v, n) =>
      v.trim() ? [] : [String.fromCharCode(65 + n)],
    );
    if (missing.length)
      return "Điền đầy đủ 4 đáp án. Còn thiếu " + missing.join(", ") + ".";
  }
  if (q.type === "single_choice" && q.correct.length !== 1)
    return "Chọn một đáp án đúng.";
  if (q.type === "multiple_choice" && q.correct.length < 2)
    return "Chọn ít nhất hai đáp án đúng.";
  return "";
}
export function startedQuestion(q: Question) {
  return !!(
    q.prompt.trim() ||
    q.explanation?.trim() ||
    q.correct.length ||
    (!isBoolean(q) && q.options.some((v) => v.trim()))
  );
}
type Choice = { text: string; correct: boolean };

export function QuestionCard({
  index,
  kind,
  prompt,
  points,
  options,
  explanation,
  error,
  children,
}: {
  index: number;
  kind: Question["type"];
  prompt: string;
  points: number;
  options: Choice[];
  explanation?: string;
  error?: string;
  children?: ReactNode;
}) {
  const missing = kind !== "short_text" && !options.some((o) => o.correct);
  return (
    <Card className="min-w-0">
      <CardHeader className="flex flex-wrap items-center gap-2 border-b pb-3">
        <h3 className="min-w-0 grow basis-64 whitespace-pre-wrap wrap-anywhere text-base sm:text-lg font-semibold leading-snug">
          Câu {index + 1}: <span>{prompt || "Chưa nhập nội dung"}</span>
        </h3>
        <Badge variant="outline">{questionTypeLabel(kind, options)}</Badge>
        <span className="text-sm text-muted-foreground">{points} điểm</span>
        {children && (
          <div className="flex w-full items-center justify-end sm:w-auto">
            {children}
          </div>
        )}
      </CardHeader>
      <CardContent className="grid min-w-0 gap-3 [overflow-wrap:anywhere]">
        <AnswerGrid options={options} />
        {error ? (
          <p className="text-sm text-destructive">{error}</p>
        ) : (
          missing && (
            <p className="text-sm text-muted-foreground">
              Chưa chọn đáp án đúng
            </p>
          )
        )}
        {explanation && (
          <p className="whitespace-pre-wrap text-sm">Lời giải: {explanation}</p>
        )}
      </CardContent>
    </Card>
  );
}

function AnswerGrid({ options }: { options: Choice[] }) {
  if (!options.length) return null;
  return (
    <div className="grid min-w-0 gap-2 sm:grid-cols-2">
      {options.map((o, n) => (
        <div
          key={n}
          className={`flex min-w-0 items-center gap-2 rounded-lg border p-3 ${o.correct && o.text.trim() ? "border-success-border bg-success-surface font-medium text-success" : "bg-muted/40"}`}
        >
          <span className="font-semibold">{String.fromCharCode(65 + n)}.</span>
          <span className="min-w-0 whitespace-pre-wrap [overflow-wrap:anywhere]">
            {o.text || "Chưa nhập"}
          </span>
          {o.correct && o.text.trim() && (
            <>
              <Check className="ml-auto size-4 shrink-0" aria-hidden />
              <span className="sr-only">Đáp án đúng</span>
            </>
          )}
        </div>
      ))}
    </div>
  );
}
export const blank = (): Question => ({
  type: "single_choice",
  prompt: "",
  points: 1,
  options: ["", "", "", ""],
  correct: [],
});

export function focusQuestion(index: number) {
  requestAnimationFrame(() =>
    focusInSection(document.getElementById("prompt-" + index)),
  );
}

type Setter<T> = Dispatch<SetStateAction<T>>;
export type EditRow = { index: number; original: Question };
export function QuestionEditor({
  base,
  title,
  questions,
  setQuestions,
  adding,
  setAdding,
  editRow,
  setEditRow,
  tried,
  setTried,
  onDirty,
  practice = false,
}: {
  base: string;
  title: string;
  questions: Question[];
  setQuestions: Setter<Question[]>;
  adding: boolean;
  setAdding: Setter<boolean>;
  editRow?: EditRow;
  setEditRow: Setter<EditRow | undefined>;
  tried: boolean;
  setTried: Setter<boolean>;
  onDirty: () => void;
  practice?: boolean;
}) {
  const count = questions.length - Number(adding);
  const update = (index: number, patch: Partial<Question>) => {
    onDirty();
    setQuestions((all) =>
      all.map((q, i) => (i === index ? { ...q, ...patch } : q)),
    );
  };
  function move(index: number, delta: number) {
    onDirty();
    setQuestions((prev) => {
      const next = [...prev];
      next.splice(index + delta, 0, ...next.splice(index, 1));
      return next;
    });
  }
  return (
    <Section
      title="Soạn câu hỏi"
      icon={ListChecks}
      summary={[title, count + " câu"].filter(Boolean).join(" · ")}
    >
      <QuestionBank
        base={base}
        practice={practice}
        disabled={!!editRow}
        onAdd={(q) => {
          onDirty();
          const next = {
            ...q,
            options: editableOptions({
              kind: q.type,
              options: q.options.map((text) => ({ text })),
            }),
          };
          setQuestions((old) =>
            adding
              ? [...old.slice(0, -1), next, old[old.length - 1]]
              : [...old, next],
          );
        }}
      />
      {questions.map((q, i) => {
        const isNew = adding && i === count;
        if (!isNew && editRow?.index !== i) {
          const choices = q.options
            .map((text, n) => ({
              text,
              correct: q.correct.includes(n),
            }))
            .filter((o) => o.text.trim() || o.correct);
          return (
            <QuestionCard
              key={i}
              index={i}
              kind={q.type}
              prompt={q.prompt}
              points={q.points}
              options={choices}
              explanation={q.explanation}
              error={questionError(q)}
            >
              <Button
                type="button"
                variant="ghost"
                size="icon"
                aria-label={"Chuyển lên câu " + (i + 1)}
                disabled={!i || !!editRow}
                onClick={() => move(i, -1)}
              >
                <ArrowUp />
              </Button>
              <Button
                type="button"
                variant="ghost"
                size="icon"
                aria-label={"Chuyển xuống câu " + (i + 1)}
                disabled={i === count - 1 || !!editRow}
                onClick={() => move(i, 1)}
              >
                <ArrowDown />
              </Button>
              <Button
                type="button"
                variant="ghost"
                size="sm"
                aria-label={"Sửa câu " + (i + 1)}
                disabled={!!editRow}
                onClick={() => {
                  setEditRow({ index: i, original: q });
                  focusQuestion(i);
                }}
              >
                Sửa
              </Button>
              <Button
                type="button"
                variant="destructive"
                size="sm"
                aria-label={"Xóa câu " + (i + 1)}
                disabled={!!editRow}
                onClick={() => {
                  onDirty();
                  setQuestions((all) => all.filter((_, n) => n !== i));
                }}
              >
                Xóa
              </Button>
            </QuestionCard>
          );
        }
        if (isNew && editRow) return null;
        return (
          <Card key={i} className="min-w-0">
            <CardHeader>
              <CardTitle>
                {isNew ? "Thêm câu hỏi mới" : "Sửa câu " + (i + 1)}
              </CardTitle>
            </CardHeader>
            <CardContent className="grid min-w-0 gap-3">
              <ToggleGroup
                variant="outline"
                className={
                  practice
                    ? "grid w-full grid-cols-1 sm:grid-cols-3"
                    : "grid w-full grid-cols-2 sm:grid-cols-4"
                }
                aria-label={`Loại câu ${i + 1}`}
                value={[isBoolean(q) ? "boolean" : q.type]}
                onValueChange={([v]) => {
                  if (!v) return;
                  const type =
                    v === "boolean" ? "single_choice" : (v as Question["type"]);
                  update(i, {
                    type,
                    options:
                      v === "boolean"
                        ? ["Đúng", "Sai"]
                        : type === "short_text"
                          ? []
                          : isBoolean(q) || !q.options.length
                            ? blank().options
                            : q.options,
                    correct: [],
                  });
                }}
              >
                {questionTypes
                  .filter(([value]) => !practice || value !== "short_text")
                  .map(([value, label]) => (
                    <ToggleGroupItem
                      className="h-auto w-full flex-col items-start gap-1 rounded-lg px-2 py-3 text-left whitespace-normal data-pressed:border-primary data-pressed:bg-primary/10 data-pressed:text-primary"
                      key={value}
                      value={value}
                    >
                      <span>{label}</span>
                      <span className="text-xs font-normal text-muted-foreground">
                        {
                          {
                            single_choice: "Chọn một",
                            multiple_choice: "Chọn các ý đúng",
                            boolean: "Chọn đúng hoặc sai",
                            short_text: "Học sinh tự viết",
                          }[value]
                        }
                      </span>
                    </ToggleGroupItem>
                  ))}
              </ToggleGroup>
              <Label htmlFor={"prompt-" + i}>Nội dung câu hỏi</Label>
              <Textarea
                id={"prompt-" + i}
                aria-required="true"
                aria-label={`Nội dung câu ${i + 1}`}
                value={q.prompt}
                onChange={(e) => update(i, { prompt: e.target.value })}
              />
              {q.type !== "short_text" && (
                <div className="grid gap-2">
                  <p className="text-sm font-medium">
                    {isBoolean(q)
                      ? "Đáp án đúng"
                      : q.type === "single_choice"
                        ? "Các đáp án · Chọn một đáp án đúng"
                        : "Các đáp án · Chọn ít nhất hai đáp án đúng"}
                  </p>
                  {isBoolean(q) ? (
                    <RadioGroup
                      className="flex gap-6"
                      value={q.correct[0] ?? null}
                      aria-label="Đáp án đúng"
                      onValueChange={(n) => update(i, { correct: [Number(n)] })}
                    >
                      {q.options.map((text, n) => (
                        <Label key={text}>
                          <RadioGroupItem value={n} />
                          {text}
                        </Label>
                      ))}
                    </RadioGroup>
                  ) : (
                    <AnswerSelection
                      single={q.type === "single_choice"}
                      selected={q.correct[0]}
                      change={(n) => update(i, { correct: [n] })}
                    >
                      {q.options.map((option, n) => (
                        <div
                          className="flex min-w-0 items-center gap-2"
                          key={n}
                        >
                          <Label className="flex shrink-0 items-center gap-1 text-sm">
                            {q.type === "single_choice" ? (
                              <RadioGroupItem
                                value={String(n)}
                                aria-label={`Đáp án ${n + 1} đúng`}
                              />
                            ) : (
                              <Checkbox
                                name={`correct-${i}`}
                                aria-label={`Đáp án ${n + 1} đúng`}
                                checked={q.correct.includes(n)}
                                onCheckedChange={(checked) =>
                                  update(i, {
                                    correct: checked
                                      ? [...q.correct, n]
                                      : q.correct.filter((x) => x !== n),
                                  })
                                }
                              />
                            )}
                            <strong className="self-center">
                              {String.fromCharCode(65 + n)}.
                            </strong>
                          </Label>
                          <Input
                            aria-required="true"
                            placeholder={`Đáp án ${String.fromCharCode(65 + n)}`}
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
                        </div>
                      ))}
                    </AnswerSelection>
                  )}
                </div>
              )}
              <Label htmlFor={`points-${i}`}>Điểm</Label>
              <Input
                id={`points-${i}`}
                className="w-28"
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
              <Label htmlFor={"explain-" + i}>Lời giải (tùy chọn)</Label>
              <Textarea
                id={"explain-" + i}
                value={q.explanation ?? ""}
                onChange={(e) => update(i, { explanation: e.target.value })}
              />
              {questionError(q) && (tried || !isNew || startedQuestion(q)) && (
                <p role="alert" className="font-medium text-destructive">
                  {questionError(q)}
                </p>
              )}
              {isNew ? (
                <Button
                  type="button"
                  onClick={() => {
                    if (questionError(q)) {
                      setTried(true);
                      return;
                    }
                    setTried(false);
                    setQuestions((all) => [...all, blank()]);
                    focusQuestion(i + 1);
                  }}
                >
                  <Plus />
                  Thêm câu hỏi
                </Button>
              ) : (
                <div className="flex gap-2">
                  <Button
                    type="button"
                    disabled={!!questionError(q)}
                    onClick={() => setEditRow(undefined)}
                  >
                    Xong
                  </Button>
                  <Button
                    type="button"
                    variant="outline"
                    onClick={() => {
                      if (editRow) update(i, editRow.original);
                      setEditRow(undefined);
                    }}
                  >
                    Hủy sửa
                  </Button>
                </div>
              )}
            </CardContent>
          </Card>
        );
      })}
      {!adding && !editRow && (
        <Button
          type="button"
          variant="outline"
          onClick={() => {
            setAdding(true);
            setQuestions((all) => [...all, blank()]);
            focusQuestion(count);
          }}
        >
          <Plus />
          Thêm câu hỏi
        </Button>
      )}
    </Section>
  );
}
