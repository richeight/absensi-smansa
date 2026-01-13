import { cookies } from "next/headers"
import { redirect } from "next/navigation"
import { prisma } from "@/lib/prisma"
import { createSession } from "@/lib/auth"
import bcrypt from "bcryptjs"

async function loginAction(formData: FormData) {
  "use server"
  const nip = String(formData.get("nip") || "")
  const password = String(formData.get("password") || "")
  const user = await prisma.user.findUnique({ where: { nip } })
  if (!user) redirect("/login?error=1")
  const ok = await bcrypt.compare(password, user.password)
  if (!ok) redirect("/login?error=1")
  const token = await createSession({
    userId: user.id,
    role: user.role as "ADMIN" | "EMPLOYEE",
    name: user.name,
    nip: user.nip
  })
  const c = await cookies()
  c.set("session", token, {
    httpOnly: true,
    secure: process.env.COOKIE_SECURE === "true",
    sameSite: "lax",
    maxAge: 60 * 60 * 24 * 7,
    path: "/"
  })
  if (user.role === "ADMIN") redirect("/admin")
  redirect("/dashboard")
}

export default async function LoginPage({ searchParams }: { searchParams?: Promise<Record<string, string>> }) {
  const params = await searchParams
  return (
    <div className="flex items-center justify-center min-h-[60vh]">
      <div className="w-full max-w-md space-y-6 p-6 border rounded-lg shadow-lg bg-white">
        <div className="space-y-2 text-center">
          <h1 className="text-2xl font-bold tracking-tight text-blue-700">Selamat Datang</h1>
          <p className="text-sm text-blue-600/70">Masuk untuk melakukan absensi</p>
        </div>
        <form action={loginAction} className="space-y-4">
          <div className="space-y-2">
            <label className="text-sm font-medium leading-none peer-disabled:cursor-not-allowed peer-disabled:opacity-70">NIP</label>
            <input
              name="nip"
              required
              className="flex h-10 w-full rounded-md border border-input bg-transparent px-3 py-2 text-sm ring-offset-background file:border-0 file:bg-transparent file:text-sm file:font-medium placeholder:text-zinc-500 text-black focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-50"
              placeholder="Masukkan NIP"
            />
          </div>
          <div className="space-y-2">
            <label className="text-sm font-medium leading-none peer-disabled:cursor-not-allowed peer-disabled:opacity-70">Password</label>
            <input
              name="password"
              type="password"
              required
              className="flex h-10 w-full rounded-md border border-input bg-transparent px-3 py-2 text-sm ring-offset-background file:border-0 file:bg-transparent file:text-sm file:font-medium placeholder:text-zinc-500 text-black focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-50"
              placeholder="Masukkan password"
            />
          </div>
          <button className="inline-flex items-center justify-center whitespace-nowrap rounded-md text-sm font-medium ring-offset-background transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 focus-visible:ring-offset-2 disabled:pointer-events-none disabled:opacity-50 bg-blue-600 text-white hover:bg-blue-700 h-10 px-4 py-2 w-full">
            Masuk
          </button>
        </form>
        {params?.error && (
          <div className="p-3 text-sm text-red-600 bg-red-50 border border-red-200 rounded-md text-center">
            NIP atau password salah
          </div>
        )}
      </div>
    </div>
  )
}
