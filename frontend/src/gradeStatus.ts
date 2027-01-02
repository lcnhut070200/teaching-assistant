import type { Draft, Year } from "./PlanForm";

export function hasSchedule(config: Year | undefined, week: number) {
  return (
    !!config?.year &&
    ((config.schedule === undefined
      ? Object.values(config.targets ?? {}).some(Boolean)
      : config.schedule.length > 0) ||
      !!config.draftGrades?.[week]?.length ||
      !!config.supplementWeeks?.[week]?.length)
  );
}

export function libraryPlan(plan?: Draft) {
  if (plan?.extras?.length && !plan.schedule.length) return plan;
  return plan?.annual
    ? { ...plan, ...plan.annual, annual: undefined, saved: false }
    : plan;
}

export function sameTargets(a: Draft["targets"], b: Draft["targets"]) {
  return (
    Object.keys(a).length === Object.keys(b).length &&
    Object.keys(a).every((c) => a[c] === b[c])
  );
}
export function reserveLabel(n: number) {
  return "Tuần " + Math.ceil(n / 2) + " · tiết " + (n % 2 || 2);
}
export function rosterChange(plan: Draft) {
  const describe = (targets: Draft["targets"]) =>
    Object.entries(targets)
      .map(([name, n]) => name + " (" + n + " tiết)")
      .join(", ");
  const annual = plan.annual;
  if (!annual) return "";
  const roster = sameTargets(plan.targets, annual.targets)
    ? ""
    : "Lịch tuần " +
      plan.week +
      " đã lưu " +
      describe(plan.targets) +
      ". Lịch năm học hiện có " +
      describe(annual.targets) +
      ".";
  const reserve =
    annual.reserves && annual.reserves.join() !== plan.reserves?.join()
      ? " Lịch năm học đặt tiết dự phòng vào " +
        annual.reserves.map(reserveLabel).join(", ") +
        "."
      : "";
  return (roster + reserve).trim();
}

export function quotaIssue(grade: number, plan?: Draft) {
  if (plan?.extras?.length && !plan.schedule.length) return "";
  const quota = Object.values(plan?.targets ?? {})[0];
  const expected = grade <= 2 ? 2 : 4;
  return quota !== undefined && quota !== expected
    ? `PPCT khối ${grade} cần ${expected} tiết mỗi lớp mỗi tuần. Lịch tuần ${plan?.week} đang có ${quota} tiết mỗi lớp.`
    : "";
}
export function packName(key: string, grade: number) {
  if (key === "starter") return "Starter";
  const [type, n] = key.split("-");
  if (type === "fun") return "Fun time " + n;
  return grade === 3 ? `Review ${n} & Fun time ${n}` : "Review " + n;
}
export function documentStatus(
  grade: number,
  ppct: string | undefined,
  plan?: Draft,
) {
  if (!plan) return "Đang kiểm tra lịch…";
  if (plan.extras?.length && !plan.schedule.length) return "";
  const missing = [
    ...plan.missing.map((n) => "Unit " + n),
    ...(plan.missingPacks ?? []).map((key) => packName(key, grade)),
  ];
  return !ppct
    ? `Cần PPCT (PDF hoặc Word) cho khối ${grade}.`
    : quotaIssue(grade, plan) ||
        (!plan.lessons.length
          ? `Chưa xác định đủ bài học của khối ${grade} trong PPCT tuần này. Đối chiếu tuần đã chọn với tệp PPCT.`
          : missing.length
            ? "Thiếu giáo án " + missing.join(", ")
            : "");
}
