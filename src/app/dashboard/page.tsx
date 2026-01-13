"use client"
import { useEffect, useRef, useState } from "react"
import { useRouter } from "next/navigation"
import { clockIn, clockOut, getToday, getRecent, getMonth, getByDate, getUserInfo } from "./actions"
import type { Attendance } from "@prisma/client"

function useCamera() {
  const videoRef = useRef<HTMLVideoElement | null>(null)
  const [ready, setReady] = useState(false)
  useEffect(() => {
    let stream: MediaStream
    let onLoaded: (() => void) | null = null
    const v = videoRef.current
    navigator.mediaDevices.getUserMedia({ video: { facingMode: "user" } }).then(s => {
      stream = s
      if (v) {
        v.muted = true
        v.srcObject = stream
        v.load()
        onLoaded = () => {
          const p = v.play()
          if (p && typeof p.then === "function") {
            p.then(() => setReady(true)).catch(() => setReady(true))
          } else {
            setReady(true)
          }
        }
        v.addEventListener("canplay", onLoaded, { once: true })
      }
    }).catch(() => {})
    return () => {
      if (v && onLoaded) {
        v.removeEventListener("canplay", onLoaded)
      }
      stream?.getTracks().forEach(t => t.stop())
    }
  }, [])
  const capture = () => {
    const video = videoRef.current
    if (!video) return ""
    const canvas = document.createElement("canvas")
    canvas.width = 480
    canvas.height = 480
    const ctx = canvas.getContext("2d")
    if (!ctx) return ""
    ctx.drawImage(video, 0, 0, canvas.width, canvas.height)
    return canvas.toDataURL("image/jpeg", 0.7)
  }
  return { videoRef, ready, capture }
}

