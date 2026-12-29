import type { Meta, StoryObj } from "@storybook/react-vite";
import { Skeleton } from "../ui/skeleton";
const meta = {
  title: "UI/Skeleton",
  component: Skeleton,
  parameters: { layout: "centered" },
  args: { className: "h-5 w-56" },
} satisfies Meta<typeof Skeleton>;
export default meta;
export const Default: StoryObj<typeof meta> = { name: "Một dòng" };
export const Document: StoryObj<typeof meta> = {
  name: "Tài liệu đang tải",
  render: (args) => (
    <div role="status" className="flex items-center gap-3">
      <span className="sr-only">Đang tải tài liệu</span>
      <Skeleton className="size-12" />
      <div className="space-y-2">
        <Skeleton {...args} />
        <Skeleton className="h-3 w-32" />
      </div>
    </div>
  ),
};
