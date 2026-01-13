import { prisma } from "@/lib/prisma"
import { cookies } from "next/headers"
import { verifySession } from "@/lib/auth"
import { revalidatePath } from "next/cache"
import { redirect } from "next/navigation"
import { format } from "date-fns"
import type { User, Leave, Attendance } from "@prisma/client"
import { DownloadPdf } from "@/components/DownloadPdf"

async function getSession() {
  const c = await cookies()
  const token = c.get("session")?.value
  if (!token) return null
  try {
    return await verifySession(token)
  } catch {
    return null
  }
}

async function addUser(formData: FormData) {
  "use server"
  const session = await getSession()
  if (!session || session.role !== "ADMIN") return
  const nip = String(formData.get("nip") || "")
  const name = String(formData.get("name") || "")
  const password = String(formData.get("password") || "")
  const bcrypt = await import("bcryptjs")
  const hash = await bcrypt.default.hash(password, 10)
  await prisma.user.create({ data: { nip, name, password: hash, role: "EMPLOYEE" } })
  revalidatePath("/admin")
}

async function deleteUser(formData: FormData) {
  "use server"
  const session = await getSession()
  if (!session || session.role !== "ADMIN") return
  const id = String(formData.get("id") || "")
  await prisma.user.delete({ where: { id } })
  revalidatePath("/admin")
}

async function updateUser(formData: FormData) {
  "use server"
  const session = await getSession()
  if (!session || session.role !== "ADMIN") return
  const id = String(formData.get("id") || "")
  const nip = String(formData.get("nip") || "")
  const name = String(formData.get("name") || "")
  const password = String(formData.get("password") || "")
  const data: Partial<User> = { nip, name }
  if (password) {
    const bcrypt = await import("bcryptjs")
    data.password = await bcrypt.default.hash(password, 10)
  }
  await prisma.user.update({ where: { id }, data })
  revalidatePath("/admin")
}

async function setConfig(formData: FormData) {
  "use server"
  const session = await getSession()
  if (!session || session.role !== "ADMIN") return
  const officeLat = Number(formData.get("officeLat") || 0)
  const officeLng = Number(formData.get("officeLng") || 0)
  const officeRadius = Number(formData.get("officeRadius") || 100)
  const workStartTime = String(formData.get("workStartTime") || "07:00")
  const workEndTime = String(formData.get("workEndTime") || "16:00")
  await prisma.systemConfig.upsert({
    where: { id: "config" },
    update: { officeLat, officeLng, officeRadius, workStartTime, workEndTime },
    create: { id: "config", officeLat, officeLng, officeRadius, workStartTime, workEndTime }
  })
  revalidatePath("/admin")
}

async function setWorkday(formData: FormData) {
  "use server"
  const session = await getSession()
  if (!session || session.role !== "ADMIN") return
  const date = String(formData.get("date") || "")
  const isWorkday = String(formData.get("isWorkday") || "true") === "true"
  await prisma.workdayOverride.upsert({
    where: { date },
    update: { isWorkday },
    create: { date, isWorkday }
  })
  revalidatePath("/admin")
}

async function getData() {
  const users = await prisma.user.findMany({ where: { role: "EMPLOYEE" }, orderBy: { name: "asc" } })
  const config = await prisma.systemConfig.findUnique({ where: { id: "config" } })
  return { users, config }
}

async function addLeave(formData: FormData) {
  "use server"
  const session = await getSession()
  if (!session || session.role !== "ADMIN") return
  const userId = String(formData.get("userId") || "")
  const startDateStr = String(formData.get("startDate") || "")
  const endDateStr = String(formData.get("endDate") || "")
  
  if (!startDateStr || !endDateStr) return

  // Parse strings to create UTC dates at 00:00:00 to avoid timezone issues
  const [sY, sM, sD] = startDateStr.split('-').map(Number)
  const [eY, eM, eD] = endDateStr.split('-').map(Number)
  
  const startDate = new Date(Date.UTC(sY, sM - 1, sD))
  const endDate = new Date(Date.UTC(eY, eM - 1, eD))
  
  const reason = String(formData.get("reason") || "")
  const type = String(formData.get("type") || "CAP")
  await prisma.leave.create({ data: { userId, startDate, endDate, reason } })
  revalidatePath("/admin")
}

