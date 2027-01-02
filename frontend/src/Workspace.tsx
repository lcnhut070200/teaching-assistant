import { SchoolYear, YearList } from "./SchoolYear";
import { usePageTitle } from "./usePageTitle";
import { EmptyState } from "./components/shared/EmptyState";
import { Tabs, TabsList, TabsTrigger, TabsContent } from "./components/ui/tabs";
import {
  PageNavigation,
  PageHeader,
  pageTabs,
} from "./components/layout/PageChrome";
import { TeacherHome } from "./TeacherHome";
import {
  Dialog,
  DialogContent,
  DialogTitle,
  DialogHeader,
  DialogDescription,
  DialogFooter,
} from "./components/ui/dialog";
import { GuideContext, HelpCenter, HelpPanel } from "./HelpCenter";
import { AccountProfile } from "./AccountProfile";
import { Results } from "./Results";
import { Toaster } from "./components/ui/toast";
import type { Flush } from "./useWeekSave";
import { route, visit } from "./routes";
import {
  lazy,
  Suspense,
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from "react";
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
  BookOpen,
  Grip,
  Users,
  ClipboardCheck,
  LayoutDashboard,
  CalendarDays,
  ChartColumn,
  BookOpenText,
  Sparkles,
} from "lucide-react";
import { AppLayout } from "./components/layout/AppLayout";
import { ThemePicker } from "./components/shared/ThemePicker";
import { PlanForm, type Draft, type Year } from "./PlanForm";
import { ExportPanel } from "./ExportPanel";
import { documentStatus, libraryPlan, hasSchedule } from "./gradeStatus";
import { Notice } from "./Notice";
import { Journey } from "./Journey";
import { Input } from "./components/ui/input";
import { Label } from "./components/ui/label";
import { Button } from "./components/ui/button";
import { api, ApiError } from "./lib/api";
import { PageState } from "./PageState";
import { Choice } from "./Schedule";

import { SubmissionOverview } from "./SubmissionOverview";
import { StudentRosterManager } from "./StudentRosterManager";
import { ExamLibrary } from "./ExamLibrary";
import { Homeroom } from "./Homeroom";
import { ClassHub } from "./ClassHub";
import { Utilities } from "./Utilities";
import { Card, CardContent } from "./components/ui/card";
import { Assistant, type Conversation } from "./Assistant";
import { QuickChat } from "./QuickChat";

const Practice = lazy(() => import("./Practice"));
const Library = lazy(async () => ({
  default: (await import("./Library")).Library,
}));
function WorkspaceContext({
  guide,
  navigate,
  children,
}: {
  guide: React.ContextType<typeof GuideContext>;
  navigate: (id: string) => void;
  children: ReactNode;
}) {
  return (
    <GuideContext.Provider value={guide}>
      <PageNavigation.Provider value={navigate}>
        {children}
      </PageNavigation.Provider>
    </GuideContext.Provider>
  );
}

