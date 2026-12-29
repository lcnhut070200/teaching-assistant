import { useId, useState } from "react";
import { CalendarDays, ChevronDown } from "lucide-react";
import { Button } from "./components/ui/button";
import { Label } from "./components/ui/label";
import { Checkbox } from "./components/ui/checkbox";
import { Notice } from "./Notice";
import type { Slot } from "./Schedule";

import { holidayName } from "./vietnamHolidays";

type Props = {
  monday: string;
  rows: Slot[];
  holidays: Slot[];
  change: (rows: Slot[]) => void;
};

const label = ([, session, period, cls]: Slot) =>
  (session === 0 ? "Sáng" : "Chiều") + " tiết " + period + " · " + cls;

export function HolidayPanel({ monday, rows, holidays, change }: Props) {
  const id = useId();
  const [open, setOpen] = useState(false);
  const start = new Date(monday + "T00:00:00Z");
  if (start.getUTCDay() !== 1 || !rows.length) return null;
  const days = Array.from(new Set(rows.map((row) => row[0])))
    .sort((a, b) => a - b)
    .map((offset) => {
      const date = new Date(start);
      date.setUTCDate(date.getUTCDate() + offset);
      const iso = date.toISOString().slice(0, 10);
      const name = holidayName(iso);
      const slots = rows
        .filter((r) => r[0] === offset)
        .sort((a, b) => a[1] - b[1] || a[2] - b[2]);
      return { iso, name, slots, day: iso.slice(8) + "/" + iso.slice(5, 7) };
    });
  const suggested = days.filter((day) => day.name);
  const selected = new Set(holidays.map((row) => row.join()));
  return (
    <section aria-label="Ngày nghỉ trong tuần" className="grid min-w-0 gap-2">
      {suggested.length > 0 && (
        <Notice tone="info" title="Tiết trùng ngày lễ">
          {suggested.map(({ day, iso, name, slots }) => (
            <p key={iso}>
              <strong>
                {day} · {name}
              </strong>{" "}
              — {slots.map(label).join(", ")}.
            </p>
          ))}
          <p>
            Gợi ý theo lịch nghỉ của viên chức. Hãy đối chiếu thông báo của
            trường trước khi chọn tiết nghỉ.
          </p>
        </Notice>
      )}
      <div className="flex flex-wrap items-center gap-2">
        <Button
          type="button"
          variant="outline"
          aria-expanded={open}
          aria-controls={id}
          onClick={() => setOpen(!open)}
        >
          <CalendarDays aria-hidden />
          Chọn tiết nghỉ
          <ChevronDown aria-hidden className={open ? "rotate-180" : ""} />
        </Button>
        {!!selected.size && (
          <span role="status" className="text-sm">
            Đã chọn {selected.size} tiết nghỉ. Bản Word sẽ ghi “Nghỉ”.
          </span>
        )}
      </div>
      <div id={id} hidden={!open} className="rounded-lg border p-3 text-sm">
        <p>
          Chọn từng tiết theo lịch nghỉ của trường, kể cả ngày nghỉ bù. Nếu đổi
          giờ, bỏ chọn tiết nghỉ rồi sửa trực tiếp trong bảng lịch. Tiến độ tuần
          sau giữ nguyên. Nếu dạy bù hoặc gộp bài, bạn có thể ghi chú riêng bên
          dưới. Ghi chú không in trong Word.
        </p>
        <div className="mt-3 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {days.map(({ iso, day, name, slots }) => (
            <div key={iso} role="group" aria-label={day}>
              <h3 className="font-semibold">
                {day}
                {name && " · " + name}
              </h3>
              {slots.map((row, i) => {
                const key = row.join(),
                  control = id + "-" + iso + "-" + i;
                return (
                  <Label
                    key={control}
                    htmlFor={control}
                    className="min-h-10 cursor-pointer leading-normal wrap-anywhere"
                  >
                    <Checkbox
                      id={control}
                      aria-label={day + " · " + label(row)}
                      checked={selected.has(key)}
                      onCheckedChange={(checked) =>
                        change(
                          checked
                            ? [...holidays, row]
                            : holidays.filter((h) => h.join() !== key),
                        )
                      }
                    />
                    {label(row)}
                  </Label>
                );
              })}
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}
