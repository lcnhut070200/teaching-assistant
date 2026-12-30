import { useState } from "react";
import { createPortal, flushSync } from "react-dom";
import { Printer } from "lucide-react";
import { Button } from "./components/ui/button";

type PrintQuestion = {
  id: number;
  kind: string;
  prompt: string;
  points: number;
  options: { id: number; text: string }[];
};

type Props = {
  title: string;
  classCode: string;
  questions: readonly unknown[];
  answerKey: readonly { question: number; answer: string }[] | null;
};

export function PrintPaper({ title, classCode, questions, answerKey }: Props) {
  const [mode, setMode] = useState<"sheet" | "key" | null>(null);
  const items = questions as PrintQuestion[];
  const answers = new Map(answerKey?.map((row) => [row.question, row.answer]));
  const complete =
    items.length > 0 && items.every((q) => answers.get(q.id)?.trim());
  function print(next: "sheet" | "key") {
    // Mount exactly one document, even when several assessment panels are open.
    flushSync(() => setMode(next));
    try {
      window.print();
    } finally {
      setMode(null);
    }
  }
  return (
    <>
      <div className="flex flex-wrap gap-2">
        <Button
          type="button"
          variant="outline"
          disabled={!items.length}
          onClick={() => print("sheet")}
        >
          <Printer aria-hidden /> In phiếu trả lời
        </Button>
        <Button
          type="button"
          variant="outline"
          disabled={!complete}
          onClick={() => print("key")}
        >
          <Printer aria-hidden /> In đáp án
        </Button>
      </div>
      {mode &&
        createPortal(
          <section id="paper-print">
            <header>
              <div className="flex flex-wrap justify-between gap-2 font-semibold">
                <span>
                  {mode === "sheet"
                    ? "PHIẾU TRẢ LỜI"
                    : "ĐÁP ÁN · DÀNH CHO GIÁO VIÊN"}
                </span>
                <span>
                  Lớp {classCode} ·{" "}
                  {items.reduce((sum, q) => sum + q.points, 0)} điểm
                </span>
              </div>
              <h1 className="my-2 text-xl font-bold">{title}</h1>
              {mode === "sheet" && (
                <p className="my-4">
                  Họ và tên:
                  ......................................................................　
                  Ngày: ....... / ....... / ............
                </p>
              )}
            </header>
            {items.map((q, i) => (
              <article key={q.id}>
                <strong>
                  Câu {i + 1} ({q.points} điểm)
                </strong>
                <p className="whitespace-pre-wrap">{q.prompt}</p>
                {mode === "key" ? (
                  <p className="mt-2 whitespace-pre-wrap font-semibold">
                    Đáp án: {answers.get(q.id)}
                  </p>
                ) : q.kind === "short_text" ? (
                  <div className="paper-lines" />
                ) : (
                  <>
                    <p className="my-1 italic">
                      {q.kind === "multiple_choice"
                        ? "Chọn các đáp án đúng."
                        : "Chọn một đáp án."}
                    </p>
                    {q.options.map((option, n) => (
                      <div key={option.id} className="paper-option">
                        <span className="paper-box" />
                        <span>
                          {String.fromCharCode(65 + n)}. {option.text}
                        </span>
                      </div>
                    ))}
                  </>
                )}
              </article>
            ))}
          </section>,
          document.body,
        )}
    </>
  );
}
