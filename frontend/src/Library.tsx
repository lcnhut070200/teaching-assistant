import { Supplements } from "./Supplements";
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
import { Disclosure } from "./components/shared/Disclosure";
import { Section } from "./components/shared/Section";
import { api } from "./lib/api";
import { Notice } from "./Notice";
import type { Draft } from "./PlanForm";
import { quotaIssue, libraryPlan, rosterChange, packName } from "./gradeStatus";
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
    hint: "Chọn giáo án cùng khối. Unit dùng PDF hoặc Word. Starter, Fun time và Review dùng Word (.docx). Tải đủ các tiết trong một tệp cho mỗi bài.",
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
  week,
  curriculumUnits,
  curriculumPacks,
  curriculumWarning,
  materialWarnings,
  grade,
  grades,
  gradeLocked,
  unscheduled,
  readiness,
  chooseGrade,
  template,
  busy,
  setBusy,
  refresh,
  initialCategory,
  plan,
  onTimetable,
}: {
  base: string;
  files: Record<string, string>;
  week: number;
  curriculumPacks?: Record<number, string[]>;
  curriculumWarning?: string;
  materialWarnings?: Record<string, string>;
  curriculumUnits?: Record<number, number[]>;
  grade: number;
  grades: number[];
  gradeLocked: boolean;
  unscheduled: boolean;
  readiness: Record<number, string | undefined>;
  chooseGrade: (grade: number) => void;
  template?: string;
  busy: boolean;
  setBusy: (b: boolean) => void;
  refresh: () => Promise<void>;
  initialCategory: 0 | 1 | 2;
  plan?: Draft;
  onTimetable: () => void;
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
    saved.filter(
      ([key]) => key === "starter" || /^(unit|review|fun)-/.test(key),
    ),
    template ? [["template", template]] : [],
  ];
  const preview = libraryPlan(plan);
  const required = [
    ...new Set(Object.values(curriculumUnits ?? {}).flat()),
  ].sort((a, b) => a - b);
  const missing = required.filter((n) => !files["unit-" + n]);
  const hasLessons = !!preview?.lessons.length;
  const weekly = plan?.noTeaching
    ? undefined
    : hasLessons
      ? preview.missing
      : curriculumUnits?.[week]?.filter((n) => !files["unit-" + n]);
  const allPacks = [...new Set(Object.values(curriculumPacks ?? {}).flat())];
  const packLabel = [
    allPacks.includes("starter") && "Starter",
    allPacks.some((key) => key.startsWith("review-")) && "Review",
    (grade === 3 || allPacks.some((key) => key.startsWith("fun-"))) &&
      "Fun time",
  ]
    .filter(Boolean)
    .join(", ")
    .replace(/, ([^,]+)$/, " và $1");
  const missingPacks = allPacks.filter((key) => !files[key]);
  const missingCount = missing.length + missingPacks.length;
  const weeklyPacks = plan?.noTeaching
    ? []
    : hasLessons
      ? (preview.missingPacks ?? [])
      : (curriculumPacks?.[week] ?? []).filter((key) => !files[key]);
  const units = [
    ...(weekly ?? []).map((n) => "Unit " + n),
    ...weeklyPacks.map((key) => packName(key, grade)),
  ].join(", ");
  const special =
    hasLessons && preview.lessons.every((lesson) => !lesson[1])
      ? [
          ...new Set(
            preview.lessons
              .map((lesson) => lesson[6]?.split(" · ")[0])
              .filter(Boolean),
          ),
        ].join(", ")
      : "";
  const noUnit = hasLessons
    ? preview.lessons.every((lesson) => !lesson[1] && !lesson[7])
    : curriculumUnits?.[week]?.length === 0 && !curriculumPacks?.[week]?.length;
  const annualLabel =
    "Còn thiếu " +
    missing.length +
    "/" +
    required.length +
    " Unit theo PPCT cả năm";
  const [extra, setExtra] = useState(
    () => new URLSearchParams(location.search).get("subject") === "extra",
  );
  function selectCategory(i: number) {
    setExtra(false);
    const url = new URL(location.href);
    if (url.searchParams.has("subject")) {
      for (const key of ["subject", "extraClass", "extraName"])
        url.searchParams.delete(key);
      history.replaceState(history.state, "", url);
    }
    setIndex(i);
    setNotice("");
    setError("");
  }
  const [pending, setPending] = useState<Record<string, File[]>>({});
  const scopes = [grade + "-ppct", grade + "-unit", "template"];
  const scope = scopes[index];
  const groups = scopes.map((key) => pending[key] ?? []);
  const source = sources[index];
  const mismatch =
    !plan?.noTeaching && files.ppct && quotaIssue(grade, preview);
  const panel = (
    <Section key={scope} title={source.name} icon={source.icon}>
      <div>
        <p className="mt-2 text-sm leading-relaxed text-muted-foreground">
          {source.hint}
          {index === 1 &&
            grade >= 3 &&
            " Starter gồm ba phần A, B, C, tương ứng Period 1, 2, 3."}
          {index === 1 && grade === 3 && " Dùng tệp gộp Review & Fun time."}
        </p>
      </div>
      {index !== 2 && curriculumWarning && (
        <Notice tone="warning" title={curriculumWarning} />
      )}
      {index !== 2 && !plan && unscheduled && (
        <Notice tone="info" title={`Khối ${grade} chưa xếp lịch dạy`}>
          <p>
            Bạn có thể tải tài liệu trước. Hãy xếp lịch để xem trước báo giảng.
          </p>
          <Button
            type="button"
            variant="outline"
            className="mt-2 text-foreground"
            disabled={busy}
            onClick={onTimetable}
          >
            Xếp lịch dạy
          </Button>
        </Notice>
      )}
      {index !== 2 && plan?.noTeaching && (
        <p className="text-sm font-medium">Tuần {week} · Không có tiết dạy.</p>
      )}
      {index !== 2 && !plan?.noTeaching && plan?.annual && (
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
            onClick={onTimetable}
          >
            Điều chỉnh lịch dạy
          </Button>
        </Notice>
      )}
      {index !== 2 &&
        !plan?.noTeaching &&
        !mismatch &&
        readiness[grade] &&
        !units &&
        plan && (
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
      {index !== 2 &&
        units &&
        (index === 1 ? (
          <Notice tone="warning" title={`Tuần ${week} cần bổ sung ${units}.`} />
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
      {index !== 2 && files.ppct && !units && weekly && !mismatch && (
        <p className="text-sm font-medium">
          Tuần {week}
          {special ? " · " + special : ""} ·{" "}
          {noUnit ? "Không cần giáo án Unit." : "Đã đủ giáo án cần thiết."}
        </p>
      )}
      {index === 0 && !!missingCount && !units && (
        <Button
          type="button"
          variant="link"
          disabled={busy}
          className="h-auto justify-self-start px-0 text-left whitespace-normal"
          onClick={() => selectCategory(1)}
        >
          Xem {missingCount} {missingPacks.length ? "giáo án" : "Unit"} còn
          thiếu trong năm <ArrowRight aria-hidden />
        </Button>
      )}
      {index === 1 && !files.ppct && !plan && (
        <Notice tone="info" title="Tải PPCT để xem giáo án còn thiếu">
          <Button
            variant="outline"
            disabled={busy}
            onClick={() => selectCategory(0)}
          >
            Bổ sung PPCT
          </Button>
        </Notice>
      )}
      {index === 1 &&
        !!required.length &&
        (missing.length ? (
          <Disclosure title={annualLabel} defaultOpen>
            <ul
              aria-label="Unit còn thiếu cả năm"
              className="flex flex-wrap gap-2"
            >
              {missing.map((n) => {
                const weeks = Object.entries(curriculumUnits ?? {})
                  .filter(([, list]) => list.includes(n))
                  .map(([w]) => Number(w))
                  .sort((a, b) => a - b);
                return (
                  <li
                    key={n}
                    className={cn(
                      "rounded-md border px-2 py-1",
                      weekly?.includes(n) &&
                        "border-warning-border bg-warning-surface text-warning",
                    )}
                  >
                    <strong>Unit {n}</strong> · Tuần {weeks.join(", ")}
                  </li>
                );
              })}
            </ul>
          </Disclosure>
        ) : (
          <Notice tone="success" title="Đã đủ giáo án Unit theo PPCT cả năm." />
        ))}
      {index === 1 &&
        !!allPacks.length &&
        (missingPacks.length ? (
          <Disclosure
            title={`Còn thiếu ${missingPacks.length}/${allPacks.length} giáo án ${packLabel} cả năm`}
            defaultOpen={weeklyPacks.length > 0}
          >
            <ul
              aria-label={packLabel + " còn thiếu cả năm"}
              className="flex flex-wrap gap-2"
            >
              {missingPacks.map((key) => (
                <li
                  key={key}
                  className={cn(
                    "rounded-md border px-2 py-1",
                    weeklyPacks.includes(key) &&
                      "border-warning-border bg-warning-surface text-warning",
                  )}
                >
                  <strong>{packName(key, grade)}</strong> · Tuần{" "}
                  {Object.entries(curriculumPacks ?? {})
                    .filter(([, keys]) => keys.includes(key))
                    .map(([week]) => week)
                    .join(", ")}
                </li>
              ))}
            </ul>
          </Disclosure>
        ) : (
          <Notice
            tone="success"
            title={`Đã đủ giáo án ${packLabel} theo PPCT cả năm.`}
          />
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
          : `PPCT mới thay PPCT cũ. Giáo án mới chỉ thay giáo án cùng bài của khối ${grade}.`}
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
              {materialWarnings?.[key] && (
                <Notice tone="warning" title={materialWarnings[key]} />
              )}
            </li>
          ))}
        </ul>
      )}
      {index === 2 && (
        <p className="text-xs text-muted-foreground">
          Chỉ dùng mẫu Word từ nguồn tin cậy.
        </p>
      )}
    </Section>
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
              aria-pressed={!extra && i === index}
              disabled={busy}
              onClick={() => selectCategory(i)}
              className={cn(
                i === 2 && "mt-3",
                "h-auto w-full justify-start gap-3 rounded-xl bg-card p-4 transition-none text-left text-sm font-semibold whitespace-normal",
                !extra &&
                  i === index &&
                  "border-primary bg-accent text-accent-foreground dark:border-primary dark:bg-accent ring-1 ring-primary",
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
                  {i === 1 &&
                    !!missingCount &&
                    " · Thiếu " + missingCount + " giáo án cả năm"}
                  {groups[i].length > 0 &&
                    " · " + groups[i].length + " tệp đã chọn"}
                </span>
              </span>
              {i === 1 && missingCount ? (
                <CircleAlert aria-hidden size={18} className="text-warning" />
              ) : categories[i].length ? (
                <CircleCheck size={18} />
              ) : (
                <ChevronRight size={18} />
              )}
            </Button>
          ))}
          <Button
            type="button"
            variant="outline"
            aria-pressed={extra}
            disabled={busy}
            onClick={() => {
              setExtra(true);
              const url = new URL(location.href);
              url.searchParams.set("subject", "extra");
              history.replaceState(history.state, "", url);
            }}
            className={cn(
              "h-auto w-full justify-start gap-3 rounded-xl bg-card p-4 text-left text-sm font-semibold whitespace-normal",
              extra &&
                "border-primary bg-accent text-accent-foreground ring-1 ring-primary",
            )}
          >
            <BookMarked />
            <span className="grow">
              Môn dạy bổ sung
              <span className="mt-1 block text-xs font-normal">
                PPCT, giáo án và lịch riêng
              </span>
            </span>
            <ChevronRight />
          </Button>
        </nav>
        {extra ? (
          <Supplements {...{ base, refresh, busy, setBusy }} />
        ) : index === 2 ? (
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
                  >
                    <span
                      className={grades.length > 3 ? "hidden sm:inline" : ""}
                    >
                      Khối
                    </span>
                    {g}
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
