"use client";

import { inputClass } from "@/components/ui";

export type Meridiem = "ص" | "م";
export type TimeParts = { hour: number; minute: number; meridiem: Meridiem };

/** Arabic 12-hour picker: no native clock, so no English "PM" in the form. */
export default function TimePicker({
  value,
  onChange,
}: {
  value: TimeParts;
  onChange: (next: TimeParts) => void;
}) {
  return (
    <div className="flex items-center gap-1.5">
      <select
        className={inputClass}
        value={value.hour}
        onChange={(event) => onChange({ ...value, hour: Number(event.target.value) })}
      >
        {Array.from({ length: 12 }, (_, index) => index + 1).map((hour) => (
          <option key={hour} value={hour}>
            {hour}
          </option>
        ))}
      </select>
      <span className="text-muted">:</span>
      <select
        className={inputClass}
        value={value.minute}
        onChange={(event) => onChange({ ...value, minute: Number(event.target.value) })}
      >
        {[0, 15, 30, 45].map((minute) => (
          <option key={minute} value={minute}>
            {minute.toString().padStart(2, "0")}
          </option>
        ))}
      </select>
      <select
        className={inputClass}
        value={value.meridiem}
        onChange={(event) => onChange({ ...value, meridiem: event.target.value as Meridiem })}
      >
        <option value="ص">ص</option>
        <option value="م">م</option>
      </select>
    </div>
  );
}
