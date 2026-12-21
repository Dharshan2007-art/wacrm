import { AiError, type ChatMessage, type ProviderResult } from '../types'
import { MAX_OUTPUT_TOKENS } from '../defaults'
import {
  mergeConsecutive,
  normalizeUsage,
  toNetworkError,
  type ProviderArgs,
} from './shared'
import { getT } from '@/lib/i18n/translate'

const t = getT('LibErrors')

const GEMINI_BASE_URL = 'https://generativelanguage.googleapis.com/v1beta/models'

interface GeminiErrorBody {
  error?: {
    code?: number
    message?: string
    status?: string
    details?: { reason?: string }[]
  }
}

interface GeminiResponse {
  candidates?: {
    content?: {
      parts?: { text?: string }[]
    }
    finishReason?: string
  }[]
  promptFeedback?: {
    blockReason?: string
  }
  usageMetadata?: {
    promptTokenCount?: number
    candidatesTokenCount?: number
    totalTokenCount?: number
  }
}

/**
 * Gemini's generateContent API expects alternating user/model turns
 * beginning with `user`. Merge consecutive same-role messages and trim
 * any leading assistant messages so the request is always valid.
 */
function normalizeForGemini(
  messages: ChatMessage[],
): { role: 'user' | 'model'; parts: { text: string }[] }[] {
  const merged = mergeConsecutive(messages)
  while (merged.length > 0 && merged[0].role === 'assistant') {
    merged.shift()
  }
  if (merged.length === 0) {
    return [
      {
        role: 'user',
        parts: [{ text: '(The customer has not sent a message yet.)' }],
      },
    ]
  }
  return merged.map((m) => ({
    role: m.role === 'assistant' ? 'model' : 'user',
    parts: [{ text: m.content }],
  }))
}

async function geminiHttpError(res: Response): Promise<AiError> {
  let detail = ''
  let isInvalidKeyReason = false
  try {
    const body = (await res.json()) as GeminiErrorBody
    detail = body?.error?.message ?? ''
    const reasons = body?.error?.details ?? []
    isInvalidKeyReason = reasons.some((d) => d.reason === 'API_KEY_INVALID')
  } catch {
    // Non-JSON body — fall back to status line.
  }

  const { status } = res
  const looksLikeInvalidKey =
    status === 401 ||
    status === 403 ||
    isInvalidKeyReason ||
    (status === 400 && /api[_ ]?key/i.test(detail))

  const code = looksLikeInvalidKey
    ? 'invalid_key'
    : status === 429
      ? 'rate_limited'
      : 'provider_error'

  const base =
    code === 'invalid_key'
      ? t('ai.invalidKey', { provider: 'Google Gemini' })
      : code === 'rate_limited'
        ? t('ai.rateLimited', { provider: 'Google Gemini' })
        : t('ai.apiError', { provider: 'Google Gemini', status: String(status) })

  return new AiError(detail ? `${base}: ${detail}` : base, {
    code,
    status: code === 'invalid_key' ? 401 : 502,
  })
}

/**
 * Call Google Gemini's official `generateContent` endpoint with the
 * account's own API key sent via `x-goog-api-key` header (never in the
 * query string so keys cannot leak into URL/proxy logs).
 */
export async function generateGemini(args: ProviderArgs): Promise<ProviderResult> {
  const { apiKey, model, systemPrompt, messages, timeoutMs } = args
  const cleanModel = model.replace(/^models\//, '').trim()
  const url = `${GEMINI_BASE_URL}/${encodeURIComponent(cleanModel)}:generateContent`

  let res: Response
  try {
    res = await fetch(url, {
      method: 'POST',
      headers: {
        'x-goog-api-key': apiKey,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        system_instruction: {
          parts: [{ text: systemPrompt }],
        },
        contents: normalizeForGemini(messages),
        generationConfig: {
          maxOutputTokens: MAX_OUTPUT_TOKENS,
        },
      }),
      signal: AbortSignal.timeout(timeoutMs),
    })
  } catch (err) {
    throw toNetworkError(err)
  }

  if (!res.ok) {
    throw await geminiHttpError(res)
  }

  const data = (await res.json().catch(() => null)) as GeminiResponse | null
  const text = data?.candidates?.[0]?.content?.parts
    ?.filter((p) => typeof p.text === 'string')
    .map((p) => p.text)
    .join('')
    .trim()

  if (!text) {
    const blockReason = data?.promptFeedback?.blockReason
    if (blockReason) {
      throw new AiError(`Google Gemini blocked the response (${blockReason}).`, {
        code: 'empty_response',
      })
    }
    throw new AiError(t('ai.emptyResponse', { provider: 'Google Gemini' }), {
      code: 'empty_response',
    })
  }

  const usage = normalizeUsage({
    prompt: data?.usageMetadata?.promptTokenCount,
    completion: data?.usageMetadata?.candidatesTokenCount,
    total: data?.usageMetadata?.totalTokenCount,
  })

  return { text, usage }
}
