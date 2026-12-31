import { pageTabs } from "./components/layout/PageChrome";
import { Button } from "./components/ui/button";
import { useState } from "react";
import {
  BookMarked,
  CalendarDays,
  FileText,
  ChevronRight,
  CircleCheck,
  CircleAlert,
  Info,
  ArrowRight,
} from "lucide-react";
import { FileUploader } from "./components/shared/FileUploader";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "./components/ui/tabs";
import { Card } from "./components/ui/card";
import { api } from "./lib/api";
import { Notice } from "./Notice";
import type { Draft } from "./PlanForm";
import { quotaIssue, libraryPlan, rosterChange } from "./gradeStatus";
import { cn } from "./lib/utils";

const sources = [
  {
    name: "Phân phối chương trình",
    hint: "Chọn PPCT cả năm của một khối để xác định bài học theo tuần (PDF hoặc Word).",
    icon: CalendarDays,
    ext: ".docx,.pdf",
  },
  {
    name: "Giáo án",
    hint: "Chọn các tệp giáo án theo Unit của cùng một khối (PDF hoặc Word).",
    icon: BookMarked,
    ext: ".docx,.pdf",
  },
  {
    name: "Mẫu Word",
    hint: "Chọn một báo giảng mẫu để giữ bố cục của trường. Có thể bỏ qua để dùng mẫu mặc định.",
    icon: FileText,
    ext: ".docx",
  },
] as const;

