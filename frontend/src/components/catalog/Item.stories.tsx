import type { Meta, StoryObj } from "@storybook/react-vite";
import { FileText } from "lucide-react";
import {
  Item,
  ItemMedia,
  ItemContent,
  ItemTitle,
  ItemDescription,
} from "../ui/item";
const meta = {
  title: "UI/Item",
  component: Item,
  parameters: { layout: "centered" },
  args: { variant: "outline", size: "default" },
  argTypes: {
    variant: { options: ["default", "outline", "muted"], control: "radio" },
    size: { options: ["default", "sm", "xs"], control: "radio" },
  },
  render: (args) => (
    <Item {...args} className="w-80 max-w-[85vw]">
      <ItemMedia variant="icon">
        <FileText />
      </ItemMedia>
      <ItemContent>
        <ItemTitle>Giáo án khối 4</ItemTitle>
        <ItemDescription>Unit 9 · Our sports day</ItemDescription>
      </ItemContent>
    </Item>
  ),
} satisfies Meta<typeof Item>;
export default meta;
export const Default: StoryObj<typeof meta> = { name: "Tài liệu" };
export const Compact: StoryObj<typeof meta> = {
  name: "Thu gọn",
  args: { variant: "muted", size: "xs" },
};
