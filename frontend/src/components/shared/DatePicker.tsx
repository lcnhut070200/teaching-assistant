import { useState, type ComponentProps } from "react";
import { CalendarDays } from "lucide-react";
import { format, parseISO } from "date-fns";
import { vi } from "date-fns/locale";
import { Calendar } from "../ui/calendar";
import { Popover, PopoverContent, PopoverTrigger } from "../ui/popover";
import {
  InputGroup,
  InputGroupAddon,
  InputGroupButton,
  InputGroupInput,
} from "../ui/input-group";

type Props = Omit<
  ComponentProps<typeof InputGroupInput>,
  "type" | "value" | "defaultValue"
> & { value: string; onDateChange: (iso: string) => void };
export function DatePicker({ value, onDateChange, disabled, ...props }: Props) {
  const [open, setOpen] = useState(false);
  const selected = value ? parseISO(value) : undefined;
  const min = typeof props.min === "string" ? parseISO(props.min) : undefined;
  const max = typeof props.max === "string" ? parseISO(props.max) : undefined;
  const valid =
    selected && !(min && selected < min) && !(max && selected > max)
      ? selected
      : undefined;
  const startMonth =
    min && max ? new Date(min.getFullYear(), min.getMonth(), 1) : undefined;
  return (
    <InputGroup>
      <InputGroupInput
        {...props}
        disabled={disabled}
        value={value}
        type="date"

        className="appearance-none [&::-webkit-calendar-picker-indicator]:hidden"
        onChange={(event) => onDateChange(event.target.value)}
      />
      <InputGroupAddon align="inline-end">
        <Popover open={open} onOpenChange={setOpen}>
          <PopoverTrigger
            render={
              <InputGroupButton
                type="button"
                disabled={disabled}
                variant="ghost"
                size="icon-xs"
                aria-label="Chọn ngày trên lịch"
              >
                <CalendarDays />
              </InputGroupButton>
            }
          />
          <PopoverContent
            aria-label="Chọn ngày"
            align="end"
            alignOffset={-8}
            sideOffset={10}
            className="w-auto overflow-hidden p-0"
          >
            <Calendar
              mode="single"
              autoFocus
              locale={vi}
              weekStartsOn={1}
              selected={valid}
              startMonth={min}
              endMonth={max}
              disabled={[
                ...(min ? [{ before: min }] : []),
                ...(max ? [{ after: max }] : []),
              ]}
              defaultMonth={
                valid ??
                (startMonth && max && startMonth <= max ? startMonth : min)
              }
              onSelect={(date) => {
                onDateChange(date ? format(date, "yyyy-MM-dd") : "");
                setOpen(false);
              }}
            />
          </PopoverContent>
        </Popover>
      </InputGroupAddon>
    </InputGroup>
  );
}
