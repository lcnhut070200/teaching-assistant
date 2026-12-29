import type { Lesson, Slot } from "../Schedule";

// A compact cross-grade sample for Storybook and the browser acceptance check.
export const targets = { "1A": 2, "2B": 2, "3A": 4, "4C1": 4 };
export const schedule: Slot[] = [
  [0, 0, 1, "4C1"],
  [0, 0, 2, "4C1"],
  [0, 0, 3, "3A"],
  [0, 0, 4, "3A"],
  [0, 0, 5, "2B"],
  [0, 1, 1, "1A"],
  [0, 1, 2, "1A"],
  [0, 1, 3, "4C1"],
  [0, 1, 4, "4C1"],
  [0, 1, 5, "3A"],
  [2, 0, 2, "2B"],
  [3, 0, 1, "3A"],
];
export const filesByGrade = {
  1: { ppct: "PPCT.pdf", "unit-7": "Unit 7.pdf" },
  3: { ppct: "PPCT.pdf", "unit-8": "Unit 8.pdf" },
  4: { ppct: "PPCT.pdf" },
};
const special = (n: number, title: string): Lesson => [n, 0, 0, 0, 0, 0, title];
export const plans: Record<string, { lessons: Lesson[]; missing: number[] }> = {
  1: {
    lessons: [special(0, "Tiết dự phòng"), [27, 7, 3, 6, 8, 3]],
    missing: [],
  },
  2: { lessons: [], missing: [] },
  3: {
    lessons: [
      [53, 8, 2, 4, 6, 4],
      [54, 8, 3, 1, 3, 5],
      [55, 9, 1, 1, 3, 1],
      special(56, "FUN TIME · Activity 1 - 3"),
    ],
    missing: [9],
  },
  4: {
    lessons: [
      special(69, "REVIEW 2 · Activity 3 – 5"),
      special(70, "EXTENSION ACTIVITIES · Activity 1 - 3"),
      special(71, "Kiểm tra Học kì 1"),
      special(72, "Chữa bài"),
    ],
    missing: [],
  },
};
export const holidays = [schedule[3]];
