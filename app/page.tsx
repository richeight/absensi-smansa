import Link from "next/link";

export default function Home() {
  return (
    <div className="py-8 space-y-4">
      <h1 className="text-2xl font-semibold">Absensi Karyawan</h1>
      <p className="text-sm text-zinc-600">Silakan login untuk mulai absen.</p>
      <div className="flex gap-2">
        <Link href="/login" className="rounded-md bg-black text-white px-3 py-2 text-sm">Login</Link>
        <Link href="/dashboard" className="rounded-md border px-3 py-2 text-sm">Dashboard</Link>
        <Link href="/admin" className="rounded-md border px-3 py-2 text-sm">Admin</Link>
      </div>
    </div>
  );
}
