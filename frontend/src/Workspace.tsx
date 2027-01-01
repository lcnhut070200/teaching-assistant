import { usePageTitle } from "./usePageTitle";
import { EmptyState } from "./components/shared/EmptyState";
import { PageNavigation, PageHeader } from "./components/layout/PageChrome";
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
import { useEffect, useRef, useState, type ReactNode } from "react";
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
import { Button } from "./components/ui/button";
import { api, ApiError } from "./lib/api";
import { PageState } from "./PageState";
import { Choice } from "./Schedule";
import { Library } from "./Library";
import { SubmissionOverview } from "./SubmissionOverview";
import { StudentRosterManager } from "./StudentRosterManager";
import { ExamLibrary } from "./ExamLibrary";
import { Practice } from "./Practice";
import { Homeroom } from "./Homeroom";
import { ClassHub } from "./ClassHub";
import { Utilities } from "./Utilities";
import { Card, CardContent } from "./components/ui/card";
import { Assistant, type Conversation } from "./Assistant";
import { QuickChat } from "./QuickChat";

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
  const { years, current, weekFromStart } = schoolCalendar();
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
      scheduled && !studentPage && active !== "goals" && active !== "help",
  });
  const plan = scheduled ? draft.data : undefined;
  const plans = plan?.plans ?? {};
  const [edits, setEdits] = useState(false);
  const [classDirty, setClassDirty] = useState(false);
  const [scheduleDirty, setScheduleDirty] = useState(false);
  const setup = classDirty || scheduleDirty;
  const [blockedSetup, setBlockedSetup] = useState<"settings" | "timetable">();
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
    if (
      (id === "settings" && scheduleDirty) ||
      (id === "timetable" && saved && classDirty)
    ) {
      // Keep the current screen until the teacher explicitly returns to the unsaved form.
      setBlockedSetup(classDirty ? "settings" : "timetable");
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
    if (id === "picker") {
      id = "homeroom";
      stageParam("room", "discipline");
    }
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
  const globalYears = Array.from(new Set([year, ...savedYears])).sort(
    (a, b) => b - a,
  );
  const formYears = Array.from(new Set([...years, ...globalYears])).sort(
    (a, b) => b - a,
  );
  const newYear = [
    current,
    ...years.filter((y) => y > current),
    ...years.filter((y) => y < current).reverse(),
  ].find((y) => !savedYears.includes(y));
  const [pendingYear, setPendingYear] = useState<{
    year: number;
    page: string;
  }>();
  function requestYear(next: number, destination: string) {
    if (next === year && destination === active) return;
    if (setup && next !== year) {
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
  const selectableYears = active === "settings" ? formYears : globalYears;
  const yearSelector = config.data && (
    <Choice
      label="Năm học đang chọn"
      compactValue={year + "–" + (year + 1)}
      className="max-w-[min(50vw,16rem)] max-sm:max-w-[calc(100vw-202px)] max-sm:px-1.5 max-sm:gap-1 [&_[data-slot=select-value]]:truncate"
      disabled={busy || uploading}
      options={[
        ...selectableYears.map(
          (y) =>
            "Năm học " +
            y +
            " – " +
            (y + 1) +
            (active === "settings" && savedYears.includes(y)
              ? " (đã thiết lập)"
              : ""),
        ),
        ...(active !== "settings" && newYear ? ["+ Thêm năm học"] : []),
      ]}
      value={selectableYears.indexOf(year)}
      change={(i) => {
        const next = selectableYears[i];
        if (next)
          requestYear(
            next,
            ["settings", "classes", "help"].includes(active) ? active : "home",
          );
        else if (newYear) requestYear(newYear, "settings");
      }}
    />
  );
  const utilityTitle =
    (
      {
        files: "Thư viện tài liệu",
        timetable: "Thời khóa biểu",
        week: "Xem trước báo giảng tuần " + week,
        export: "Xuất Word theo khối",
      } as Record<string, string>
    )[active] ?? "Tiện ích";
  const pageLabel =
    items.find((item) => item.id === active)?.label ??
    (
      {
        students: "Học sinh",
        settings: "Thiết lập năm học",
        goals: "Chọn công việc",
      } as Record<string, string>
    )[active] ??
    utilityTitle;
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
        active === "timetable"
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
    active === "utilities" ? "week" : active === "goals" ? "classes" : active;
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
          active: ["students", "settings"].includes(active)
            ? "classes"
            : ["files", "timetable", "week", "export"].includes(active)
              ? "utilities"
              : active,
          onSelect: (id) => navigate(id, true),
        }}
        yearSelector={yearSelector}
        actions={
          <>
            {config.data && active !== "assistant" && (
              <QuickChat
                inHeader={["home", "students", "timetable"].includes(active)}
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
          open={!!blockedSetup}
          onOpenChange={(open) => {
            if (!open) setBlockedSetup(undefined);
          }}
        >
          <DialogContent>
            <DialogHeader>
              <DialogTitle>Có thay đổi chưa lưu</DialogTitle>
              <DialogDescription>
                {blockedSetup === "settings"
                  ? "Hãy lưu thay đổi năm học trước khi xếp lịch dạy."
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
                {blockedSetup === "settings"
                  ? "Về thiết lập năm học"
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
                active !== "timetable" && (
                  <>
                    {weekPicker}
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
                )
              }
            />
          )}
          {!studentPage &&
            saved &&
            !config.data?.firstMonday &&
            active !== "help" &&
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
                grades={grades}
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
                    : grades.length === 1 && active !== "files"
                      ? readiness[grades[0]]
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
                showPreview={
                  active === "files" && saved && !setup && !!plans[grade]
                }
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
              {(active === "settings" || classDirty) && (
                <div hidden={active !== "settings"} className="min-w-0">
                  <PageHeader
                    className="mb-5"
                    breadcrumb={["Trang chủ", "Lớp học", "Thiết lập năm học"]}
                    title={`Thiết lập năm học ${year}–${year + 1}`}
                  />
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
                  <PlanForm
                    key={base + "timetable"}
                    weekPicker={active === "timetable" ? weekPicker : undefined}
                    year={year}
                    config={config.data}
                    submit={saveYear.mutateAsync}
                    onDirty={setScheduleDirty}
                    error={saveYear.error?.message}
                    classesOnly={false}
                    onBack={() => navigate("utilities", true)}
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
                  onSetup={() => navigate("settings")}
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
                    onOpenPicker={
                      config.data.homeroomClass === assessmentCode
                        ? () => navigate("picker")
                        : undefined
                    }
                    classCode={assessmentCode}
                    onClassChange={(code) => {
                      chooseClass(code);
                      setPage("students");
                    }}
                    onSetup={() => navigate("settings")}
                  />
                )
              )}
              {active === "practice" && (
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
                  onTimetable={() => navigate("timetable")}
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
                      navigate(hasClasses ? "timetable" : "settings")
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
