import type { Meta, StoryObj } from "@storybook/react-vite";
import { Tabs, TabsList, TabsTrigger, TabsContent } from "../ui/tabs";
const meta = {
  title: "UI/Tabs",
  parameters: { layout: "centered" },
  args: { variant: "default", orientation: "horizontal" },
  argTypes: {
    variant: { options: ["default", "line"], control: "radio" },
    orientation: { options: ["horizontal", "vertical"], control: "radio" },
  },
  render: ({ orientation, variant }) => (
    <Tabs
      defaultValue="schedule"
      orientation={orientation}
      className="w-80 max-w-[85vw] text-sm"
    >
      <TabsList activateOnFocus variant={variant} aria-label="Nội dung tuần">
        <TabsTrigger value="schedule">Lịch dạy</TabsTrigger>
        <TabsTrigger value="lessons">Giáo án</TabsTrigger>
      </TabsList>
      <TabsContent value="schedule" className="p-2">
        8 tiết dạy cho 2 lớp.
      </TabsContent>
      <TabsContent value="lessons" className="p-2">
        4 giáo án dùng chung.
      </TabsContent>
    </Tabs>
  ),
} satisfies Meta<{
  variant: "default" | "line";
  orientation: "vertical" | "horizontal";
}>;
export default meta;
export const Default: StoryObj<typeof meta> = { name: "Nội dung tuần" };
export const Vertical: StoryObj<typeof meta> = {
  name: "Danh mục dọc",
  args: { orientation: "vertical", variant: "line" },
};
