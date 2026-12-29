import { useState } from "react";
import type { Meta, StoryObj } from "@storybook/react-vite";
import { vi } from "date-fns/locale";
import { Calendar } from "../ui/calendar";
function TeachingCalendar({ showOutsideDays = true }) {
  const [date, setDate] = useState<Date | undefined>(new Date(2026, 11, 14));
  return (
    <Calendar
      mode="single"
      className="rounded-xl border"
      locale={vi}
      weekStartsOn={1}
      selected={date}
      onSelect={setDate}
      defaultMonth={date}
      showOutsideDays={showOutsideDays}
    />
  );
}
const meta = {
  title: "UI/Calendar",
  component: TeachingCalendar,
  parameters: { layout: "centered" },
  args: { showOutsideDays: true },
} satisfies Meta<typeof TeachingCalendar>;
export default meta;
export const Default: StoryObj<typeof meta> = { name: "Lịch tháng" };
