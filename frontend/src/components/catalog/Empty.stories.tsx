import type { Meta, StoryObj } from "@storybook/react-vite";
import { Files } from "lucide-react";
import {
  Empty,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
  EmptyDescription,
} from "../ui/empty";
const meta = {
  title: "UI/Empty",
  parameters: { layout: "centered" },
  args: {
    title: "Chưa có giáo án",
    description: "Chọn tệp PDF để bổ sung giáo án cho tuần này.",
    icon: true,
  },
  render: ({ title, description, icon }) => (
    <Empty className="max-w-[85vw] w-96 border">
      <EmptyHeader>
        {icon && (
          <EmptyMedia variant="icon">
            <Files />
          </EmptyMedia>
        )}
        <EmptyTitle>{title}</EmptyTitle>
        <EmptyDescription>{description}</EmptyDescription>
      </EmptyHeader>
    </Empty>
  ),
} satisfies Meta<{ title: string; description: string; icon: boolean }>;
export default meta;
export const Default: StoryObj<typeof meta> = { name: "Chưa có tài liệu" };
export const Search: StoryObj<typeof meta> = {
  name: "Tìm kiếm",
  args: {
    title: "Không tìm thấy bài học",
    description: "Thử đổi khối lớp hoặc từ khóa.",
    icon: false,
  },
};
