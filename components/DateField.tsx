"use client";

import { inputClass } from "@/components/ui";

const MONTHS = [
  "يناير", "فبراير", "مارس", "أبريل", "مايو", "يونيو",
  "يوليو", "أغسطس", "سبتمبر", "أكتوبر", "نوفمبر", "ديسمبر",
];

function daysInMonth(year: number, month: number): number {
  return new Date(year, month + 1, 0).getDate();
}

/** Arabic day / month / year picker. Value is an ISO date string. */
export default function DateField({
  value,
  onChange,
}: {
  value: string;
  onChange: (iso: string) => void;
}) {
  const [yearText, monthText, dayText] = value.split("-");
  const year = Number(yearText) || new Date().getFullYear();
  const month = Math.max(0, Number(monthText) - 1 || 0);
  const day = Number(dayText) || 1;
  const years = [year - 1, year, year + 1];
  const total = daysInMonth(year, month);

  const emit = (nextYear: number, nextMonth: number, nextDay: number) => {
    const capped = Math.min(nextDay, daysInMonth(nextYear, nextMonth));
    const iso = `${nextYear}-${String(nextMonth + 1).padStart(2, "0")}-${String(capped).padStart(2, "0")}`;
    onChange(iso);
  };

  return (
    <div className="flex items-center gap-1.5">
      <select className={inputClass} value={day} onChange={(event) => emit(year, month, Number(event.target.value))}>
        {Array.from({ length: total }, (_, index) => index + 1).map((option) => (
          <option key={option} value={option}>
            {option}
          </option>
        ))}
      </select>
      <select className={inputClass} value={month} onChange={(event) => emit(year, Number(event.target.value), day)}>
        {MONTHS.map((name, index) => (
          <option key={name} value={index}>
            {name}
          </option>
        ))}
      </select>
      <select className={inputClass} value={year} onChange={(event) => emit(Number(event.target.value), month, day)}>
        {years.map((option) => (
          <option key={option} value={option}>
            {option}
          </option>
        ))}
      </select>
    </div>
  );
}
