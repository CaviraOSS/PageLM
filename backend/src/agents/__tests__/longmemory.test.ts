import { describe, it, expect } from 'vitest'
import { createLongMemoryProvider } from '../memory'

describe('LongMemory memory provider', () => {
  it('ingests and recalls memories through the installed longmemory package', async () => {
    const memory = await createLongMemoryProvider()
    try {
      const ingested = await memory.ingest({
        user_id: 'alice',
        text: 'I prefer TypeScript',
      })
      expect(ingested).toBeDefined()

      const result = await memory.recall({
        text: 'What language?',
        mode: 'strict',
      })
      expect(result.context.text).toContain('TypeScript')
    } finally {
      await memory.close()
    }
  })

  it('passes verified options to longmemory', async () => {
    const memory = await createLongMemoryProvider({ user_id: 'alice' })
    try {
      const ingested = await memory.ingest({
        user_id: 'alice',
        text: 'I prefer TypeScript',
      })
      expect(ingested).toBeDefined()
    } finally {
      await memory.close()
    }
  })
})
