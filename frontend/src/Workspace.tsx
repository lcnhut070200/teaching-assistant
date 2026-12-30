import { AccountProfile } from "./AccountProfile";
import { Results } from "./Results";
import { Toaster } from "./components/ui/toast";
import type { Flush } from "./useWeekSave";
import { useRef, useState } from "react";
import {
  QueryClient,
  QueryClientProvider,
  useQuery,
  useQueries,
  useQueryClient,
  useMutation,
} from "@tanstack/react-query";
import {
  ArrowRight,
  CircleCheck,
  CalendarDays,
  BookOpen,
  Files,
  Settings,
  Users,
  ClipboardCheck,
  LayoutDashboard,
  ChartColumn,
} from "lucide-react";
import { AppLayout } from "./components/layout/AppLayout";
import { ThemePicker } from "./components/shared/ThemePicker";
import { PlanForm, type Draft, type Year } from "./PlanForm";
import {
  Empty,
  EmptyMedia,
  EmptyHeader,
  EmptyDescription,
  EmptyTitle,
  EmptyContent,
} from "./components/ui/empty";
import { ExportPanel } from "./ExportPanel";
import { documentStatus, libraryPlan } from "./gradeStatus";
import { Notice } from "./Notice";
import { Journey, steps } from "./Journey";
import { Button } from "./components/ui/button";
import { Badge } from "./components/ui/badge";
import { api } from "./lib/api";
import { Choice } from "./Schedule";
import { Library } from "./Library";
import { SubmissionOverview } from "./SubmissionOverview";
import { StudentRosterManager } from "./StudentRosterManager";
import { ExamLibrary } from "./ExamLibrary";
import { Practice } from "./Practice";
import { Homeroom } from "./Homeroom";
import { ClassHub } from "./ClassHub";
import { Utilities } from "./Utilities";
import { Card, CardContent, CardHeader, CardTitle } from "./components/ui/card";

type Job = {
  ready: boolean;
  current: boolean;
  error: string;
};
const items = [
  { id: "home", label: "Trang chủ", icon: LayoutDashboard },
  { id: "classes", label: "Lớp học", icon: Users },
  { id: "assessments", label: "Đề thi", icon: ClipboardCheck },
  { id: "practice", label: "Ôn tập", icon: BookOpen },
  { id: "results", label: "Kết quả", icon: ChartColumn },
  { id: "utilities", label: "Tiện ích", icon: Settings },
  { id: "homeroom", label: "Chủ nhiệm", icon: Users },
];
const weeks = Array.from({ length: 35 }, (_, i) => "Tuần " + (i + 1));

// Match annual_monday in plans/views.py, using the school calendar in Vietnam.
function schoolCalendar() {
  const date = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Ho_Chi_Minh",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(new Date());
  const part = (type: string) =>
    Number(date.find((v) => v.type === type)?.value);
  const year = part("year");
  const month = part("month");
  const today = Date.UTC(year, month - 1, part("day"));
  const current = month < 8 ? year - 1 : year;
  return {
    years: Array.from({ length: 7 }, (_, i) => current + i - 4),
    current,
    weekFromStart(firstDay: string) {
      const first = Date.parse(firstDay + "T00:00:00Z");
      const start = first - ((new Date(first).getUTCDay() + 6) % 7) * 86400000;
      return Math.max(
        1,
        Math.min(
          weeks.length,
          Math.floor((today - start) / (7 * 86400000)) + 1,
        ),
      );
    },
  };
}
function gradeOptions(config: Year | undefined, week: number) {
  const assigned = [
    ...new Set([
      ...Object.keys(config?.targets ?? {}).map((cls) => Number(cls[0])),
      ...(config?.draftGrades?.[week] ?? []),
    ]),
  ];
  return assigned.length ? assigned.sort() : [1, 2, 3, 4, 5];
}
function resolveGrade(grades: number[], selected: number) {
  return grades.includes(selected) ? selected : grades[0];
}
type Overview = { plans: Record<string, Draft> };

