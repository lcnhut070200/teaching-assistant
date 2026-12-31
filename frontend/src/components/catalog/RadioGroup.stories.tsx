import { Label } from "../ui/label";
import type { Meta, StoryObj } from "@storybook/react-vite";
import { RadioGroup, RadioGroupItem } from "../ui/radio-group";

const meta = {
  title: "UI/RadioGroup",
  component: RadioGroup,
  parameters: { layout: "centered" },
} satisfies Meta<typeof RadioGroup>;
export default meta;
export const Default: StoryObj<typeof meta> = {
  render: () => (
    <RadioGroup defaultValue="one" aria-label="Ví dụ">
      <Label className="flex items-center gap-2">
        <RadioGroupItem value="one" /> Một đáp án
      </Label>
      <Label className="flex items-center gap-2">
        <RadioGroupItem value="two" /> Đáp án khác
      </Label>
    </RadioGroup>
  ),
};
