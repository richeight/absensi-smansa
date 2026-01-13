"use server"

import { prisma } from "@/lib/prisma"
import { cookies } from "next/headers"
import { verifySession } from "@/lib/auth"
import { addMinutes, isAfter } from "date-fns"

function toDateStr(d: Date) {
  const y = d.getFullYear()
  const m = `${d.getMonth() + 1}`.padStart(2, "0")
  const day = `${d.getDate()}`.padStart(2, "0")
  return `${y}-${m}-${day}`
}

function distanceMeters(lat1: number, lon1: number, lat2: number, lon2: number) {
  const R = 6371000
  const toRad = (x: number) => (x * Math.PI) / 180
  const dLat = toRad(lat2 - lat1)
  const dLon = toRad(lon2 - lon1)
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) *
    Math.sin(dLon / 2) * Math.sin(dLon / 2)
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a))
  return R * c
}

async function getSession() {
  const c = await cookies()
  const token = c.get("session")?.value
  if (!token) return null
  try {
    const s = await verifySession(token)
    return s
  } catch {
    return null
  }
}

export async function clockIn(data: { lat: number; lng: number; photo: string }) {
  const session = await getSession()
  if (!session) return { error: "Tidak terautentikasi" }
  const today = toDateStr(new Date())
  const config = await prisma.systemConfig.findUnique({ where: { id: "config" } })
  const dist = distanceMeters(data.lat, data.lng, config?.officeLat ?? 0, config?.officeLng ?? 0)
  if (dist > (config?.officeRadius ?? 100)) return { error: "Di luar area kantor" }
  const workStart = new Date()
  const [h, m] = (config?.workStartTime ?? "07:00").split(":").map(Number)
  workStart.setHours(h, m, 0, 0)
  const now = new Date()
  const late = isAfter(now, addMinutes(workStart, 5))
  const status = late ? "LATE" : "PRESENT"
  const record = await prisma.attendance.upsert({
    where: { userId_date: { userId: session.userId, date: today } },
    update: { clockInTime: now, clockInPhoto: data.photo, latIn: data.lat, lngIn: data.lng, status },
    create: { userId: session.userId, date: today, clockInTime: now, clockInPhoto: data.photo, latIn: data.lat, lngIn: data.lng, status }
  })
  return { ok: true, record }
}

export async function clockOut(data: { lat: number; lng: number; photo: string }) {
  const session = await getSession()
  if (!session) return { error: "Tidak terautentikasi" }
  const config = await prisma.systemConfig.findUnique({ where: { id: "config" } })
  const dist = distanceMeters(data.lat, data.lng, config?.officeLat ?? 0, config?.officeLng ?? 0)
  if (dist > (config?.officeRadius ?? 100)) return { error: "Di luar area kantor" }
  const today = toDateStr(new Date())
  const record = await prisma.attendance.findUnique({ where: { userId_date: { userId: session.userId, date: today } } })
  if (!record || !record.clockInTime) return { error: "Belum absen masuk" }
  const now = new Date()
  const workEnd = new Date()
  const [eh, em] = (config?.workEndTime ?? "16:00").split(":").map(Number)
  workEnd.setHours(eh, em, 0, 0)
  if (now < workEnd) return { error: "Belum waktunya pulang" }
  const updated = await prisma.attendance.update({
    where: { userId_date: { userId: session.userId, date: today } },
    data: { clockOutTime: now, clockOutPhoto: data.photo, latOut: data.lat, lngOut: data.lng, status: record.status === "PRESENT" || record.status === "LATE" ? record.status : "NO_CLOCK_OUT" }
  })
  return { ok: true, record: updated }
}

export async function getToday() {
  const session = await getSession()
  if (!session) return null
  const today = toDateStr(new Date())
  const record = await prisma.attendance.findUnique({ where: { userId_date: { userId: session.userId, date: today } } })
  return record
}

export async function getRecent() {
  const session = await getSession()
  if (!session) return []
  const records = await prisma.attendance.findMany({
    where: { userId: session.userId },
    orderBy: { date: "desc" },
    take: 30
  })
  return records
}

export async function getByDate(date: string) {
  const session = await getSession()
  if (!session) return null
  const record = await prisma.attendance.findUnique({
    where: { userId_date: { userId: session.userId, date } }
  })
  return record
}

export async function getMonth(year: number, month: number) {
  const session = await getSession()
  if (!session) return []
  const start = `${year}-${String(month).padStart(2, "0")}-01`
  const endDate = new Date(year, month, 0).getDate()
  const end = `${year}-${String(month).padStart(2, "0")}-${String(endDate).padStart(2, "0")}`
  const records = await prisma.attendance.findMany({
    where: { userId: session.userId, date: { gte: start, lte: end } },
    orderBy: { date: "asc" }
  })
  return records
}

export async function getUserInfo() {
  const session = await getSession()
  if (!session) return null
  return { name: session.name, nip: session.nip }
}
