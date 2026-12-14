import type { Metadata } from "next";
import "./globals.css";
import ChunkReload from "@/components/ChunkReload";

export const metadata: Metadata = {
  manifest: `${process.env.NEXT_PUBLIC_BASE_PATH ?? ""}/manifest.webmanifest`,
  title: "فيكس لاب — حضور المدرسة في ثواني",
  description:
    "تسجيل حضور بالكارت أو يدوي، فصول وطلبة، وتقارير للمدرسة. فيكس لاب.",
};

export default function RootLayout({
  children,
}: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="ar" dir="rtl">
      <body className="min-h-screen antialiased">
        <ChunkReload />
        {children}
      </body>
    </html>
  );
}
