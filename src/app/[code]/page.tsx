import { notFound } from "next/navigation"
import { cleanCode } from "@/lib/room"
import { Listen } from "../listen"

export default async function Page({ params }: { params: Promise<{ code: string }> }) {
  const code = cleanCode((await params).code)
  if (!code) notFound()
  return <Listen code={code} />
}