function combine({ plans }: Overview): Draft {
  const drafts = Object.values(plans);
  const reference = drafts.find((p) => p.saved) ?? drafts[0];
  if (!reference) throw new Error("Chưa có lớp trong lịch tuần.");
  return {
    plans,
    week: reference.week,
    monday: reference.monday,
    notes: reference.notes,
    saved: drafts.every((p) => p.saved),
    targets: Object.assign({}, ...drafts.map((p) => p.targets)),
    schedule: drafts.flatMap((p) => p.schedule),
    lessons: [],
    missing: [],
  };
}
type Props = {
  user: string;
  logout: () => void;
  loggingOut: boolean;
  error: string;
};
export default function Workspace(props: Props) {
  const [client] = useState(
    () =>
      new QueryClient({
        defaultOptions: {
          queries: { retry: false, refetchOnWindowFocus: false },
        },
      }),
  );
  return (
    <QueryClientProvider client={client}>
      <Toaster>
        <Dashboard {...props} />
      </Toaster>
    </QueryClientProvider>
  );
}
function Dashboard({ user, logout, loggingOut, error }: Props) {
  const client = useQueryClient();
  const flushRef = useRef<Flush | null>(null);
  const params = new URLSearchParams(location.search);
  const { years, current, weekFromStart } = schoolCalendar();
  const selected = Number(params.get("year"));
  const selectedWeek = Number(params.get("week"));
  const [year, setYear] = useState(
    years.includes(selected) ? selected : current,
  );
  const [chosenWeek, setWeek] = useState(() =>
    Number.isInteger(selectedWeek) &&
    selectedWeek >= 1 &&
    selectedWeek <= weeks.length
      ? selectedWeek
      : undefined,
  );
  const [selectedGrade, setSelectedGrade] = useState(
    Number(params.get("grade")),
  );
  function remember(
    year: number,
    week: number | undefined,
    step?: string,
    selection = grade,
  ) {
    const url = new URL(location.href);
    url.searchParams.set("year", String(year));
    if (year !== Number(params.get("year")) && !step)
      url.searchParams.delete("class");
    if (week) url.searchParams.set("week", String(week));
    else url.searchParams.delete("week");
    if ((step ?? active) === "files")
      url.searchParams.set("grade", String(selection));
    else url.searchParams.delete("grade");
    if (step && step !== "homeroom") url.searchParams.delete("room");
    if (step && step !== "students") url.searchParams.delete("section");
    if (step) url.searchParams.set("step", step);
    history.replaceState(history.state, "", url);
  }
  const [page, setCurrentPage] = useState(() =>
    params.get("step") === "goals" ||
    params.get("step") === "home" ||
    params.get("step") === "results" ||
    params.get("step") === "students" ||
    params.get("step") === "assessments" ||
    params.get("step") === "practice" ||
    params.get("step") === "homeroom" ||
    params.get("step") === "timetable" ||
    params.get("step") === "classes" ||
    params.get("step") === "utilities"
      ? params.get("step")!
      : steps.find(({ page }) => page === params.get("step"))?.page,
  );
  function setPage(id: string, selection = grade) {
    remember(year, chosenWeek, id, selection);
    setCurrentPage(id);
  }
  const base = "years/" + year + "/";
  const config = useQuery({ queryKey: [base], queryFn: () => api<Year>(base) });
  const week =
    chosenWeek ??
    (config.data?.firstMonday ? weekFromStart(config.data.firstMonday) : 1);
  const grades = gradeOptions(config.data, week);
  const grade = resolveGrade(grades, selectedGrade);
  const filesByGrade = config.data?.filesByGrade ?? {};
  const files = filesByGrade[grade] ?? {};
  const weekly = base + "weeks/" + week + "/";
  const path = weekly + "overview/";
  const active =
    page === "goals" && !config.data?.year
      ? "home"
      : (page ?? (config.data?.year && chosenWeek ? "week" : "home"));
  const saved = !!config.data?.year;
  const scheduled =
    saved &&
    (Object.values(config.data?.targets ?? {}).some(Boolean) ||
      !!config.data?.draftGrades?.[week]?.length);
  const studentPage =
    active === "students" ||
    active === "results" ||
    active === "assessments" ||
    active === "practice" ||
    active === "homeroom";
  const [assessmentClass, setAssessmentClass] = useState(
    params.get("class") ?? "",
  );
  function chooseClass(code: string) {
    setAssessmentClass(code);
    const url = new URL(location.href);
    if (code) url.searchParams.set("class", code);
    else url.searchParams.delete("class");
    history.replaceState(history.state, "", url);
  }
  const assessmentClasses = Object.keys(config.data?.targets ?? {}).sort(
    (a, b) => a.localeCompare(b, "vi", { numeric: true }),
  );
  const filterCode = assessmentClasses.includes(assessmentClass)
    ? assessmentClass
    : "";
  const assessmentCode = filterCode || (assessmentClasses[0] ?? "");
  const loadWeek = async (body?: FormData) =>
    combine(await api<Overview>(path, body));
  const draft = useQuery({
    queryKey: [path],
    queryFn: () => loadWeek(),
    enabled: scheduled && !studentPage && active !== "goals",
  });
  const plan = scheduled ? draft.data : undefined;
  const plans = plan?.plans ?? {};
  const [edits, setEdits] = useState(false);
  const [classDirty, setClassDirty] = useState(false);
  const [scheduleDirty, setScheduleDirty] = useState(false);
  const setup = classDirty || scheduleDirty;
  const readiness = Object.fromEntries(
    grades.map((g) => [
      g,
      saved
        ? !plans[g] &&
          !Object.entries(config.data?.targets ?? {}).some(
            ([c, n]) => Number(c[0]) === g && n,
          )
          ? "Chưa xếp lịch khối " + g + "."
          : documentStatus(g, filesByGrade[g]?.ppct, libraryPlan(plans[g]))
        : undefined,
    ]),
  );
  const complete = grades.filter((g) => readiness[g] === "");
  // Subscribe to the same queries as ExportPanel. Only that panel polls.
  const jobs = useQueries({
    queries: complete
      .filter(
        (g) => plans[g] && !documentStatus(g, filesByGrade[g]?.ppct, plans[g]),
      )
      .map((g) => {
        const key = weekly + "exports/?grade=" + g;
        return {
          queryKey: [key],
          queryFn: () => api<{ items: Job[] }>(key),
          staleTime: 15000,
        };
      }),
  });
  const currentJobs = jobs.map((q) => q.data?.items.find((j) => j.current));
  const output = currentJobs.some((j) => j && !j.ready && !j.error)
    ? "pending"
    : currentJobs.some((j) => j?.error)
      ? "failed"
      : currentJobs.some((j) => j?.ready)
        ? "ready"
        : "none";
  const saveYear = useMutation({
    mutationFn: (body: FormData) => api<Year>(base, body),
    onSuccess: async (data) => {
      if (active !== "timetable") chooseClass("");
      const nextWeek =
        chosenWeek ?? (data.firstMonday ? weekFromStart(data.firstMonday) : 1);
      const nextGrades = gradeOptions(data, nextWeek);
      const nextGrade = resolveGrade(nextGrades, grade);
      setCategory(undefined);
      setSelectedGrade(nextGrade);
      setPage(active === "timetable" ? "timetable" : "classes", nextGrade);
      client.setQueryData([base], data);
      await client.invalidateQueries({
        predicate: (q) => String(q.queryKey[0]).startsWith(base + "weeks/"),
      });
      setClassDirty(false);
      setScheduleDirty(false);
      window.scrollTo(0, 0);
    },
  });
  const save = useMutation({
    mutationFn: (body: FormData) => loadWeek(body),
    onSuccess: async (data) => {
      client.setQueryData([path], data);

      // A saved schedule may invalidate previous Word exports.
      await client.invalidateQueries({
        predicate: (q) =>
          q.queryKey[0] !== path && String(q.queryKey[0]).startsWith(weekly),
      });
      await config.refetch();
    },
  });
  const busy = save.isPending || saveYear.isPending;
  const [uploading, setUploading] = useState(false);
  const [category, setCategory] = useState<0 | 1 | 2>();
  async function canLeave() {
    if (uploading || saveYear.isPending) return false;
    if (active === "week" && flushRef.current) {
      if (!(await flushRef.current())) {
        document
          .querySelector<HTMLElement>("[aria-invalid=true], [data-save-error]")
          ?.scrollIntoView({ block: "center" });
        return false;
      }
    }
    return true;
  }
  async function openFiles(next: number, source: 0 | 1 | 2) {
    if (!(await canLeave())) return;
    setSelectedGrade(next);
    setCategory(source);
    setPage("files", next);
    window.scrollTo(0, 0);
  }
  async function navigate(id: string, global = false) {
    if (!(await canLeave())) return;
    if (
      (id === "settings" && scheduleDirty) ||
      (id === "timetable" && saved && classDirty)
    ) {
      setPage(classDirty ? "settings" : "timetable");
      window.scrollTo(0, 0);
      return;
    }
    setCategory(undefined);
    if (global || id === "classes") {
      chooseClass("");
    }
    if (id === "picker") {
      id = "homeroom";
      const url = new URL(location.href);
      url.searchParams.set("room", "discipline");
      history.replaceState(history.state, "", url);
    }
    if (id === "homeroom" && config.data?.homeroomClass)
      chooseClass(config.data.homeroomClass);
    setPage(id);
    window.scrollTo(0, 0);
  }
  function chooseGrade(next: number) {
    if (filterCode && Number(filterCode[0]) !== next) chooseClass("");
    setSelectedGrade(next);
    remember(year, chosenWeek, "files", next);
  }
  const issue =
    error || config.error?.message || (!studentPage && draft.error?.message);
  return (
    <AppLayout
      navigation={{
        items: items.filter(
          (i) => i.id !== "homeroom" || config.data?.homeroomClass,
        ),
        active: ["students", "files", "settings", "timetable"].includes(active)
          ? "classes"
          : ["week", "export"].includes(active)
            ? "utilities"
            : active,
        onSelect: (id) => navigate(id, true),
      }}
      actions={
        <>
          <AccountProfile user={user} />
          <ThemePicker />
          <Button
            variant="outline"
            disabled={loggingOut || uploading}
            onClick={async () => {
              if (await canLeave()) logout();
            }}
          >
            Đăng xuất
          </Button>
        </>
      }
    >
      <div className="grid gap-5">
        <div className="flex flex-wrap items-center gap-3">
          <Badge variant="secondary">Tiếng Anh</Badge>
          <div className="grid gap-1">
            <span className="px-1 text-xs font-medium text-muted-foreground">
              Năm học đang chọn
            </span>
            <Choice
              label="Năm học đang chọn"
              disabled={busy || setup || uploading}
              options={years.map((y) => y + " – " + (y + 1))}
              value={years.indexOf(year)}
              change={async (i) => {
                if (!(await canLeave())) return;
                setCategory(undefined);
                chooseClass("");
                setSelectedGrade(0);
                setCurrentPage("home");
                setYear(years[i]);
                setWeek(undefined);
                remember(years[i], undefined, "home");
                saveYear.reset();
                save.reset();
              }}
            />
          </div>
          {["files", "week", "export", "utilities"].includes(active) && (
            <Choice
              label="Tuần học"
              disabled={busy || uploading}
              options={weeks}
              value={week - 1}
              change={async (i) => {
                if (!(await canLeave())) return;
                const nextGrade = resolveGrade(
                  gradeOptions(config.data, i + 1),
                  grade,
                );
                setWeek(i + 1);
                setSelectedGrade(nextGrade);
                remember(year, i + 1, undefined, nextGrade);
                save.reset();
              }}
            />
          )}
          {scheduled && ["week", "export", "utilities"].includes(active) && (
            <SubmissionOverview
              base={base}
              year={year}
              disabled={busy || setup || uploading}
              grades={[
                ...new Set([
                  ...grades,
                  ...Object.values(config.data?.draftGrades ?? {}).flat(),
                ]),
              ].sort()}
              week={week}
              choose={async (next) => {
                if (!(await canLeave())) return;
                setCategory(undefined);
                setSelectedGrade(
                  resolveGrade(gradeOptions(config.data, next), grade),
                );
                setWeek(next);
                save.reset();
                setCurrentPage("export");
                remember(year, next, "export");
                window.scrollTo(0, 0);
              }}
            />
          )}
        </div>
        {!studentPage &&
          saved &&
          !config.data?.firstMonday &&
          active !== "settings" && (
            <Notice tone="warning" title="Chưa xác định ngày bắt đầu tuần 1">
              Chọn ngày bắt đầu tuần 1 để tính tuần học theo lịch của trường.
              <Button variant="link" onClick={() => navigate("settings")}>
                Cập nhật ngày bắt đầu
              </Button>
            </Notice>
          )}
        {issue && (
          <Notice tone="error" title="Không thể tải dữ liệu">
            {issue}
          </Notice>
        )}
        {!studentPage &&
          config.data &&
          active !== "home" &&
          active !== "goals" &&
          ["files", "timetable", "week", "export"].includes(active) &&
          (active !== "settings" || saved) && (
            <Journey
              active={active}
              navigate={navigate}
              year={year}
              week={week}
              configured={saved && !classDirty}
              scheduled={scheduled && !scheduleDirty}
              hasPPCT={grades.some((g) => !!filesByGrade[g]?.ppct)}
              grades={grades}
              complete={complete}
              failed={currentJobs.filter((j) => j?.error).length}
              pending={
                currentJobs.filter((j) => j && !j.ready && !j.error).length
              }
              exported={currentJobs.filter((j) => j?.ready).length}
              singleIssue={
                scheduled && !plan
                  ? draft.error
                    ? "Chưa tải được lịch tuần."
                    : "Đang kiểm tra lịch…"
                  : grades.length === 1 && active !== "files"
                    ? readiness[grades[0]]
                    : undefined
              }
              saved={
                !!plan &&
                (active === "week" || active === "export" || plan.saved) &&
                (!complete.length ||
                  complete.some(
                    (g) => !documentStatus(g, filesByGrade[g]?.ppct, plans[g]),
                  ))
              }
              dirty={edits}
              output={output}
            />
          )}
        {config.isPending ? (
          <p role="status">Đang tải…</p>
        ) : config.isError ? (
          <Button onClick={() => config.refetch()}>Thử lại</Button>
        ) : (
          <>
            {["students", "timetable", "files", "settings"].includes(
              active,
            ) && (
              <Button
                variant="link"
                className="w-fit px-0"
                onClick={() => navigate("classes")}
              >
                ← Danh sách lớp
              </Button>
            )}
            {active === "home" && !saved && (
              <FirstUseGuide start={() => navigate("settings")} />
            )}
            {active === "goals" && <Goals onNavigate={navigate} />}
            {active === "home" && saved && (
              <TeacherHome
                config={config.data}
                year={year}
                week={week}
                grades={grades}
                ready={plan || !scheduled ? complete.length : undefined}
                exported={currentJobs.filter((j) => j?.ready).length}
                classCode={assessmentCode}
                chooseClass={chooseClass}
                onNavigate={navigate}
              />
            )}
            {(active === "settings" || classDirty) && (
              <div hidden={active !== "settings"} className="min-w-0">
                <h1 className="mb-2 text-2xl font-semibold">
                  Thiết lập năm học {year}–{year + 1}
                </h1>
                <p className="mb-4 text-muted-foreground">
                  Bạn đang thiết lập năm học đã chọn ở phía trên. Nếu có nhiều
                  năm học, hãy đổi năm trước khi nhập ngày bắt đầu và danh sách
                  lớp.
                </p>
                <PlanForm
                  key={base}
                  year={year}
                  config={config.data}
                  submit={saveYear.mutateAsync}
                  onDirty={setClassDirty}
                  error={saveYear.error?.message}
                  onboarding={!saved}
                  classesOnly
                  manage={
                    saved
                      ? (code) => {
                          chooseClass(code);
                          void navigate("students");
                        }
                      : undefined
                  }
                  onBack={() => navigate(saved ? "classes" : "home")}
                />
              </div>
            )}
            {(active === "timetable" || scheduleDirty) && saved && (
              <div hidden={active !== "timetable"} className="min-w-0">
                <h1 className="mb-2 text-2xl font-semibold">Thời khóa biểu</h1>
                <p className="mb-4 text-muted-foreground">
                  Nhập số tiết theo PPCT và xếp lịch dạy cho các lớp đã tạo.
                  Việc này không thay đổi danh sách lớp hay học sinh.
                </p>
                <PlanForm
                  key={base + "timetable"}
                  year={year}
                  config={config.data}
                  submit={saveYear.mutateAsync}
                  onDirty={setScheduleDirty}
                  error={saveYear.error?.message}
                  classesOnly={false}
                  onBack={() => navigate(saved ? "classes" : "home")}
                />
              </div>
            )}
            {active === "classes" && (
              <ClassHub
                config={config.data}
                year={year}
                selectedClass={filterCode}
                onClassChange={chooseClass}
                onNavigate={async (id, code) => {
                  if (code) {
                    if (!(await canLeave())) return;
                    chooseClass(code);
                    setSelectedGrade(Number(code[0]));
                    setCategory(undefined);
                    setPage(id, Number(code[0]));
                    window.scrollTo(0, 0);
                    return;
                  }
                  void navigate(id);
                }}
                onSetup={() => navigate("settings")}
              />
            )}
            {active === "utilities" && (
              <Utilities
                onNavigate={navigate}
                room={config.data.homeroomClass}
                grades={saved ? grades : []}
                readiness={readiness}
              />
            )}
            {active === "students" && (
              <StudentRosterManager
                key={base}
                base={base}
                classes={Object.keys(config.data.targets ?? {}).sort((a, b) =>
                  a.localeCompare(b, "vi", { numeric: true }),
                )}
                classCode={assessmentCode}
                onClassChange={chooseClass}
                onSetup={() => navigate("settings")}
                onOpenPractice={() => {
                  chooseClass(assessmentCode);
                  void navigate("practice");
                }}
              />
            )}
            {active === "practice" && (
              <Practice
                key={base + filterCode}
                base={base}
                classes={assessmentClasses}
                initialClass={filterCode || undefined}
                onClassChange={chooseClass}
              />
            )}
            {active === "homeroom" && (
              <Homeroom
                key={base}
                base={base}
                classes={assessmentClasses}
                classCode={assessmentCode}
                onClassChange={chooseClass}
              />
            )}
            {(active === "assessments" || active === "results") && (
              <section className="grid min-w-0 gap-5">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <h1 className="text-2xl font-semibold">
                    {active === "results" ? "Kết quả" : "Đề thi"}
                  </h1>
                  {active === "assessments" && assessmentClasses.length > 0 && (
                    <Choice
                      label="Lọc theo lớp"
                      options={[
                        "Tất cả lớp",
                        ...assessmentClasses.map((c) => "Lớp " + c),
                      ]}
                      value={
                        filterCode
                          ? assessmentClasses.indexOf(filterCode) + 1
                          : 0
                      }
                      change={(i) =>
                        chooseClass(i ? assessmentClasses[i - 1] : "")
                      }
                    />
                  )}
                </div>
                {active === "results" && saved ? (
                  <Results
                    key={base + filterCode}
                    base={base}
                    classCode={filterCode}
                    classes={assessmentClasses}
                    onClassChange={chooseClass}
                  />
                ) : assessmentClasses.length ? (
                  <ExamLibrary
                    key={base + filterCode}
                    base={base}
                    classCode={filterCode}
                    classes={assessmentClasses}
                    onClassChange={chooseClass}
                    onShare={(code) => {
                      chooseClass(code);
                      const url = new URL(location.href);
                      url.searchParams.set("section", "assign");
                      history.replaceState(history.state, "", url);
                      void navigate("students");
                    }}
                  />
                ) : (
                  <Notice tone="info" title="Chưa có lớp học">
                    Tạo lớp để quản lý đề thi và kết quả.
                    <Button variant="link" onClick={() => navigate("settings")}>
                      Tạo lớp học
                    </Button>
                  </Notice>
                )}
              </section>
            )}
            {active === "files" && (
              <Library
                key={base}
                base={base}
                grade={grade}
                grades={grades}
                chooseGrade={chooseGrade}
                gradeLocked={busy}
                readiness={readiness}
                files={files}
                template={config.data.files?.template}
                initialCategory={
                  category ??
                  (files.ppct &&
                  (libraryPlan(plans[grade])?.missing.length ||
                    (scheduled && !plan))
                    ? 1
                    : 0)
                }
                plan={plans[grade]}
                onSettings={() => navigate("timetable")}
                scheduled={scheduled && !!plans[grade]}
                onDraft={
                  saved && !setup
                    ? () => navigate(plans[grade] ? "week" : "timetable")
                    : undefined
                }
                busy={uploading}
                setBusy={setUploading}
                refresh={async () => {
                  await config.refetch();
                  if (saved) {
                    // The shared template can affect every grade and week.
                    await client.invalidateQueries({
                      predicate: (q) =>
                        String(q.queryKey[0]).startsWith(base + "weeks/"),
                    });
                  }
                }}
              />
            )}
            {!scheduled &&
              (active === "week" ||
                active === "export" ||
                (!saved && active === "timetable")) && (
                <Empty className="border">
                  <EmptyHeader>
                    <EmptyMedia variant="icon">
                      <CalendarDays aria-hidden />
                    </EmptyMedia>
                    <EmptyTitle>
                      <h1 className="text-xl">Chưa có thời khóa biểu</h1>
                    </EmptyTitle>
                    <EmptyDescription>
                      Thêm lớp và lưu lịch dạy để xem trước báo giảng. Khi đủ
                      tài liệu, bạn có thể xuất Word.
                    </EmptyDescription>
                  </EmptyHeader>
                  <EmptyContent>
                    <Button
                      onClick={() => navigate(saved ? "timetable" : "settings")}
                    >
                      {saved ? "Xếp lịch dạy" : "Thiết lập năm học"}
                    </Button>
                    <Button variant="link" onClick={() => navigate("files")}>
                      Mở thư viện tài liệu
                    </Button>
                  </EmptyContent>
                </Empty>
              )}
            {!studentPage && active !== "goals" && scheduled && !plan && (
              <p role="status">
                {draft.error ? (
                  <Button onClick={() => draft.refetch()}>Thử lại</Button>
                ) : (
                  "Đang tải lịch…"
                )}
              </p>
            )}
            {plan && (active === "week" || edits) && (
              <div hidden={active !== "week"} className="min-w-0">
                <h1 className="mb-4 text-2xl font-semibold">
                  Xem trước báo giảng tuần {week}
                </h1>
                <PlanForm
                  key={path}
                  year={year}
                  config={config.data}
                  draft={plan}
                  flushRef={flushRef}
                  submit={save.mutateAsync}
                  onDirty={setEdits}
                  error={save.error?.message}
                />
              </div>
            )}
            {plan && (active === "week" || active === "export") && (
              <ExportPanel
                key={weekly}
                page={active}
                plans={plans}
                filesByGrade={filesByGrade}
                weekly={weekly}
                template={!!config.data.files?.template}
                dirty={edits || setup}
                navigate={navigate}
                openFiles={openFiles}
              />
            )}
          </>
        )}
      </div>
    </AppLayout>
  );
}

