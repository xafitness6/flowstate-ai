import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = { title: "Aurelia — Med Spa Command", description: "Multi-location med spa CRM (proof of concept)" };

export default function Root({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
