import { readFileSync } from "node:fs"
import { join } from "node:path"
import { neon } from "@neondatabase/serverless"

/** A tagged template whose values are bound parameters, answering with plain rows. */
export type Sql = (strings: TemplateStringsArray, ...values: unknown[]) => Promise<Record<string, any>[]>

// On globalThis: next dev loads this file once per route, and two PGlites must not open one folder.
const kept = globalThis as { noctoriumSql?: Sql }

export function db(): Sql {
  return (kept.noctoriumSql ??= process.env.NOCTORIUM_LOCAL_DB ? local(process.env.NOCTORIUM_LOCAL_DB) : remote())
}

function remote(): Sql {
  const url = process.env.DATABASE_URL
  if (!url) throw new Error("DATABASE_URL is not set; add a Neon database to the Vercel project.")
  return neon(url) as unknown as Sql
}

/** Postgres inside this process, for running and testing with no Neon. Never reached on a deployment. */
export function local(folder: string): Sql {
  type Pg = { query(text: string, params: unknown[]): Promise<{ rows: Record<string, any>[] }>; exec(text: string): Promise<unknown> }
  let ready: Promise<Pg> | undefined
  const open = () =>
    (ready ??= (async () => {
      const { PGlite } = await import("@electric-sql/pglite")
      const pg = new PGlite(folder) as unknown as Pg
      await pg.exec(readFileSync(join(process.cwd(), "db", "schema.sql"), "utf8"))
      return pg
    })())
  return async (strings, ...values) =>
    (await (await open()).query(strings.reduce((text, part, i) => `${text}$${i}${part}`), values)).rows
}
