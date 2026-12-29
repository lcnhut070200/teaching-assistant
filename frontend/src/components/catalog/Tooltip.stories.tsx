import { useId } from "react";
import { CircleHelp } from "lucide-react";
import { Button } from "../ui/button";
import {
  TooltipProvider,
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "../ui/tooltip";
export default { title: "UI/Tooltip", parameters: { layout: "centered" } };

export function Help() {
  const descriptionId = useId();
  return (
    <TooltipProvider>
      <div className="flex items-center gap-2 text-sm font-medium">
        Tiết PPCT
        <Tooltip>
          <TooltipTrigger
            aria-describedby={descriptionId}
            render={
              <Button
                size="icon"
                variant="ghost"
                aria-label="Giải thích tiết PPCT"
              >
                <CircleHelp aria-hidden />
              </Button>
            }
          />
          <TooltipContent
            role="tooltip"
            id={descriptionId}
            className="max-w-60"
            sideOffset={6}
          >
            Số thứ tự tiết học trong phân phối chương trình cả năm.
          </TooltipContent>
        </Tooltip>
      </div>
    </TooltipProvider>
  );
}
Help.storyName = "Giải thích thuật ngữ";
