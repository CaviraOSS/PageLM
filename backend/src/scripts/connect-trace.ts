import { readFile, writeFile } from 'fs/promises'
import path from 'path'
import { connectTrace, setEnvValues } from '../utils/llm/traceConnect'

// Run with `npm run connect:trace`: asks Trace Engine for a key and saves it in .env.
async function main() {
  const envPath = path.resolve(process.cwd(), '.env')
  await readFile(envPath).catch(() => {
    throw new Error('No .env file here yet. Run `cp .env.example .env`, then try again.')
  })

  const controller = new AbortController()
  const { signal } = controller
  process.once('SIGINT', () => controller.abort())
  process.once('SIGTERM', () => controller.abort())

  console.log('Connect Trace: asking Trace Engine for a key. Press Ctrl+C to cancel.')
  const connection = await connectTrace({
    signal,
    onCode: (code) => {
      console.log(`\n  Your code: ${code}\n`)
      console.log('Check that Trace Engine shows the same code, then approve it there.')
    },
  })
  // Read again, so edits made to .env while waiting are kept.
  const current = connection && (await readFile(envPath, 'utf8'))
  if (!connection || current === null || signal.aborted) {
    console.log('\nCancelled. Nothing was saved.')
    process.exitCode = 130
    return
  }
  await writeFile(envPath, setEnvValues(current, {
    TRACE_ENGINE_API_KEY: connection.apiKey,
    TRACE_ENGINE_BASE_URL: `"${connection.baseUrl}"`,
  }))
  console.log('Connected. The address and key are saved in .env.')
  if (!/^LLM_PROVIDER=["']?trace-?engine\b/m.test(current)) console.log('To use it, set LLM_PROVIDER=traceengine in .env and restart PageLM.')
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : 'Could not connect to Trace Engine.')
  process.exitCode = 1
})
