import Link from "next/link";
import { Card, Notice } from "./ui";

export default function SetupNotice({ problem }: { problem: string }) {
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

  return (
    <Notice tone="error">
      <p className="font-semibold">حصل خطأ في تحميل بيانات المؤسسة</p>
      <p className="mt-1 text-xs">{problem}</p>
    </Notice>
  );
}
