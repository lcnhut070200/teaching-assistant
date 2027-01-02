import { Checkbox } from "./components/ui/checkbox";
import { Input } from "./components/ui/input";
import { Label } from "./components/ui/label";
import { Disclosure } from "./components/shared/Disclosure";
import { FileUploader } from "./components/shared/FileUploader";

export type Sources = {
  ppct: File[];
  plans: File[];
  options: Record<string, string>;
};
export const emptySources: Sources = { ppct: [], plans: [], options: {} };

export function uploadProblem({ ppct, plans, options }: Sources) {
  const files = [...ppct, ...plans];
  if (
    files.length > 10 ||
    files.reduce((size, f) => size + f.size, 0) > 30 * 1024 ** 2
  )
    return "Mỗi lần chọn tối đa 10 tệp, tổng 30 MB. Hãy bỏ bớt tệp rồi thêm tiếp vào cùng môn sau khi lưu.";
  if (plans.length && options.single === "1") {
    if (plans.length > 1) return "Chỉ chọn một tệp giáo án khi gán một bài.";
    if (!options.planGrades || !options.planWeek || !options.title?.trim())
      return "Chọn khối, nhập tuần và tên bài cho giáo án này.";
  }
  const used = new Set<number>();
  for (const [key, value] of Object.entries(options)) {
    if (!value || key === "title" || key.endsWith("Grades") || key === "single")
      continue;
    if (key === "planWeek" && options.single !== "1") continue;
    const column = key.endsWith("Column");
    const max = column ? 99 : key === "planWeek" ? 35 : 60;
    if (!/^\d{1,2}$/.test(value) || Number(value) < 1 || Number(value) > max)
      return (
        (column
          ? "Số cột PPCT"
          : key === "planWeek"
            ? "Tuần trong PPCT"
            : "Thứ tự bài trong tuần") +
        " phải là số nguyên từ 1 đến " +
        max +
        "."
      );
    if (column) {
      if (used.has(Number(value)))
        return (
          "Cột " +
          value +
          " đang được chọn hai lần. Mỗi thông tin PPCT cần một cột riêng."
        );
      used.add(Number(value));
    }
  }
  return "";
}

