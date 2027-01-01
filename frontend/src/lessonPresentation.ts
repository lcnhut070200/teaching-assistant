import type { CSSProperties } from "react";
import type { Lesson } from "./Schedule";

export const lessonLabels = {
  regular: "Bài học",
  review: "Ôn tập",
  activity: "Hoạt động",
  exam: "Kiểm tra",
  correction: "Chữa bài",
  reserve: "Dự phòng",
  holiday: "Nghỉ",
  unknown: "Chưa ghép bài",
  issue: "Cần xử lý",
};
export type LessonKind = keyof typeof lessonLabels;

export function lessonStyle(kind: LessonKind): CSSProperties {
  return {
    backgroundColor: `var(--lesson-${kind}-bg)`,
    color: `var(--lesson-${kind}-fg)`,
    borderInlineStartColor: `var(--lesson-${kind}-border)`,
  };
}

export function lessonPresentation(lesson: Lesson): {
  kind: LessonKind;
  label: string;
  detail: string;
} {
  const [, unit, number, first, last, , title] = lesson;
  if (unit)
    return {
      kind: "regular",
      label: `U${unit} · L${number}`,
      detail: `Unit ${unit} · Lesson ${number} · Activity ${first}–${last}`,
    };

  const pack = lesson[7];
  const detail = pack ? title + " · Period " + pack.period : (title ?? "");
  if (pack) {
    if (pack.key === "starter")
      return {
        kind: "activity",
        label: "Starter " + "ABC"[pack.period - 1],
        detail,
      };
    const number = pack.key.split("-")[1];
    const fun = /^fun time/i.test(detail);
    const extension = /extension activities/i.test(detail);
    return {
      kind: fun || extension ? "activity" : "review",
      label: (fun ? "Fun time " : "Review ") + number + " · T" + pack.period,
      detail,
    };
  }
  if (/^Nghỉ/i.test(detail)) return { kind: "holiday", label: "Nghỉ", detail };
  if (/^Tiết dự phòng/i.test(detail))
    return { kind: "reserve", label: "Dự phòng", detail };
  if (/^Kiểm tra/i.test(detail))
    return { kind: "exam", label: "Kiểm tra", detail };
  if (/^Chữa bài/i.test(detail))
    return { kind: "correction", label: "Chữa bài", detail };
  // Some curricula put extension activities under a Review heading.
  if (/extension activities/i.test(detail))
    return { kind: "activity", label: "Mở rộng", detail };
  if (/^fun time/i.test(detail))
    return { kind: "activity", label: "Fun Time", detail };
  if (/^(starter|làm quen)/i.test(detail))
    return { kind: "activity", label: "Khởi động", detail };
  const review = detail.match(/^review (\d+)/i);
  if (review) return { kind: "review", label: "Ôn tập " + review[1], detail };
  return { kind: "unknown", label: detail || "Chưa ghép bài", detail };
}
