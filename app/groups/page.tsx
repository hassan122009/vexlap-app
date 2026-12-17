"use client";

import { playSound } from "@/lib/sound";
import Link from "next/link";
import { useCallback, useEffect, useMemo, useState } from "react";
import AppShell from "@/components/AppShell";
import SetupNotice from "@/components/SetupNotice";
import { EmptyState, Field, FilterChip, Notice, SearchField, Spinner, inputClass, primaryButton, PageSkeleton } from "@/components/ui";
import { Icon } from "@/components/icons";
import { getSupabase } from "@/lib/supabase/client";
import { useSchool } from "@/lib/use-school";
import { termsFor } from "@/lib/org";
import { arabicError } from "@/lib/errors";
import { studentsCount } from "@/lib/format";
import { PLAN_LABELS, SCHOOL_GRADES, createGroup, egp, listGroups, type GroupSummary, type PaymentPlan } from "@/lib/groups";
import { academicYearNow, toLatinDigits } from "@/lib/format";

/** Class names all start with "الصف", so the card badge takes the last part: "الثالث الثانوي - ج" reads ج. */
function groupMark(name: string): string {
  const parts = (name ?? "")
    .split(/[-–—]/)
    .map((part) => part.trim())
    .filter(Boolean);
  const last = parts[parts.length - 1] ?? name ?? "";
  return (last || "?").charAt(0);
}