function FirstUseGuide({ start }: { start: () => void }) {
  return (
    <section className="mx-auto grid w-full max-w-2xl gap-6 py-4">
      <div className="grid gap-2">
        <h1 className="text-3xl font-semibold tracking-tight">
          Bắt đầu sử dụng
        </h1>
        <p>Thầy cô hãy chuẩn bị tên lớp và ngày bắt đầu tuần 1 của trường.</p>
      </div>
      <Card>
        <CardContent className="grid gap-6">
          <p className="flex items-center gap-2 text-sm font-medium text-success">
            <CircleCheck aria-hidden className="size-5" /> Đã đăng nhập
          </p>
          <ol className="grid gap-5">
            {[
              [
                "Ngày bắt đầu tuần 1",
                "Chọn ngày học đầu tiên theo lịch của trường.",
              ],
              [
                "Lớp học",
                "Chọn lớp chủ nhiệm hoặc lớp bộ môn. Bạn có thể xếp lịch sau.",
              ],
              [
                "Chọn việc tiếp theo",
                "Lập báo giảng hoặc nhập học sinh để giao bài.",
              ],
            ].map(([title, detail], i) => (
              <li key={title} className="flex gap-4">
                <span
                  className={
                    [
                      "school-symbol shrink-0 font-bold",
                      "class-symbol shrink-0 font-bold",
                      "grid size-14 shrink-0 place-items-center rounded-2xl bg-accent font-bold text-accent-foreground",
                    ][i]
                  }
                >
                  {i + 1}
                </span>
                <div>
                  <strong>{title}</strong>
                  <p className="text-sm text-muted-foreground">{detail}</p>
                </div>
              </li>
            ))}
          </ol>
          <Button size="lg" className="min-h-11" onClick={start}>
            Thiết lập năm học <ArrowRight aria-hidden />
          </Button>
        </CardContent>
      </Card>
    </section>
  );
}

