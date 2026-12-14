import Link from "next/link";

const FEATURES = [
  {
    title: "حضور بالكارت",
    body: "الطالب يمسح الكارت، والمدرس يشوفه حاضر على الشاشة في نفس اللحظة.",
  },
  {
    title: "أو يدوي في ثانية",
    body: "لمسة واحدة لكل طالب: حاضر، غايب، متأخر، بإذن. وحفظ كله مرة واحدة.",
  },
  {
    title: "طلبة وحضور",
    body: "استيراد الطلبة من ملف CSV مرة واحدة، وتعديل أي بيانات بعد كده.",
  },
  {
    title: "حضور اليوم",
    body: "كل حصة وحضورها النهاردة في جدول واحد، ومين لسه مااتسجلش.",
  },
];

export default function HomePage() {
  return (
    <main className="mx-auto w-full max-w-5xl px-5 py-10">
      <header className="flex items-center justify-between">
        <div className="flex items-center gap-2">
          <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-accent text-sm font-black text-white">
            V
          </span>
          <span className="text-base font-extrabold text-fg">فيكس لاب</span>
        </div>
        <nav className="flex items-center gap-2 text-sm">
          <Link href="/login" className="rounded-xl px-3 py-2 font-semibold text-muted hover:bg-surface">
            دخول
          </Link>
          <Link
            href="/onboarding"
            className="rounded-xl bg-accent px-4 py-2 font-semibold text-white hover:brightness-110"
          >
            سجّل مؤسستك
          </Link>
        </nav>
      </header>

      <section className="mt-14 max-w-2xl">
        <p className="text-sm font-semibold text-accent">إدارة الحضور والاشتراكات</p>
        <h1 className="mt-3 text-4xl font-extrabold leading-tight text-fg">
          دقايق من كل حصة بتتضيع في نداء الأسماء
        </h1>
        <p className="mt-4 text-lg text-muted">
          فيكس لاب بيسجل الحضور بالكارت أو بلمسة على الموبايل، وبيوصل الحضور والغياب لولي الأمر
          في تقرير واحد. من غير دفاتر، ومن غير غلط في الكتابة.
        </p>
        <div className="mt-7 flex flex-wrap gap-3">
          <Link
            href="/onboarding"
            className="rounded-xl bg-accent px-5 py-3 text-sm font-semibold text-white hover:brightness-110"
          >
            ابدأ دلوقتي
          </Link>
          <Link
            href="/dashboard"
            className="rounded-xl border border-line bg-surface px-5 py-3 text-sm font-semibold text-fg hover:bg-surface-2"
          >
            دخول حسابك
          </Link>
        </div>
      </section>

      <section className="mt-14 grid gap-4 sm:grid-cols-2">
        {FEATURES.map((feature) => (
          <div key={feature.title} className="rounded-2xl border border-line bg-surface p-5 shadow-sm">
            <h2 className="font-bold text-fg">{feature.title}</h2>
            <p className="mt-1 text-sm text-muted">{feature.body}</p>
          </div>
        ))}
      </section>

      <section className="mt-14 rounded-2xl border border-line bg-surface p-6 shadow-sm">
        <h2 className="font-bold text-fg">إزاي بيشتغل</h2>
        <ol className="mt-3 grid gap-3 text-sm text-muted sm:grid-cols-3">
          <li className="rounded-xl bg-surface-2 p-4">
            <span className="font-bold text-fg">١. سجّل مؤسستك</span>
            <p className="mt-1">اسم المؤسسة ورقم التواصل، وحسابك بيبقى المالك.</p>
          </li>
          <li className="rounded-xl bg-surface-2 p-4">
            <span className="font-bold text-fg">٢. ضيف حصصك والطلبة</span>
            <p className="mt-1">يدوي أو باستيراد ملف CSV فيه الأسماء والأكواد وأرقام أولياء الأمور.</p>
          </li>
          <li className="rounded-xl bg-surface-2 p-4">
            <span className="font-bold text-fg">٣. سجّل الحضور</span>
            <p className="mt-1">افتح الحصة، امسح الكروت أو سجّل يدوي، والحضور بيتحفظ في ثواني.</p>
          </li>
        </ol>
      </section>

      <footer className="mt-14 border-t border-line pt-6 text-xs text-muted">
        فيكس لاب — VexLap. الحضور والاشتراكات في مكان واحد.
      </footer>
    </main>
  );
}