export default function GroupsPage() {
  const school = useSchool();
  const t = termsFor(school.orgType);
  const isSchool = t.orgType === "school";
  const [groups, setGroups] = useState<GroupSummary[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [flash, setFlash] = useState<string | null>(null);
  const [feePreview, setFeePreview] = useState<
    { groupId: string; name: string; price: number; plan: PaymentPlan; students: number; planChanges: number; priceChanges: number; samePlan: number } | null
  >(null);
  const [search, setSearch] = useState("");
  const [onlineOnly, setOnlineOnly] = useState(false);
  const [formOpen, setFormOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [name, setName] = useState("");
  const [grade, setGrade] = useState("الصف الأول الثانوي");
  const [section, setSection] = useState("أ");
  const [subject, setSubject] = useState("");
  const [price, setPrice] = useState("80");
  const [plan, setPlan] = useState<PaymentPlan>("monthly");

  useEffect(() => {
    if (!school.orgType) return;
    setPlan(school.orgType === "school" ? "per_session" : "monthly");
  }, [school.orgType]);

  const reload = useCallback(async () => {
    const supabase = getSupabase();
    if (!supabase || !school.schoolId) return;
    setLoading(true);
    try {
      setGroups(await listGroups(supabase, school.schoolId));
      setError(null);
    } catch (err) {
      setError(arabicError((err as Error).message));
    } finally {
      setLoading(false);
    }
  }, [school.schoolId]);

  useEffect(() => {
    if (school.schoolId) reload();
  }, [school.schoolId, reload]);

  const visible = useMemo(() => {
    const term = search.trim();
    return groups.filter((group) => {
      if (onlineOnly && !group.online) return false;
      if (!term) return true;
      return group.group_name.includes(term) || (group.grade ?? "").includes(term);
    });
  }, [groups, search, onlineOnly]);

  const students = groups.reduce((sum, group) => sum + group.student_count, 0);
  const onlineCount = groups.filter((group) => group.online).length;

  async function toggleActive(group: GroupSummary) {
    const supabase = getSupabase();
    if (!supabase) return;
    if (group.active) {
      const ok = window.confirm(
        `هتوقف ${group.group_name}؟ مش هتظهر في الحضور ولا في اختيار ${t.unit}، وحسابات طلبتها تفضل في المالية.`,
      );
      if (!ok) return;
    }
    setBusy(true);
    const { error: updateError } = await supabase
      .from("classes")
      .update({ active: !group.active })
      .eq("id", group.group_id);
    setBusy(false);
    if (updateError) {
      setError(updateError.message);
      return;
    }
    await reload();
  }

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    const supabase = getSupabase();
    if (!supabase || !school.schoolId) return;
    setBusy(true);
    try {
      const groupName = isSchool ? `${grade} - ${section}` : name.trim();
      await createGroup(supabase, {
        schoolId: school.schoolId,
        name: groupName,
        subject: subject.trim() || null,
        grade: isSchool ? grade : null,
        term: null,
        price: Number(price) || 0,
        paymentPlan: plan,
        online: false,
        academicYear: academicYearNow(),
      });
      setName("");
      setSubject("");
      setFormOpen(false);
      await reload();
    playSound("tick");
      setFlash(`اتحفظت ${groupName} — تقدر تضيف طلبة عليها من صفحة الطلاب.`);
      setTimeout(() => setFlash(null), 6000);
    } catch (err) {
      setError(arabicError((err as Error).message));
    } finally {
      setBusy(false);
    }
  }

  if (school.loading) {
    return (
      <AppShell schoolName={school.schoolName} role={school.role}>
        <PageSkeleton />
      </AppShell>
    );
  }
  if (school.problem) {
    return (
      <AppShell schoolName={school.schoolName} role={school.role}>
        <SetupNotice problem={school.problem} onRetry={school.retry} />
      </AppShell>
    );
  }

  return (
    <AppShell
      schoolName={school.schoolName}
      role={school.role}
      actions={
        <button
          type="button"
          onClick={() => setFormOpen((open) => !open)}
          aria-label={t.addUnit}
          className="flex h-9 w-9 items-center justify-center rounded-xl bg-accent/15 text-link"
        >
          <Icon name="plus" className="h-5 w-5" />
        </button>
      }
    >
      <div className="rounded-[22px] border border-line/70 bg-gradient-to-br from-surface-2 to-surface p-4">
        <div className="text-[11px] text-muted">مساحة {t.unitPlural}ك</div>
        <div className="mt-1 text-2xl font-extrabold text-fg">
          {t.countLatin(groups.length)}
        </div>
        <div className="mt-4 grid grid-cols-3 divide-x divide-line/60 text-center">
          <div>
            <div className="text-lg font-extrabold text-fg">{students}</div>
            <div className="text-[11px] text-muted">طالب</div>
          </div>
          <div>
            <div className="text-lg font-extrabold text-fg">{groups.length}</div>
            <div className="text-[11px] text-muted">{t.unit}</div>
          </div>
          <div>
            <div className="text-lg font-extrabold text-fg">{onlineCount}</div>
            <div className="text-[11px] text-muted">أونلاين</div>
          </div>
        </div>
      </div>

      <div className="mt-4 flex items-center gap-2">
        <SearchField value={search} onChange={setSearch} placeholder={`ابحث عن ${t.unit}...`} />
        <FilterChip active={onlineOnly} onClick={() => setOnlineOnly((value) => !value)}>
          الفلاتر
        </FilterChip>
      </div>

      {error ? (
        <div className="mt-3">
          <Notice tone="error">{error}</Notice>
        </div>
      ) : null}
      {flash ? (
        <div className="mt-3">
          <Notice tone="success">{flash}</Notice>
        </div>
      ) : null}

      {formOpen ? (
        <form onSubmit={submit} className="mt-4 space-y-3 rounded-[22px] border border-line/70 bg-surface p-4">
          <div className="text-sm font-bold text-fg">{t.unit} جديدة</div>
          <div className="grid grid-cols-2 gap-3">
            {isSchool ? (
              <>
                <Field label="الصف">
                  <select className={inputClass} value={grade} onChange={(event) => setGrade(event.target.value)}>
                    {SCHOOL_GRADES.map((option) => (
                      <option key={option} value={option}>
                        {option}
                      </option>
                    ))}
                  </select>
                </Field>
                <Field label={t.unitField}>
                  <select className={inputClass} value={section} onChange={(event) => setSection(event.target.value)}>
                    {["أ", "ب", "ج", "د"].map((option) => (
                      <option key={option} value={option}>
                        {option}
                      </option>
                    ))}
                  </select>
                </Field>
                <Field label="المادة (اختياري)" hint={`اسم المادة لو ${t.unitDef} لمادة واحدة، مش جزء من اسم ${t.unitDef}.`}>
                  <input className={inputClass} value={subject} onChange={(event) => setSubject(event.target.value)} placeholder="كيمياء" />
                </Field>
              </>
            ) : (
              <>
                <Field label={t.unitName}>
                  <input className={inputClass} required value={name} onChange={(event) => setName(event.target.value)} placeholder="مجموعة الأحياء - ٣ ث" />
                </Field>
                <Field label="المادة">
                  <input className={inputClass} value={subject} onChange={(event) => setSubject(event.target.value)} placeholder="أحياء" />
                </Field>
              </>
            )}
            <Field label={isSchool ? "سعر الحصة" : "سعر الاشتراك"}>
              <input className={inputClass} type="number" min="0" value={price} onChange={(event) => setPrice(toLatinDigits(event.target.value))} dir="ltr" />
            </Field>
            <Field label="نظام الدفع">
              <select className={inputClass} value={plan} onChange={(event) => setPlan(event.target.value as PaymentPlan)}>
                {(Object.keys(PLAN_LABELS) as PaymentPlan[]).map((key) => (
                  <option key={key} value={key}>
                    {PLAN_LABELS[key]}
                  </option>
                ))}
              </select>
            </Field>
          </div>
          <button type="submit" className={`${primaryButton} w-full`} disabled={busy}>
            {busy ? "بيتحفظ..." : `حفظ ${t.unit}`}
          </button>
        </form>
      ) : null}

      <div className="mt-4">
        {loading ? (
          <Spinner />
        ) : visible.length === 0 ? (
          <EmptyState
            title={
              groups.length === 0
                ? school.role === "teacher"
                  ? "مفيش فصول مسندة لك"
                  : `مفيش ${t.unitPlural} لسه`
                : "مفيش نتائج"
            }
            hint={
              groups.length === 0
                ? school.role === "teacher"
                  ? "إدارة المدرسة لسه ما حددتش فصولك. كلّم مكتب المدرسة وهو يسندلك فصولك."
                  : `أضف أول ${t.unit} وابدأ تسجيل الطلبة والحضور.`
                : "جرّب كلمة بحث تانية أو شيل الفلتر."
            }
            illustration="people"
            action={
              groups.length === 0 ? (
                <button type="button" className={primaryButton} onClick={() => setFormOpen(true)}>
                  <Icon name="plus" className="h-4 w-4" />
                  {t.addUnit}
                </button>
              ) : null
            }
          />
        ) : (
          <ul className="space-y-3">
            {visible.map((group) => (
              <li
                key={group.group_id}
                className={`overflow-hidden rounded-[22px] border border-line/60 bg-surface ${group.active ? "" : "opacity-70"}`}
              >
                <Link
                  href={`/attendance?class=${group.group_id}`}
                  className="block transition hover:brightness-110"
                >
                  <div className="flex items-center gap-3 px-4 pt-4">
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-1.5">
                        <span className="truncate text-base font-extrabold text-fg">{group.group_name}</span>
                        {group.active ? null : (
                          <span className="shrink-0 rounded-full border border-warn/50 bg-warn/10 px-1.5 py-0.5 text-[9px] font-bold text-warn">
                            موقوف
                          </span>
                        )}
                      </div>
                      <div className="mt-0.5 text-[11px] text-muted">
                        {isSchool ? group.grade ?? "بدون صف" : group.subject ?? ""}
                      </div>
                    </div>
                    <span className="flex h-10 w-10 items-center justify-center rounded-2xl bg-accent-2/20 text-sm font-extrabold text-fg">
                      {groupMark(group.group_name)}
                    </span>
                  </div>
                  <div className="mt-3 flex items-center gap-2 px-4">
                    {group.online ? (
                      <span className="rounded-full bg-accent/15 px-2 py-0.5 text-[10px] font-bold text-link">أونلاين</span>
                    ) : null}
                    <span className="rounded-full bg-surface-2 px-2 py-0.5 text-[10px] font-bold text-muted">{PLAN_LABELS[group.payment_plan]}</span>
                  </div>
                  <div className="mt-3 flex items-center justify-between border-t border-line/60 px-4 py-3">
                    <div className="flex items-center gap-1.5 text-sm font-bold text-fg">
                      <Icon name="students" className="h-4 w-4 text-muted" />
                      {group.student_count} <span className="text-[11px] font-normal text-muted">الطلاب</span>
                    </div>
                    <div className="flex items-center gap-1.5 text-sm font-bold text-fg">
                      <Icon name="camera" className="h-4 w-4 text-muted" />
                      {egp(group.price)}{" "}
                      <span className="text-[11px] font-normal text-muted">
                        {group.payment_plan === "per_session" || group.payment_plan === "postpaid"
                          ? "للحصة"
                          : group.payment_plan === "prepaid"
                            ? "للباكدج"
                            : "للشهر"}
                      </span>
                    </div>
                  </div>
                </Link>
                <div className="flex items-center justify-between gap-2 border-t border-line/60 px-4 py-2">
                  <span className="text-[10px] text-muted">
                    {group.active ? "بتستقبل طلبة وحضور" : "موقوفة — مش هتظهر في الحضور"}
                  </span>
                  <button
                    type="button"
                    className="text-[10px] font-bold text-link"
                    disabled={busy}
                    onClick={async () => {
                      const supabase = getSupabase();
                      if (!supabase || !school.schoolId) return;
                      setBusy(true);
                      setFlash(null);
                      const { data, error: readError } = await supabase
                        .from("enrolments")
                        .select("payment_plan, price")
                        .eq("group_id", group.group_id)
                        .eq("school_id", school.schoolId)
                        .eq("active", true);
                      setBusy(false);
                      if (readError) {
                        setError(arabicError(readError.message));
                        return;
                      }
                      const rows = (data ?? []) as { payment_plan: string; price: number | null }[];
                      const plans = rows.map((row) => row.payment_plan);
                      setFeePreview({
                        groupId: group.group_id,
                        name: group.group_name,
                        price: group.price,
                        plan: group.payment_plan,
                        students: plans.length,
                        planChanges: plans.filter((plan) => plan !== group.payment_plan).length,
                        priceChanges: rows.filter((row) => Number(row.price ?? 0) !== Number(group.price)).length,
                        samePlan: plans.filter((plan) => plan === group.payment_plan).length,
                      });
                    }}
                  >
                    طبّق السعر على الطلبة
                  </button>
                  {feePreview && feePreview.groupId === group.group_id ? (
                    <div className="mt-2 rounded-xl border border-warn/40 bg-warn/10 p-2 text-[11px] text-fg">
                      <div className="font-bold">
                        {studentsCount(feePreview.students)} · {egp(feePreview.price)} {feePreview.plan === "per_session" || feePreview.plan === "postpaid" ? "للحصة" : feePreview.plan === "prepaid" ? "للباكدج" : "للشهر"}
                      </div>
                      {feePreview.priceChanges > 0 ? (
                        <div className="mt-1 text-warn">
                          {studentsCount(feePreview.priceChanges)} {feePreview.priceChanges === 1 ? "سعره" : "سعرهم"} هيتغير إلى {egp(feePreview.price)}
                        </div>
                      ) : null}
                      {feePreview.planChanges > 0 ? (
                        <div className="mt-1 text-warn">
                          {studentsCount(feePreview.planChanges)} {feePreview.planChanges === 1 ? "خطته" : "خطتهم"} هتتغير إلى {PLAN_LABELS[feePreview.plan]}
                        </div>
                      ) : null}
                      {feePreview.students === 0 ? <div className="mt-1 text-muted">مفيش طلبة في الفصل.</div> : null}
                      <div className="mt-2 flex gap-2">
                        <button
                          type="button"
                          className="rounded-lg bg-accent px-2 py-1 font-bold text-white"
                          disabled={busy || feePreview.students === 0}
                          onClick={async () => {
                            const supabase = getSupabase();
                            if (!supabase) return;
                            setBusy(true);
                            const { data, error: rpcError } = await supabase.rpc("apply_class_fee", { p_class_id: feePreview.groupId });
                            setBusy(false);
                            setFeePreview(null);
                            if (rpcError) {
                              setError(arabicError(rpcError.message));
                              return;
                            }
                            const n = Number(data ?? 0);
                            setFlash(
                              n === 0
                                ? `مفيش طلبة في ${feePreview.name} عشان السعر يتطبق عليهم.`
                                : `اتظبط سعر ${studentsCount(n)} على ${egp(feePreview.price)} في ${feePreview.name}.`,
                            );
                            await reload();
                          }}
                        >
                          أيوه، طبّق
                        </button>
                        <button type="button" className="rounded-lg border border-line px-2 py-1 font-bold text-muted" onClick={() => setFeePreview(null)}>
                          إلغاء
                        </button>
                      </div>
                    </div>
                  ) : null}
                  <button
                    type="button"
                    className={`rounded-lg border px-2 py-1 text-[10px] font-bold ${group.active ? "border-line text-muted" : "border-success/50 text-success"}`}
                    disabled={busy}
                    onClick={() => toggleActive(group)}
                  >
                    {group.active ? "إيقاف" : "تفعيل"}
                  </button>
                </div>
              </li>
            ))}
          </ul>
        )}
      </div>

    </AppShell>
  );
}
