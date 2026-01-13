import type { Metadata } from "next";
import { Geist, Geist_Mono } from "next/font/google";
import "./globals.css";
import Link from "next/link";
import { cookies } from "next/headers";
import { LogoutButton } from "@/components/LogoutButton";

import { ThemeProvider } from "@/components/ThemeProvider";
import { ModeToggle } from "@/components/ModeToggle";

const geistSans = Geist({
  variable: "--font-geist-sans",
  subsets: ["latin"],
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
});

export const metadata: Metadata = {
  title: "Absensi Karyawan",
  description: "Aplikasi Absensi Karyawan",
};

export default async function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  const c = await cookies()
  const session = c.get("session")?.value

  return (
    <html lang="id" suppressHydrationWarning>
      <body
        className={`${geistSans.variable} ${geistMono.variable} antialiased bg-white dark:bg-zinc-950 min-h-screen text-black dark:text-white`}
      >
        <ThemeProvider
            attribute="class"
            defaultTheme="system"
            enableSystem
            disableTransitionOnChange
          >
        <div className="flex flex-col min-h-screen">
          <header className="sticky top-0 z-50 w-full border-b bg-blue-50/80 dark:bg-blue-950/30 backdrop-blur supports-[backdrop-filter]:bg-blue-50/60 dark:supports-[backdrop-filter]:bg-blue-950/30 border-zinc-200 dark:border-zinc-800">
            <div className="container flex h-14 items-center justify-between px-4 md:px-6">
              <Link href="/" className="flex items-center gap-2 font-bold text-lg text-blue-900 dark:text-blue-100">
                <img src="/logo-smansa.png" alt="SMA Negeri 1 Rembang" className="h-8 w-8 rounded-sm border border-zinc-200 dark:border-zinc-800 bg-white" />
                <span>Absensi Karyawan</span>
              </Link>
              <nav className="flex gap-4 items-center">
                <ModeToggle />
                {session ? (
                  <>
                    <Link href="/dashboard" className="text-sm font-medium hover:underline underline-offset-4 text-blue-900 dark:text-blue-100">Dashboard</Link>
                    <LogoutButton />
                  </>
                ) : (
                  <Link href="/login" className="text-sm font-medium hover:underline underline-offset-4 text-blue-900 dark:text-blue-100">Login</Link>
                )}
              </nav>
            </div>
          </header>
          <main className="flex-1 w-full max-w-5xl mx-auto px-4 py-6 md:px-6 md:py-8">
            {children}
          </main>
          <footer className="border-t bg-blue-50/80 dark:bg-blue-950/30 backdrop-blur py-6 border-zinc-200 dark:border-zinc-800">
            <div className="container flex flex-col items-center justify-between gap-4 md:h-10 md:flex-row md:px-6">
              <p className="text-center text-sm leading-loose text-blue-900/70 dark:text-blue-200/70 md:text-left">
                &copy; 2026 Tim IT SMA Negeri 1 Rembang x Richeight. All rights reserved.
              </p>
            </div>
          </footer>
        </div>
        </ThemeProvider>
      </body>
    </html>
  );
}
