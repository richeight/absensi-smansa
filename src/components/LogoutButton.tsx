"use client"
import { logout } from "@/app/actions"

export function LogoutButton() {
  return (
    <button
      onClick={() => logout()}
      className="text-sm font-medium hover:underline underline-offset-4 text-red-600 cursor-pointer"
    >
      Logout
    </button>
  )
}
