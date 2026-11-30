import type { Metadata, Viewport } from "next"
import "./globals.css"

export const metadata: Metadata = {
  title: "Noctorium Listen Together",
  description: "Hear the same music at the same moment, with a Noctorium account.",
  robots: { index: false },
}

export const viewport: Viewport = { themeColor: "#08070c" }

export default function Layout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  )
}
