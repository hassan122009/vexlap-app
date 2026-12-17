"use client";

import { useEffect, useState } from "react";
import { getSupabase } from "@/lib/supabase/client";
import { playSound } from "@/lib/sound";
import { pushSupport, registerWorker, subscribeForPush, type PushSupport } from "@/lib/push";

/**
 * The guardian's side of push: one card that turns notifications on, and tells
 * an iPhone owner exactly what to tap, because iOS refuses web push until the
 * site is on the Home Screen. A prompt that fails silently is worse than none.
 */
export default function PushSetup({ token, studentName }: { token: string; studentName: string }) {
  const [support, setSupport] = useState<PushSupport>("ok");
  const [state, setState] = useState<"idle" | "on" | "busy" | "error">("idle");
  const [note, setNote] = useState<string | null>(null);

  useEffect(() => {
    setSupport(pushSupport());
    registerWorker();
  }, []);

  async function enable() {
    const supabase = getSupabase();
    if (!supabase) return;
    setState("busy");
    setNote(null);
    try {
      const subscription = await subscribeForPush();
      if (!subscription) {
        setState("error");
        setNote("المتصفح ماوافقش على الإشعارات. من إعدادات الموقع في سفاري أو كروم، اسمح بالإشعارات وجرب تاني.");
        return;
      }
      const { data } = await supabase.rpc("guardian_save_push", {
        p_token: token,
        p_endpoint: subscription.endpoint,
        p_p256dh: subscription.p256dh,
        p_auth: subscription.auth,
        p_user_agent: navigator.userAgent.slice(0, 200),
      });
      if (data !== true) {
        setState("error");
        setNote("مقدرتش أحفظ الإشعارات على السيرفر. جرّب تاني.");
        return;
      }
      setState("on");
      setNote(`تمام. هنبعتلك إشعار أول ما ${studentName} يوصل.`);
      playSound("save");
    } catch {
      setState("error");
      setNote("حصلت مشكلة وإحنا بنشغل الإشعارات. جرّب تاني.");
    }
  }

  if (state === "on") {
    return (
      <div className="mb-3 rounded-[18px] border border-success/40 bg-success/10 px-4 py-3">
        <div className="text-[12px] font-extrabold text-success">إشعارات الحضور شغالة</div>
        <p className="mt-1 text-[11px] leading-5 text-muted">{note}</p>
      </div>
    );
  }

  if (support === "ios-needs-install") {
    return (
      <div className="mb-3 rounded-[18px] border border-line bg-surface px-4 py-3">
        <div className="text-[12px] font-extrabold text-fg">عشان يوصلك إشعار على الآيفون</div>
        <ol className="mt-1 space-y-1 text-[11px] leading-5 text-muted">
          <li>1. اضغط زر المشاركة في سفاري (المربع اللي فيه سهم لفوق).</li>
          <li>2. اختار «إضافة إلى الشاشة الرئيسية».</li>
          <li>3. افتح فيكس لاب من الأيقونة اللي على الشاشة، وشغّل الإشعارات من هنا.</li>
        </ol>
        <p className="mt-1 text-[10px] leading-5 text-muted">
          آيفون مايسمحش بالإشعارات من المتصفح نفسه، لازم التطبيق يكون على الشاشة الرئيسية.
        </p>
      </div>
    );
  }

  if (support === "denied") {
    return (
      <div className="mb-3 rounded-[18px] border border-warn/40 bg-warn/10 px-4 py-3 text-[11px] leading-5 text-fg">
        الإشعارات مقفولة للموقع ده من إعدادات المتصفح. افتح إعدادات الموقع، اسمح بالإشعارات، وبعدين اضغط تشغيل.
      </div>
    );
  }

  if (support === "unsupported" || support === "no-key") {
    return (
      <div className="mb-3 rounded-[18px] border border-line bg-surface px-4 py-3 text-[11px] leading-5 text-muted">
        المتصفح ده مش بيدعم إشعارات الموبايل. افتح فيكس لاب من كروم أو سفاري على الموبايل.
      </div>
    );
  }

  return (
    <div className="mb-3 rounded-[18px] border border-line bg-surface px-4 py-3">
      <div className="text-[12px] font-extrabold text-fg">إشعار أول ما ابنك يوصل</div>
      <p className="mt-1 text-[11px] leading-5 text-muted">
        شغّل الإشعارات، وهيوصلك صوت على الموبايل أول ما الكارت يتسجل، حتى لو التطبيق مقفول.
      </p>
      <button
        type="button"
        onClick={enable}
        disabled={state === "busy"}
        className="mt-2 flex h-10 items-center rounded-xl bg-accent px-4 text-[12px] font-bold text-white disabled:opacity-60"
      >
        {state === "busy" ? "بيتشغل..." : "شغّل إشعارات الحضور"}
      </button>
      {note ? <p className="mt-2 text-[11px] leading-5 text-danger">{note}</p> : null}
    </div>
  );
}
