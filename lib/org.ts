/** Arabic-Indic digits for dates and code-style labels only; counts use Latin digits so ٥ never reads as 0. */
export function ar(n: number): string {
  return String(n).replace(/[0-9]/g, (d) => "٠١٢٣٤٥٦٧٨٩"[Number(d)]);
}

/** Account type and the words that follow from it. */

export type OrgType = "school" | "centre" | "private";

export interface Terms {
  orgType: OrgType;
  /** bare noun for the org: مدرسة / سنتر / حساب */
  org: string;
  /** how the org type is named in a list: مدرسة / سنتر / مدرس خصوصي */
  orgKind: string;
  /** with the definite article: المدرسة / السنتر / الحساب */
  orgDef: string;
  /** "مالك المدرسة" / "مالك السنتر" / "صاحب الحساب" */
  owner: string;
  /** field label for the org name */
  orgName: string;
  orgNamePlaceholder: string;
  /** "دخول لوحة المدرسة" */
  loginTitle: string;
  /** "اعمل حساب المدرسة" */
  signupTitle: string;
  /** "افتح لوحة المدرسة" */
  openBoard: string;
  /** one group: فصل / مجموعة */
  unit: string;
  /** with the article: الفصل / المجموعة */
  unitDef: string;
  /** table column and picker label: الفصل / المجموعة */
  unitColumn: string;
  /** "للفصل" / "للمجموعة" */
  unitTo: string;
  /** form label when the name is built from grade + section */
  unitField: string;
  /** many groups: فصول / مجموعات */
  unitPlural: string;
  /** the same plural with the article: الفصول / المجموعات */
  unitPluralDef: string;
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
  /** same, with Latin digits so a headline number can never be misread */
  countLatin: (n: number) => string;
  hasStaff: boolean;
}

const SCHOOL: Terms = {
  orgType: "school",
  org: "مدرسة",
  orgKind: "مدرسة",
  orgDef: "المدرسة",
  owner: "مالك المدرسة",
  orgName: "اسم المدرسة",
  orgNamePlaceholder: "مثال: مدرسة النور الثانوية",
  loginTitle: "دخول لوحة المدرسة",
  signupTitle: "اعمل حساب المدرسة",
  openBoard: "افتح لوحة المدرسة",
  unit: "فصل",
  unitDef: "الفصل",
  unitColumn: "الفصل",
  unitTo: "للفصل",
  unitField: "الفصل / الشعبة",
  unitPlural: "فصول",
  unitPluralDef: "الفصول",
  addUnit: "أضف فصل",
  screen: "الفصول",
  unitName: "اسم الفصل",
  unitDual: "فصلين",
  count: (n) => (n === 0 ? "مفيش فصول" : n === 1 ? "فصل واحد" : n === 2 ? "فصلين" : `${n} فصول`),
  countLatin: (n) => (n === 0 ? "مفيش فصول" : n === 1 ? "فصل واحد" : n === 2 ? "فصلين" : `${n} فصول`),
  hasStaff: true,
};

const CENTRE: Terms = {
  orgType: "centre",
  org: "سنتر",
  orgKind: "سنتر",
  orgDef: "السنتر",
  owner: "مالك السنتر",
  orgName: "اسم السنتر",
  orgNamePlaceholder: "مثال: سنتر النخبة",
  loginTitle: "دخول لوحة السنتر",
  signupTitle: "اعمل حساب السنتر",
  openBoard: "افتح لوحة السنتر",
  unit: "مجموعة",
  unitDef: "المجموعة",
  unitColumn: "المجموعة",
  unitTo: "للمجموعة",
  unitField: "اسم المجموعة",
  unitPlural: "مجموعات",
  unitPluralDef: "المجموعات",
  addUnit: "أضف مجموعة",
  screen: "المجموعات",
  unitName: "اسم المجموعة",
  unitDual: "مجموعتين",
  count: (n) => (n === 0 ? "مفيش مجموعات" : n === 1 ? "مجموعة واحدة" : n === 2 ? "مجموعتين" : `${n} مجموعات`),
  countLatin: (n) => (n === 0 ? "مفيش مجموعات" : n === 1 ? "مجموعة واحدة" : n === 2 ? "مجموعتين" : `${n} مجموعات`),
  hasStaff: true,
};

const PRIVATE: Terms = {
  orgType: "private",
  org: "حساب",
  orgKind: "مدرس خصوصي",
  orgDef: "الحساب",
  owner: "صاحب الحساب",
  orgName: "اسمك",
  orgNamePlaceholder: "مثال: أ. حسن حجازي",
  loginTitle: "دخول لوحتك",
  signupTitle: "اعمل حسابك",
  openBoard: "افتح لوحتك",
  unit: "مجموعة",
  unitDef: "المجموعة",
  unitColumn: "المجموعة",
  unitTo: "للمجموعة",
  unitField: "اسم المجموعة",
  unitPlural: "مجموعات",
  unitPluralDef: "المجموعات",
  addUnit: "أضف مجموعة",
  screen: "المجموعات",
  unitName: "اسم المجموعة",
  unitDual: "مجموعتين",
  count: (n) => (n === 0 ? "مفيش مجموعات" : n === 1 ? "مجموعة واحدة" : n === 2 ? "مجموعتين" : `${n} مجموعات`),
  countLatin: (n) => (n === 0 ? "مفيش مجموعات" : n === 1 ? "مجموعة واحدة" : n === 2 ? "مجموعتين" : `${n} مجموعات`),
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