export default function DashboardPage() {
  const { videoRef, ready, capture } = useCamera()
  const [today, setToday] = useState<Attendance | null>(null)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const now = new Date()
  const [year, setYear] = useState(now.getFullYear())
  const [month, setMonth] = useState(now.getMonth() + 1)
  const [monthRecords, setMonthRecords] = useState<Record<string, Attendance>>({})
  const [selectedDate, setSelectedDate] = useState<string | null>(null)
  const [selectedRecord, setSelectedRecord] = useState<Attendance | null>(null)
  const [recent, setRecent] = useState<Attendance[]>([])
  const [user, setUser] = useState<{ name: string; nip: string } | null>(null)
  const router = useRouter()

  useEffect(() => {
    getUserInfo().then(userInfo => {
      if (!userInfo) {
        router.push("/login")
      } else {
        setUser(userInfo)
        getToday().then(setToday)
        getRecent().then(setRecent)
        getMonth(year, month).then((recs) => {
          const map: Record<string, Attendance> = {}
          for (const r of recs) map[r.date] = r
          setMonthRecords(map)
        })
      }
    })
  }, [router, year, month])
  useEffect(() => {
    getMonth(year, month).then((recs) => {
      const map: Record<string, Attendance> = {}
      for (const r of recs) map[r.date] = r
      setMonthRecords(map)
    })
  }, [year, month])

  async function getPosition(): Promise<{ lat: number; lng: number }> {
    return new Promise((resolve, reject) => {
      navigator.geolocation.getCurrentPosition(
        (pos) => resolve({ lat: pos.coords.latitude, lng: pos.coords.longitude }),
        (err) => reject(err),
        { enableHighAccuracy: true, timeout: 10000 }
      )
    })
  }

  async function doClockIn() {
    setLoading(true)
    setError(null)
    try {
      const photo = capture()
      const pos = await getPosition()
      const res = await clockIn({ lat: pos.lat, lng: pos.lng, photo })
      if (res.error) setError(res.error)
      setToday(await getToday())
      setRecent(await getRecent())
    } catch {
      setError("Gagal mengambil lokasi atau kamera")
    } finally {
      setLoading(false)
    }
  }

  async function doClockOut() {
    setLoading(true)
    setError(null)
    try {
      const photo = capture()
      const pos = await getPosition()
      const res = await clockOut({ lat: pos.lat, lng: pos.lng, photo })
      if (res.error) setError(res.error)
      setToday(await getToday())
      setRecent(await getRecent())
    } catch {
      setError("Gagal mengambil lokasi atau kamera")
    } finally {
      setLoading(false)
    }
  }

  return (
    <div className="space-y-6">
      {user && (
        <div className="bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 p-6 rounded-lg shadow-sm">
           <h2 className="text-2xl font-bold tracking-tight text-blue-900 dark:text-blue-100">Halo, {user.name}</h2>
           <p className="text-zinc-500 dark:text-zinc-400 mt-1">NIP: {user.nip}</p>
        </div>
      )}
      <div className="grid gap-6 md:grid-cols-2 lg:grid-cols-3">
        <div className="col-span-1 lg:col-span-1 space-y-6">
          <div className="rounded-lg border bg-white dark:bg-zinc-900 text-card-foreground dark:text-zinc-100 shadow-sm">
            <div className="flex flex-col space-y-1.5 p-6">
              <h3 className="text-2xl font-semibold leading-none tracking-tight">Absensi</h3>
              <p className="text-sm text-black dark:text-zinc-400">Silakan ambil foto selfie untuk absen.</p>
            </div>
            <div className="p-6 pt-0">
              <div className="relative aspect-square w-full overflow-hidden rounded-lg border bg-zinc-100 dark:bg-zinc-800">
                <video
                  ref={videoRef}
                  className="h-full w-full object-cover"
                  playsInline
                  muted
                />
                {!ready && (
                  <div className="absolute inset-0 flex items-center justify-center bg-zinc-100 dark:bg-zinc-800 text-zinc-400 dark:text-zinc-500">
                    Memuat Kamera...
                  </div>
                )}
              </div>
              {error && (
                <div className="mt-4 p-3 text-sm text-red-500 bg-red-50 dark:bg-red-900/30 border border-red-200 dark:border-red-900 rounded-md">
                  {error}
                </div>
              )}
            </div>
             <div className="flex items-center p-6 pt-0 gap-3">
              <button
                onClick={doClockIn}
                disabled={loading || !!today?.clockInTime}
                className="inline-flex items-center justify-center whitespace-nowrap rounded-md text-sm font-medium ring-offset-background transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 focus-visible:ring-offset-2 disabled:pointer-events-none disabled:opacity-50 bg-blue-600 text-white hover:bg-blue-700 h-10 px-4 py-2 w-full"
              >
                {loading ? "..." : today?.clockInTime ? "Sudah Absen Masuk" : "Absen Masuk"}
              </button>
              <button
                onClick={doClockOut}
                disabled={loading || !today?.clockInTime || !!today?.clockOutTime}
                className="inline-flex items-center justify-center whitespace-nowrap rounded-md text-sm font-medium ring-offset-background transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 focus-visible:ring-offset-2 disabled:pointer-events-none disabled:opacity-50 border border-input bg-background dark:bg-zinc-800 hover:bg-blue-50 dark:hover:bg-blue-900/30 hover:text-blue-700 dark:hover:text-blue-400 h-10 px-4 py-2 w-full"
              >
                {loading ? "..." : today?.clockOutTime ? "Sudah Absen Pulang" : "Absen Pulang"}
              </button>
            </div>
          </div>
          <div className="rounded-lg border bg-white dark:bg-zinc-900 text-card-foreground dark:text-zinc-100 shadow-sm">
            <div className="flex flex-col space-y-1.5 p-6">
              <h3 className="text-lg font-semibold leading-none tracking-tight">Status Hari Ini</h3>
            </div>
            <div className="p-6 pt-0 grid gap-4">
              <div className="flex items-center justify-between">
                <span className="text-sm font-medium">Masuk</span>
                <span className="text-sm text-black dark:text-zinc-300">{today?.clockInTime ? new Date(today.clockInTime).toLocaleTimeString("id-ID") : "-"}</span>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-sm font-medium">Pulang</span>
                <span className="text-sm text-black dark:text-zinc-300">{today?.clockOutTime ? new Date(today.clockOutTime).toLocaleTimeString("id-ID") : "-"}</span>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-sm font-medium">Status</span>
                <span className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-xs font-semibold transition-colors focus:outline-none focus:ring-2 focus:ring-ring focus:ring-offset-2 ${
                  today?.status === "PRESENT" ? "border-transparent bg-green-500 text-white hover:bg-green-500/80" :
                  today?.status === "LATE" ? "border-transparent bg-yellow-500 text-white hover:bg-yellow-500/80" :
                  "border-transparent bg-zinc-500 text-white hover:bg-zinc-500/80"
                }`}>
                  {today?.status || "BELUM ABSEN"}
                </span>
              </div>
            </div>
          </div>
        </div>

        <div className="col-span-1 lg:col-span-2">
          <div className="rounded-lg border bg-white dark:bg-zinc-900 text-card-foreground dark:text-zinc-100 shadow-sm h-full">
            <div className="flex items-center justify-between p-6">
              <div>
                <h3 className="text-2xl font-semibold leading-none tracking-tight">Kalender Kehadiran</h3>
                <p className="text-sm text-black dark:text-zinc-400">Klik tanggal untuk melihat detail.</p>
              </div>
            </div>
            <div className="p-6 pt-0">
              <div className="grid grid-cols-7 gap-2">
                {["Min","Sen","Sel","Rab","Kam","Jum","Sab"].map((d) => (
                  <div key={d} className="text-xs text-center font-medium text-blue-700 dark:text-blue-400">{d}</div>
                ))}
                {Array(new Date(year, month - 1, 1).getDay()).fill(0).map((_, i) => (
                  <div key={`empty-${i}`} className="h-16 rounded-md border bg-muted/30 dark:bg-zinc-800/30" />
                ))}
                {Array(new Date(year, month, 0).getDate()).fill(0).map((_, i) => {
                  const day = i + 1
                  const dateStr = `${year}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`
                  const d = new Date(year, month - 1, day)
                  const isWeekend = d.getDay() === 0 || d.getDay() === 6
                  const rec = monthRecords[dateStr]
                  const now = new Date()
                  now.setHours(0,0,0,0)
                  const isPast = d < now
                  let status = rec?.status
                  if (rec && rec.status === "LATE" && !rec.clockOutTime && isPast) {
                    status = "NO_CLOCK_OUT"
                  }
                  if (!status) {
                    if (!isWeekend && isPast) status = "A"
                    else if (isWeekend) status = "LIBUR"
                    else status = "-"
                  }
                  
                  const statusColor =
                    status === "PRESENT" ? "bg-green-100 text-green-700 border-green-200 dark:bg-green-900/30 dark:text-green-400 dark:border-green-800" :
                    status === "LATE" ? "bg-yellow-100 text-yellow-700 border-yellow-200 dark:bg-yellow-900/30 dark:text-yellow-400 dark:border-yellow-800" :
                    status === "NO_CLOCK_OUT" ? "bg-orange-100 text-orange-700 border-orange-200 dark:bg-orange-900/30 dark:text-orange-400 dark:border-orange-800" :
                    status === "S" || status === "CAP" ? "bg-purple-100 text-purple-700 border-purple-200 dark:bg-purple-900/30 dark:text-purple-400 dark:border-purple-800" :
                    status === "LIBUR" ? "bg-blue-50 text-blue-500 border-blue-200 dark:bg-blue-900/30 dark:text-blue-400 dark:border-blue-800" :
                    status === "A" ? "bg-red-100 text-red-700 border-red-200 dark:bg-red-900/30 dark:text-red-400 dark:border-red-800" :
                    "bg-zinc-50 text-zinc-600 border-zinc-200 dark:bg-zinc-800 dark:text-zinc-400 dark:border-zinc-700"
                  return (
                    <button
                      key={dateStr}
                      onClick={async () => {
                        setSelectedDate(dateStr)
                        const r = await getByDate(dateStr)
                        // Inject simulated status if needed
                        if (!r && status === "A") {
                             setSelectedRecord({ status: "A", date: dateStr } as Attendance)
                        } else {
                             setSelectedRecord(r)
                        }
                      }}
                      className={`h-16 rounded-md border flex flex-col items-center justify-center gap-1 ${statusColor} hover:ring-2 hover:ring-blue-600`}
                    >
                      <span className="text-sm font-semibold">{day}</span>
                      <span className="text-[10px]">
                        {status === "A" ? "A" : status === "LIBUR" ? "OFF" : status === "NO_CLOCK_OUT" ? "TAP" : status === "-" ? "-" : status}
                      </span>
                    </button>
                  )
                })}
              </div>
              {selectedDate && (
                <div className="mt-6 rounded-lg border p-4 dark:border-zinc-700">
                  <div className="flex items-center justify-between">
                    <p className="text-sm font-medium text-blue-700 dark:text-blue-400">Detail {new Date(selectedDate).toLocaleDateString("id-ID", { day: "numeric", month: "long", year: "numeric" })}</p>
                  </div>
                  <div className="mt-3 grid grid-cols-2 gap-4 text-sm">
                    <div>
                      <p className="font-medium">Masuk</p>
                      <p className="text-black dark:text-zinc-300">{selectedRecord?.clockInTime ? new Date(selectedRecord.clockInTime).toLocaleTimeString("id-ID", { hour: "2-digit", minute: "2-digit" }) : "-"}</p>
                    </div>
                    <div>
                      <p className="font-medium">Pulang</p>
                      <p className="text-black dark:text-zinc-300">{selectedRecord?.clockOutTime ? new Date(selectedRecord.clockOutTime).toLocaleTimeString("id-ID", { hour: "2-digit", minute: "2-digit" }) : "-"}</p>
                    </div>
                    <div className="col-span-2">
                      <p className="font-medium">Status</p>
                      <p className="text-black dark:text-zinc-300">{selectedRecord?.status === "NO_CLOCK_OUT" ? "TAP" : selectedRecord?.status === "LIBUR" ? "OFF" : selectedRecord?.status || "-"}</p>
                    </div>
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  )
}
