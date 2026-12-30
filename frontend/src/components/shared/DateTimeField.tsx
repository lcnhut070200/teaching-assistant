import { useId, useState } from "react";
import { DatePicker } from "./DatePicker";
import { Label } from "../ui/label";
import { Input } from "../ui/input";

export function DateTimeField({
  name,
  label,
  disabled,
  onEdit,
}: {
  name: string;
  label: string;
  disabled?: boolean;
  onEdit?: () => void;
}) {
  const id = useId();
  const [day, setDay] = useState("");
  const [time, setTime] = useState("23:59");
  return (
    <div className="grid gap-2">
      <Label htmlFor={id}>{label}</Label>
      <div className="flex flex-wrap items-center gap-2">
        <div className="min-w-40 grow">
          <DatePicker
            id={id}
            value={day}
            disabled={disabled}
            onDateChange={(v) => {
              setDay(v);
              onEdit?.();
            }}
          />
        </div>
        <Input
          type="time"
          className="w-32"
          aria-label={"Giờ · " + label}
          disabled={disabled || !day}
          required={!!day}
          value={time}
          onChange={(e) => {
            setTime(e.target.value);
            onEdit?.();
          }}
        />
      </div>
      <Input
        type="hidden"
        name={name}
        value={day && time ? day + "T" + time : ""}
      />
    </div>
  );
}
