import { notFound } from "next/navigation"
import { cleanCode } from "@/lib/room"
import { Party } from "../party"

export const metadata = { title: "Add songs to the party — Noctorium" }

export default async function Page({ params }: { params: Promise<{ code: string }> }) {
  const code = cleanCode((await params).code)
  if (!code) notFound()
  return <Party code={code} />
}
