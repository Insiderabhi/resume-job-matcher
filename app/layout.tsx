import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "ResumeMatch AI — Open-Source Resume Job Matcher",
  description:
    "Upload your resume (PDF, text, or photo), match against live jobs using open-source in-browser AI, and apply with tailored pitches.",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en">
      <body className="min-h-screen antialiased">{children}</body>
    </html>
  );
}