export function SupplementFiles({
  sources,
  change,
  busy,
}: {
  sources: Sources;
  change: (s: Sources) => void;
  busy: boolean;
}) {
  const { ppct, plans, options } = sources;
  const update = (key: string, value: string) =>
    change({ ...sources, options: { ...options, [key]: value } });
  function setFiles(key: "ppct" | "plans", files: File[]) {
    const keepOptions = key === "plans" && plans.some((f) => files.includes(f));
    const retained = Object.fromEntries(
      Object.entries(options).filter(([name]) => {
        const plan =
          name.startsWith("plan") || name === "single" || name === "title";
        return keepOptions || plan !== (key === "plans");
      }),
    );
    change({ ...sources, [key]: files, options: retained });
  }
  function field(key: string, name: string, max = 99) {
    return (
      <div key={key} className="grid min-w-0 content-start gap-2">
        <Label htmlFor={"extra-" + key}>{name}</Label>
        <Input
          id={"extra-" + key}
          value={options[key] ?? ""}
          disabled={busy}
          {...(key === "title"
            ? { maxLength: 300 }
            : {
                type: "number",
                min: 1,
                max,
                placeholder: key === "planWeek" ? "1–35" : "Tự động",
              })}
          onChange={(e) => update(key, e.target.value)}
        />
      </div>
    );
  }
  function grades(key: string, group: string) {
    const chosen = (options[key] || "").split(",").filter(Boolean);
    return (
      <div className="grid gap-1">
        <span className="font-medium">
          {chosen.length
            ? "Chỉ lấy các khối đã chọn"
            : "Chọn khối nếu tệp không ghi rõ"}
        </span>
        <div className="flex flex-wrap gap-x-4" role="group" aria-label={group}>
          {[1, 2, 3, 4, 5].map((g) => (
            <Label key={g} className="min-h-10 cursor-pointer">
              <Checkbox
                disabled={busy}
                aria-label={group + " khối " + g}
                checked={chosen.includes(String(g))}
                onCheckedChange={(v) =>
                  update(
                    key,
                    (v
                      ? [...chosen, String(g)]
                      : chosen.filter((n) => n !== String(g))
                    ).join(","),
                  )
                }
              />
              {g}
            </Label>
          ))}
        </div>
      </div>
    );
  }
  return (
    <>
      <Disclosure title="Cách chuẩn bị tài liệu Word">
        <div className="grid gap-2">
          <p>
            PPCT cần bảng có tuần và tên bài hoặc chủ đề. Có thể ghi khối riêng,
            nhóm khối (1, 3 hoặc 2–5), số tiết và ngày dự kiến.
          </p>
          <p>
            Giáo án dùng văn bản và bảng. Bỏ ảnh, liên kết và đối tượng nhúng.
            Ví dụ mở đầu mỗi bài
          </p>
          <div className="rounded-lg bg-muted p-3">
            Giáo án – Khối 2<br />
            Tuần 19
            <br />
            Tên bài – Cùng đọc sách với ông bà
          </div>
          <p>
            Nếu một tuần có nhiều bài, ghi cột “Thứ tự trong tuần” ở PPCT và
            dòng “Thứ tự trong tuần” ở đầu mỗi giáo án. Khi bỏ trống, hệ thống
            dùng thứ tự xuất hiện trong từng tệp. Kiểm tra trước khi lưu.
          </p>
          <p>
            Nếu tệp có ghi khối, chỉ lấy bài thuộc các khối được chọn. Nếu thiếu
            khối, bài áp dụng cho tất cả khối đã chọn. Tải riêng từng lần nếu
            các tệp cần cách gán khác nhau.
          </p>
        </div>
      </Disclosure>
      <div className="grid min-w-0 gap-4 md:grid-cols-2">
        <div className="grid min-w-0 content-start gap-2">
          <h3 className="font-semibold">Phân phối chương trình</h3>
          <FileUploader
            label="Phân phối chương trình bổ sung"
            extension=".docx"
            files={ppct}
            onFilesChange={(files) => setFiles("ppct", files)}
            busy={busy}
          />
          {!!ppct.length && (
            <>
              {grades("ppctGrades", "PPCT")}
              <Disclosure
                title="Tùy chỉnh cột PPCT"
                defaultOpen={Object.keys(options).some(
                  (k) => k.endsWith("Column") || k === "ppctSequence",
                )}
              >
                <p className="mb-3 text-muted-foreground">
                  Điền số cột từ trái sang phải, bắt đầu từ 1. Bỏ trống để tự
                  nhận diện.
                </p>
                <div className="grid grid-cols-2 gap-3">
                  {field("weekColumn", "Cột tuần")}
                  {field("themeColumn", "Cột tên bài")}
                  {field("gradeColumn", "Cột khối")}
                  {field("datesColumn", "Cột ngày")}
                  {field("sequenceColumn", "Cột thứ tự bài")}
                  {field("countColumn", "Cột số tiết")}
                </div>
                <div className="mt-4">
                  {field(
                    "ppctSequence",
                    "Gán thứ tự bài trong tuần cho cả tệp",
                    60,
                  )}
                </div>
              </Disclosure>
            </>
          )}
        </div>
        <div className="grid min-w-0 content-start gap-2">
          <h3 className="font-semibold">Giáo án</h3>
          <FileUploader
            label="Giáo án bổ sung"
            extension=".docx"
            multiple
            files={plans}
            onFilesChange={(files) => setFiles("plans", files)}
            busy={busy}
          />
          {!!plans.length && (
            <>
              {grades("planGrades", "Giáo án")}
              <Disclosure
                title="Tùy chỉnh giáo án"
                defaultOpen={options.single === "1" || !!options.planSequence}
              >
                <div className="grid gap-3">
                  {field("planSequence", "Thứ tự bài trong tuần", 60)}
                  <Label className="min-h-9 cursor-pointer">
                    <Checkbox
                      disabled={busy}
                      checked={options.single === "1"}
                      onCheckedChange={(v) => update("single", v ? "1" : "0")}
                    />
                    Gán một bài
                  </Label>
                  {options.single === "1" && (
                    <>
                      <p>
                        Dùng toàn bộ tệp làm một bài cho các khối đã chọn, bỏ
                        qua tiêu đề trong tệp.
                      </p>
                      {field("planWeek", "Tuần trong PPCT", 35)}
                      {field("title", "Tên bài")}
                    </>
                  )}
                </div>
              </Disclosure>
            </>
          )}
        </div>
      </div>
    </>
  );
}