function Goals({ onNavigate }: { onNavigate: (id: string) => void }) {
  return (
    <section className="mx-auto grid w-full max-w-3xl gap-5 py-4">
      <p className="flex items-center gap-2 font-medium text-success">
        <CircleCheck aria-hidden /> Bước 3 trên 3 · Đã lưu năm học và lớp
      </p>
      <h1 className="text-3xl font-semibold tracking-tight">
        Bạn muốn làm gì trước?
      </h1>
      <div className="grid gap-4 sm:grid-cols-2">
        <Card>
          <CardContent className="flex h-full flex-col gap-4">
            <span className="school-symbol">
              <BookOpen className="size-7" aria-hidden />
            </span>
            <h2 className="text-xl font-semibold">Báo giảng tuần</h2>
            <p className="grow">
              Tải phân phối chương trình và giáo án theo khối, xếp lịch, xem
              trước rồi xuất Word. Chưa cần nhập học sinh.
            </p>
            <Button className="min-h-11" onClick={() => onNavigate("files")}>
              Chuẩn bị báo giảng
            </Button>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="flex h-full flex-col gap-4">
            <span className="class-symbol">
              <Users className="size-7" aria-hidden />
            </span>
            <h2 className="text-xl font-semibold">Lớp học</h2>
            <p className="grow">
              Nhập học sinh từ Excel hoặc thêm từng em. Sau đó giao bài và gửi
              liên kết riêng. Chưa cần tải giáo án.
            </p>
            <Button className="min-h-11" onClick={() => onNavigate("students")}>
              Quản lý lớp và giao bài
            </Button>
          </CardContent>
        </Card>
      </div>
      <p className="text-center">Bạn có thể làm cả hai việc từ Trang chủ.</p>
      <Button
        variant="outline"
        className="mx-auto min-h-11"
        onClick={() => onNavigate("home")}
      >
        Đến Trang chủ
      </Button>
    </section>
  );
}

