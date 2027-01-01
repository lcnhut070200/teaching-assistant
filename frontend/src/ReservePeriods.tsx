import { Section } from "./components/shared/Section";
import { CalendarClock } from "lucide-react";
import { useId, useState } from "react";
import { ChevronDown } from "lucide-react";
import { Button } from "./components/ui/button";
import { Choice } from "./Schedule";
import { reserveLabel } from "./gradeStatus";

export function ReservePeriods({
  targets,
  values,
  change,
}: {
  targets: Record<string, number>;
  values: Record<string, number[]>;
  change: (next: Record<string, number[]>) => void;
}) {
  const id = useId();
  const [open, setOpen] = useState(false);
  const grades = ["1", "2"].filter((g) =>
    Object.keys(targets).some((c) => c.startsWith(g)),
  );
  if (!grades.length) return null;
  return (
    <Section
      title="Tiết dự phòng"
      icon={CalendarClock}
      summary="Thiết lập nâng cao"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <Button
          type="button"
          variant="outline"
          aria-expanded={open}
          aria-controls={id}
          onClick={() => setOpen(!open)}
        >
          Thay đổi tuần dự phòng
          <ChevronDown aria-hidden className={open ? "rotate-180" : ""} />
        </Button>
      </div>
      <p>
        PPCT có 68 tiết học và 2 tiết dự phòng trong 35 tuần.{" "}
        <strong>Không cần thêm tiết vào thời khóa biểu.</strong>
      </p>
      <div id={id} className="grid gap-2">
        <p hidden={!open}>
          Chọn theo thứ tự tiết dạy của mỗi lớp trong tuần. Lịch mới áp dụng cho
          tuần chưa lưu. Với tuần đã lưu, bạn có thể cập nhật ở phần Xem trước
          báo giảng.
        </p>
        {grades.map((g) => {
          const selected = values[g] ?? [69, 70];
          return (
            <div key={g} className="flex flex-wrap items-center gap-2">
              <strong>Khối {g}</strong>
              {!open && (
                <span>
                  {selected[0] === 69
                    ? "Đã bố trí cả hai tiết vào tuần 35"
                    : selected.map(reserveLabel).join(", ")}
                </span>
              )}
              {open &&
                selected.map((n, i) => {
                  const positions = Array.from(
                    { length: 70 },
                    (_, j) => j + 1,
                  ).filter((pos) =>
                    i === 0 ? pos < selected[1] : pos > selected[0],
                  );
                  return (
                    <Choice
                      key={i}
                      label={"Tiết dự phòng " + (i + 1) + " khối " + g}
                      options={positions.map(reserveLabel)}
                      value={positions.indexOf(n)}
                      change={(j) =>
                        change({
                          ...values,
                          [g]: selected.map((v, k) =>
                            k === i ? positions[j] : v,
                          ),
                        })
                      }
                    />
                  );
                })}
            </div>
          );
        })}
      </div>
    </Section>
  );
}
