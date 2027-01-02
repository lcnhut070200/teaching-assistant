// Run with Node 24+ from frontend. All data is synthetic.
import assert from "node:assert/strict";
import {
  plannedDates,
  schoolDate,
  ranges,
  planner,
  suggestions,
} from "./src/supplementSchedule.ts";

assert.equal(schoolDate("2026-12-28", 5), "2027-01-02");
assert.equal(ranges([20, 19, 20, 21, 24, 26, 25, 29]), "19–21, 24–26, 29");
for (const raw of [
  "13/01–14/01/2027",
  "13/1 - 14/1",
  "Từ 13.1.2027 đến 14.1.2027",
]) {
  assert.deepEqual(plannedDates(raw, 2026), {
    first: "2027-01-13",
    last: "2027-01-14",
  });
}
assert.deepEqual(plannedDates("31/12—2/1/2027", 2026), {
  first: "2026-12-31",
  last: "2027-01-02",
});
assert.deepEqual(plannedDates("5/9", 2026), {
  first: "2026-09-05",
  last: "2026-09-05",
});
for (const raw of [
  "31/2",
  "29/02/2027",
  "29/00",
  "tùy trường",
  "",
  "14/1/2027-13/1/2027",
])
  assert.equal(plannedDates(raw, 2026), undefined);
assert.ok(plannedDates("29/2", 2027));
const target = (week, dates) => ({ week, lesson: { week, dates } });
const rows = [target(19, "13/1–14/1"), target(20, "20/1–21/1")];
const time = { day: 0, session: 0, period: 1 };
const data = {
  year: 2026,
  starts: { 19: "2027-01-11", 20: "2027-01-18" },
  subjects: [],
  blocked: {},
  closed: [],
};
let check = planner(data, "1B", rows);
assert.equal(check(time).filter((r) => r.mismatch).length, 2);
assert.deepEqual(suggestions(check, time)[0].time, { ...time, day: 2 });
data.closed = [
  { code: "1A", start: "2027-01-13", end: "2027-01-14", reason: "Nghỉ học" },
];
assert.equal(
  planner(data, "1A", rows)({ ...time, day: 2 })[0].conflict,
  "Nghỉ học",
);
assert.equal(planner(data, "1B", rows)({ ...time, day: 2 })[0].conflict, "");
data.closed[0].code = "1";
assert.equal(
  planner(data, "1B", rows)({ ...time, day: 2 })[0].conflict,
  "Nghỉ học",
);
data.closed = [];
const saved = { id: 1, week: 19, source: 19, code: "1A", ...time };
data.subjects = [{ name: "Kĩ năng", periods: [saved] }];
data.blocked = { "19/2/0/1": "Tiết dạy lớp 2A", "20/2/0/2": "Sinh hoạt" };
check = planner(data, "1B", rows);
assert.match(check(time)[0].conflict, /1A/);
assert.match(check({ ...time, day: 2 })[0].conflict, /2A/);
assert.match(check({ ...time, day: 2, period: 2 })[1].conflict, /Sinh hoạt/);
const choices = suggestions(check, time);
assert.ok(
  choices.length > 0 &&
    choices.every((c) => check(c.time).every((r) => !r.conflict)),
);
assert.equal(choices[0].misses, 0);
const editing = planner(data, "1A", [{ ...rows[0], saved }]);
assert.equal(editing(time)[0].changed, false);
assert.equal(editing(time)[0].conflict, "");
const sameWeek = planner(data, "1A", [
  { ...rows[0], saved, week: 20 },
  rows[1],
]);
assert.equal(suggestions(sameWeek, time).length, 0);
data.closed = [
  { code: "", start: "2027-01-11", end: "2027-01-16", reason: "Nghỉ" },
];
assert.equal(suggestions(planner(data, "1B", rows), time).length, 0);
console.log("Supplementary schedule checks passed");
