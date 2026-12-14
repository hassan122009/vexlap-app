import type { Metadata } from "next";
import "./globals.css";
import ChunkReload from "@/components/ChunkReload";

export const metadata: Metadata = {
  manifest: `${process.env.NEXT_PUBLIC_BASE_PATH ?? ""}/manifest.webmanifest`,
  title: "فيكس لاب — الحضور والاشتراكات في ثواني",
  description:
    "تسجيل حضور بالكارت أو يدوي، مجموعات وطلبة، واشتراكات وتقارير لولي الأمر. فيكس لاب.",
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
