import * as ollama from './ollama'
import * as gemini from './gemini'
import * as openai from './openai'
import * as grok from './grok'
import * as groq from './groq'
import * as claude from './claude'
import * as openrouter from './openrouter'
import * as requesty from './requesty'
import * as cheaperinference from './cheaperinference'
import * as atlascloud from './atlascloud'
import * as opper from './opper'
import * as runcrate from './runcrate'
import * as lunomi from './lunomi'
import * as llmtr from './llmtr'
import * as infer from './infer'
import * as worldrouter from './worldrouter'
import * as martllm from './martllm'
import * as cloudgpu from './cloudgpu'
import * as minimax from './minimax'
import * as apiroute from './apiroute'
import * as litellm from './litellm'
import * as atlara from './atlara'
import * as bf16 from './bf16'
import * as hopscotch from './hopscotch'
import * as fluence from './fluence'
import * as straitly from './straitly'
import * as aigrow from './aigrow'
import * as infistar from './infistar'
import * as trustedrouter from './trustedrouter'
import * as aiapiNetwork from './aiapi-network'
import * as quicksilverpro from './quicksilverpro'
import * as rapidmlx from './rapidmlx'
import { config } from '../../../config/env'
import type { EmbeddingsLike, LLM } from './types'

type Pair = { llm: LLM; embeddings: EmbeddingsLike }

function pick(p: string) {
  switch (p) {
    case 'ollama': return ollama
    case 'gemini': return gemini
    case 'openai': return openai
    case 'grok': return grok
    case 'groq': return groq
    case 'claude': return claude
    case 'openrouter': return openrouter
    case 'requesty': return requesty
    case 'cheaperinference': return cheaperinference
    case 'atlascloud': return atlascloud
    case 'opper': return opper
    case 'runcrate': return runcrate
    case 'lunomi': return lunomi
    case 'llmtr': return llmtr
    case 'infer': return infer
    case 'worldrouter': return worldrouter
    case 'martllm': return martllm
    case 'cloudgpu': return cloudgpu
    case 'minimax': return minimax
    case 'litellm': return litellm
    case 'atlara': return atlara
    case 'bf16': return bf16
    case 'hopscotch': return hopscotch
    case 'fluence': return fluence
    case 'straitly': return straitly
    case 'aigrow': return aigrow
    case 'infistar': return infistar
    case 'trustedrouter': return trustedrouter
    case 'aiapi-network': return aiapiNetwork
    case 'quicksilverpro': return quicksilverpro
    case 'rapidmlx':
    case 'rapid-mlx':
      return rapidmlx
    case 'apiroute':
    case 'api_route':
    case 'api-route':
      return apiroute
    default: return gemini
  }
}

export function makeModels(): Pair {
  const mod = pick(config.provider)
  const llm = mod.makeLLM(config)

  let embeddings: EmbeddingsLike
  try {
    embeddings = mod.makeEmbeddings(config)
  } catch {
    const d = pick(config.embeddings_provider || 'openai')
    embeddings = d.makeEmbeddings(config)
  }

  return { llm, embeddings }
}
