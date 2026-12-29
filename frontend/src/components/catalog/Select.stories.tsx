import type { Meta, StoryObj } from "@storybook/react-vite";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "../ui/select";
const meta = {
  title: "UI/Select",
  component: Select,
  parameters: { layout: "centered" },
  args: { disabled: false },
  render: (args) => (
    <Select
      items={[1, 2, 3, 4, 5].map((g) => ({
        value: String(g),
        label: "Khối " + g,
      }))}
      {...args}
    >
      <SelectTrigger className="w-56" aria-label="Khối lớp">
        <SelectValue placeholder="Chọn khối lớp" />
      </SelectTrigger>
      <SelectContent alignItemWithTrigger={false}>
        {[1, 2, 3, 4, 5].map((g) => (
          <SelectItem value={String(g)} key={g}>
            Khối {g}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  ),
} satisfies Meta<typeof Select>;
export default meta;
type Story = StoryObj<typeof meta>;
export const Default: Story = { name: "Chọn khối lớp" };
export const Disabled: Story = {
  name: "Đã khóa",
  args: { disabled: true, defaultValue: "4" },
};
