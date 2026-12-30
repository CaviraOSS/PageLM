import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
    chat: vi.fn().mockImplementation(function () { return { invoke: vi.fn() } }),
    embeddings: vi.fn().mockImplementation(function () {
        return {
            embedDocuments: vi.fn(),
            embedQuery: vi.fn(),
        }
    }),
}))

vi.mock('@langchain/google-genai', () => ({
    ChatGoogleGenerativeAI: mocks.chat,
    GoogleGenerativeAIEmbeddings: mocks.embeddings,
}))

import { makeEmbeddings, makeLLM } from '../gemini'

describe('gemini model factory', () => {
    beforeEach(() => {
        vi.clearAllMocks()
    })

    it('uses current Gemini defaults', () => {
        makeLLM({ gemini: 'test-key' })
        makeEmbeddings({ gemini: 'test-key' })

        expect(mocks.chat).toHaveBeenCalledWith(
            expect.objectContaining({ model: 'gemini-2.5-flash' }),
        )
        expect(mocks.embeddings).toHaveBeenCalledWith(
            expect.objectContaining({ model: 'gemini-embedding-001' }),
        )
    })

    it('keeps configured model overrides', () => {
        makeLLM({ gemini: 'test-key', gemini_model: 'gemini-custom' })
        makeEmbeddings({ gemini: 'test-key', gemini_embed_model: 'embedding-custom' })

        expect(mocks.chat).toHaveBeenCalledWith(
            expect.objectContaining({ model: 'gemini-custom' }),
        )
        expect(mocks.embeddings).toHaveBeenCalledWith(
            expect.objectContaining({ model: 'embedding-custom' }),
        )
    })
})