function TeacherHome({
  config,
  year,
  week,
  grades,
  ready,
  exported,
  classCode,
  chooseClass,
  onNavigate,
}: {
  config: Year;
  year: number;
  week: number;
  grades: number[];
  ready?: number;
  exported: number;
  classCode: string;
  chooseClass: (code: string) => void;
  onNavigate: (id: string) => void;
}) {
  const classes = Object.keys(config.targets ?? {}).sort((a, b) =>
    a.localeCompare(b, "vi", { numeric: true }),
  );
  const path = "years/" + year + "/";
  const suffix = "?class=" + encodeURIComponent(classCode);
  const activity = useQuery({
    queryKey: [path + "activity/" + suffix + "&limit=3"],
    queryFn: () =>
      api<{ events: { label: string; occurredAt: string }[] }>(
        path + "activity/" + suffix + "&limit=3",
      ),
    enabled: !!classCode,
  });
  const summary = useQuery({
    queryKey: [path + "assessments/" + suffix],
    queryFn: () =>
      api<{
        students?: { code: string }[];
        assessments: {
          status: string;
          attempts: { code: string; status: string }[];
        }[];
      }>(path + "assessments/" + suffix),
    enabled: !!classCode,
  });
  const open =
    summary.data?.assessments.filter((t) => t.status === "published") ?? [];
  const count = summary.data?.students?.length ?? 0;
  const missing = open.reduce(
    (sum, t) =>
      sum +
      count -
      new Set(
        t.attempts.filter((a) => a.status !== "in_progress").map((a) => a.code),
      ).size,
    0,
  );
  const pending = summary.data?.assessments
    .flatMap((t) => t.attempts)
    .filter((a) => a.status === "needs_review").length;
  if (!classes.length)
    return (
      <Notice tone="info" title="Bắt đầu năm học">
        <p>
          Thêm lớp để bắt đầu quản lý học sinh và giao bài. Thời khóa biểu sẽ
          được thiết lập khi bạn chuẩn bị báo giảng.
        </p>
        <Button onClick={() => onNavigate("settings")}>Năm học</Button>
      </Notice>
    );
  const actions = [
    {
      id: Object.values(config.targets ?? {}).some(Boolean) ? "week" : "files",
      title: "Tiếp tục báo giảng",
      detail: "Kiểm tra lịch tuần và xuất Word",
      icon: BookOpen,
    },
    {
      id: "timetable",
      title: "Thiết lập thời khóa biểu",
      detail: "Nhập số tiết PPCT và xếp lịch dạy",
      icon: CalendarDays,
    },
    {
      id: "classes",
      title: "Quản lý lớp học",
      detail: "Nhập Excel, giao bài và chia sẻ liên kết",
      icon: Users,
    },
    {
      id: "assessments",
      title: "Tạo bài kiểm tra",
      detail: "Soạn câu hỏi, mở bài và xem kết quả",
      icon: ClipboardCheck,
    },
    {
      id: "practice",
      title: "Tạo bộ ôn tập",
      detail: "Nhập Word/PDF và giao cho lớp",
      icon: Files,
    },
    {
      id: "homeroom",
      title: "Mở lớp chủ nhiệm",
      detail: "Điểm danh, ghi chú và theo dõi lớp",
      icon: Users,
    },
    {
      id: "results",
      title: "Xem kết quả",
      detail: "Lịch sử nộp bài và bảng điểm Excel",
      icon: ChartColumn,
    },
    {
      id: "settings",
      title: "Năm học",
      detail: "Cập nhật ngày bắt đầu, lớp và vai trò",
      icon: Settings,
    },
  ];
  return (
    <section className="grid min-w-0 gap-5" aria-labelledby="home-heading">
      <div className="grid gap-1">
        <h1 id="home-heading" className="text-2xl font-semibold">
          Trang chủ
        </h1>
        <p className="text-sm text-muted-foreground">
          Năm học {year}–{year + 1} · Tuần {week} · {classes.length} lớp
        </p>
      </div>
      <Card>
        <CardHeader>
          <CardTitle className="flex flex-wrap items-center justify-between gap-2">
            Việc cần chú ý
            <Choice
              label="Lớp học"
              options={classes.map((c) => "Lớp " + c)}
              value={classes.indexOf(classCode)}
              change={(i) => chooseClass(classes[i])}
            />
          </CardTitle>
        </CardHeader>
        <CardContent className="grid gap-3">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <p className="text-sm">
              Báo giảng ·{" "}
              {ready === undefined
                ? "Đang kiểm tra tài liệu…"
                : `${ready}/${grades.length} khối đủ tài liệu`}
              {exported > 0 && ` · Đã xuất Word cho ${exported} khối`}
            </p>
            <Button variant="outline" onClick={() => onNavigate("files")}>
              Kiểm tra tài liệu
            </Button>
          </div>
          {summary.isError ? (
            <Button variant="outline" onClick={() => summary.refetch()}>
              Thử tải lại thông tin lớp
            </Button>
          ) : !summary.data ? (
            <p role="status">Đang tải lớp…</p>
          ) : !count ? (
            <Button variant="outline" onClick={() => onNavigate("students")}>
              Thêm học sinh vào lớp {classCode}
            </Button>
          ) : (
            <div className="flex flex-wrap items-center justify-between gap-2 border-t pt-3">
              <span>
                {count} học sinh · {open.length} bài kiểm tra đang mở ·{" "}
                {missing} lượt chưa nộp · {pending} bài chờ chấm
              </span>
              <Button
                variant="outline"
                onClick={() => onNavigate("assessments")}
              >
                Kiểm tra lớp {classCode}
              </Button>
            </div>
          )}
        </CardContent>
      </Card>
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {actions
          .filter((a) => a.id !== "homeroom" || config.homeroomClass)
          .map(({ id, title, detail: description, icon: Icon }) => (
            <Button
              key={id}
              variant="outline"
              className="h-auto min-h-24 justify-start gap-3 px-4 py-4 text-left whitespace-normal"
              onClick={() => onNavigate(id)}
            >
              <span
                className={
                  ["week", "assessments", "results"].includes(id)
                    ? "school-symbol shrink-0"
                    : "class-symbol shrink-0"
                }
              >
                <Icon aria-hidden className="size-5" />
              </span>
              <span className="grid gap-1">
                <span className="font-medium">{title}</span>
                <span className="text-xs text-muted-foreground">
                  {description}
                </span>
              </span>
            </Button>
          ))}
      </div>
      <Card>
        <CardHeader>
          <CardTitle>Hoạt động gần đây · Lớp {classCode}</CardTitle>
        </CardHeader>
        <CardContent className="grid gap-2 wrap-anywhere">
          {activity.isError ? (
            <Button variant="outline" onClick={() => activity.refetch()}>
              Thử tải lại hoạt động
            </Button>
          ) : activity.isPending ? (
            "Đang tải…"
          ) : activity.data.events.length ? (
            activity.data.events.map((e, i) => (
              <p key={i}>
                {new Date(e.occurredAt).toLocaleString("vi-VN", {
                  timeZone: "Asia/Ho_Chi_Minh",
                })}{" "}
                · {e.label}
              </p>
            ))
          ) : (
            "Chưa có hoạt động. Hãy giao bài hoặc điểm danh lớp."
          )}
        </CardContent>
      </Card>
    </section>
  );
}