async function updateLeaveStatus(formData: FormData) {
  "use server"
  const session = await getSession()
  if (!session || session.role !== "ADMIN") return
  const id = String(formData.get("id") || "")
  const status = String(formData.get("status") || "PENDING")
  const leave = await prisma.leave.update({ where: { id }, data: { status } })
  
  if (status === "APPROVED") {
    const start = new Date(leave.startDate)
    const end = new Date(leave.endDate)
    // Iterate using UTC to ensure consistent dates
    for (let d = new Date(start); d <= end; d.setUTCDate(d.getUTCDate() + 1)) {
        const dateStr = d.toISOString().split('T')[0]
        await prisma.attendance.upsert({
            where: { userId_date: { userId: leave.userId, date: dateStr } },
            update: { status: leave.type },
            create: { userId: leave.userId, date: dateStr, status: leave.type }
        })
    }
  }
  revalidatePath("/admin")
}

export default async function AdminPage({ searchParams }: { searchParams?: Promise<Record<string, string>> }) {
  const session = await getSession()
  if (!session || session.role !== "ADMIN") {
    redirect("/login")
  }
  const params = await searchParams
  const { users, config } = await getData()
  const start = params?.start || undefined
  const end = params?.end || undefined
  const now = new Date()
  const y = Number(params?.year || now.getFullYear())
  const m = Number(params?.month || (now.getMonth() + 1))
  const monthStart = `${y}-${String(m).padStart(2, "0")}-01`
  const monthEndDay = new Date(y, m, 0).getDate()
  const monthEnd = `${y}-${String(m).padStart(2, "0")}-${String(monthEndDay).padStart(2, "0")}`
  const rekap = await prisma.attendance.findMany({
    where: { date: { gte: start || undefined, lte: end || undefined } },
    include: { user: true },
    orderBy: [{ date: "desc" }, { userId: "asc" }]
  })
  const monthRecords = await prisma.attendance.findMany({
    where: { date: { gte: monthStart, lte: monthEnd } },
    orderBy: [{ userId: "asc" }, { date: "asc" }]
  })
  const overrides = await prisma.workdayOverride.findMany({
    where: { date: { gte: monthStart, lte: monthEnd } }
  })
  const overrideMap = Object.fromEntries(overrides.map((o: { date: string, isWorkday: boolean }) => [o.date, o.isWorkday]))
  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <h1 className="text-2xl font-bold tracking-tight text-blue-700">Admin Dashboard</h1>
      </div>

      <div className="grid gap-6 md:grid-cols-2 lg:grid-cols-3">
        <section className="col-span-1 rounded-lg border bg-white dark:bg-zinc-900 text-card-foreground dark:text-zinc-100 shadow-sm">
          <div className="flex flex-col space-y-1.5 p-6">
            <h3 className="text-lg font-semibold leading-none tracking-tight">Tambah Karyawan</h3>
          </div>
          <div className="p-6 pt-0">
            <form action={addUser} className="grid gap-4">
              <input name="nip" placeholder="NIP" className="flex h-10 w-full rounded-md border border-input bg-transparent px-3 py-2 text-sm ring-offset-background file:border-0 file:bg-transparent file:text-sm file:font-medium placeholder:text-zinc-500 text-black dark:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-50" required />
              <input name="name" placeholder="Nama" className="flex h-10 w-full rounded-md border border-input bg-transparent px-3 py-2 text-sm ring-offset-background file:border-0 file:bg-transparent file:text-sm file:font-medium placeholder:text-zinc-500 text-black dark:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-50" required />
              <input name="password" placeholder="Password" type="password" className="flex h-10 w-full rounded-md border border-input bg-transparent px-3 py-2 text-sm ring-offset-background file:border-0 file:bg-transparent file:text-sm file:font-medium placeholder:text-zinc-500 text-black dark:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-50" required />
              <button className="inline-flex items-center justify-center whitespace-nowrap rounded-md text-sm font-medium ring-offset-background transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 focus-visible:ring-offset-2 disabled:pointer-events-none disabled:opacity-50 bg-blue-600 text-white hover:bg-blue-700 h-10 px-4 py-2 w-full">Tambah</button>
            </form>
          </div>
        </section>

        <section className="col-span-1 rounded-lg border bg-white dark:bg-zinc-900 text-card-foreground dark:text-zinc-100 shadow-sm">
          <div className="flex flex-col space-y-1.5 p-6">
            <h3 className="text-lg font-semibold leading-none tracking-tight">Pengaturan Kantor</h3>
          </div>
          <div className="p-6 pt-0">
            <form action={setConfig} className="grid gap-4">
              <div className="grid grid-cols-2 gap-4">
                <div className="space-y-1">
                  <label className="text-xs font-medium">Lat</label>
                  <input name="officeLat" type="number" step="any" defaultValue={config?.officeLat ?? ""} placeholder="Latitude" className="flex h-10 w-full rounded-md border border-input bg-transparent px-3 py-2 text-sm ring-offset-background file:border-0 file:bg-transparent file:text-sm file:font-medium placeholder:text-zinc-500 text-black dark:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-50" />
                </div>
                <div className="space-y-1">
                  <label className="text-xs font-medium">Lng</label>
                  <input name="officeLng" type="number" step="any" defaultValue={config?.officeLng ?? ""} placeholder="Longitude" className="flex h-10 w-full rounded-md border border-input bg-transparent px-3 py-2 text-sm ring-offset-background file:border-0 file:bg-transparent file:text-sm file:font-medium placeholder:text-zinc-500 text-black dark:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-50" />
                </div>
              </div>
              <div className="space-y-1">
                <label className="text-xs font-medium">Radius (m)</label>
                <input name="officeRadius" type="number" defaultValue={config?.officeRadius ?? 100} placeholder="Radius (m)" className="flex h-10 w-full rounded-md border border-input bg-transparent px-3 py-2 text-sm ring-offset-background file:border-0 file:bg-transparent file:text-sm file:font-medium placeholder:text-zinc-500 text-black dark:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-50" />
              </div>
              <div className="grid grid-cols-2 gap-4">
                 <div className="space-y-1">
                  <label className="text-xs font-medium">Jam Masuk</label>
                  <input name="workStartTime" defaultValue={config?.workStartTime ?? "07:00"} placeholder="Mulai" className="flex h-10 w-full rounded-md border border-input bg-transparent px-3 py-2 text-sm ring-offset-background file:border-0 file:bg-transparent file:text-sm file:font-medium placeholder:text-zinc-500 text-black dark:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-50" />
                </div>
                <div className="space-y-1">
                  <label className="text-xs font-medium">Jam Pulang</label>
                  <input name="workEndTime" defaultValue={config?.workEndTime ?? "16:00"} placeholder="Selesai" className="flex h-10 w-full rounded-md border border-input bg-transparent px-3 py-2 text-sm ring-offset-background file:border-0 file:bg-transparent file:text-sm file:font-medium placeholder:text-zinc-500 text-black dark:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-50" />
                </div>
              </div>
              <button className="inline-flex items-center justify-center whitespace-nowrap rounded-md text-sm font-medium ring-offset-background transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 focus-visible:ring-offset-2 disabled:pointer-events-none disabled:opacity-50 bg-blue-600 text-white hover:bg-blue-700 h-10 px-4 py-2 w-full">Simpan</button>
            </form>
          </div>
        </section>

        <section className="col-span-1 rounded-lg border bg-white dark:bg-zinc-900 text-card-foreground dark:text-zinc-100 shadow-sm">
          <div className="flex flex-col space-y-1.5 p-6">
            <h3 className="text-lg font-semibold leading-none tracking-tight">Pengajuan Cuti</h3>
          </div>
          <div className="p-6 pt-0">
             <form action={addLeave} className="grid gap-4">
              <select name="userId" defaultValue="" className="flex h-10 w-full rounded-md border border-input bg-transparent px-3 py-2 text-sm ring-offset-background file:border-0 file:bg-transparent file:text-sm file:font-medium placeholder:text-zinc-500 text-black dark:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-50" required>
                <option value="" disabled>Pilih karyawan</option>
                {users.map((u: User) => (
                  <option key={u.id} value={u.id}>{u.name} ({u.nip})</option>
                ))}
              </select>
              <div className="grid grid-cols-2 gap-4">
                 <div className="space-y-1">
                  <label className="text-xs font-medium">Mulai</label>
                  <input name="startDate" type="date" className="flex h-10 w-full rounded-md border border-input bg-transparent px-3 py-2 text-sm ring-offset-background file:border-0 file:bg-transparent file:text-sm file:font-medium placeholder:text-zinc-500 text-black dark:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-50" required />
                </div>
                <div className="space-y-1">
                  <label className="text-xs font-medium">Sampai</label>
                  <input name="endDate" type="date" className="flex h-10 w-full rounded-md border border-input bg-transparent px-3 py-2 text-sm ring-offset-background file:border-0 file:bg-transparent file:text-sm file:font-medium placeholder:text-zinc-500 text-black dark:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-50" required />
                </div>
              </div>
              <select name="type" className="flex h-10 w-full rounded-md border border-input bg-transparent px-3 py-2 text-sm ring-offset-background file:border-0 file:bg-transparent file:text-sm file:font-medium placeholder:text-zinc-500 text-black dark:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-50" required>
                <option value="S">Sakit (S)</option>
                <option value="CAP">Alasan Penting (CAP)</option>
              </select>
              <input name="reason" placeholder="Alasan" className="flex h-10 w-full rounded-md border border-input bg-transparent px-3 py-2 text-sm ring-offset-background file:border-0 file:bg-transparent file:text-sm file:font-medium placeholder:text-zinc-500 text-black dark:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-50" required />
              <button className="inline-flex items-center justify-center whitespace-nowrap rounded-md text-sm font-medium ring-offset-background transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 focus-visible:ring-offset-2 disabled:pointer-events-none disabled:opacity-50 bg-blue-600 text-white hover:bg-blue-700 h-10 px-4 py-2 w-full">Ajukan</button>
            </form>
          </div>
        </section>
      </div>

      <div className="grid gap-6 md:grid-cols-2">
        <section className="rounded-lg border bg-white dark:bg-zinc-900 text-card-foreground dark:text-zinc-100 shadow-sm">
          <div className="flex flex-col space-y-1.5 p-6">
            <h3 className="text-lg font-semibold leading-none tracking-tight">Daftar Karyawan</h3>
          </div>
          <div className="p-6 pt-0">
             <div className="relative w-full overflow-auto max-h-[400px]">
              <table className="w-full caption-bottom text-sm">
                <thead className="[&_tr]:border-b">
                  <tr className="border-b transition-colors hover:bg-muted/50 data-[state=selected]:bg-muted border-zinc-200 dark:border-zinc-800">
                    <th className="h-12 px-4 text-left align-middle font-medium text-black dark:text-zinc-300">Nama</th>
                    <th className="h-12 px-4 text-left align-middle font-medium text-black dark:text-zinc-300">NIP</th>
                    <th className="h-12 px-4 text-left align-middle font-medium text-black dark:text-zinc-300">Ubah</th>
                    <th className="h-12 px-4 text-right align-middle font-medium text-black dark:text-zinc-300">Aksi</th>
                  </tr>
                </thead>
                <tbody className="[&_tr:last-child]:border-0">
                  {users.map((u: User) => (
                    <tr key={u.id} className="border-b transition-colors hover:bg-muted/50 data-[state=selected]:bg-muted border-zinc-200 dark:border-zinc-800">
                      <td className="p-4 align-middle font-medium">{u.name}</td>
                      <td className="p-4 align-middle">{u.nip}</td>
                      <td className="p-4 align-middle">
                        <form action={updateUser} className="flex flex-wrap gap-2 items-center">
                          <input type="hidden" name="id" value={u.id} />
                          <input name="name" defaultValue={u.name} className="h-8 rounded-md border border-input bg-transparent px-2 text-xs text-black dark:text-zinc-100" />
                          <input name="nip" defaultValue={u.nip} className="h-8 rounded-md border border-input bg-transparent px-2 text-xs text-black dark:text-zinc-100" />
                          <input name="password" placeholder="Password baru" type="password" className="h-8 rounded-md border border-input bg-transparent px-2 text-xs text-black dark:text-zinc-100 placeholder:text-zinc-500" />
                          <button className="inline-flex items-center justify-center whitespace-nowrap rounded-md text-xs font-medium bg-blue-600 text-white hover:bg-blue-700 h-8 px-3">Simpan</button>
                        </form>
                      </td>
                      <td className="p-4 align-middle text-right">
                        <form action={deleteUser}>
                          <input type="hidden" name="id" value={u.id} />
                          <button className="text-red-600 hover:text-red-800 dark:text-red-500 dark:hover:text-red-400 text-xs font-medium">Hapus</button>
                        </form>
                      </td>
                    </tr>
                  ))}
                  {users.length === 0 && (
                     <tr>
                        <td colSpan={3} className="p-4 text-center text-black dark:text-zinc-400">Belum ada karyawan.</td>
                     </tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </section>

         <section className="rounded-lg border bg-white dark:bg-zinc-900 text-card-foreground dark:text-zinc-100 shadow-sm">
          <div className="flex flex-col space-y-1.5 p-6">
            <h3 className="text-lg font-semibold leading-none tracking-tight">Daftar Cuti</h3>
          </div>
          <div className="p-6 pt-0">
             <div className="relative w-full overflow-auto max-h-[400px]">
              <ul className="space-y-4">
                {(await prisma.leave.findMany({ include: { user: true }, orderBy: { createdAt: "desc" } })).map((l: Leave & { user: User }) => (
                  <li key={l.id} className="flex items-center justify-between rounded-md border p-4 border-zinc-200 dark:border-zinc-800">
                    <div className="space-y-1">
                      <p className="font-medium leading-none">{l.user.name}</p>
                      <p className="text-xs text-black dark:text-zinc-400">{format(l.startDate, "dd MMM")} - {format(l.endDate, "dd MMM")} • [{l.type}] {l.reason}</p>
                      <p className={`text-xs font-semibold ${
                          l.status === 'APPROVED' ? 'text-green-600 dark:text-green-400' : 
                          l.status === 'REJECTED' ? 'text-red-600 dark:text-red-400' : 
                          'text-yellow-600 dark:text-yellow-400'
                      }`}>{l.status}</p>
                    </div>
                    <div className="flex gap-2">
                       {l.status === 'PENDING' && (
                        <>
                          <form action={updateLeaveStatus}>
                            <input type="hidden" name="id" value={l.id} />
                            <input type="hidden" name="status" value="APPROVED" />
                            <button className="inline-flex items-center justify-center whitespace-nowrap rounded-md text-xs font-medium ring-offset-background transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 focus-visible:ring-offset-2 disabled:pointer-events-none disabled:opacity-50 border border-input bg-background dark:bg-zinc-800 hover:bg-blue-50 dark:hover:bg-blue-900/30 hover:text-blue-700 dark:hover:text-blue-400 h-8 px-3">Setujui</button>
                          </form>
                          <form action={updateLeaveStatus}>
                            <input type="hidden" name="id" value={l.id} />
                            <input type="hidden" name="status" value="REJECTED" />
                            <button className="inline-flex items-center justify-center whitespace-nowrap rounded-md text-xs font-medium ring-offset-background transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 disabled:pointer-events-none disabled:opacity-50 border border-input bg-background dark:bg-zinc-800 hover:bg-red-50 dark:hover:bg-red-900/30 hover:text-red-600 dark:hover:text-red-400 h-8 px-3">Tolak</button>
                          </form>
                        </>
                       )}
                    </div>
                  </li>
                ))}
                {(await prisma.leave.count()) === 0 && <li className="text-sm text-center text-black dark:text-zinc-400">Belum ada pengajuan cuti.</li>}
              </ul>
            </div>
          </div>
        </section>
      </div>

      <div className="grid gap-6 md:grid-cols-1">
         <section className="rounded-lg border bg-white text-card-foreground shadow-sm overflow-hidden">
          <div className="flex flex-col space-y-1.5 p-6">
            <div className="flex items-center justify-between">
               <h3 className="text-lg font-semibold leading-none tracking-tight">Rekap Bulanan (Matriks)</h3>
               <form className="flex gap-2" method="get">
                  <select name="year" defaultValue={y} className="h-8 rounded-md border border-input bg-transparent px-3 text-xs text-black">
                     {[y-1, y, y+1].map(yr => <option key={yr} value={yr}>{yr}</option>)}
                  </select>
                  <select name="month" defaultValue={m} className="h-8 rounded-md border border-input bg-transparent px-3 text-xs text-black">
                     {Array.from({length: 12}, (_, i) => i+1).map(mo => <option key={mo} value={mo}>{format(new Date(y, mo-1, 1), "MMMM")}</option>)}
                  </select>
                  <button className="inline-flex items-center justify-center whitespace-nowrap rounded-md text-xs font-medium bg-blue-600 text-white hover:bg-blue-700 h-8 px-3">Filter</button>
               </form>
            </div>
            <p className="text-sm text-black">Status seluruh karyawan per hari bulan ini.</p>
          </div>
          <div className="p-6 pt-0 overflow-x-auto">
             <table className="w-full caption-bottom text-xs border-collapse">
               <thead>
                 <tr>
                  <th className="h-10 px-4 text-left align-middle font-medium text-black">Nama</th>
                  {Array.from({length: monthEndDay}, (_, i) => {
                      const d = new Date(y, m-1, i+1)
                      const day = d.getDay()
                      const weekend = day === 0 || day === 6
                      return (
                      <th key={`d-${i+1}`} className={`h-10 px-2 text-center align-middle font-medium ${weekend ? "text-blue-700" : "text-black"}`}>{i + 1}</th>
                      )
                  })}
                 </tr>
               </thead>
              <tbody className="[&_tr:last-child]:border-0">
                {users.map((u: User) => (
                  <tr key={u.id} className="border-b">
                    <td className="p-4 align-middle font-medium">{u.name}</td>
                    {Array(monthEndDay).fill(0).map((_, i) => {
                      const dateStr = `${y}-${String(m).padStart(2, "0")}-${String(i+1).padStart(2, "0")}`
                      const d = new Date(y, m - 1, i + 1)
                      const weekend = d.getDay() === 0 || d.getDay() === 6
                      const isWorkday = overrideMap[dateStr] !== undefined ? overrideMap[dateStr] : !weekend
                      const rec = monthRecords.find((r: Attendance) => r.userId === u.id && r.date === dateStr)
                      const currentDay = new Date(y, m - 1, i + 1)
                const now = new Date()
                const isPast = currentDay < new Date(now.setHours(0, 0, 0, 0))
                
                let status = rec?.status
                if (rec && rec.status === "LATE" && !rec.clockOutTime && isPast) {
                    status = "NO_CLOCK_OUT"
                }
                if (!status) {
                    if (isWorkday) {
                        status = isPast ? "A" : "-"
                    } else {
                        status = "LIBUR"
                    }
                }
                
                const color =
                  status === "PRESENT" ? "bg-green-100 text-green-700 dark:bg-green-900/30 dark:text-green-400" :
                  status === "LATE" ? "bg-yellow-100 text-yellow-700 dark:bg-yellow-900/30 dark:text-yellow-400" :
                  status === "NO_CLOCK_OUT" ? "bg-orange-100 text-orange-700 dark:bg-orange-900/30 dark:text-orange-400" :
                  status === "S" || status === "CAP" ? "bg-purple-100 text-purple-700 dark:bg-purple-900/30 dark:text-purple-400" :
                  status === "LIBUR" ? "bg-blue-50 text-blue-600 dark:bg-blue-900/30 dark:text-blue-400" :
                  status === "A" ? "bg-red-100 text-red-700 dark:bg-red-900/30 dark:text-red-400" :
                  "bg-zinc-50 text-zinc-600 dark:bg-zinc-800 dark:text-zinc-400"
                return (
                  <td key={`${u.id}-${dateStr}`} className="p-1 align-middle">
                    <div className={`rounded-md ${color} border border-transparent text-center py-1 text-xs font-medium`}>{status === "-" ? "" : status === "LIBUR" ? "L" : status === "PRESENT" ? "H" : status === "LATE" ? "T" : status === "NO_CLOCK_OUT" ? "TAP" : status === "A" ? "A" : status}</div>
                  </td>
                )
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      </div>

      <section className="rounded-lg border bg-white text-card-foreground shadow-sm">
        <div className="flex flex-col space-y-1.5 p-6">
          <div className="flex items-center justify-between">
            <h3 className="text-lg font-semibold leading-none tracking-tight">Rekap Kehadiran</h3>
            <div className="flex gap-2">
                <DownloadPdf users={users} monthRecords={monthRecords} year={y} month={m} overrideMap={overrideMap} />
                <DownloadPdf users={users} monthRecords={monthRecords} year={y} month={m} overrideMap={overrideMap} personal />
                <form className="flex gap-2" method="get">
                  <input name="year" type="number" defaultValue={y} className="h-8 w-20 rounded-md border border-input bg-transparent px-2 text-xs text-black" />
                  <input name="month" type="number" defaultValue={m} className="h-8 w-16 rounded-md border border-input bg-transparent px-2 text-xs text-black" />
                  <button className="inline-flex items-center justify-center whitespace-nowrap rounded-md text-xs font-medium bg-blue-600 text-white hover:bg-blue-700 h-8 px-3">Filter</button>
                </form>
            </div>
          </div>
        </div>
        <div className="p-6 pt-0">
           <div className="relative w-full overflow-auto">
            <table className="w-full caption-bottom text-sm">
              <thead className="[&_tr]:border-b">
                <tr className="border-b transition-colors hover:bg-muted/50 data-[state=selected]:bg-muted">
                  <th className="h-12 px-4 text-left align-middle font-medium text-black">Tanggal</th>
                  <th className="h-12 px-4 text-left align-middle font-medium text-black">Nama</th>
                  <th className="h-12 px-4 text-left align-middle font-medium text-black">Masuk</th>
                  <th className="h-12 px-4 text-left align-middle font-medium text-black">Pulang</th>
                  <th className="h-12 px-4 text-left align-middle font-medium text-black">Status</th>
                </tr>
              </thead>
              <tbody className="[&_tr:last-child]:border-0">
                {rekap.map((r: Attendance & { user: User }) => (
                  <tr key={r.id} className="border-b transition-colors hover:bg-muted/50 data-[state=selected]:bg-muted">
                    <td className="p-4 align-middle">{format(r.date, "yyyy-MM-dd")}</td>
                    <td className="p-4 align-middle font-medium">{r.user.name}</td>
                    <td className="p-4 align-middle">{r.clockInTime ? format(r.clockInTime, "HH:mm") : "-"}</td>
                    <td className="p-4 align-middle">{r.clockOutTime ? format(r.clockOutTime, "HH:mm") : "-"}</td>
                    <td className="p-4 align-middle">
                       <span className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-xs font-semibold transition-colors focus:outline-none focus:ring-2 focus:ring-ring focus:ring-offset-2 ${
                        r.status === "PRESENT" ? "border-transparent bg-green-100 text-green-700" :
                        r.status === "LATE" ? "border-transparent bg-yellow-100 text-yellow-700" :
                        "border-transparent bg-zinc-100 text-zinc-700"
                      }`}>
                        {r.status}
                      </span>
                    </td>
                  </tr>
                ))}
                 {rekap.length === 0 && (
                     <tr>
                        <td colSpan={5} className="p-4 text-center text-black">Tidak ada data kehadiran.</td>
                     </tr>
                  )}
              </tbody>
            </table>
          </div>
        </div>
      </section>

      <section className="rounded-lg border bg-white text-card-foreground shadow-sm">
        <div className="flex items-center justify-between p-6">
          <div>
            <h3 className="text-lg font-semibold leading-none tracking-tight">Pengaturan Hari Kerja/Libur</h3>
            <p className="text-sm text-black">Default Sabtu & Minggu libur. Atur bebas di sini.</p>
          </div>
        </div>
        <div className="p-6 pt-0">
          <div className="grid grid-cols-7 gap-2">
            {["Min","Sen","Sel","Rab","Kam","Jum","Sab"].map((d) => (
              <div key={d} className="text-xs text-center font-medium text-blue-700">{d}</div>
            ))}
            {Array(new Date(y, m - 1, 1).getDay()).fill(0).map((_, i) => (
              <div key={`empty-${i}`} className="h-12 rounded-md border bg-muted/30" />
            ))}
            {Array(monthEndDay).fill(0).map((_, i) => {
              const day = i + 1
              const dateStr = `${y}-${String(m).padStart(2, "0")}-${String(day).padStart(2, "0")}`
              const d = new Date(y, m - 1, day)
              const weekend = d.getDay() === 0 || d.getDay() === 6
              const isWorkday = overrideMap[dateStr] !== undefined ? overrideMap[dateStr] : !weekend
              return (
                <div key={dateStr} className={`h-12 rounded-md border flex items-center justify-between px-2 ${isWorkday ? "bg-zinc-50" : "bg-blue-50"}`}>
                  <span className="text-xs font-medium">{day}</span>
                  <form action={setWorkday} className="flex gap-1">
                    <input type="hidden" name="date" value={dateStr} />
                    <input type="hidden" name="isWorkday" value={(!isWorkday).toString()} />
                    <button className={`inline-flex items-center justify-center whitespace-nowrap rounded-md text-[10px] font-medium h-7 px-2 ${isWorkday ? "bg-blue-600 text-white hover:bg-blue-700" : "bg-zinc-200 text-zinc-800 hover:bg-zinc-300"}`}>
                      {isWorkday ? "Jadikan Libur" : "Jadikan Kerja"}
                    </button>
                  </form>
                </div>
              )
            })}
          </div>
        </div>
      </section>
    </div>
  )
}
