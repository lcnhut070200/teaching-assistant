import { useState } from "react";
import type { Meta, StoryObj } from "@storybook/react-vite";
import { DatePicker } from "../shared/DatePicker";
function TeachingDate({ disabled = false }) {
  const [date, setDate] = useState("2026-12-14");
  return (
    <div className="w-64 max-w-[85vw]">
      <DatePicker
        aria-label="Ngày đầu tuần"
        disabled={disabled}
        value={date}
        onDateChange={setDate}
      />
    </div>
  );
}
const meta = {
  title: "UI/DatePicker",
  component: TeachingDate,
  parameters: { layout: "centered" },
  args: { disabled: false },
} satisfies Meta<typeof TeachingDate>;
export default meta;
type Story = StoryObj<typeof meta>;
export const Default: Story = { name: "Chọn ngày đầu tuần" };
export const Disabled: Story = { name: "Đã khóa", args: { disabled: true } };
