import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "TriageGuard | HC-01 OPD Triage Command Center",
  description:
    "Local-first OPD clinical triage assistant with deterministic ESI overrides, multilingual NLP, 20x asymmetric risk scoring, and safe nurse abstention.",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" className="h-full antialiased">
      <body className="min-h-full bg-slate-50 text-slate-900 font-sans">
        {children}
      </body>
    </html>
  );
}
