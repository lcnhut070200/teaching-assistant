import { Button } from "../ui/button";
import {
  Popover,
  PopoverTrigger,
  PopoverContent,
  PopoverHeader,
  PopoverTitle,
  PopoverDescription,
} from "../ui/popover";
import { useId } from "react";
export default { title: "UI/Popover", parameters: { layout: "centered" } };
export function Details() {
  const id = useId();
  return (
    <Popover>
      <PopoverTrigger
        render={<Button variant="outline">Tiết PPCT 57</Button>}
      />
      <PopoverContent aria-labelledby={id} className="max-w-[calc(100vw-2rem)]">
        <PopoverHeader>
          <PopoverTitle id={id}>Unit 9 · Our sports day</PopoverTitle>
          <PopoverDescription>Lesson 1 · Activity 4–6</PopoverDescription>
        </PopoverHeader>
        <ul className="mt-3 grid gap-2 border-t pt-3 text-sm">
          <li>4C1 · Thứ hai · Sáng · Tiết 3</li>
          <li>4C2 · Thứ ba · Chiều · Tiết 1</li>
        </ul>
      </PopoverContent>
    </Popover>
  );
}
Details.storyName = "Lịch dạy chung";
