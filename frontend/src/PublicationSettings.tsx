import { Checkbox } from "./components/ui/checkbox";
import { Label } from "./components/ui/label";

export const publicationDefaults = {
  showScore: false,
  scoreOnGrade: false,
  showAnswers: false,
  showExplanations: true,
  showFeedback: false,
};
export type Publication = typeof publicationDefaults;
export function publicationFrom(item: Partial<Publication>): Publication {
  return {
    showScore: !!item.showScore,
    scoreOnGrade: !!item.scoreOnGrade,
    showAnswers: !!item.showAnswers,
    showExplanations: item.showExplanations ?? true,
    showFeedback: !!item.showFeedback,
  };
}
export function appendPublication(body: FormData, settings: Publication) {
  for (const [key, value] of Object.entries(settings))
    body.set(key, value ? "1" : "0");
}
export function PublicationSettings({
  value,
  onChange,
  disabled,
}: {
  value: Publication;
  onChange: (next: Publication) => void;
  disabled: boolean;
}) {
  function option(key: keyof Publication, label: string) {
    return (
      <Label className="items-start leading-snug">
        <Checkbox
          checked={value[key]}
          disabled={disabled}
          onCheckedChange={(checked) =>
            onChange({ ...value, [key]: checked === true })
          }
        />
        {label}
      </Label>
    );
  }
  return (
    <div className="col-span-full grid gap-4">
      <div className="grid gap-3 sm:grid-cols-2">
        <div className="grid content-start gap-3">
          {option("showScore", "Cho học sinh xem điểm")}
          {value.showScore && (
            <div className="grid gap-2 pl-6">
              {option("scoreOnGrade", "Hiện điểm ngay khi chấm xong")}
              <p className="text-sm text-muted-foreground">
                {value.scoreOnGrade
                  ? "Trắc nghiệm tự chấm ngay khi nộp. Bài có tự luận chờ giáo viên chấm xong."
                  : "Điểm chỉ hiện sau khi đề đóng và bài đã chấm xong."}
              </p>
            </div>
          )}
        </div>
        <div className="grid gap-3">
          {option("showAnswers", "Cho học sinh xem đáp án đúng")}
          {value.showAnswers && (
            <div className="pl-6">
              {option("showExplanations", "Kèm lời giải")}
            </div>
          )}
          {option("showFeedback", "Chia sẻ nhận xét tự luận")}
        </div>
      </div>
      <p className="text-sm text-muted-foreground">
        Đáp án, lời giải và nhận xét chỉ hiện sau khi đề đóng và bài được chấm
        xong. Cài đặt áp dụng cho cả các lần làm lại.
      </p>
    </div>
  );
}
