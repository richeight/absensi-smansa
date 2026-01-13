"use client"
import * as React from "react"
import jsPDF from "jspdf"
import autoTable from "jspdf-autotable"

interface UserInfo {
  id: string
  name: string
  nip?: string
}

interface MonthRecord {
  userId: string
  date: string
  status: string
  clockInTime?: Date | null
  clockOutTime?: Date | null
}

interface Props {
  users: UserInfo[]
  monthRecords: MonthRecord[]
  year: number
  month: number
  overrideMap: Record<string, boolean>
}

export function DownloadPdf({ users, monthRecords, year, month, overrideMap, personal }: Props & { personal?: boolean }) {
  const [selectedUserId, setSelectedUserId] = React.useState(users[0]?.id ?? "")
  const download = async () => {
    const doc = new jsPDF(personal ? "p" : "l", "mm", "a4")
    const pageWidth = doc.internal.pageSize.getWidth()
    const margin = 10
    const titleFontSize = personal ? 14 : 18
    const secondaryFontSize = personal ? 10 : 12
    const textHeight = titleFontSize * 0.35

    // Load logo from public folder
    async function loadLogo(): Promise<string | null> {
      try {
        const res = await fetch("/logo-smansa.png")
        if (!res.ok) return null
        const blob = await res.blob()
        return await new Promise((resolve) => {
          const reader = new FileReader()
          reader.onloadend = () => resolve(String(reader.result))
          reader.readAsDataURL(blob)
        })
      } catch {
        return null
      }
    }

    const logoDataUrl = await loadLogo()

    // Header: Left logo + school name, Center "Rekap Absensi Karyawan", Right Month Year or personal info
    doc.setFontSize(titleFontSize)
    const headerY = margin + textHeight
    if (logoDataUrl) {
      const logoSize = textHeight + (personal ? 2 : 4)
      doc.addImage(logoDataUrl, "PNG", margin, margin, logoSize, logoSize)
      if (!personal) {
        doc.text("SMA Negeri 1 Rembang", margin + logoSize + 4, headerY)
      }
    } else {
      if (!personal) {
        doc.text("SMA Negeri 1 Rembang", margin, headerY)
      }
    }
    // Center title
    const centerTitle = "Rekap Absensi Karyawan"
    const centerX = pageWidth / 2
    doc.text(centerTitle, centerX, headerY, { align: "center" })
    // Right side: month/year or personal info
    doc.setFontSize(secondaryFontSize)
    if (personal) {
      const user = users.find(u => u.id === selectedUserId)
      if (user) {
        doc.text(`${user.name}`, pageWidth - margin, headerY - 3, { align: "right" })
        if (user.nip) {
          doc.text(`NIP: ${user.nip}`, pageWidth - margin, headerY + 3, { align: "right" })
        }
      }
    } else {
      const monthStr = new Date(year, month - 1, 1).toLocaleString("id-ID", { month: "long", year: "numeric" })
      doc.text(monthStr, pageWidth - margin, headerY, { align: "right" })
    }

    const daysInMonth = new Date(year, month, 0).getDate()
    const head = personal
      ? [["No", "Tanggal (Hari)", "Jam Masuk", "Jam Pulang", "Status"]]
      : [["Nama", ...Array.from({ length: daysInMonth }, (_, i) => String(i + 1)), "H", "A", "S", "CAP", "T", "TAP", "L"]]

    let totalsPersonal: { totalH: number; totalA: number; totalS: number; totalCAP: number; totalT: number; totalTAP: number; totalOFF: number } | null = null
    const body = personal
      ? (() => {
          const rows: (string | number)[][] = []
          let counter = 1
          let totalH = 0
          let totalA = 0
          let totalS = 0
          let totalCAP = 0
          let totalT = 0
          let totalTAP = 0
          let totalOFF = 0
          for (let i = 1; i <= daysInMonth; i++) {
            const dateStr = `${year}-${String(month).padStart(2, "0")}-${String(i).padStart(2, "0")}`
            const d = new Date(year, month - 1, i)
            const rec = monthRecords.find(r => r.userId === selectedUserId && r.date === dateStr)
            const now = new Date()
            now.setHours(0,0,0,0)
            const isPast = d < now
            const isWeekend = d.getDay() === 0 || d.getDay() === 6
            const isWorkday = overrideMap[dateStr] !== undefined ? overrideMap[dateStr] : !isWeekend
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
            let statusShort = "-"
            if (status === "PRESENT") statusShort = "H"
            else if (status === "LATE") statusShort = "T"
            else if (status === "NO_CLOCK_OUT") statusShort = "TAP"
            else if (status === "LIBUR" || status === "L") statusShort = "OFF"
            else if (status === "A") statusShort = "A"
            else if (status === "S") statusShort = "S"
            else if (status === "CAP") statusShort = "CAP"
            const dayName = d.toLocaleDateString("id-ID", { weekday: "short" })
            rows.push([
              counter++,
              `${dateStr} (${dayName})`,
              rec?.clockInTime ? new Date(rec.clockInTime).toLocaleTimeString("id-ID", { hour: "2-digit", minute: "2-digit" }) : "-",
              rec?.clockOutTime ? new Date(rec.clockOutTime).toLocaleTimeString("id-ID", { hour: "2-digit", minute: "2-digit" }) : "-",
              statusShort
            ])
            if (statusShort === "H") totalH++
            if (statusShort === "A") totalA++
            if (statusShort === "S") totalS++
            if (statusShort === "CAP") totalCAP++
            if (statusShort === "T") totalT++
            if (statusShort === "TAP") totalTAP++
            if (statusShort === "OFF") totalOFF++
          }
          totalsPersonal = { totalH, totalA, totalS, totalCAP, totalT, totalTAP, totalOFF }
          return rows
        })()
      : users.map((u: UserInfo) => {
        const row: (string | number)[] = [u.name]
        let totalH = 0
          let totalA = 0
          let totalS = 0
          let totalCAP = 0
          let totalT = 0
          let totalTAP = 0
          let totalL = 0
          for (let i = 1; i <= daysInMonth; i++) {
            const dateStr = `${year}-${String(month).padStart(2, "0")}-${String(i).padStart(2, "0")}`
            const d = new Date(year, month - 1, i)
            const isWeekend = d.getDay() === 0 || d.getDay() === 6
            const isWorkday = overrideMap[dateStr] !== undefined ? overrideMap[dateStr] : !isWeekend
            
            const rec = monthRecords.find(r => r.userId === u.id && r.date === dateStr)
            
            const now = new Date()
            now.setHours(0,0,0,0)
            const isPast = d < now
    
            let status = rec?.status
            if (rec && rec.status === "LATE" && !rec.clockOutTime && isPast) {
              status = "NO_CLOCK_OUT"
            }
            if (!status) {
                 if (isWorkday) {
                     status = isPast ? "A" : "-"
                 } else {
                     status = "L"
                 }
            }
            
            if (status === "PRESENT") status = "H"
            else if (status === "LATE") status = "T"
            else if (status === "NO_CLOCK_OUT") status = "TAP"
            else if (status === "LIBUR") status = "L"
            else if (status === "A") status = "A"
            else if (status === "S") status = "S"
            else if (status === "CAP") status = "CAP"
            
            row.push(status)
            if (status === "H") totalH++
            if (status === "A") totalA++
            if (status === "S") totalS++
            if (status === "CAP") totalCAP++
            if (status === "T") totalT++
            if (status === "TAP") totalTAP++
            if (status === "L") totalL++
          }
          row.push(totalH, totalA, totalS, totalCAP, totalT, totalTAP, totalL)
          return row
        })

    const tableResult = autoTable(doc, {
      head,
      body,
      startY: margin + textHeight + 8,
      styles: { fontSize: personal ? 9 : 8, cellPadding: 1.5 },
      headStyles: { fillColor: [29, 78, 216] }, // Blue-700
    })

    // If personal, render totals row below the table
    if (personal && totalsPersonal) {
      const afterY = (doc as unknown as { lastAutoTable?: { finalY: number } }).lastAutoTable?.finalY ?? (margin + textHeight + 20)
      autoTable(doc, {
        head: [["H", "A", "S", "CAP", "T", "TAP", "OFF"]],
        body: [[totalsPersonal.totalH, totalsPersonal.totalA, totalsPersonal.totalS, totalsPersonal.totalCAP, totalsPersonal.totalT, totalsPersonal.totalTAP, totalsPersonal.totalOFF]],
        startY: afterY + 6,
        styles: { fontSize: 9, cellPadding: 1.5 },
        headStyles: { fillColor: [29, 78, 216] },
      })
    }

    // Legend at bottom
    const afterTableY = (doc as unknown as { lastAutoTable?: { finalY: number } }).lastAutoTable?.finalY ?? (margin + textHeight + 20)
    doc.setFontSize(personal ? 8 : 10)
    const legendY = afterTableY + 8
    doc.text("Legenda:", margin, legendY)
    if (personal) {
      const items = [
        "H = Hadir",
        "A = Absen",
        "S = Cuti Sakit",
        "CAP = Cuti Alasan Penting",
        "T = Telat",
        "TAP = Tidak Absen Pulang",
        "OFF = Libur",
      ]
      const rows = 3
      const gapY = 5
      const colWidth = 60
      items.forEach((text, i) => {
        const row = i % rows
        const col = Math.floor(i / rows)
        const x = margin + col * colWidth
        const y = legendY + gapY * (row + 1)
        doc.text(text, x, y)
      })
    } else {
      doc.text("H = Hadir", margin + 22, legendY)
      doc.text("A = Absen", margin + 50, legendY)
      doc.text("S = Cuti Sakit", margin + 78, legendY)
      doc.text("CAP = Cuti Alasan Penting", margin + 120, legendY)
      doc.text("T = Telat", margin + 180, legendY)
      doc.text("TAP = Tidak Absen Pulang", margin + 210, legendY)
      doc.text("OFF = Libur", margin + 260, legendY)
    }

    if (personal) {
      const user = users.find(u => u.id === selectedUserId)
      const monthName = new Date(year, month - 1, 1).toLocaleString("id-ID", { month: "long" })
      const namePart = (user?.name ?? "karyawan").replace(/\s+/g, "_")
      const nipPart = user?.nip ? `_${user.nip}` : ""
      const fileName = `${namePart}${nipPart}_${monthName}_${year}`.replace(/\s+/g, "_")
      doc.save(`${fileName}.pdf`)
    } else {
      doc.save(`rekap-absensi-${year}-${month}.pdf`)
    }
  }

  return personal ? (
    <div className="flex items-center gap-2">
      <select
        value={selectedUserId}
        onChange={(e) => setSelectedUserId(e.target.value)}
        className="h-8 rounded-md border border-input bg-transparent px-2 text-xs text-black dark:text-white"
      >
        {users.map((u: UserInfo) => (
          <option key={u.id} value={u.id}>{u.name}{u.nip ? ` (${u.nip})` : ""}</option>
        ))}
      </select>
      <button
        onClick={download}
        className="inline-flex items-center justify-center whitespace-nowrap rounded-md text-xs font-medium ring-offset-background transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 focus-visible:ring-offset-2 disabled:pointer-events-none disabled:opacity-50 bg-green-600 text-white hover:bg-green-700 h-8 px-3"
      >
        Download PDF Personal
      </button>
    </div>
  ) : (
    <button
      onClick={download}
      className="inline-flex items-center justify-center whitespace-nowrap rounded-md text-xs font-medium ring-offset-background transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 focus-visible:ring-offset-2 disabled:pointer-events-none disabled:opacity-50 bg-green-600 text-white hover:bg-green-700 h-8 px-3"
    >
      Download PDF
    </button>
  )
}
