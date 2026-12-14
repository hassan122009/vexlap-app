const PATHS: Record<string, string | string[]> = {
  home: "M3 10.75 12 3.5l9 7.25V20a1 1 0 0 1-1 1h-5.5v-6.5h-5V21H4a1 1 0 0 1-1-1z",
  groups: [
    "M9 11a3 3 0 1 0 0-6 3 3 0 0 0 0 6z",
    "M3.5 20c0-3 2.5-5 5.5-5s5.5 2 5.5 5",
    "M16 5.5a2.5 2.5 0 1 1 0 5",
    "M17 15c2.2.4 3.5 2 3.5 5",
  ],
  students: ["M12 11a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7z", "M5 20c0-3.3 3.1-6 7-6s7 2.7 7 6"],
  calendar: ["M4 6.5A1.5 1.5 0 0 1 5.5 5h13A1.5 1.5 0 0 1 20 6.5v12A1.5 1.5 0 0 1 18.5 20h-13A1.5 1.5 0 0 1 4 18.5z", "M4 10h16", "M8 3v4", "M16 3v4"],
  wallet: ["M4 8.5A2.5 2.5 0 0 1 6.5 6h11A2.5 2.5 0 0 1 20 8.5v9A2.5 2.5 0 0 1 17.5 20h-11A2.5 2.5 0 0 1 4 17.5z", "M4 10h16", "M15.5 14.5h2"],
  plus: ["M12 5v14", "M5 12h14"],
  search: ["M11 18a7 7 0 1 0 0-14 7 7 0 0 0 0 14z", "M20 20l-4-4"],
  filter: ["M4 6h16", "M7 12h10", "M10 18h4"],
  camera: ["M4 9.5A1.5 1.5 0 0 1 5.5 8h2l1.2-2h6.6L16.5 8h2A1.5 1.5 0 0 1 20 9.5v8A1.5 1.5 0 0 1 18.5 19h-13A1.5 1.5 0 0 1 4 17.5z", "M12 16a3 3 0 1 0 0-6 3 3 0 0 0 0 6z"],
  bell: ["M6 9a6 6 0 1 1 12 0c0 4 1.5 5.5 1.5 5.5H4.5S6 13 6 9z", "M10 19a2 2 0 0 0 4 0"],
  help: ["M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18z", "M9.5 9.5a2.5 2.5 0 1 1 3.6 2.3c-.7.4-1.1 1-1.1 1.8", "M12 17h.01"],
  cloud: ["M7 18h9.5a3.5 3.5 0 0 0 .3-7 5 5 0 0 0-9.6-1.3A3.5 3.5 0 0 0 7 18z"],
  chevronLeft: "M14.5 5.5 8 12l6.5 6.5",
  chevronRight: "M9.5 5.5 16 12l-6.5 6.5",
  chart: ["M4 19V5", "M4 19h16", "M8 16v-4", "M12.5 16V8", "M17 16v-6"],
  userPlus: ["M10 11a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7z", "M3.5 20c0-3.3 2.9-6 6.5-6s6.5 2.7 6.5 6", "M18 8v6", "M15 11h6"],
  calendarPlus: ["M4 6.5A1.5 1.5 0 0 1 5.5 5h13A1.5 1.5 0 0 1 20 6.5v12A1.5 1.5 0 0 1 18.5 20h-13A1.5 1.5 0 0 1 4 18.5z", "M4 10h16", "M8 3v4", "M16 3v4", "M12 13v4", "M10 15h4"],
  report: ["M6 3h8l4 4v14H6z", "M14 3v4h4", "M9 13h6", "M9 17h4"],
  guardians: ["M8 11a3 3 0 1 0 0-6 3 3 0 0 0 0 6z", "M2.5 20c0-3 2.5-5.5 5.5-5.5s5.5 2.5 5.5 5.5", "M16.5 11a2.5 2.5 0 1 0 0-5", "M17 14.5c2.3.5 4 2.4 4 5.5"],
  check: "M4.5 12.5 9 17l10.5-10.5",
  x: ["M6 6l12 12", "M18 6 6 18"],
  logout: ["M15 4h3a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2h-3", "M10 8l-4 4 4 4", "M6 12h9"],
  dot: "M12 12h.01",
};

export function Icon({
  name,
  className = "h-5 w-5",
  strokeWidth = 1.7,
}: {
  name: keyof typeof PATHS | string;
  className?: string;
  strokeWidth?: number;
}) {
  const value = PATHS[name] ?? PATHS.dot;
  const paths = Array.isArray(value) ? value : [value];
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={strokeWidth}
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className}
      aria-hidden="true"
    >
      {paths.map((d) => (
        <path key={d} d={d} />
      ))}
    </svg>
  );
}
