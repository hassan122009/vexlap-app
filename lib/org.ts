/** Arabic-Indic digits, so a count never sits next to a Latin number on the same screen. */
export function ar(n: number): string {
  return String(n).replace(/[0-9]/g, (d) => "٠١٢٣٤٥٦٧٨٩"[Number(d)]);
}

/** Account type and the words that follow from it. */

export type OrgType = "school" | "centre" | "private";

export interface Terms {
  orgType: OrgType;
  /** one group: فصل / مجموعة */
  unit: string;
  /** many groups: فصول / مجموعات */
  unitPlural: string;
  /** "add a group" */
  addUnit: string;
  /** the groups screen title */
  screen: string;
  /** label used in forms: اسم الفصل / اسم المجموعة */
  unitName: string;
  /** two of them: فصلين / مجموعتين */
  unitDual: string;
  /** "3 فصول", "فصل واحد", "فصلين" */
  count: (n: number) => string;
  hasStaff: boolean;
}

const SCHOOL: Terms = {
  orgType: "school",
  unit: "فصل",
  unitPlural: "فصول",
  addUnit: "أضف فصل",
  screen: "الفصول",
  unitName: "اسم الفصل",
  unitDual: "فصلين",
  count: (n) => (n === 0 ? "مفيش فصول" : n === 1 ? "فصل واحد" : n === 2 ? "فصلين" : `${ar(n)} فصول`),
  hasStaff: true,
};

const CENTRE: Terms = {
  orgType: "centre",
  unit: "مجموعة",
  unitPlural: "مجموعات",
  addUnit: "أضف مجموعة",
  screen: "المجموعات",
  unitName: "اسم المجموعة",
  unitDual: "مجموعتين",
  count: (n) => (n === 0 ? "مفيش مجموعات" : n === 1 ? "مجموعة واحدة" : n === 2 ? "مجموعتين" : `${ar(n)} مجموعات`),
  hasStaff: true,
};

const PRIVATE: Terms = {
  orgType: "private",
  unit: "مجموعة",
  unitPlural: "مجموعات",
  addUnit: "أضف مجموعة",
  screen: "المجموعات",
  unitName: "اسم المجموعة",
  unitDual: "مجموعتين",
  count: (n) => (n === 0 ? "مفيش مجموعات" : n === 1 ? "مجموعة واحدة" : n === 2 ? "مجموعتين" : `${ar(n)} مجموعات`),
  hasStaff: false,
};

export function termsFor(orgType: string | null | undefined): Terms {
  if (orgType === "centre") return CENTRE;
  if (orgType === "private") return PRIVATE;
  return SCHOOL;
}

export const ORG_LABELS: Record<OrgType, { title: string; body: string }> = {
  school: {
    title: "مدرسة",
    body: "فصول بمواعيد، مدرسين ومساعدين، وحساب كل حصة للطالب أو اشتراك شهري، وانت اللي تختار.",
  },
  centre: {
    title: "سنتر أو مركز تعليمي",
    body: "مجموعات متوازية في نفس الوقت، واشتراك بالحصة أو بالشهر.",
  },
  private: {
    title: "مدرس خصوصي",
    body: "مجموعاتك وحصصك لوحدك، من غير مدرسين ولا مساعدين.",
  },
};
