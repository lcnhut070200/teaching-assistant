import { useId, useState } from "react";
import type { Meta, StoryObj } from "@storybook/react-vite";
import { Input } from "../ui/input";
import { Field, FieldLabel, FieldDescription, FieldError } from "../ui/field";
function LessonField({ missing = false, disabled = false }) {
  const id = useId();
  const [name, setName] = useState(missing ? "" : "4C1");
  const invalid = !name.trim();
  return (
    <Field
      className="w-80 max-w-[85vw]"
      data-invalid={invalid}
      data-disabled={disabled}
    >
      <FieldLabel htmlFor={id}>Tên lớp</FieldLabel>
      <Input
        id={id}
        aria-describedby={id + "-help"}
        aria-invalid={invalid}
        required
        disabled={disabled}
        value={name}
        onChange={(e) => setName(e.target.value)}
        placeholder="Ví dụ 4C1"
      />
      {invalid ? (
        <FieldError id={id + "-help"}>Nhập tên lớp để tiếp tục.</FieldError>
      ) : (
        <FieldDescription id={id + "-help"}>
          Dùng tên lớp trong thời khóa biểu.
        </FieldDescription>
      )}
    </Field>
  );
}
const meta = {
  title: "UI/Field",
  component: LessonField,
  parameters: { layout: "centered" },
  args: { disabled: false },
  argTypes: { missing: { control: false } },
} satisfies Meta<typeof LessonField>;
export default meta;
type Story = StoryObj<typeof meta>;
export const Default: Story = { name: "Tên lớp" };
export const Invalid: Story = {
  name: "Thiếu tên lớp",
  args: { missing: true },
};
export const Disabled: Story = { name: "Đã khóa", args: { disabled: true } };
