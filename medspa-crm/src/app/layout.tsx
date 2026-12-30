import type { Metadata } from "next";
import { cookies } from "next/headers";
import { Plus_Jakarta_Sans } from "next/font/google";
import "./globals.css";

const sans = Plus_Jakarta_Sans({ subsets: ["latin"], variable: "--font-sans" });

export const metadata: Metadata = { title: "Aurelia | Med spa command", description: "Multi-location med spa CRM (proof of concept)" };

export default async function Root({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" data-look={(await cookies()).get("medspa_look")?.value ?? "studio"} className={sans.variable}>
      <body>{children}</body>
    </html>
  );
}
