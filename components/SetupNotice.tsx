import Link from "next/link";
import { Card, Notice } from "./ui";

export default function SetupNotice({
  problem,
  onRetry,
}: {
  problem: string;
  onRetry?: () => void;
}) {
  if (problem === "signed-out") {
    return (
      <Card>
        <h2 className="text-lg font-bold text-fg">محتاج تسجل دخول الأول</h2>
        <p className="mt-1 text-sm text-muted">
          سجل دخول بحساب مؤسستك، أو اعمل حساب جديد واربط مؤسستك.
        </p>
        <div className="mt-4 flex gap-2">
          <Link
            href="/login"
            className="rounded-xl bg-accent px-4 py-2 text-sm font-semibold text-white hover:brightness-110"
          >
            تسجيل دخول
          </Link>
          <Link
            href="/onboarding"
            className="rounded-xl border border-line bg-surface px-4 py-2 text-sm font-semibold text-fg hover:bg-surface-2"
          >
            اعمل حساب
          </Link>
        </div>
      </Card>
    );
  }

  if (problem === "suspended") {
    return (
      <Card>
        <h2 className="text-lg font-bold text-fg">حساب المؤسسة موقوف</h2>
        <p className="mt-1 text-sm leading-6 text-muted">
          الحساب ده موقوف دلوقتي، فمفيش بيانات هتظهر لحد ما يترجع. كل حاجة محفوظة زي ما هي، ومفيش حاجة اتشالت.
        </p>
        <p className="mt-2 text-sm leading-6 text-muted">
          لو ده مش متوقع، كلّم فيكس لاب وهنرجع الحساب على طول.
        </p>
        <Link
          href="/login"
          className="mt-4 inline-flex rounded-xl border border-line bg-surface px-4 py-2 text-sm font-semibold text-fg hover:bg-surface-2"
        >
          تسجيل خروج
        </Link>
      </Card>
    );
  }

  if (problem === "no-school") {
    return (
      <Card>
        <h2 className="text-lg font-bold text-fg">الحساب مش مربوط بمؤسسة</h2>
        <p className="mt-1 text-sm text-muted">كمّل التسجيل عشان تشوف مجموعاتك وطلابك.</p>
        <div className="mt-4 flex flex-wrap gap-2">
          <Link
            href="/onboarding"
            className="inline-flex rounded-xl bg-accent px-4 py-2 text-sm font-semibold text-white hover:brightness-110"
          >
            اعمل حساب
          </Link>
          <Link
            href="/join-request"
            className="inline-flex rounded-xl border border-line bg-surface px-4 py-2 text-sm font-semibold text-fg hover:bg-surface-2"
          >
            عندي كود مؤسسة
          </Link>
        </div>
      </Card>
    );
  }

  if (problem === "not-configured") {
    return (
      <Card>
        <h2 className="text-lg font-bold text-fg">مشروع Supabase لسه مش مربوط</h2>
        <p className="mt-1 text-sm text-muted">
          ضيف المتغيرين دول في <code className="rounded bg-surface-2 px-1">.env.local</code> وشغّل
          التطبيق تاني:
        </p>
        <pre className="mt-3 overflow-x-auto rounded-xl bg-ink-2 p-4 text-xs text-slate-100" dir="ltr">
{`NEXT_PUBLIC_SUPABASE_URL=https://xxxx.supabase.co
NEXT_PUBLIC_SUPABASE_ANON_KEY=eyJ... or sb_publishable_...`}
        </pre>
        <p className="mt-3 text-xs text-muted">
          وبعدين نفّذ <code className="rounded bg-surface-2 px-1">supabase/schema.sql</code> وبعده{" "}
          <code className="rounded bg-surface-2 px-1">supabase/0002_functions.sql</code> في SQL Editor.
        </p>
      </Card>
    );
  }

  if (problem === "timeout" || problem === "network") {
    return (
      <Card>
        <h2 className="text-lg font-bold text-fg">
          {problem === "timeout" ? "الشبكة واخدة وقت أطول من المعتاد" : "مش قادر أوصل للسيرفر"}
        </h2>
        <p className="mt-1 text-sm leading-6 text-muted">
          {problem === "timeout"
            ? "الطلب وقف من غير ما يرجع. البيانات محفوظة، جرّب تاني."
            : "النتقطع أو السيرفر مش متاح دلوقتي. جرّب تاني بعد لحظة."}
        </p>
        <button
          type="button"
          onClick={() => onRetry?.()}
          className="mt-4 inline-flex h-11 items-center rounded-xl bg-accent px-4 text-sm font-bold text-white"
        >
          جرّب تاني
        </button>
      </Card>
    );
  }

  return (
    <Notice tone="error">
      <p className="font-semibold">حصل خطأ في تحميل بيانات المؤسسة</p>
      <p className="mt-1 text-xs">{problem}</p>
      {onRetry ? (
        <button
          type="button"
          onClick={onRetry}
          className="mt-3 inline-flex h-10 items-center rounded-xl border border-line bg-surface px-3 text-xs font-bold text-fg"
        >
          جرّب تاني
        </button>
      ) : null}
    </Notice>
  );
}
