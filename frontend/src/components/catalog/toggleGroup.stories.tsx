import type { Meta, StoryObj } from "@storybook/react-vite";
import { ToggleGroup, ToggleGroupItem } from "../ui/toggle-group";

const meta = {
  title: "UI/ToggleGroup",
  component: ToggleGroup,
  parameters: { layout: "centered" },
  args: { variant: "outline", spacing: 0, defaultValue: ["all"] },
  render: (args) => (
    <ToggleGroup {...args} aria-label="Vai trò">
      <ToggleGroupItem value="all">Tất cả</ToggleGroupItem>
      <ToggleGroupItem value="homeroom">Chủ nhiệm</ToggleGroupItem>
      <ToggleGroupItem value="subject">Bộ môn</ToggleGroupItem>
    </ToggleGroup>
  ),
} satisfies Meta<typeof ToggleGroup>;
export default meta;
export const Default: StoryObj<typeof meta> = {};
