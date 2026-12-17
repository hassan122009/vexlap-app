import { normalizePhone } from "@/lib/format";

export interface ParsedStudentRow {
  full_name: string;
  student_code: string;
  class_name: string | null;
  guardian_name: string | null;
  guardian_phone: string | null;
  phone_bad: boolean;
  joined_on: string | null;
}

export interface CsvParseResult {
  rows: ParsedStudentRow[];
  errors: string[];
}

/** Minimal RFC-4180-ish CSV splitter: handles quoted fields and CRLF. */
export function parseCsv(text: string): string[][] {
  const rows: string[][] = [];
  let field = "";
  let row: string[] = [];
  let inQuotes = false;

  for (let i = 0; i < text.length; i += 1) {
    const char = text[i];
    if (inQuotes) {
      if (char === '"') {
        if (text[i + 1] === '"') {
          field += '"';
          i += 1;
        } else {
          inQuotes = false;
        }
      } else {
        field += char;
      }
      continue;
    }
    if (char === '"') {
      inQuotes = true;
    } else if (char === "," || char === ";") {
      row.push(field);
      field = "";
    } else if (char === "\n") {
      row.push(field);
      field = "";
      if (row.some((cell) => cell.trim() !== "")) rows.push(row);
      row = [];
    } else if (char !== "\r") {
      field += char;
    }
  }
  row.push(field);
  if (row.some((cell) => cell.trim() !== "")) rows.push(row);
  return rows;
}

const HEADER_ALIASES: Record<Exclude<keyof ParsedStudentRow, "phone_bad">, string[]> = {
  full_name: ["name", "full_name", "student", "student_name", "الاسم", "اسم", "اسم الطالب", "الطالب"],
  student_code: ["code", "student_code", "id", "الكود", "كود", "كود الطالب", "رقم الطالب"],
  class_name: ["class", "class_name", "grade", "الفصل", "فصل", "الصف"],
  guardian_name: ["guardian", "guardian_name", "parent", "ولي الأمر", "اسم ولي الأمر", "الأب"],
  guardian_phone: ["phone", "guardian_phone", "mobile", "رقم ولي الأمر", "تليفون", "الموبايل", "الهاتف"],
  joined_on: ["joined_on", "join_date", "joined", "start_date", "تاريخ الانضمام", "تاريخ الاشتراك", "بداية الاشتراك"],
};

/** Accepts 2026-12-10 or 10/12/2026; anything else means "no join date given". */
function parseJoinDate(value: string | null): string | null {
  if (!value) return null;
  const pad = (part: string) => part.padStart(2, "0");
  const iso = value.match(/^(\d{4})-(\d{1,2})-(\d{1,2})$/);
  if (iso) return `${iso[1]}-${pad(iso[2])}-${pad(iso[3])}`;
  const dmy = value.match(/^(\d{1,2})[\/.-](\d{1,2})[\/.-](\d{4})$/);
  if (dmy) return `${dmy[3]}-${pad(dmy[2])}-${pad(dmy[1])}`;
  return null;
}

function normalize(header: string): string {
  return header.trim().toLowerCase().replace(/\s+/g, " ");
}

function detectColumns(headerRow: string[]): Partial<Record<Exclude<keyof ParsedStudentRow, "phone_bad">, number>> | null {
  const map: Partial<Record<Exclude<keyof ParsedStudentRow, "phone_bad">, number>> = {};
  headerRow.forEach((cell, index) => {
    const key = normalize(cell);
    (Object.keys(HEADER_ALIASES) as Exclude<keyof ParsedStudentRow, "phone_bad">[]).forEach((field) => {
      if (map[field] === undefined && HEADER_ALIASES[field].includes(key)) {
        map[field] = index;
      }
    });
  });
  return map.full_name !== undefined ? map : null;
}

/**
 * Turns CSV text into student rows. Accepts an optional header row (Arabic or
 * English column names) or plain positional columns: name, code, class,
 * guardian, guardian phone.
 */
export function parseStudentsCsv(text: string): CsvParseResult {
  const table = parseCsv(text);
  const errors: string[] = [];
  const rows: ParsedStudentRow[] = [];
  if (table.length === 0) return { rows, errors: ["الملف فاضي."] };

  const headerMap = detectColumns(table[0]);
  const body = headerMap ? table.slice(1) : table;

  body.forEach((cells, index) => {
    const pick = (field: Exclude<keyof ParsedStudentRow, "phone_bad">, fallbackIndex: number): string | null => {
      const index2 = headerMap ? headerMap[field] : fallbackIndex;
      if (index2 === undefined) return null;
      const value = (cells[index2] ?? "").trim();
      return value === "" ? null : value;
    };

    const fullName = pick("full_name", 0);
    if (!fullName) {
      errors.push(`سطر ${index + (headerMap ? 2 : 1)}: مفيش اسم طالب.`);
      return;
    }
    const code = pick("student_code", 1) ?? fullName.replace(/\s+/g, "-").slice(0, 24);
    const rawPhone = pick("guardian_phone", 4);
    const phone = normalizePhone(rawPhone);
    rows.push({
      full_name: fullName,
      student_code: code,
      class_name: pick("class_name", 2),
      guardian_name: pick("guardian_name", 3),
      guardian_phone: phone,
      phone_bad: Boolean(rawPhone) && !phone,
      joined_on: parseJoinDate(pick("joined_on", 5)),
    });
  });

  return { rows, errors };
}
