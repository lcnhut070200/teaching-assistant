import { useState } from "react";
import { Schedule } from "../Schedule";
import {
  targets,
  schedule,
  plans,
  holidays,
  filesByGrade,
} from "./scheduleExample";

export default { title: "Core/Thời khóa biểu" };

export function Week() {
  const [rows, setRows] = useState(schedule);
  return (
    <Schedule
      rows={rows}
      savedRows={schedule}
      targets={targets}
      change={setRows}
      plans={plans}
      holidays={holidays}
      filesByGrade={filesByGrade}
    />
  );
}
Week.storyName = "Phân loại tiết trong tuần";
