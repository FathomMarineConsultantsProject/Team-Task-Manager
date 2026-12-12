import type { Metadata } from "next";
import { Schibsted_Grotesk } from "next/font/google";
import "./globals.css";
import { AppDataProvider } from "@/components/providers/AppDataProvider";
import AppShell from "@/components/layout/AppShell";

const appFont = Schibsted_Grotesk({ subsets: ["latin", "latin-ext"], variable: "--font-app", display: "swap" });

export const metadata: Metadata = {
  title: "Team Task Manager",
  description: "Collaborative task and project workspace",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" suppressHydrationWarning className={`h-full antialiased ${appFont.variable}`}>
      <head>
        {/* Sets the saved theme before the first paint, so light users see no dark flash. */}
        <script dangerouslySetInnerHTML={{ __html: `try{document.documentElement.dataset.theme=localStorage.getItem("theme")==="light"?"light":"dark"}catch(e){}` }} />
      </head>
      <body className="bg-white text-slate-900">
        <div id="root">
          <AppDataProvider>
            <AppShell>{children}</AppShell>
          </AppDataProvider>
        </div>
        <div id="modal-root" />
      </body>
    </html>
  );
}