export function Library({
  base,
  files,
  grade,
  grades,
  gradeLocked,
  readiness,
  chooseGrade,
  template,
  busy,
  setBusy,
  refresh,
  initialCategory,
  plan,
  onSettings,
}: {
  base: string;
  files: Record<string, string>;
  grade: number;
  grades: number[];
  gradeLocked: boolean;
  readiness: Record<number, string | undefined>;
  chooseGrade: (grade: number) => void;
  template?: string;
  busy: boolean;
  setBusy: (b: boolean) => void;
  refresh: () => Promise<void>;
  initialCategory: 0 | 1 | 2;
  plan?: Draft;
  onSettings?: () => void;
}) {
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  async function upload() {
    setError("");
    setNotice("");
    setBusy(true);
    const failed: File[] = [];
    const errors: string[] = [];
    try {
      for (const file of groups[index]) {
        const data = new FormData();
        data.set("kind", ["ppct", "unit", "template"][index]);
        data.set("file", file);
        if (index !== 2) data.set("grade", String(grade));
        try {
          await api(base + "materials/", data);
        } catch (e) {
          failed.push(file);
          errors.push(file.name + " · " + (e as Error).message);
        }
      }
      setPending({ ...pending, [scope]: failed });
      await refresh();
      setError(errors.join(" "));
      setNotice("Đã lưu " + (groups[index].length - failed.length) + " tệp.");
    } finally {
      setBusy(false);
    }
  }
  const [index, setIndex] = useState<number>(initialCategory);
  const saved = Object.entries(files);
  const categories = [
    saved.filter(([key]) => key === "ppct"),
    saved.filter(([key]) => key.startsWith("unit-")),
    template ? [["template", template]] : [],
  ];
  const preview = libraryPlan(plan);
  const units = (preview?.missing ?? []).map((n) => "Unit " + n).join(", ");
  function selectCategory(i: number) {
    setIndex(i);
    setNotice("");
    setError("");
  }
  const [pending, setPending] = useState<Record<string, File[]>>({});
  const scopes = [grade + "-ppct", grade + "-unit", "template"];
  const scope = scopes[index];
  const groups = scopes.map((key) => pending[key] ?? []);
  const source = sources[index];
  const mismatch = files.ppct && quotaIssue(grade, preview);
  const panel = (
    <Card className="min-w-0 gap-5 p-6 sm:p-8">
      <div>
        <h2 className="text-xl font-semibold">{source.name}</h2>
        <p className="mt-2 text-sm leading-relaxed text-muted-foreground">
          {source.hint}
        </p>
      </div>
      {index !== 2 && plan?.annual && (
        <Notice
          tone="info"
          title={"Tài liệu khối " + grade + " theo lịch năm học"}
        >
          {rosterChange(plan)} Tải tài liệu ngay tại đây. Ở bước Xem trước, bạn
          có thể áp dụng lịch mới cho tuần này.
        </Notice>
      )}
      {index !== 2 && mismatch && (
        <Notice tone="error" title={`Khối ${grade} chưa thể xuất Word`}>
          <div>{mismatch}</div>
          <Button
            variant="outline"
            className="mt-2 text-foreground"
            onClick={onSettings}
          >
            Điều chỉnh lịch dạy
          </Button>
        </Notice>
      )}
      {index !== 2 && !mismatch && readiness[grade] && !units && plan && (
        <Notice tone="warning" title={readiness[grade]}>
          {index === 1 && !files.ppct && (
            <Button
              variant="outline"
              className="mt-2 text-foreground"
              onClick={() => selectCategory(0)}
            >
              Bổ sung PPCT
            </Button>
          )}
        </Notice>
      )}
      {units &&
        (index === 1 ? (
          <Notice tone="warning" title={`Tuần này cần bổ sung ${units}.`} />
        ) : (
          <Button
            type="button"
            variant="link"
            disabled={busy}
            className="h-auto max-w-full justify-self-start self-start px-0 text-left whitespace-normal"
            onClick={() => selectCategory(1)}
          >
            Bổ sung {units}
            <ArrowRight aria-hidden />
          </Button>
        ))}
      <FileUploader
        key={scope}
        busy={busy}
        label={source.name}
        extension={source.ext}
        multiple={index === 1}
        files={groups[index]}
        onFilesChange={(files) => setPending({ ...pending, [scope]: files })}
      />
      <p className="flex items-start gap-2 text-xs leading-5 text-muted-foreground">
        <Info size={16} className="mt-0.5 shrink-0" />
        {index === 2
          ? "Mẫu mới sẽ áp dụng cho mọi khối trong năm học này. Các tệp đã xuất vẫn được giữ nguyên."
          : `Tệp mới cùng loại hoặc cùng Unit sẽ thay thế tệp đang dùng của khối ${grade}.`}
      </p>
      <Button
        type="button"
        disabled={busy || !groups[index].length}
        className="min-h-11"
        onClick={upload}
      >
        {busy ? "Đang tải…" : "Tải lên"}
      </Button>
      {error && (
        <Notice tone="error" title="Chưa lưu được tài liệu">
          {error}
        </Notice>
      )}
      {notice && !error && <Notice tone="success" title={notice} />}
      {categories[index].length > 0 && (
        <ul aria-label={source.name + " đã lưu"} className="grid min-w-0 gap-2">
          {categories[index].map(([key, name]) => (
            <li className="break-all" key={key}>
              {name}
            </li>
          ))}
        </ul>
      )}
      {index === 2 && (
        <p className="text-xs text-muted-foreground">
          Chỉ dùng mẫu Word từ nguồn tin cậy.
        </p>
      )}
    </Card>
  );
  return (
    <>
      <div className="grid items-start gap-5 lg:grid-cols-[320px_minmax(0,1fr)]">
        <nav aria-label="Loại tài liệu" className="grid gap-2">
          {sources.map(({ name, icon: Icon }, i) => (
            <Button
              type="button"
              variant="outline"
              key={name}
              aria-pressed={i === index}
              disabled={busy}
              onClick={() => selectCategory(i)}
              className={cn(
                i === 2 && "mt-3",
                "h-auto w-full justify-start gap-3 rounded-xl bg-card p-4 transition-none text-left text-sm font-semibold whitespace-normal",
                i === index &&
                  "border-primary bg-secondary text-primary dark:border-primary dark:bg-secondary ring-1 ring-primary",
              )}
            >
              <Icon size={20} />
              <span className="grow">
                {i === 2 ? "Mẫu Word của trường" : name}
                <span className="mt-1 block text-xs font-normal text-foreground">
                  {i === 2
                    ? "Tùy chọn · Dùng chung · "
                    : `Khối ${grade} · Word hoặc PDF · `}
                  {categories[i].length} tệp đã lưu
                  {groups[i].length > 0 &&
                    " · " + groups[i].length + " tệp đã chọn"}
                </span>
              </span>
              {categories[i].length ? (
                <CircleCheck size={18} />
              ) : (
                <ChevronRight size={18} />
              )}
            </Button>
          ))}
        </nav>
        {index === 2 ? (
          panel
        ) : (
          <Tabs
            className="min-w-0 gap-4"
            value={grade}
            onValueChange={(value) => {
              if (typeof value === "number") {
                setError("");
                setNotice("");
                chooseGrade(value);
              }
            }}
          >
            <TabsList
              aria-label="Khối lớp"
              className={pageTabs + " grid-flow-col auto-cols-fr"}
            >
              {grades.map((g) => {
                const status = readiness[g];
                const description =
                  status === "" ? "Đủ tài liệu tuần này." : status;
                return (
                  <TabsTrigger
                    key={g}
                    value={g}
                    disabled={busy || gradeLocked}
                    aria-label={"Khối " + g}
                    aria-description={description}
                    title={description}
                    className="min-w-0 gap-1 px-1 text-foreground transition-none dark:text-foreground data-active:bg-primary data-active:text-primary-foreground dark:data-active:bg-primary dark:data-active:text-primary-foreground data-active:hover:text-primary-foreground dark:data-active:hover:text-primary-foreground"
                  >
                    <span
                      className={grades.length > 3 ? "hidden sm:inline" : ""}
                    >
                      Khối
                    </span>
                    {g}
                    {status === "" ? (
                      <CircleCheck
                        aria-hidden
                        className={g === grade ? "" : "text-success"}
                      />
                    ) : status && status !== "Đang kiểm tra lịch…" ? (
                      <CircleAlert
                        aria-hidden
                        className={g === grade ? "" : "text-warning"}
                      />
                    ) : null}
                  </TabsTrigger>
                );
              })}
            </TabsList>
            {gradeLocked && !busy && (
              <p className="text-sm">Đang lưu dữ liệu…</p>
            )}
            {grades.map((g) => (
              <TabsContent key={g} value={g}>
                {g === grade && panel}
              </TabsContent>
            ))}
          </Tabs>
        )}
      </div>
    </>
  );
}
