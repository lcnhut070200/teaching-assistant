import { Button } from "./components/ui/button";
import { Notice } from "./Notice";
export function ExportStatus({
  grade,
  retry,
  fallback,
  error,
  mode,
  onTemplate,
}: {
  grade: number;
  retry?: () => void;
  fallback?: () => void;
  error: string;
  mode: string;
  onTemplate: () => void;
}) {
  return (
    <Notice
      tone="error"
      title={
        mode === "template" ? "Xuất theo mẫu thất bại" : "Xuất Word thất bại"
      }
    >
      <div>{error}</div>
      <div className="flex flex-wrap gap-2 mt-2 text-foreground">
        {retry && <Button onClick={retry}>Thử lại khối {grade}</Button>}
        {fallback && (
          <Button variant="outline" onClick={fallback}>
            Dùng mẫu mặc định cho khối {grade}
          </Button>
        )}
        {mode === "template" && (
          <Button variant="outline" onClick={onTemplate}>
            Đổi mẫu Word
          </Button>
        )}
      </div>
    </Notice>
  );
}
