import { useId, useState } from "react";
import type { Meta, StoryObj } from "@storybook/react-vite";
import { Card, CardContent, CardHeader, CardTitle } from "./ui/card";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "./ui/select";
import { Textarea } from "./ui/textarea";
import { Checkbox } from "./ui/checkbox";
import { DatePicker } from "./shared/DatePicker";
import { Button } from "./ui/button";

import {
  Field,
  FieldLabel,
  FieldError,
  FieldGroup,
  FieldSet,
  FieldLegend,
} from "./ui/field";

function WeekForm({ disabled = false, missingDate = false }) {
  const id = useId();
  const errorId = id + "-error";
  const [grade, setGrade] = useState("4");
  const [checked, setChecked] = useState(true);
  const [date, setDate] = useState(missingDate ? "" : "2026-12-14");
  return (
    <Card className="max-w-xl">
      <CardHeader>
        <CardTitle>Thiết lập báo giảng</CardTitle>
      </CardHeader>
      <CardContent>
        <form
          onReset={() => {
            setDate(missingDate ? "" : "2026-12-14");
            setGrade("4");
            setChecked(true);
          }}
          onSubmit={(e) => e.preventDefault()}
        >
          <FieldSet disabled={disabled} className="grid min-w-0 gap-4 text-sm">
            <FieldLegend className="sr-only">Thông tin tuần dạy</FieldLegend>
            <FieldGroup className="grid items-start gap-4 sm:grid-cols-2">
              <Field data-disabled={disabled} className="min-w-0 gap-2">
                <FieldLabel htmlFor={id + "-grade"}>Khối lớp</FieldLabel>
                <Select
                  name="grade"
                  disabled={disabled}
                  value={grade}
                  items={[1, 2, 3, 4, 5].map((g) => ({
                    value: String(g),
                    label: "Khối " + g,
                  }))}
                  onValueChange={(v) => {
                    if (v) setGrade(v);
                  }}
                >
                  <SelectTrigger id={id + "-grade"} className="w-full">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent alignItemWithTrigger={false}>
                    {[1, 2, 3, 4, 5].map((g) => (
                      <SelectItem value={String(g)} key={g}>
                        Khối {g}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </Field>
              <Field
                data-invalid={!date}
                data-disabled={disabled}
                className="min-w-0 gap-2"
              >
                <FieldLabel htmlFor={id + "-day"}>Ngày đầu tuần</FieldLabel>
                <DatePicker
                  name="start"
                  id={id + "-day"}
                  disabled={disabled}
                  required
                  value={date}
                  onDateChange={setDate}
                  aria-invalid={!date}
                  aria-describedby={!date ? errorId : undefined}
                />
                <div className="-mt-1 min-h-5">
                  <FieldError id={errorId}>
                    {!date && "Chọn ngày đầu tuần."}
                  </FieldError>
                </div>
              </Field>
            </FieldGroup>
            <Field data-disabled={disabled} className="gap-2">
              <FieldLabel htmlFor={id + "-note"}>Ghi chú</FieldLabel>
              <Textarea
                id={id + "-note"}
                disabled={disabled}
                name="note"
                className="min-h-24 resize-y"
                rows={3}
                placeholder="Ghi lại thay đổi lịch dạy trong tuần…"
              />
            </Field>
            <Field
              data-disabled={disabled}
              orientation="horizontal"
              className="min-h-11"
            >
              <Checkbox
                id={id + "-template"}
                name="template"
                disabled={disabled}
                checked={checked}
                onCheckedChange={(v) => setChecked(v === true)}
              />
              <FieldLabel htmlFor={id + "-template"}>
                Dùng mẫu Word của trường
              </FieldLabel>
            </Field>
            <Button
              variant="outline"
              className="justify-self-start"
              type="reset"
            >
              Đặt lại
            </Button>
          </FieldSet>
        </form>
      </CardContent>
    </Card>
  );
}

const meta = { title: "Core/Biểu mẫu", component: WeekForm } satisfies Meta<
  typeof WeekForm
>;
export default meta;
type Story = StoryObj<typeof meta>;
export const Default: Story = { name: "Thông tin tuần dạy" };
export const Invalid: Story = {
  name: "Ngày còn thiếu",
  args: { missingDate: true },
};
export const Disabled: Story = { name: "Đã khóa", args: { disabled: true } };
