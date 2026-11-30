// Runs the service on this computer with a database of its own, in .local/db, against a local account server
// (`npm run dev:local` in noctorium-account-server), so no real account is touched while it is being made.
import { mkdirSync } from "node:fs"
import { spawn } from "node:child_process"
import { join } from "node:path"

const folder = join(process.cwd(), ".local")
mkdirSync(folder, { recursive: true })
const env = { ...process.env, NOCTORIUM_LOCAL_DB: join(folder, "db"), ACCOUNT_URL: process.env.ACCOUNT_URL ?? "http://localhost:3000" }
delete env.DATABASE_URL
const next = spawn(process.execPath, [join("node_modules", "next", "dist", "bin", "next"), "dev", "-p", process.env.PORT ?? "3300"], { env, stdio: "inherit" })
next.on("exit", (code) => process.exit(code ?? 0))
