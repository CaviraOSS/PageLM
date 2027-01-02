import fs from "fs"
import path from "path"

type M = Record<string, any>

const dir = path.join(process.cwd(), "storage", "agents")

const fileOf = (sid: string) => path.join(dir, `${sid}.json`)

export const load = (sid?: string) => {
  if (!sid) return {}
  if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true })
  const f = fileOf(sid)
  return fs.existsSync(f) ? JSON.parse(fs.readFileSync(f, "utf8")) : {}
}

export const save = (sid?: string, m?: M) => {
  if (!sid) return
  if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true })
  fs.writeFileSync(fileOf(sid), JSON.stringify(m || {}, null, 0))
}

export type LongMemoryOptions = {
  store?: "sqlite"
  db_path?: string
  tenant_id?: string
  user_id?: string
}

export type LongMemoryProvider = {
  ingest: (input: { user_id: string; text: string }) => Promise<any>
  recall: (input: { text: string; mode?: "strict" }) => Promise<any>
  close: () => Promise<void>
}

export const createLongMemoryProvider = async (
  options: LongMemoryOptions = {},
): Promise<LongMemoryProvider> => {
  let createMemory: (opts?: LongMemoryOptions) => Promise<any>
  try {
    ;({ createMemory } = await import("longmemory"))
  } catch (err) {
    throw new Error(
      "LongMemory is an optional dependency. Install it with `npm install longmemory` to enable the LongMemory memory provider.",
      { cause: err },
    )
  }
  const memory = Object.keys(options).length > 0
    ? await createMemory(options)
    : await createMemory()
  return {
    ingest: (input) => memory.ingest(input),
    recall: (input) => memory.recall(input),
    close: () => memory.close(),
  }
}