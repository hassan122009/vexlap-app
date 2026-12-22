import Link from "next/link";
import BrandMark from "@/components/BrandMark";

const SHOTS = [
  {
    src: "/shots/attendance.webp",
    title: "الحضور في ثواني",
    body: "امسح كارت الطالب أو دوس حاضر، والحضور بيتسجل على طول.",
  },
  {
    src: "/shots/students.webp",
    title: "الطلبة والفصول",
    body: "كل طالب بكوده وولي أمره، وكل فصل لوحده.",
  },
  {
    src: "/shots/report.webp",
    title: "تقرير لولي الأمر",
    body: "الحضور والغياب في صفحة واحدة يفتحها ولي الأمر من اللينك.",
  },
  {
    src: "/shots/money.webp",
    title: "المستحقات والدفعات",
    body: "مين دفع، ومين عليه، وكشف حساب لكل طالب.",
  },
];

const STEPS = [
  { title: "سجّل مؤسستك", body: "اسم المكان ورقم التواصل، وحسابك بيبقى المالك." },
  { title: "ضيف فصولك وطلابك", body: "بإيدك أو بملف CSV فيه الأسماء والأكواد وأرقام أولياء الأمور." },
  { title: "ابدأ التسجيل", body: "افتح الحصة، سجّل الحضور، والمستحقات بتتحسب لوحدها." },
];

export default function HomePage() {
  const base = process.env.NEXT_PUBLIC_BASE_PATH ?? "";
  return (
    <main className="mx-auto w-full max-w-5xl px-5 pb-14 pt-5">
      <header className="flex items-center justify-between">
        <div className="flex items-center gap-2">
          <BrandMark size={40} />
          <span className="text-base font-extrabold text-fg">فيكس لاب</span>
        </div>
        <Link href="/login" className="text-sm font-semibold text-muted hover:text-fg">
          دخول
        </Link>
      </header>

      <section className="mt-8">
        <p className="t-eyebrow text-link">الحضور والاشتراكات في مكان واحد</p>
        <h1 className="mt-2 text-[30px] font-extrabold leading-[1.25] text-fg">
          سجّل الحضور في ثواني، واعرف مين عليه فلوس
        </h1>
        <p className="mt-3 text-[15px] leading-7 text-muted">
          للمدارس والسناتر والمدرسين الخصوصيين. الحضور بالكارت أو بلمسة، والمستحقات بتتحسب لوحدها،
          وولي الأمر بياخد تقرير بحضور ابنه من غير ما تسأله.
        </p>
        <Link
          href="/onboarding"
          className="mt-5 flex h-12 w-full items-center justify-center rounded-2xl bg-accent text-[15px] font-extrabold text-white shadow-[var(--shadow-card)] hover:brightness-110"
        >
          سجّل مؤسستك
        </Link>
        <p className="mt-3 text-center text-[12px] leading-6 text-muted">
          بيفتح من المتصفح على الموبايل، وتقدر تضيفه على الشاشة الرئيسية زي أي تطبيق. مفيش متجر
          ومفيش تحميل.
        </p>

        <div className="mt-5 rounded-2xl border border-line bg-surface px-4 py-3 text-center">
          <p className="text-[12px] leading-6 text-muted">عندك سؤال قبل ما تبدأ؟</p>
          <a
            href="https://m.me/1529770743550465"
            target="_blank"
            rel="noreferrer"
            className="mt-1 inline-flex items-center gap-1.5 text-sm font-bold text-link hover:underline"
          >
            كلّمنا على ماسنجر
          </a>
        </div>
      </section>

      <section className="mt-10 space-y-4">
        {SHOTS.map((shot) => (
          <figure key={shot.src} className="rounded-[24px] border border-line bg-surface-2 p-3 shadow-[var(--shadow-card)]">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={`${base}${shot.src}`}
              alt={shot.title}
              loading="lazy"
              className="block h-auto w-full rounded-[16px] ring-1 ring-line"
            />
            <figcaption className="px-1 pb-1 pt-3">
              <div className="text-sm font-extrabold text-fg">{shot.title}</div>
              <p className="mt-0.5 text-[12px] leading-6 text-muted">{shot.body}</p>
            </figcaption>
          </figure>
        ))}
      </section>

      <section className="mt-10">
        <h2 className="text-base font-extrabold text-fg">إزاي بيشتغل</h2>
        <ol className="mt-3 space-y-2">
          {STEPS.map((step, index) => (
            <li key={step.title} className="rounded-2xl border border-line bg-surface px-4 py-3">
              <div className="flex items-center gap-2">
                <span className="flex h-6 w-6 items-center justify-center rounded-full bg-accent/12 text-[11px] font-extrabold text-link">
                  {index + 1}
                </span>
                <span className="text-sm font-bold text-fg">{step.title}</span>
              </div>
              <p className="mt-1 text-[12px] leading-6 text-muted">{step.body}</p>
            </li>
          ))}
        </ol>
      </section>

      <section className="mt-10 rounded-2xl border border-line bg-surface p-4">
        <h2 className="text-sm font-extrabold text-fg">لمين؟</h2>
        <ul className="mt-2 grid gap-1.5 text-[13px] leading-6 text-muted">
          <li>مدرسة أو سنتر بيشتغل على أكتر من فصل ومدرس.</li>
          <li>مدرس خصوصي عايز يعرف مين حاضر ومين عليه.</li>
          <li>مركز بيدير مجموعات صغيرة وبيحتاج تقرير لكل ولي أمر.</li>
        </ul>
      </section>

      <footer className="mt-10 border-t border-line pt-4 text-center text-[11px] leading-6 text-muted">
        فيكس لاب — VexLap. الحضور والاشتراكات في مكان واحد.
      </footer>
    </main>
  );
}