type Job = {
  ready: boolean;
  current: boolean;
  error: string;
};
const items = [
  { id: "home", label: "Trang chủ", icon: LayoutDashboard },
  { id: "settings", label: "Năm học", icon: CalendarDays },
  { id: "classes", label: "Lớp học", icon: Users },
  { id: "assessments", label: "Đề thi", icon: ClipboardCheck },
  { id: "practice", label: "Ôn tập", icon: BookOpen },
  { id: "results", label: "Kết quả", icon: ChartColumn },
  { id: "utilities", label: "Tiện ích", icon: Grip },
  { id: "homeroom", label: "Chủ nhiệm", icon: Users },
  { id: "assistant", label: "Trợ lý", icon: Sparkles },
  { id: "help", label: "Hướng dẫn sử dụng", icon: BookOpenText },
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
  const [entry, setEntry] = useState(0);
  useEffect(() => {
    const restore = () => setEntry((n) => n + 1);
    window.addEventListener("popstate", restore);
    return () => window.removeEventListener("popstate", restore);
  }, []);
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
        <Dashboard key={entry} {...props} />
      </Toaster>
    </QueryClientProvider>
  );
}
function Dashboard({ user, logout, loggingOut, error }: Props) {
  const client = useQueryClient();
  const flushRef = useRef<Flush | null>(null);
  const params = new URLSearchParams(location.search);
  const currentRoute = route();
  useEffect(() => {
    if (params.has("step") && currentRoute.page) {
      const url = new URL(location.href);
      url.pathname = "/" + currentRoute.page;
      visit(url, true);
    }
  }, []);
  const [examEntry, setExamEntry] = useState(0);
  const [helpEntry, resetHelp] = useState(0);
  const pendingParams = useRef<URLSearchParams | null>(null);
  const { current, weekFromStart } = schoolCalendar();
  const selected = Number(params.get("year"));
  const selectedWeek = Number(params.get("week"));
  const [year, setYear] = useState(
    Number.isInteger(selected) && selected >= 2000 && selected <= 2100
      ? selected
      : current,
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
    pendingParams.current?.forEach((value, key) =>
      value ? url.searchParams.set(key, value) : url.searchParams.delete(key),
    );
    pendingParams.current = null;
    url.searchParams.set("year", String(year));
    if (year !== Number(params.get("year")) && !step)
      url.searchParams.delete("class");
    if (week) url.searchParams.set("week", String(week));
    else url.searchParams.delete("week");
    if (step && step !== "files")
      for (const key of ["subject", "extraName", "extraClass"])
        url.searchParams.delete(key);
    if ((step ?? active) === "files")
      url.searchParams.set("grade", String(selection));
    else url.searchParams.delete("grade");
    if (step || year !== Number(params.get("year")))
      url.searchParams.delete("scheduleDate");
    if (
      step &&
      ![
        "students",
        "assessments",
        "practice",
        "results",
        "homeroom",
        "help",
      ].includes(step)
    )
      url.searchParams.delete("class");
    if (step && step !== "homeroom") url.searchParams.delete("room");
    if (step && step !== "students") {
      url.searchParams.delete("section");
      url.searchParams.delete("oralDate");
      url.searchParams.delete("links");
    }
    if (step) {
      url.searchParams.delete("view");
      if (url.hash.startsWith("#student-")) url.hash = "";
      url.pathname = "/" + step;
      url.searchParams.delete("open");
    }
    visit(
      url,
      !step ||
        (step === active &&
          url.pathname === location.pathname &&
          step !== "students" &&
          Number(params.get("year")) === year),
    );
  }
  const [page, setCurrentPage] = useState(currentRoute.page);
  function setPage(id: string, selection = grade) {
    remember(year, chosenWeek, id, selection);
    setCurrentPage(id);
  }
  const [handoff, transfer] = useState<{
    base: string;
    history: Conversation;
    text: string;
  }>();
  const base = "years/" + year + "/";
  useEffect(() => {
    if (active !== "assistant" || handoff?.base !== base) transfer(undefined);
  }, [page, base]);
  const config = useQuery({ queryKey: [base], queryFn: () => api<Year>(base) });
  const week =
    chosenWeek ??
    config.data?.suggestedWeek ??
    (config.data?.firstMonday ? weekFromStart(config.data.firstMonday) : 1);
  const grades = gradeOptions(config.data, week);
  const grade = resolveGrade(grades, selectedGrade);
  const filesByGrade = config.data?.filesByGrade ?? {};
  const files = filesByGrade[grade] ?? {};
  const weekly = base + "weeks/" + week + "/";
  const path = weekly + "overview/";
  const active = config.data?.yearArchived
    ? "years"
    : page === "goals" && !config.data?.year
      ? "home"
      : page === "classes" && params.has("class")
        ? "students"
        : (page ?? (config.data?.year && chosenWeek ? "week" : "home"));
  const saved = !!config.data?.year;
  const scheduled = hasSchedule(config.data, week);
  const studentPage =
    active === "students" ||
    active === "results" ||
    active === "assessments" ||
    active === "practice" ||
    active === "homeroom";
  const [assessmentClass, setAssessmentClass] = useState(
    params.get("class") ?? "",
  );
  function stageParam(key: string, value: string) {
    pendingParams.current ??= new URLSearchParams();
    pendingParams.current.set(key, value);
  }
  function chooseClass(code: string) {
    setAssessmentClass(code);
    stageParam("class", code);
  }
  function filterClass(code: string) {
    setAssessmentClass(code);
    const url = new URL(location.href);
    if (code) url.searchParams.set("class", code);
    else url.searchParams.delete("class");
    url.searchParams.delete("open");
    visit(url, true);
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
    enabled:
      ["home", "week", "files", "timetable", "export", "utilities"].includes(
        active,
      ) &&
      scheduled &&
      !studentPage,
  });
  const plan = scheduled ? draft.data : undefined;
  const plans = plan?.plans ?? {};
  const [edits, setEdits] = useState(false);
  const [classDirty, setClassDirty] = useState(false);
  const [scheduleDirty, setScheduleDirty] = useState(false);
  const [yearDirty, setYearDirty] = useState(false);
  const setup = classDirty || scheduleDirty || yearDirty;
  const [blockedSetup, setBlockedSetup] = useState<
    "edit-classes" | "timetable"
  >();
  const unscheduled = (g: number) =>
    !!saved &&
    !plans[g] &&
    !Object.entries(config.data?.targets ?? {}).some(
      ([c, n]) => Number(c[0]) === g && n,
    );
  const readiness = Object.fromEntries(
    grades.map((g) => [
      g,
      saved
        ? plans[g]?.noTeaching
          ? "Tuần " + week + " không có tiết dạy."
          : unscheduled(g)
            ? "Chưa xếp lịch khối " + g + "."
            : documentStatus(g, filesByGrade[g]?.ppct, libraryPlan(plans[g]))
        : undefined,
    ]),
  );
  const teachingGrades = grades.filter(
    (g) => (!plan || plans[g]) && !plans[g]?.noTeaching,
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
        chosenWeek ??
        data.suggestedWeek ??
        (data.firstMonday ? weekFromStart(data.firstMonday) : 1);
      const nextGrades = gradeOptions(data, nextWeek);
      const nextGrade = resolveGrade(nextGrades, grade);
      setCategory(undefined);
      setSelectedGrade(nextGrade);
      setPage(active === "timetable" ? "timetable" : "classes", nextGrade);
      client.setQueryData([base], data);
      const related = (key: unknown) =>
        key !== base && String(key).startsWith(base);
      client.removeQueries({
        predicate: (q) => !q.isActive() && related(q.queryKey[0]),
      });
      await client.invalidateQueries({
        predicate: (q) => related(q.queryKey[0]),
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
          (q.queryKey[0] !== path &&
            String(q.queryKey[0]).startsWith(weekly)) ||
          String(q.queryKey[0]).startsWith(base + "schedule/"),
      });
      await config.refetch();
    },
  });
  const busy = save.isPending || saveYear.isPending;
  const [uploading, setUploading] = useState(false);
  const [category, setCategory] = useState<0 | 1 | 2>();
  const [leaveYear, setLeaveYear] = useState<{
    resolve: (leave: boolean) => void;
  }>();
  function finishLeave(ok: boolean) {
    leaveYear?.resolve(ok);
    setLeaveYear(undefined);
  }
  async function canLeave() {
    if (uploading || saveYear.isPending) return false;
    if (
      yearDirty &&
      !(await new Promise<boolean>((resolve) => setLeaveYear({ resolve })))
    )
      return false;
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
  async function openFiles(
    next: number,
    source: 0 | 1 | 2,
    detailWeek = chosenWeek,
  ) {
    if (!(await canLeave())) return;
    setSelectedGrade(next);
    setCategory(source);
    setWeek(detailWeek);
    chooseClass("");
    remember(year, detailWeek, "files", next);
    setCurrentPage("files");
    window.scrollTo(0, 0);
  }
  async function openClassTool(id: string, code?: string) {
    if (!code) return navigate(id, true);
    if (id === "files") return openFiles(Number(code[0]), 0);
    return navigate(id, false, "", code);
  }
  async function navigate(
    id: string,
    global = false,
    shortcut = "",
    code = "",
    detailWeek?: number,
  ) {
    if (!(await canLeave())) return;
    if (config.data?.yearArchived) {
      void switchYear(savedYears[0] ?? suggestions[0] ?? year, id);
      return;
    }
    if (
      (["settings", "edit-classes", "years"].includes(id) && scheduleDirty) ||
      (["timetable", "settings", "years"].includes(id) && saved && classDirty)
    ) {
      // Keep the current screen until the teacher explicitly returns to the unsaved form.
      setBlockedSetup(classDirty ? "edit-classes" : "timetable");
      return;
    }
    setCategory(undefined);
    if (id === "help") resetHelp((n) => n + 1);
    if (
      global ||
      ["classes", "home", "utilities", "week", "export"].includes(id)
    ) {
      chooseClass("");
    }
    if (code) chooseClass(code);
    if (id === "homeroom" && config.data?.homeroomClass)
      chooseClass(config.data.homeroomClass);
    if ((id === "assessments" || id === "practice") && global)
      setExamEntry((n) => n + 1);
    transfer(undefined);
    if (detailWeek && ["week", "export", "timetable"].includes(id)) {
      setWeek(detailWeek);
      remember(year, detailWeek, id);
      setCurrentPage(id);
    } else setPage(id);
    if (shortcut) {
      const url = new URL(location.href);
      url.searchParams.set("open", shortcut);
      history.replaceState(history.state, "", url);
    }
    window.scrollTo(0, 0);
  }
  function chooseGrade(next: number) {
    if (filterCode && Number(filterCode[0]) !== next) chooseClass("");
    setSelectedGrade(next);
    remember(year, chosenWeek, "files", next);
  }
  const savedYears = config.data?.savedYears ?? (saved ? [year] : []);
  const selectableYears = Array.from(
    new Set([...(config.data?.yearArchived ? [] : [year]), ...savedYears]),
  ).sort((a, b) => b - a);
  const availableYears = Array.from({ length: 101 }, (_, i) => 2000 + i).filter(
    (y) =>
      !savedYears.includes(y) && !(y in (config.data?.archivedYears ?? {})),
  );
  const suggestions = [
    ...availableYears.filter((y) => y >= current),
    ...availableYears.filter((y) => y < current).reverse(),
  ].slice(0, 3);
  const [yearInput, setYearInput] = useState("");
  const startYear = Number(yearInput);
  const yearError =
    !/^\d{4}$/.test(yearInput) || startYear < 2000 || startYear > 2100
      ? "Nhập năm bắt đầu từ 2000 đến 2100."
      : startYear in (config.data?.archivedYears ?? {})
        ? "Năm học đã lưu trữ. Hãy khôi phục trong Năm học → Quản lý."
        : savedYears.includes(startYear)
          ? "Năm học này đã được thiết lập. Hãy chọn trên thanh điều hướng."
          : "";
  const [addingYear, setAddingYear] = useState(false);
  const yearLabel = (y: number) => "Năm học " + y + " – " + (y + 1);
  const [pendingYear, setPendingYear] = useState<{
    year: number;
    page: string;
  }>();
  function requestYear(next: number, destination: string) {
    if (next === year && destination === active) return;
    if (
      (classDirty || scheduleDirty) &&
      next === year &&
      destination === "settings"
    ) {
      void navigate("settings");
      return;
    }
    if ((classDirty || scheduleDirty) && next !== year) {
      setPendingYear({ year: next, page: destination });
      return;
    }
    void switchYear(next, destination);
  }
  async function switchYear(next: number, destination: string) {
    if (!(await canLeave())) return;
    setPendingYear(undefined);
    if (next !== year) {
      setClassDirty(false);
      setScheduleDirty(false);
    }
    setCategory(undefined);
    chooseClass("");
    setSelectedGrade(0);
    setCurrentPage(destination);
    setYear(next);
    setWeek(undefined);
    remember(next, undefined, destination);
    saveYear.reset();
    save.reset();
    window.scrollTo(0, 0);
  }
  const yearSelector =
    config.data &&
    (config.data.yearArchived ? (
      <Button
        variant="outline"
        onClick={() =>
          requestYear(savedYears[0] ?? suggestions[0] ?? year, "home")
        }
      >
        Trang chủ
      </Button>
    ) : (
      <Choice
        label="Năm học đang chọn"
        compactValue={year + "–" + (year + 1)}
        className="max-w-[min(50vw,16rem)] max-sm:max-w-[calc(100vw-202px)] max-sm:px-1.5 max-sm:gap-1 [&_[data-slot=select-value]]:truncate"
        disabled={busy || uploading}
        options={[
          ...selectableYears.map(yearLabel),
          ...(availableYears.length ? ["+ Thêm năm học"] : []),
        ]}
        value={selectableYears.indexOf(year)}
        change={(i) => {
          const next = selectableYears[i];
          if (next)
            requestYear(
              next,
              ["settings", "years", "classes", "help"].includes(active)
                ? active
                : "home",
            );
          else {
            setYearInput("");
            setAddingYear(true);
          }
        }}
      />
    ));
  const utilityTitle =
    (
      {
        files: "Thư viện tài liệu",
        timetable: "Thời khóa biểu",
        week: "Xem trước báo giảng tuần " + week,
        export: "Xuất báo giảng tuần " + week,
      } as Record<string, string>
    )[active] ?? "Tiện ích";
  const pageLabel =
    active === "settings"
      ? "Thiết lập năm học"
      : (items.find((item) => item.id === active)?.label ??
        (
          {
            students: "Học sinh",
            years: "Quản lý năm học",
            "edit-classes": "Chỉnh sửa danh sách lớp",
            goals: "Chọn công việc",
          } as Record<string, string>
        )[active] ??
        utilityTitle);
  usePageTitle(
    active === "students" && assessmentCode && (!assessmentClass || filterCode)
      ? undefined
      : pageLabel,
  );
  const issue = error;
  const reportPage = active === "week" || active === "export";
  const setupField =
    draft.error instanceof ApiError ? draft.error.field : undefined;
  const needsTimetable =
    !scheduled || setupField === "schedule" || setupField === "year";
  const hasClasses =
    saved && assessmentClasses.length > 0 && setupField !== "year";
  const nearestDraft = Object.keys(config.data?.draftGrades ?? {})
    .map(Number)
    .filter((n) => n !== week && config.data?.draftGrades?.[n]?.length)
    .sort((a, b) => Math.abs(a - week) - Math.abs(b - week))[0];
  const weekPicker = (
    <Choice
      label="Tuần học"
      className={
        active === "timetable" || active === "week"
          ? "max-sm:w-full data-[size=default]:h-10"
          : undefined
      }
      disabled={busy || uploading}
      options={weeks}
      value={week - 1}
      change={async (i) => {
        if (!(await canLeave())) return;
        const nextGrade = resolveGrade(gradeOptions(config.data, i + 1), grade);
        setWeek(i + 1);
        setSelectedGrade(nextGrade);
        remember(year, i + 1, undefined, nextGrade);
        save.reset();
      }}
    />
  );
  const guideContext = { year, week, grade, code: filterCode };
  const guideTopic =
    active === "years"
      ? "settings"
      : active === "utilities"
        ? "week"
        : ["goals", "edit-classes"].includes(active)
          ? "classes"
          : active;
  return (
    <WorkspaceContext
      guide={guideContext}
      navigate={(id) => void navigate(id, true)}
    >
      <AppLayout
        navigation={{
          items: items.filter(
            (i) => i.id !== "homeroom" || config.data?.homeroomClass,
          ),
          active:
            active === "years"
              ? "settings"
              : ["students", "edit-classes"].includes(active)
                ? "classes"
                : ["files", "timetable", "week", "export"].includes(active)
                  ? "utilities"
                  : active,
          onSelect: (id) => navigate(id, true),
        }}
        yearSelector={yearSelector}
        actions={
          <>
            {config.data &&
              !config.data.yearArchived &&
              active !== "assistant" &&
              active !== "years" && (
                <QuickChat
                  inHeader={[
                    "home",
                    "students",
                    "utilities",
                    "files",
                    "timetable",
                    "week",
                    "export",
                  ].includes(active)}
                  key={base}
                  base={base}
                  week={week}
                  config={config.data}
                  grade={grade}
                  dirty={edits || setup || busy || uploading}
                  setBusy={setUploading}
                  openFiles={openFiles}
                  onNavigate={(id, code, w) =>
                    void navigate(id, true, "", code, w)
                  }
                  onOpenAssistant={async (history, text) => {
                    if (!(await canLeave())) return false;
                    const next = history.at(-1)?.answer.week ?? week;
                    transfer({ base, history, text });
                    chooseClass("");
                    setWeek(next);
                    remember(year, next, "assistant");
                    setCurrentPage("assistant");
                    window.scrollTo(0, 0);
                    return true;
                  }}
                />
              )}
            {active !== "help" && (
              <HelpPanel topic={guideTopic} context={guideContext} />
            )}
            <ThemePicker compact />
            <span aria-hidden className="mx-1 h-5 w-px bg-border" />
            <AccountProfile
              user={user}
              disabled={loggingOut || uploading}
              onLogout={async () => {
                if (await canLeave()) logout();
              }}
            />
          </>
        }
      >
        <Dialog
          open={!!leaveYear}
          onOpenChange={(v) => {
            if (!v) finishLeave(false);
          }}
        >
          <DialogContent>
            <DialogHeader>
              <DialogTitle>Lịch năm học chưa lưu</DialogTitle>
              <DialogDescription>
                Rời trang sẽ bỏ những thay đổi vừa nhập.
              </DialogDescription>
            </DialogHeader>
            <DialogFooter>
              <Button variant="outline" onClick={() => finishLeave(false)}>
                Tiếp tục chỉnh sửa
              </Button>
              <Button variant="destructive" onClick={() => finishLeave(true)}>
                Bỏ thay đổi
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
        <Dialog open={addingYear} onOpenChange={setAddingYear}>
          <DialogContent
            mobileFull
            className="max-h-[90dvh] overflow-y-auto content-start"
          >
            <DialogHeader>
              <DialogTitle>Thêm năm học</DialogTitle>
              <DialogDescription>
                Nhập năm bắt đầu hoặc chọn nhanh bên dưới. Bạn có thể tạo lớp
                sau.
              </DialogDescription>
            </DialogHeader>
            <form
              className="grid gap-2"
              onSubmit={(e) => {
                e.preventDefault();
                if (yearError) return;
                setAddingYear(false);
                requestYear(startYear, "settings");
              }}
            >
              <Label htmlFor="new-school-year">Năm bắt đầu</Label>
              <Input
                className="h-11"
                id="new-school-year"
                inputMode="numeric"
                autoComplete="off"
                placeholder={String(current)}
                value={yearInput}
                onChange={(e) => setYearInput(e.target.value.trim())}
                aria-invalid={!!yearInput && !!yearError}
                aria-describedby="new-year-hint"
              />
              <p
                id="new-year-hint"
                aria-live="polite"
                className={
                  yearInput && yearError
                    ? "text-sm text-destructive"
                    : "text-sm text-muted-foreground"
                }
              >
                {yearError || yearLabel(startYear)}
              </p>
              <Button type="submit" size="lg" disabled={!!yearError}>
                Tiếp tục thiết lập
              </Button>
            </form>
            <div className="grid gap-2 border-t pt-4">
              <p className="text-sm font-medium">Chọn nhanh</p>
              {suggestions.map((y) => (
                <Button
                  key={y}
                  size="lg"
                  variant="outline"
                  className="justify-between"
                  onClick={() => {
                    setAddingYear(false);
                    requestYear(y, "settings");
                  }}
                >
                  {yearLabel(y)}
                  {y === current && (
                    <span className="text-xs text-muted-foreground">
                      Hiện tại
                    </span>
                  )}
                </Button>
              ))}
            </div>
          </DialogContent>
        </Dialog>
        <Dialog
          open={!!blockedSetup}
          onOpenChange={(open) => {
            if (!open) setBlockedSetup(undefined);
          }}
        >
          <DialogContent>
            <DialogHeader>
              <DialogTitle>Có thay đổi chưa lưu</DialogTitle>
              <DialogDescription>
                {blockedSetup === "edit-classes"
                  ? "Hãy lưu thay đổi lớp học trước khi tiếp tục."
                  : "Hãy lưu lịch dạy trước khi sửa năm học."}
              </DialogDescription>
            </DialogHeader>
            <DialogFooter>
              <Button
                variant="outline"
                onClick={() => setBlockedSetup(undefined)}
              >
                Ở lại
              </Button>
              <Button
                onClick={() => {
                  if (blockedSetup) setPage(blockedSetup);
                  setBlockedSetup(undefined);
                  window.scrollTo(0, 0);
                }}
              >
                {blockedSetup === "edit-classes"
                  ? "Về danh sách lớp"
                  : "Về thời khóa biểu"}
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
        <div className="grid min-w-0 gap-5">
          <Dialog
            open={!!pendingYear}
            onOpenChange={(open) => {
              if (!open) setPendingYear(undefined);
            }}
          >
            <DialogContent>
              <DialogHeader>
                <DialogTitle>
                  Đổi sang năm học {pendingYear?.year}–
                  {(pendingYear?.year ?? 0) + 1}?
                </DialogTitle>
                <DialogDescription>
                  Thay đổi chưa lưu của năm học {year}–{year + 1} sẽ bị bỏ. Dữ
                  liệu đã lưu vẫn được giữ nguyên.
                </DialogDescription>
              </DialogHeader>
              <DialogFooter>
                <Button
                  variant="outline"
                  onClick={() => setPendingYear(undefined)}
                >
                  Tiếp tục chỉnh sửa
                </Button>
                <Button
                  variant="destructive"
                  onClick={() =>
                    pendingYear &&
                    void switchYear(pendingYear.year, pendingYear.page)
                  }
                >
                  Bỏ thay đổi và đổi năm
                </Button>
              </DialogFooter>
            </DialogContent>
          </Dialog>
          {["files", "timetable", "week", "export", "utilities"].includes(
            active,
          ) && (
            <PageHeader
              id="utilities-heading"
              breadcrumb={
                active === "utilities"
                  ? ["Trang chủ", "Tiện ích"]
                  : ["Trang chủ", "Tiện ích", utilityTitle]
              }
              title={utilityTitle}
              description={
                active === "utilities"
                  ? "Chuẩn bị tài liệu theo khối, xếp lịch dạy và xuất báo giảng theo tuần."
                  : active === "files"
                    ? "Chọn khối để tải PPCT và giáo án. Mẫu Word dùng chung cho cả trường."
                    : active === "timetable"
                      ? "Nhập số tiết theo PPCT và xếp lịch dạy cho các lớp đã tạo."
                      : undefined
              }
              actions={
                <>
                  {active !== "timetable" &&
                    (active !== "week" || !plan) &&
                    weekPicker}
                  {scheduled &&
                    (active === "files" || active === "timetable") && (
                      <Button
                        className="min-h-11 min-w-40"
                        disabled={uploading || busy || setup || scheduleDirty}
                        onClick={() => navigate("week")}
                      >
                        Xem trước báo giảng
                      </Button>
                    )}
                  {scheduled &&
                    ["week", "export", "utilities"].includes(active) && (
                      <SubmissionOverview
                        base={base}
                        year={year}
                        disabled={busy || setup || uploading}
                        grades={[
                          ...new Set([
                            ...grades,
                            ...Object.values(
                              config.data?.draftGrades ?? {},
                            ).flat(),
                          ]),
                        ].sort()}
                        week={week}
                        choose={async (next) => {
                          if (!(await canLeave())) return;
                          setCategory(undefined);
                          setSelectedGrade(
                            resolveGrade(
                              gradeOptions(config.data, next),
                              grade,
                            ),
                          );
                          setWeek(next);
                          save.reset();
                          setCurrentPage("export");
                          remember(year, next, "export");
                          window.scrollTo(0, 0);
                        }}
                      />
                    )}
                </>
              }
            />
          )}
          {!studentPage &&
            saved &&
            !config.data?.firstMonday &&
            active !== "help" &&
            active !== "years" &&
            active !== "settings" && (
              <Notice tone="warning" title="Chưa xác định ngày bắt đầu tuần 1">
                Chọn ngày bắt đầu tuần 1 để tính tuần học theo lịch của trường.
                <Button variant="link" onClick={() => navigate("settings")}>
                  Cập nhật ngày bắt đầu
                </Button>
                <HelpPanel inline topic="settings" />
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
                scheduled={!needsTimetable && !scheduleDirty}
                hasPPCT={grades.some((g) => !!filesByGrade[g]?.ppct)}
                grades={teachingGrades}
                complete={complete}
                failed={currentJobs.filter((j) => j?.error).length}
                pending={
                  currentJobs.filter((j) => j && !j.ready && !j.error).length
                }
                exported={currentJobs.filter((j) => j?.ready).length}
                singleIssue={
                  scheduled && !plan && !needsTimetable
                    ? draft.error
                      ? "Chưa tải được lịch tuần."
                      : "Đang kiểm tra lịch…"
                    : grades.length && !teachingGrades.length
                      ? "Không có tiết dạy."
                      : teachingGrades.length === 1 && active !== "files"
                        ? readiness[teachingGrades[0]]
                        : undefined
                }
                saved={
                  !!plan &&
                  (active === "week" || active === "export" || plan.saved) &&
                  (!complete.length ||
                    complete.some(
                      (g) =>
                        !documentStatus(g, filesByGrade[g]?.ppct, plans[g]),
                    ))
                }
                dirty={edits}
                output={output}
                uploading={uploading}
              />
            )}
          {active === "help" ? (
            <HelpCenter
              key={base + helpEntry}
              context={guideContext}
              topic={currentRoute.child ?? ""}
            />
          ) : config.isPending ? (
            <PageState inline loading="Đang tải dữ liệu năm học…" />
          ) : config.isError ? (
            <PageState
              inline
              error={config.error}
              retry={() => void config.refetch()}
            />
          ) : (
            <>
              {active === "goals" && <Goals onNavigate={navigate} />}
              {active === "assistant" && (
                <Assistant
                  initial={handoff?.base === base ? handoff.history : undefined}
                  initialText={
                    handoff?.base === base ? handoff.text : undefined
                  }
                  key={base}
                  base={base}
                  week={week}
                  config={config.data}
                  classes={assessmentClasses}
                  grade={grade}
                  setBusy={setUploading}
                  openFiles={openFiles}
                  onWeek={(next) => {
                    setWeek(next);
                    remember(year, next, active);
                  }}
                  onNavigate={(id, code, w) =>
                    void navigate(id, true, "", code, w)
                  }
                />
              )}
              {active === "home" && (
                <TeacherHome
                  user={user}
                  classes={assessmentClasses}
                  go={(id, shortcut, code) =>
                    navigate(id, true, shortcut, code)
                  }
                  config={config.data}
                  year={year}
                  week={week}
                  grades={grades}
                  ready={plan || !scheduled ? complete.length : undefined}
                  exported={currentJobs.filter((j) => j?.ready).length}
                />
              )}
              {(active === "settings" || active === "years") && (
                <div className="grid min-w-0 gap-5">
                  <PageHeader
                    breadcrumb={["Trang chủ", "Năm học"]}
                    title={
                      active === "settings"
                        ? "Thiết lập năm học " + year + "–" + (year + 1)
                        : "Quản lý năm học"
                    }
                    actions={
                      active === "years" &&
                      availableYears.length > 0 && (
                        <Button
                          onClick={() => {
                            setYearInput("");
                            setAddingYear(true);
                          }}
                        >
                          Thêm năm học
                        </Button>
                      )
                    }
                  />
                  <Tabs
                    value={active}
                    onValueChange={(id) => void navigate(String(id), true)}
                    className="min-w-0 gap-5"
                  >
                    <TabsList
                      aria-label="Năm học"
                      className={pageTabs + " grid-cols-2"}
                    >
                      <TabsTrigger value="settings">Thiết lập</TabsTrigger>
                      <TabsTrigger value="years">Quản lý</TabsTrigger>
                    </TabsList>
                    <TabsContent value="settings">
                      <SchoolYear
                        key={base}
                        year={year}
                        config={config.data}
                        dirty={setYearDirty}
                        go={(id) => {
                          if (id === "cancel") {
                            void navigate("home", true);
                            return;
                          }
                          setYearDirty(false);
                          setWeek(undefined);
                          chooseClass("");
                          remember(year, undefined, id);
                          setCurrentPage(id);
                          window.scrollTo(0, 0);
                        }}
                      />
                    </TabsContent>
                    <TabsContent value="years">
                      <YearList
                        year={year}
                        config={config.data}
                        choose={requestYear}
                      />
                    </TabsContent>
                  </Tabs>
                </div>
              )}
              {(active === "edit-classes" || classDirty) && (
                <div hidden={active !== "edit-classes"} className="min-w-0">
                  <PageHeader
                    className="mb-5"
                    breadcrumb={[
                      "Trang chủ",
                      "Lớp học",
                      "Chỉnh sửa danh sách lớp",
                    ]}
                    title="Chỉnh sửa danh sách lớp"
                  />
                  {saved ? (
                    <PlanForm
                      key={base}
                      year={year}
                      config={config.data}
                      submit={saveYear.mutateAsync}
                      onDirty={setClassDirty}
                      error={saveYear.error?.message}
                      classesOnly
                      manage={(code) => {
                        chooseClass(code);
                        void navigate("students");
                      }}
                    />
                  ) : (
                    <Button onClick={() => navigate("settings")}>
                      Thiết lập năm học
                    </Button>
                  )}
                </div>
              )}
              {(active === "timetable" || scheduleDirty) && saved && (
                <div hidden={active !== "timetable"} className="min-w-0">
                  <PlanForm
                    key={base + "timetable"}
                    weekPicker={active === "timetable" ? weekPicker : undefined}
                    annualPreview={plan}
                    year={year}
                    config={config.data}
                    submit={saveYear.mutateAsync}
                    onDirty={setScheduleDirty}
                    error={saveYear.error?.message}
                    classesOnly={false}
                  />
                </div>
              )}
              {active === "classes" && (
                <ClassHub
                  key={year}
                  pendingSetup={setup}
                  config={config.data}
                  year={year}
                  onNavigate={openClassTool}
                  onSetup={() => navigate(saved ? "edit-classes" : "settings")}
                />
              )}
              {active === "utilities" && (
                <Utilities
                  onNavigate={(id) => navigate(id, true)}
                  grades={saved ? grades : []}
                  readiness={readiness}
                />
              )}
              {active === "students" && assessmentClass && !filterCode ? (
                <>
                  <PageHeader
                    title="Quản lý lớp học"
                    breadcrumb={["Trang chủ", "Lớp học", "Quản lý lớp học"]}
                  />
                  <EmptyState
                    kind="filter"
                    title="Không tìm thấy lớp trong năm học này"
                    description="Hãy quay lại danh sách lớp để chọn lớp đang hoạt động."
                  >
                    <Button onClick={() => navigate("classes", true)}>
                      Danh sách lớp
                    </Button>
                  </EmptyState>
                </>
              ) : (
                active === "students" && (
                  <StudentRosterManager
                    key={base}
                    base={base}
                    classes={Object.keys(config.data.targets ?? {}).sort(
                      (a, b) => a.localeCompare(b, "vi", { numeric: true }),
                    )}
                    onOpenPractice={() =>
                      navigate("practice", true, "", assessmentCode)
                    }
                    classCode={assessmentCode}
                    onClassChange={(code) => {
                      chooseClass(code);
                      setPage("students");
                    }}
                    onSetup={() =>
                      navigate(saved ? "edit-classes" : "settings")
                    }
                  />
                )
              )}
              {active === "practice" && (
                <Suspense
                  fallback={<PageState inline loading="Đang tải ôn tập…" />}
                >
                  <Practice
                    initialCreate={params.get("open") === "import"}
                    initialItem={
                      params.get("open")?.startsWith("item-")
                        ? params.get("open")!.slice(5)
                        : ""
                    }
                    key={base + filterCode + examEntry}
                    base={base}
                    classes={assessmentClasses}
                    initialClass={filterCode || undefined}
                    onClassChange={filterClass}
                  />
                </Suspense>
              )}
              {active === "homeroom" && (
                <Homeroom
                  key={base}
                  base={base}
                  classes={assessmentClasses}
                  classCode={assessmentCode}
                  onClassChange={filterClass}
                />
              )}
              {(active === "assessments" || active === "results") && (
                <section className="grid min-w-0 gap-5">
                  {active === "results" ? (
                    saved ? (
                      <Results
                        key={base}
                        base={base}
                        classCode={filterCode}
                        classes={assessmentClasses}
                        onClassChange={filterClass}
                      />
                    ) : (
                      <>
                        <PageHeader
                          title="Kết quả thi"
                          breadcrumb={["Trang chủ", "Kết quả"]}
                        />
                        <EmptyState
                          kind="calendar"
                          title="Chưa có năm học"
                          description="Tạo năm học trước để xem kết quả của các lớp."
                          help={<HelpPanel inline topic="settings" />}
                        >
                          <Button onClick={() => navigate("settings")}>
                            Thiết lập năm học <ArrowRight aria-hidden />
                          </Button>
                        </EmptyState>
                      </>
                    )
                  ) : (
                    <ExamLibrary
                      onOpenExams={() => navigate("assessments", true)}
                      shortcut={params.get("open") ?? ""}
                      key={base + filterCode + active + examEntry}
                      base={base}
                      classCode={filterCode}
                      classes={assessmentClasses}
                    />
                  )}
                </section>
              )}
              {active === "files" && (
                <Suspense
                  fallback={
                    <PageState inline loading="Đang tải thư viện tài liệu…" />
                  }
                >
                  <Library
                    key={base}
                    base={base}
                    grade={grade}
                    grades={grades}
                    chooseGrade={chooseGrade}
                    gradeLocked={busy}
                    unscheduled={unscheduled(grade)}
                    readiness={readiness}
                    files={files}
                    week={week}
                    curriculumPacks={config.data.curriculumPacks?.[grade]}
                    curriculumWarning={config.data.curriculumWarnings?.[grade]}
                    materialWarnings={config.data.materialWarnings?.[grade]}
                    curriculumUnits={config.data.curriculumUnits?.[grade]}
                    template={config.data.files?.template}
                    initialCategory={
                      category ??
                      (files.ppct &&
                      (libraryPlan(plans[grade])?.missing.length ||
                        libraryPlan(plans[grade])?.missingPacks?.length ||
                        (scheduled && !plan))
                        ? 1
                        : 0)
                    }
                    plan={plans[grade]}
                    onTimetable={() => navigate("timetable")}
                    busy={uploading}
                    setBusy={setUploading}
                    refresh={async () => {
                      await config.refetch();
                      if (saved) {
                        // The shared template can affect every grade and week.
                        await client.invalidateQueries({
                          predicate: (q) =>
                            String(q.queryKey[0]).startsWith(base + "weeks/") ||
                            String(q.queryKey[0]).startsWith(
                              base + "schedule/",
                            ),
                        });
                      }
                    }}
                  />
                </Suspense>
              )}
              {((needsTimetable && reportPage) ||
                (!saved && active === "timetable")) && (
                <EmptyState
                  kind="calendar"
                  title={
                    !saved || setupField === "year"
                      ? "Chưa thiết lập năm học"
                      : !hasClasses
                        ? "Chưa có lớp học"
                        : "Tuần " + week + " chưa có lịch dạy"
                  }
                  description={
                    hasClasses
                      ? "Chưa có lịch dạy chung hoặc lịch riêng cho tuần này. Hãy xếp và lưu các tiết dạy để ghép lớp với bài trong PPCT. Các tài liệu đã tải lên vẫn được giữ."
                      : "Thiết lập năm học và thêm lớp trước khi xếp lịch dạy."
                  }
                  help={
                    <HelpPanel
                      inline
                      topic={hasClasses ? "timetable" : "settings"}
                    />
                  }
                >
                  <Button
                    onClick={() =>
                      navigate(
                        hasClasses
                          ? "timetable"
                          : saved
                            ? "classes"
                            : "settings",
                      )
                    }
                  >
                    {hasClasses
                      ? "Xếp lịch dạy"
                      : saved && setupField !== "year"
                        ? "Tạo lớp học"
                        : "Thiết lập năm học"}
                  </Button>
                  {nearestDraft && (
                    <Button
                      variant="outline"
                      onClick={() =>
                        navigate("week", false, "", "", nearestDraft)
                      }
                    >
                      Mở tuần {nearestDraft} đã lưu
                    </Button>
                  )}
                  <Button variant="outline" onClick={() => navigate("files")}>
                    Mở thư viện tài liệu
                  </Button>
                </EmptyState>
              )}
              {reportPage &&
                !needsTimetable &&
                !plan &&
                (draft.error ? (
                  <PageState
                    inline
                    error={draft.error}
                    retry={() => void draft.refetch()}
                  />
                ) : (
                  <PageState
                    inline
                    loading={"Đang tải lịch tuần " + week + "…"}
                  />
                ))}
              {plan && (active === "week" || edits) && (
                <div hidden={active !== "week"} className="min-w-0">
                  <PlanForm
                    key={path}
                    year={year}
                    config={config.data}
                    draft={plan}
                    weekPicker={weekPicker}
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
    </WorkspaceContext>
  );
}

function Goals({ onNavigate }: { onNavigate: (id: string) => void }) {
  return (
    <section className="grid min-w-0 gap-5">
      <p className="flex items-center gap-2 font-medium text-success">
        <CircleCheck aria-hidden /> Bước 3 trên 3 · Đã lưu năm học và lớp
      </p>
      <PageHeader
        title="Bạn muốn làm gì trước?"
        breadcrumb={["Trang chủ", "Chọn công việc"]}
      />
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
