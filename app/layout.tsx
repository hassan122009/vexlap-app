import type { Metadata } from "next";
import "./globals.css";
import ChunkReload from "@/components/ChunkReload";

export const metadata: Metadata = {
  manifest: `${process.env.NEXT_PUBLIC_BASE_PATH ?? ""}/manifest.webmanifest`,
  icons: {
    icon: `${process.env.NEXT_PUBLIC_BASE_PATH ?? ""}/favicon.png`,
    apple: `${process.env.NEXT_PUBLIC_BASE_PATH ?? ""}/apple-touch-icon.png`,
  },
  title: "فيكس لاب — الحضور والاشتراكات في ثواني",
  description:
    "تسجيل حضور بالكارت أو يدوي، مجموعات وطلبة، واشتراكات وتقارير لولي الأمر. فيكس لاب.",
};

export default function RootLayout({
  children,
}: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="ar" dir="rtl" suppressHydrationWarning>
      <head>
        {/* the theme is chosen before paint so nothing flashes */}
        <script
          dangerouslySetInnerHTML={{
            __html: `(function(){try{var t=localStorage.getItem("vexlap.theme");if(t==="dark"){document.documentElement.setAttribute("data-theme","dark");}}catch(e){}})();`,
          }}
        />
      </head>
      <body className="min-h-screen antialiased">
        <ChunkReload />
        {children}
      </body>
    </html>
  );
}
