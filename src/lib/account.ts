import { createHash } from "node:crypto"
import type { User } from "./store.ts"

/**
 * Who is asking, by asking the account server: this service holds no accounts, no passwords and no signing key, so
 * it can neither make a sign-in nor be where one is stolen from.
 *
 * An app sends its account token as a bearer header. A browser sends the cookie account.noctorium.xyz set for every
 * noctorium.xyz site, or the one this site set when it was signed in with a code.
 */
export const accountServer = () => process.env.ACCOUNT_URL ?? "https://account.noctorium.xyz"

export const COOKIE = "noctorium_listen"
const SHARED_COOKIE = "noctorium_session"

/** How long an answer is believed: a sign-out elsewhere is noticed within this. */
const BELIEVED_MS = 60_000
const MOST_KEPT = 2_000

const known = new Map<string, { user: User | null; until: number }>()

export class AccountsDown extends Error {}

function cookie(request: Request, name: string): string | undefined {
  return request.headers
    .get("cookie")
    ?.split(";")
    .map((part) => part.trim())
    .find((part) => part.startsWith(`${name}=`))
    ?.slice(name.length + 1)
}

export function tokensIn(request: Request): string[] {
  const bearer = /^bearer\s+(\S+)$/i.exec(request.headers.get("authorization") ?? "")?.[1]
  // An app says who it is; a cookie never speaks over it.
  if (bearer) return [bearer]
  return [cookie(request, COOKIE), cookie(request, SHARED_COOKIE)].filter((t): t is string => !!t)
}

export async function whoIs(request: Request): Promise<User | null> {
  for (const token of tokensIn(request)) {
    const user = await userOf(token)
    if (user) return user
  }
  return null
}

async function userOf(token: string): Promise<User | null> {
  if (token.length > 4_000) return null
  // Kept by its hash, so a heap dump is not a list of sign-ins.
  const key = createHash("sha256").update(token).digest("base64url")
  const kept = known.get(key)
  if (kept && kept.until > Date.now()) return kept.user
  let user: User | null
  try {
    const reply = await fetch(`${accountServer()}/api/auth/me`, {
      headers: { authorization: `Bearer ${token}` },
      cache: "no-store",
      signal: AbortSignal.timeout(8_000),
    })
    if (reply.status === 401) user = null
    else if (!reply.ok) throw new Error(`the account server said ${reply.status}`)
    else {
      const me = (await reply.json()).user
      const id = Number(me?.id)
      if (!Number.isSafeInteger(id) || id <= 0) throw new Error("the account server named nobody")
      user = { id, name: String(me.displayName || "Listener").slice(0, 80), avatar: avatar(me.avatarUrl) }
    }
  } catch (error) {
    // The account server being away for a moment does not empty every room.
    if (kept?.user) return kept.user
    throw new AccountsDown(error instanceof Error ? error.message : String(error))
  }
  if (known.size >= MOST_KEPT) known.clear()
  known.set(key, { user, until: Date.now() + BELIEVED_MS })
  return user
}

const avatar = (value: unknown) => {
  if (typeof value !== "string" || !value) return null
  try {
    return new URL(value, accountServer()).toString()
  } catch {
    return null
  }
}

export const signInCookie = (token: string) =>
  `${COOKIE}=${token}; Path=/; Max-Age=${60 * 60 * 24 * 90}; HttpOnly; SameSite=Lax${process.env.NODE_ENV === "production" ? "; Secure" : ""}`

export const clearedCookie = () => signInCookie("").replace(/Max-Age=\d+/, "Max-Age=0")
