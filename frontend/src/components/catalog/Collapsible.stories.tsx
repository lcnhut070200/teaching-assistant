import type { Meta, StoryObj } from "@storybook/react-vite";
import { Disclosure } from "../shared/Disclosure";

const meta = {
  title: "UI/Collapsible",
  component: Disclosure,
  args: { title: "Chưa nộp bài (2)", children: "An (001) · Bình (002)" },
} satisfies Meta<typeof Disclosure>;
export default meta;
export const Closed: StoryObj<typeof meta> = {};
export const Open: StoryObj<typeof meta> = { args: { defaultOpen: true } };
