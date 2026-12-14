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
  hasStaff: boolean;
}

const SCHOOL: Terms = {
  orgType: "school",
  unit: "فصل",
  unitPlural: "فصول",
  addUnit: "أضف فصل",
  screen: "الفصول",
  unitName: "اسم الفصل",
  hasStaff: true,
};

const CENTRE: Terms = {
  orgType: "centre",
  unit: "مجموعة",
  unitPlural: "مجموعات",
  addUnit: "أضف مجموعة",
  screen: "المجموعات",
  unitName: "اسم المجموعة",
  hasStaff: true,
};

const PRIVATE: Terms = {
  orgType: "private",
  unit: "مجموعة",
  unitPlural: "مجموعات",
  addUnit: "أضف مجموعة",
  screen: "المجموعات",
  unitName: "اسم المجموعة",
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
    body: "فصول ومواعيد ثابتة ومدرسين ومساعدين، ومصروفات شهرية.",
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
