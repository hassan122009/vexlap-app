import Link from "next/link";

export default function NotFound() {
  return (
    <main className="mx-auto flex min-h-screen w-full max-w-md flex-col items-center justify-center px-5 py-10 text-center">
      <img
        src={`${process.env.NEXT_PUBLIC_BASE_PATH ?? ""}/logo.png`}
        alt="فيكس لاب"
        className="mb-4 h-16 w-16 rounded-2xl"
      />
      <h1 className="text-xl font-extrabold text-fg">الصفحة مش موجودة</h1>
      <p className="mt-2 text-sm leading-6 text-muted">
        اللينك اللي فتحته مش موجود أو اتشال. تقدر ترجع للوحة التحكم وتكمل من هناك.
      </p>
      <Link
        href="/dashboard"
        className="mt-5 rounded-xl bg-accent px-5 py-2.5 text-sm font-bold text-white"
      >
        رجوع للوحة التحكم
      </Link>
    </main>
  );
}
