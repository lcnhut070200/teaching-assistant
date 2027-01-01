import { Checkbox } from "./components/ui/checkbox";
import { Label } from "./components/ui/label";

export const publicationDefaults = {
  showScore: false,
  scoreOnGrade: false,
  showAnswers: false,
  answersOnGrade: false,
  showExplanations: true,
  showFeedback: false,
};
export type Publication = typeof publicationDefaults;
export function publicationFrom(item: Partial<Publication>): Publication {
  return {
    showScore: !!item.showScore,
    scoreOnGrade: !!item.scoreOnGrade,
    showAnswers: !!item.showAnswers,
    answersOnGrade: !!item.showAnswers && !!item.answersOnGrade,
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
            onChange({
              ...value,
              [key]: checked === true,
              ...(key === "showAnswers" && !checked
                ? { answersOnGrade: false }
                : {}),
            })
          }
        />
        {label}
      </Label>
    );
  }
  return (
    <div className="col-span-full grid gap-3 lg:grid-cols-3">
      <div className="grid content-start gap-3 rounded-xl border bg-muted/30 p-4">
        {option("showScore", "Cho học sinh xem điểm")}
        {value.showScore && (
          <div className="grid gap-2 pl-6">
            {option("scoreOnGrade", "Hiện điểm ngay khi chấm xong")}
            <p className="text-sm text-muted-foreground">
              {value.scoreOnGrade
                ? "Trắc nghiệm tự chấm khi nộp. Bài có tự luận chờ giáo viên chấm xong."
                : "Điểm chỉ hiện sau khi đề đóng và bài đã chấm xong."}
            </p>
          </div>
        )}
      </div>
      <div className="grid content-start gap-3 rounded-xl border bg-muted/30 p-4">
        {option("showAnswers", "Cho học sinh xem đáp án đúng")}
        {value.showAnswers && (
          <div className="grid gap-2 pl-6">
            {option("answersOnGrade", "Hiện đáp án ngay khi chấm xong")}
            {option("showExplanations", "Kèm lời giải")}
            <p className="text-sm text-muted-foreground">
              {value.answersOnGrade
                ? "Đáp án hiện khi chấm xong, kể cả khi đề còn mở và học sinh có thể làm lại."
                : "Đáp án chỉ hiện khi đề đã đóng và bài đã chấm xong."}
            </p>
          </div>
        )}
      </div>
      <div className="grid content-start gap-3 rounded-xl border bg-muted/30 p-4">
        {option("showFeedback", "Chia sẻ nhận xét tự luận")}
        <p className="pl-6 text-sm text-muted-foreground">
          Nhận xét chỉ hiện sau khi đề đóng và bài đã chấm xong.
        </p>
      </div>
    </div>
  );
}
