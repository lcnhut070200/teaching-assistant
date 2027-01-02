export type Lesson = {
  sequence: number;
  replace?: string[];
  week: number;
  grade: number;
  title: string;
  theme: string;
  kind: string;
  dates: string;
};
export type Book = { name: string; revision?: number; lessons: Lesson[] };
export type Time = { day: number; session: number; period: number };
export type Period = Time & {
  id: number;
  code: string;
  source: number;
  sequence: number;
  week: number;
};
export type Subject = Book & {
  id: number;
  revision: number;
  periods: Period[];
  archivedSchedule?: boolean;
};
export type Library = {
  subjects: Subject[];
  classes: string[];
  starts: Record<number, string>;
  configured: boolean;
  year: number;
  blocked: Record<string, string>;
  closed: {
    week?: number;
    start: string;
    end: string;
    code: string;
    reason: string;
  }[];
};

export function ready(row: Lesson) {
  return !!row.theme && !!row.title;
}

export function schoolDate(monday: string, day: number) {
  const date = new Date(monday + "T00:00:00Z");
  date.setUTCDate(date.getUTCDate() + day);
  return date.toISOString().slice(0, 10);
}

export const displayDate = (iso: string) => iso.split("-").reverse().join("/");

function checkedDate(d: number, m: number, y: number) {
  const date = new Date(Date.UTC(y, m - 1, d));
  if (
    date.getUTCDate() === d &&
    date.getUTCMonth() === m - 1 &&
    date.getUTCFullYear() === y
  )
    return date.toISOString().slice(0, 10);
}

// Dates without a year belong to the selected August–July school year.
export function plannedDates(raw: string, start: number) {
  const match = raw
    .trim()
    .match(
      /^(?:từ\s+)?(\d{1,2})[/.](\d{1,2})(?:[/.](\d{4}))?(?:\s*(?:[–—-]|đến)\s*(\d{1,2})[/.](\d{1,2})(?:[/.](\d{4}))?)?$/i,
    );
  if (!match) return;
  const [, d, m, y, d2, m2, y2] = match;
  const crosses = Number(Number(m2) < Number(m));
  const year = y ? +y : y2 ? +y2 - crosses : start + Number(+m < 8);
  const first = checkedDate(+d, +m, year);
  const last = d2 ? checkedDate(+d2, +m2, y2 ? +y2 : year + crosses) : first;
  if (first && last && last >= first) return { first, last };
}

export function ranges(weeks: number[]) {
  const values = [...new Set(weeks)].sort((a, b) => a - b);
  const parts = [];
  for (let i = 0; i < values.length; i++) {
    const first = values[i];
    while (values[i + 1] === values[i] + 1) i++;
    parts.push(first === values[i] ? String(first) : first + "–" + values[i]);
  }
  return parts.join(", ");
}

export type Target = { lesson: Lesson; week: number; saved?: Period };

export function planner(data: Library, code: string, targets: Target[]) {
  const editing = new Set(targets.map((t) => t.saved?.id));
  const occupied = new Map(Object.entries(data.blocked ?? {}));
  for (const subject of data.subjects) {
    for (const p of subject.periods) {
      if (!editing.has(p.id))
        occupied.set(
          [p.week, p.day, p.session, p.period].join("/"),
          subject.name + " · Lớp " + p.code,
        );
    }
  }
  const closed = (data.closed ?? []).filter(
    (c) => !c.code || c.code === code || c.code === code[0],
  );
  const weeks = new Set<number>();
  const rows = targets.map((t) => {
    const repeated = weeks.has(t.week);
    weeks.add(t.week);
    return { ...t, repeated, range: plannedDates(t.lesson.dates, data.year) };
  });
  return ({ day, session, period }: Time) =>
    rows.map((t) => {
      const iso = schoolDate(data.starts[t.week], day);
      const holiday = closed.find(
        (c) => (!c.week || c.week === t.week) && c.start <= iso && iso <= c.end,
      );
      const taken = occupied.get([t.week, day, session, period].join("/"));
      const conflict = t.repeated
        ? "Hai bài được xếp cùng một tiết. Hãy chỉnh từng bài riêng."
        : holiday?.reason || (taken ? "Trùng lịch với " + taken : "");
      const p = t.saved;
      return {
        ...t,
        iso,
        conflict,
        calendarWeek: holiday?.week,
        mismatch: !!t.range && (iso < t.range.first || iso > t.range.last),
        changed:
          !p ||
          p.week !== t.week ||
          p.day !== day ||
          p.session !== session ||
          p.period !== period,
      };
    });
}

export function suggestions(check: ReturnType<typeof planner>, current: Time) {
  const candidates = [];
  for (let day = 0; day < 6; day++) {
    for (let session = 0; session < 2; session++) {
      for (let period = 1; period <= 5; period++) {
        const time = { day, session, period };
        const rows = check(time);
        if (rows.some((r) => r.conflict)) continue;
        const misses = rows.filter((r) => r.mismatch).length;
        const cost =
          misses * 100 +
          Number(current.day !== day) * 20 +
          Number(current.session !== session) * 5 +
          Math.abs(current.period - period);
        candidates.push({ time, cost, misses });
      }
    }
  }
  return candidates.sort((a, b) => a.cost - b.cost);
}
