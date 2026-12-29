import type { Metadata } from "next";
import "@/styles/globals.css";
import "@/styles/paper-editor.css";
export const metadata: Metadata = {
  title: "Vengroth DevReview — Next.js",
  description: "Vengroth DevReview study workspace",
};
export default function RootLayout({
  children,
}: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
