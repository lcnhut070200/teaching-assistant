import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { api } from "./lib/api";
import type { Question } from "./QuestionEditor";
import type { Year } from "./PlanForm";
import { Disclosure } from "./components/shared/Disclosure";
import { SearchField } from "./components/layout/PageChrome";
import { Button } from "./components/ui/button";
import { Choice } from "./Schedule";

type BankItem = Question & { sources: { title: string; code: string }[] };
export function QuestionBank({
  base,
  practice,
  disabled,
  onAdd,
}: {
  base: string;
  practice: boolean;
  disabled: boolean;
  onAdd: (q: Question) => void;
}) {
  const [open, setOpen] = useState(false);
  const [term, search] = useState("");
  const [year, changeYear] = useState(Number(base.split("/")[1]));
  const config = useQueryClient().getQueryData<Year>([base]);
  const years = Array.from(
    new Set([Number(base.split("/")[1]), ...(config?.savedYears ?? [])]),
  );
  const path = "years/" + year + "/questions/";
  const query = useQuery({
    queryKey: [path],
    queryFn: () => api<{ questions: BankItem[] }>(path),
    enabled: open,
  });
  const normalize = (s: string) =>
    s
      .toLowerCase()
      .normalize("NFD")
      .replace(/\p{M}/gu, "")
      .replaceAll("đ", "d");
  const keyword = normalize(term.trim());
  const matches = open
    ? (query.data?.questions ?? []).flatMap(({ sources, ...q }) => {
        if (practice && q.type === "short_text") return [];
        const source = sources.find((s) =>
          normalize([q.prompt, s.title, s.code].join(" ")).includes(keyword),
        );
        return source ? [{ ...q, ...source }] : [];
      })
    : [];
  const [feedback, setFeedback] = useState("");
  return (
    <Disclosure
      title="Ngân hàng câu hỏi"
      keepMounted={false}
      onOpenChange={setOpen}
    >
      <div className="grid gap-3">
        <div className="flex flex-wrap gap-2">
          <SearchField
            className="grow basis-48"
            placeholder="Tìm câu hỏi, tên đề hoặc lớp"
            aria-label="Tìm trong ngân hàng câu hỏi"
            value={term}
            onChange={(e) => search(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") e.preventDefault();
            }}
          />
          {years.length > 1 && (
            <Choice
              label="Năm học nguồn"
              options={years.map((y) => y + "–" + (y + 1))}
              value={years.indexOf(year)}
              change={(i) => changeYear(years[i])}
            />
          )}
        </div>
        {feedback && <p role="status">{feedback}</p>}
        {query.isPending ? (
          <p>Đang tải câu hỏi…</p>
        ) : query.error ? (
          <Button
            type="button"
            variant="outline"
            onClick={() => query.refetch()}
          >
            Thử tải lại câu hỏi
          </Button>
        ) : !matches.length ? (
          <p>
            {term
              ? "Không tìm thấy câu hỏi phù hợp."
              : "Chưa có câu hỏi phù hợp từ các đề đã giao trong năm này."}
          </p>
        ) : (
          <div className="grid max-h-72 gap-2 overflow-auto">
            {matches.map(({ code, title, ...q }, i) => (
              <div
                className="grid gap-2 rounded-lg border p-3 sm:grid-cols-[1fr_auto] sm:items-center"
                key={i}
              >
                <div className="min-w-0">
                  <p className="text-muted-foreground">
                    Lớp {code} · {title}
                  </p>
                  <p className="font-semibold">{q.prompt}</p>
                  {q.options.length > 0 && (
                    <p>
                      {q.options
                        .map((o, j) => (q.correct.includes(j) ? "✓ " : "") + o)
                        .join(" · ")}
                    </p>
                  )}
                </div>
                <Button
                  type="button"
                  variant="outline"
                  disabled={disabled}
                  onClick={() => {
                    onAdd(q);
                    setFeedback("Đã thêm câu hỏi từ " + title + ".");
                  }}
                >
                  Dùng câu hỏi
                </Button>
              </div>
            ))}
          </div>
        )}
      </div>
    </Disclosure>
  );
}
