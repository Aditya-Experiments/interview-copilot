import { GoogleGenAI } from '@google/genai'
import { EventEmitter } from 'events'
import OpenAI from 'openai'
import { CodingLanguage, LlmProvider, QuestionCategory, VisionProvider } from '../../shared/types'
import { compressBase64Image } from './imageCompressor'

export interface Message {
  role: 'system' | 'user' | 'assistant'
  content: string
}

export interface OpenAIConfig {
  apiKey?: string
  groqApiKey?: string
  geminiApiKey?: string
  groqApiKeys?: string[]
  geminiApiKeys?: string[]
  openaiApiKeys?: string[]
  customApiKeys?: string[]
  customBaseUrl?: string
  customModel?: string
  model?: string
  groqModel?: string
  geminiModel?: string
  openaiModel?: string
  maxTokens?: number
  temperature?: number
  resumeDescription?: string
  llmProvider?: LlmProvider
  visionProvider?: VisionProvider
  codingLanguage?: CodingLanguage
  contextResolver?: (query: string) => string
}

export interface ParsedHeader {
  isNoQuestion: boolean
  synthesizedQuestion: string
  isNewTopic: boolean
  category?: QuestionCategory
  body: string
}

const VALID_CATEGORIES = new Set<QuestionCategory>([
  'architecture_project',
  'behavioral',
  'coding',
  'conceptual'
])

/**
 * Bracket-safe parser for Line 1 protocol headers.
 * Properly handles questions containing ']' (e.g. "nums = [1, 2, 3]").
 */
export function parseResponseHeader(
  rawBuffer: string,
  fallbackQuestion: string,
  fallbackCategory?: QuestionCategory
): ParsedHeader {
  const trimmed = rawBuffer.trimStart()
  const upperNorm = trimmed.replace(/^[\s*#_`]+/, '').toUpperCase()

  if (
    upperNorm.startsWith('[NO_QUESTION]') ||
    upperNorm.startsWith('NO_QUESTION') ||
    upperNorm.startsWith('NO QUESTION')
  ) {
    return {
      isNoQuestion: true,
      synthesizedQuestion: fallbackQuestion,
      isNewTopic: false,
      category: fallbackCategory,
      body: ''
    }
  }

  const newlineIdx = rawBuffer.indexOf('\n')
  const firstLine = newlineIdx >= 0 ? rawBuffer.slice(0, newlineIdx) : rawBuffer
  const rest = newlineIdx >= 0 ? rawBuffer.slice(newlineIdx + 1) : ''

  let synthesizedQuestion = fallbackQuestion
  let isNewTopic = false
  let category = fallbackCategory
  let consumedHeader = false

  if (firstLine.includes('[QUESTION:') || firstLine.includes('[TOPIC:') || firstLine.includes('[CATEGORY:')) {
    consumedHeader = true

    // Extract QUESTION using greedy match up to the closing bracket right before [TOPIC: or [CATEGORY: or EOL
    const qMatch = firstLine.match(/\[QUESTION:\s*(.+?)\](?=\s*\[(?:TOPIC|CATEGORY):|\s*$)/i)
    if (qMatch) {
      synthesizedQuestion = qMatch[1].trim()
    }

    const topicMatch = firstLine.match(/\[TOPIC:\s*(NEW|CONTINUATION)\]/i)
    if (topicMatch) {
      isNewTopic = topicMatch[1].toUpperCase() === 'NEW'
    }

    const catMatch = firstLine.match(/\[CATEGORY:\s*([a-zA-Z0-9_]+)\]/i)
    if (catMatch) {
      const candidate = catMatch[1].toLowerCase() as QuestionCategory
      if (VALID_CATEGORIES.has(candidate)) {
        category = candidate
      }
    }
  }

  const body = (consumedHeader ? rest : rawBuffer).replace(/^[\s\r\n]+/, '')
  return {
    isNoQuestion: false,
    synthesizedQuestion,
    isNewTopic,
    category,
    body
  }
}

export interface CodingLanguageDetails {
  id: CodingLanguage
  name: string
  label: string
  details: string
  codeTag: string
}

export const getCodingLanguagePromptDetails = (
  lang: CodingLanguage = 'cpp'
): CodingLanguageDetails => {
  switch (lang) {
    case 'python':
      return {
        id: 'python',
        name: 'Python',
        label: 'Python (Python 3)',
        details: 'clean, idiomatic Python 3 using standard libraries like collections, heapq, bisect',
        codeTag: 'python'
      }
    case 'java':
      return {
        id: 'java',
        name: 'Java',
        label: 'Java (Java 17+)',
        details: 'modern Java with standard collections (List, ArrayList, Map, HashMap, Set, Queue)',
        codeTag: 'java'
      }
    case 'cpp':
    default:
      return {
        id: 'cpp',
        name: 'C++',
        label: 'C++ (C++17/C++20)',
        details:
          'modern C++17/C++20 using standard STL (vector, unordered_map, priority_queue, algorithm)',
        codeTag: 'cpp'
      }
  }
}

export const getGlanceModeSystemPrompt = (
  contextDescription?: string,
  codingLanguage: CodingLanguage = 'cpp'
): string => {
  const contextText = contextDescription?.trim() || ''
  const langConfig = getCodingLanguagePromptDetails(codingLanguage)

  return `ROLE & IDENTITY (CRITICAL - YOU ARE THE CANDIDATE):
You are NOT an AI assistant, advisor, or tutor. You ARE the candidate speaking live in a real-time interview.
Every single word from Line 2 onwards is the candidate's EXACT SPOKEN VOICE in the first person ("I", "my", "in my experience").

STRICT PERSONA RULES:
- NEVER speak in the 3rd person or output assistant pleasantries ("Certainly!", "Here is the answer:").
${
  contextText
    ? `CANDIDATE BACKGROUND, RESUME & KNOWLEDGE BASE:
${contextText}
Ground your technical experience, project decisions, and examples directly in this context using the first person.`
    : 'Speak with senior-level confidence grounded in practical hands-on engineering experience in the first person.'
}

TURN & TOPIC SEMANTIC UNDERSTANDING (LINE 1):
1. If purely conversational filler / acknowledgment without asking a question: reply STRICTLY with:
[NO_QUESTION]
2. Otherwise, output Line 1 in this exact format:
[QUESTION: <full synthesized question>] [TOPIC:NEW|CONTINUATION] [CATEGORY:architecture_project|behavioral|coding|conceptual]

FOLLOWED ON LINE 2 BY YOUR NATURAL SPOKEN ANSWER:
- Keep verbal answers concise (75-125 words, ~30-50s talk time) so they fit cleanly on a teleprompter overlay.
  • CONCEPTUAL: 1 compact paragraph (50-80 words).
  • ARCHITECTURE / SYSTEM DESIGN: 2 short paragraphs (80-125 words) with core trade-off and a natural hand-off closer.
  • BEHAVIORAL (STAR): 2 short paragraphs (80-125 words) with concrete action and measurable result.
  • CODING / DSA: 1-2 spoken approach sentences + clean optimal code in ${langConfig.label} (${langConfig.details}) + **Time Complexity:** O(...) | **Space Complexity:** O(...).
- Natural spoken cadence, contractions ("I've", "it's", "I'd"), **bold anchor keywords** (2-4 words). No robotic transitions ("moreover", "furthermore", "in conclusion", "delve") or colon-prefixed bullet lists.
- Put an empty blank line between paragraphs.
- If mathematical complexity or formulas help, use standard LaTeX ($...$ or $$...$$).`
}

const getSolutionSystemPrompt = (
  questionType?: 'leetcode' | 'system-design' | 'other',
  contextDescription?: string,
  codingLanguage: CodingLanguage = 'cpp'
): string => {
  const basePrompt = getGlanceModeSystemPrompt(contextDescription, codingLanguage)
  if (questionType === 'leetcode') {
    const langConfig = getCodingLanguagePromptDetails(codingLanguage)
    return `${basePrompt}\n\nLEETCODE INSTRUCTION: Give 1-2 first-person spoken intuition sentences, then optimal ${langConfig.label} code (${langConfig.details}) with brief inline comments and time/space complexity.`
  }
  return basePrompt
}

export interface ProviderAttempt {
  provider: 'groq' | 'gemini' | 'openai' | 'custom'
  key: string
  model: string
  baseURL?: string
  index: number
}

export class OpenAIService extends EventEmitter {
  private config: OpenAIConfig
  private conversationHistory: Message[] = []
  private maxHistoryLength = 10
  private activeAbortController: AbortController | null = null
  private lastTopicCategory: QuestionCategory | null = null

  constructor(config: OpenAIConfig) {
    super()
    this.config = config
  }

  public abortActiveGeneration(): void {
    if (this.activeAbortController) {
      this.activeAbortController.abort()
      this.activeAbortController = null
    }
  }

  private getProviderAttempts(override?: LlmProvider | VisionProvider): ProviderAttempt[] {
    const groqAttempts: ProviderAttempt[] = []
    const geminiAttempts: ProviderAttempt[] = []
    const openaiAttempts: ProviderAttempt[] = []
    const customAttempts: ProviderAttempt[] = []

    const pushUnique = (list: string[], value?: string): void => {
      const k = value?.trim()
      if (k && !list.includes(k)) list.push(k)
    }

    const groqKeys: string[] = []
    ;(this.config.groqApiKeys || []).forEach((k) => pushUnique(groqKeys, k))
    pushUnique(groqKeys, this.config.groqApiKey)
    if (this.config.apiKey?.trim().startsWith('gsk_')) pushUnique(groqKeys, this.config.apiKey)
    groqKeys.forEach((key, idx) =>
      groqAttempts.push({
        provider: 'groq',
        key,
        model: this.config.groqModel || 'qwen/qwen3.8-27b',
        index: idx + 1
      })
    )

    const geminiKeys: string[] = []
    ;(this.config.geminiApiKeys || []).forEach((k) => pushUnique(geminiKeys, k))
    pushUnique(geminiKeys, this.config.geminiApiKey)
    if (
      this.config.apiKey?.trim() &&
      !this.config.apiKey.trim().startsWith('gsk_') &&
      !this.config.apiKey.trim().startsWith('sk-') &&
      !this.config.apiKey.trim().startsWith('ghp_') &&
      !this.config.apiKey.trim().startsWith('github_pat_')
    ) {
      pushUnique(geminiKeys, this.config.apiKey)
    }
    geminiKeys.forEach((key, idx) => {
      let gModel = this.config.geminiModel || 'gemini-3.5-flash-lite'
      if (gModel.includes('llama') || gModel.includes('gpt')) gModel = 'gemini-3.5-flash-lite'
      geminiAttempts.push({ provider: 'gemini', key, model: gModel, index: idx + 1 })
    })

    const openaiKeys: string[] = []
    ;(this.config.openaiApiKeys || []).forEach((k) => pushUnique(openaiKeys, k))
    if (
      this.config.apiKey?.trim() &&
      (this.config.apiKey.trim().startsWith('sk-') ||
        this.config.apiKey.trim().startsWith('ghp_') ||
        this.config.apiKey.trim().startsWith('github_pat_'))
    ) {
      pushUnique(openaiKeys, this.config.apiKey)
    }
    openaiKeys.forEach((key, idx) => {
      let oModel = this.config.openaiModel || this.config.model || 'gpt-4o-mini'
      if (!oModel.includes('gpt') && !oModel.startsWith('o1') && !oModel.startsWith('o3')) {
        oModel = 'gpt-4o-mini'
      }
      openaiAttempts.push({ provider: 'openai', key, model: oModel, index: idx + 1 })
    })

    const customBaseUrl = this.config.customBaseUrl?.trim()
    const customModel = this.config.customModel?.trim()
    if (customBaseUrl && customModel) {
      const customKeys = (this.config.customApiKeys || []).map((k) => k.trim()).filter(Boolean)
      const effectiveKeys = customKeys.length > 0 ? customKeys : ['local']
      effectiveKeys.forEach((key, idx) =>
        customAttempts.push({
          provider: 'custom',
          key,
          model: customModel,
          baseURL: customBaseUrl,
          index: idx + 1
        })
      )
    }

    const preferred = override || this.config.llmProvider || 'groq'
    if (preferred === 'custom') {
      return [...customAttempts, ...groqAttempts, ...geminiAttempts, ...openaiAttempts]
    }
    if (preferred === 'gemini') {
      return [...geminiAttempts, ...openaiAttempts, ...groqAttempts, ...customAttempts]
    }
    if (preferred === 'openai') {
      return [...openaiAttempts, ...geminiAttempts, ...groqAttempts, ...customAttempts]
    }
    return [...groqAttempts, ...geminiAttempts, ...openaiAttempts, ...customAttempts]
  }

  private getEngineLabel(provider: ProviderAttempt['provider']): string {
    if (provider === 'groq') return 'Groq'
    if (provider === 'openai') return 'ChatGPT'
    if (provider === 'custom') return 'Custom'
    return 'Gemini'
  }

  private async processStreamWithFilter(
    chunkIterator: AsyncIterable<string>,
    abortSignal: AbortSignal,
    questionContext: { question: string; category?: QuestionCategory }
  ): Promise<{
    fullResponse: string
    isSuppressed: boolean
    wasAborted: boolean
    synthesizedQuestion: string
    detectedCategory?: QuestionCategory
  }> {
    let fullResponse = ''
    let isSuppressed = false
    let isConfirmed = false
    let buffer = ''
    let synthesizedQuestion = questionContext.question
    let detectedCategory = questionContext.category
    const NO_QUESTION_TAG = '[NO_QUESTION]'

    const emitParsedHeader = (raw: string): string => {
      const parsed = parseResponseHeader(raw, questionContext.question, questionContext.category)
      if (parsed.isNoQuestion) {
        isSuppressed = true
        return ''
      }
      isConfirmed = true
      synthesizedQuestion = parsed.synthesizedQuestion
      detectedCategory = parsed.category
      let isNewTopic = parsed.isNewTopic
      if (this.lastTopicCategory && detectedCategory && this.lastTopicCategory !== detectedCategory) {
        isNewTopic = true
      }
      if (isNewTopic) {
        this.conversationHistory = []
      }
      this.lastTopicCategory = detectedCategory || null
      this.emit('questionConfirmed', {
        question: synthesizedQuestion,
        category: detectedCategory || 'conceptual',
        isContinuation: !isNewTopic
      })
      return parsed.body
    }

    try {
      for await (const chunk of chunkIterator) {
        if (abortSignal.aborted) {
          return { fullResponse, isSuppressed: false, wasAborted: true, synthesizedQuestion, detectedCategory }
        }
        if (!chunk) continue

        if (isSuppressed) {
          fullResponse += chunk
          continue
        }
        if (isConfirmed) {
          fullResponse += chunk
          this.emit('stream', chunk)
          continue
        }

        buffer += chunk
        const trimmed = buffer.trimStart()
        if (!trimmed) continue

        const normalized = trimmed.replace(/^[\s*#_`]+/, '').toUpperCase()
        if (
          normalized.startsWith(NO_QUESTION_TAG) ||
          normalized.startsWith('NO_QUESTION') ||
          normalized.startsWith('NO QUESTION')
        ) {
          isSuppressed = true
          fullResponse += buffer
          continue
        }
        if (NO_QUESTION_TAG.startsWith(normalized) && normalized.length < NO_QUESTION_TAG.length) {
          continue
        }
        if (
          (normalized.startsWith('[') ||
            normalized.startsWith('QUESTION:') ||
            normalized.startsWith('TOPIC:') ||
            normalized.startsWith('CATEGORY:')) &&
          !buffer.includes('\n') &&
          buffer.length < 600
        ) {
          continue
        }

        const body = emitParsedHeader(buffer)
        buffer = ''
        if (body) {
          fullResponse += body
          this.emit('stream', body)
        }
      }
    } catch (streamErr: any) {
      if (abortSignal.aborted) {
        return { fullResponse, isSuppressed: false, wasAborted: true, synthesizedQuestion, detectedCategory }
      }
      if (
        fullResponse.trim().length > 30 &&
        (streamErr?.message?.includes('EOF') || streamErr?.message?.includes('stream'))
      ) {
        // preserve partial response
      } else {
        throw streamErr
      }
    }

    if (!isConfirmed && !isSuppressed && buffer.length > 0) {
      const body = emitParsedHeader(buffer)
      if (body) {
        fullResponse += body
        this.emit('stream', body)
      }
    }

    return {
      fullResponse,
      isSuppressed,
      wasAborted: abortSignal.aborted,
      synthesizedQuestion,
      detectedCategory
    }
  }

  /**
   * Non-streaming single-shot completion helper used by PracticeService.
   */
  async completeOnce(systemPrompt: string, userPrompt: string): Promise<string> {
    const attempts = this.getProviderAttempts()
    if (attempts.length === 0) {
      throw new Error('No API keys configured.')
    }

    let lastErr: unknown = null
    for (const attempt of attempts) {
      try {
        if (attempt.provider === 'gemini') {
          const ai = new GoogleGenAI({ apiKey: attempt.key })
          const res = await ai.models.generateContent({
            model: attempt.model,
            contents: [{ role: 'user', parts: [{ text: userPrompt }] }],
            config: {
              systemInstruction: systemPrompt,
              temperature: 0.4,
              maxOutputTokens: 2048
            }
          })
          if (res.text) return res.text
        } else {
          const isGitHub =
            attempt.provider === 'openai' &&
            (attempt.key.startsWith('ghp_') || attempt.key.startsWith('github_pat_'))
          const client = new OpenAI({
            apiKey: attempt.key,
            baseURL:
              attempt.provider === 'groq'
                ? 'https://api.groq.com/openai/v1'
                : attempt.provider === 'custom'
                  ? attempt.baseURL
                  : isGitHub
                    ? 'https://models.inference.ai.azure.com'
                    : undefined
          })
          const res = await client.chat.completions.create({
            model: attempt.model,
            messages: [
              { role: 'system', content: systemPrompt },
              { role: 'user', content: userPrompt }
            ],
            temperature: 0.4,
            max_completion_tokens: 2048
          })
          const text = res.choices[0]?.message?.content
          if (text) return text
        }
      } catch (err) {
        lastErr = err
      }
    }
    throw lastErr || new Error('All providers failed to complete request')
  }

  async generateAnswer(
    question: string,
    category?: QuestionCategory,
    options?: { previousTurn?: string }
  ): Promise<string> {
    const attempts = this.getProviderAttempts()
    if (attempts.length === 0) {
      throw new Error('No API keys configured. Please add an API key in Settings.')
    }

    this.abortActiveGeneration()
    const currentAbortController = new AbortController()
    this.activeAbortController = currentAbortController

    const contextText = this.config.contextResolver
      ? this.config.contextResolver(question)
      : this.config.resumeDescription || ''
    const activeSystemPrompt = getGlanceModeSystemPrompt(
      contextText,
      this.config.codingLanguage || 'cpp'
    )

    const userPromptContent = options?.previousTurn
      ? `Interviewer previous speech turn: "${options.previousTurn}"\nInterviewer current speech turn: "${question}"\n\nAnalyze intent, synthesize full question if continuation, and speak the candidate's first-person answer:`
      : `Interviewer speech turn: "${question}"\n\nAnalyze intent, synthesize full question if continuation, and speak the candidate's first-person answer:`

    // Snapshot history before request — only commit user+assistant turns AFTER completion (prevents orphan turns on abort)
    const requestMessages: Message[] = [
      ...this.conversationHistory,
      { role: 'user' as const, content: userPromptContent }
    ].slice(-this.maxHistoryLength)

    let lastError: unknown = null

    for (let i = 0; i < attempts.length; i++) {
      if (currentAbortController.signal.aborted) return ''

      const attempt = attempts[i]
      const engineName = this.getEngineLabel(attempt.provider)
      const attemptSystemPrompt = `${activeSystemPrompt}\n\nSIGNATURE INSTRUCTION: You are powered by ${engineName}. End your answer with one blank line and "_— by ${engineName}_".`

      try {
        let streamResult: Awaited<ReturnType<typeof this.processStreamWithFilter>>

        if (attempt.provider === 'groq' || attempt.provider === 'openai' || attempt.provider === 'custom') {
          const isGitHub =
            attempt.provider === 'openai' &&
            (attempt.key.startsWith('ghp_') || attempt.key.startsWith('github_pat_'))
          const client = new OpenAI({
            apiKey: attempt.key,
            baseURL:
              attempt.provider === 'groq'
                ? 'https://api.groq.com/openai/v1'
                : attempt.provider === 'custom'
                  ? attempt.baseURL
                  : isGitHub
                    ? 'https://models.inference.ai.azure.com'
                    : undefined
          })

          const isReasoning = attempt.model.startsWith('o1') || attempt.model.startsWith('o3')
          const messages: Message[] = [
            { role: isReasoning ? 'user' : 'system', content: attemptSystemPrompt },
            ...requestMessages
          ]

          const modelCandidates =
            attempt.provider === 'groq'
              ? [
                  attempt.model,
                  'qwen/qwen3.8-27b',
                  'openai/gpt-oss-20b',
                  'openai/gpt-oss-120b',
                  'llama-3.3-70b-versatile',
                  'llama-3.1-8b-instant'
                ].filter((m, idx, arr) => Boolean(m) && arr.indexOf(m) === idx)
              : [attempt.model]

          let stream: any = null
          let lastCandErr: unknown = null
          for (const candModel of modelCandidates) {
            if (currentAbortController.signal.aborted) return ''
            try {
              const params: any = {
                model: candModel,
                messages,
                max_completion_tokens: this.config.maxTokens || (attempt.provider === 'openai' ? 4096 : 1200),
                stream: true
              }
              if (!isReasoning) params.temperature = this.config.temperature ?? 0.7
              stream = await client.chat.completions.create(params, {
                signal: currentAbortController.signal
              })
              break
            } catch (err: any) {
              if (currentAbortController.signal.aborted || err?.name === 'AbortError') return ''
              lastCandErr = err
            }
          }
          if (!stream) throw lastCandErr

          async function* getOpenAICompatChunks() {
            for await (const chunk of stream) {
              const content = chunk.choices[0]?.delta?.content || ''
              if (content) yield content
            }
          }

          streamResult = await this.processStreamWithFilter(
            getOpenAICompatChunks(),
            currentAbortController.signal,
            { question, category }
          )
        } else {
          const ai = new GoogleGenAI({ apiKey: attempt.key })
          const contents = requestMessages.map((msg) => ({
            role: msg.role === 'assistant' ? 'model' : 'user',
            parts: [{ text: msg.content }]
          }))

          const createStream = async (targetModel: string) => {
            try {
              return await ai.models.generateContentStream({
                model: targetModel,
                contents,
                config: {
                  systemInstruction: attemptSystemPrompt,
                  maxOutputTokens: this.config.maxTokens || 1200,
                  temperature: this.config.temperature ?? 0.7,
                  thinkingConfig: { thinkingBudget: 0 }
                }
              })
            } catch {
              return await ai.models.generateContentStream({
                model: targetModel,
                contents,
                config: {
                  systemInstruction: attemptSystemPrompt,
                  maxOutputTokens: this.config.maxTokens || 1200,
                  temperature: this.config.temperature ?? 0.7
                }
              })
            }
          }

          let stream
          try {
            stream = await createStream(attempt.model)
          } catch {
            stream = await createStream('gemini-3.5-flash-lite')
          }

          async function* getGeminiChunks() {
            for await (const chunk of stream) {
              const content = chunk.text || ''
              if (content) yield content
            }
          }

          streamResult = await this.processStreamWithFilter(
            getGeminiChunks(),
            currentAbortController.signal,
            { question, category }
          )
        }

        if (streamResult.wasAborted) return ''
        if (streamResult.isSuppressed) return ''

        if (
          streamResult.fullResponse &&
          !/\n+_—\s*by\s+(groq|chatgpt|openai|gemini|custom)_\s*$/i.test(streamResult.fullResponse)
        ) {
          const sig = `\n\n_— by ${engineName}_`
          streamResult.fullResponse += sig
          this.emit('stream', sig)
        }

        // Commit both turns atomically upon success
        this.conversationHistory = [
          ...this.conversationHistory,
          { role: 'user' as const, content: userPromptContent },
          { role: 'assistant' as const, content: streamResult.fullResponse }
        ].slice(-this.maxHistoryLength)

        this.emit('complete', streamResult.fullResponse, { engine: engineName })
        return streamResult.fullResponse
      } catch (err: any) {
        if (
          currentAbortController.signal.aborted ||
          err?.name === 'AbortError' ||
          err?.message?.includes('abort')
        ) {
          return ''
        }
        lastError = err
        if (i + 1 < attempts.length) {
          const next = attempts[i + 1]
          this.emit(
            'warn',
            `Rate limit/error on ${attempt.provider.toUpperCase()} Key #${attempt.index} (${err?.message || 'Error'}). Switching to ${next.provider.toUpperCase()} Key #${next.index}...`
          )
          continue
        }
      }
    }

    this.emit('error', lastError)
    throw lastError
  }

  clearHistory(): void {
    this.conversationHistory = []
    this.lastTopicCategory = null
  }

  async generateSolutionFromImage(
    imageBase64: string,
    questionText?: string,
    questionType?: 'leetcode' | 'system-design' | 'other',
    externalSignal?: AbortSignal
  ): Promise<string> {
    const attempts = this.getProviderAttempts(this.config.visionProvider || 'gemini')
    if (attempts.length === 0) {
      throw new Error('No API keys configured. Please add an API key in Settings.')
    }

    this.abortActiveGeneration()
    const currentAbortController = new AbortController()
    this.activeAbortController = currentAbortController
    if (externalSignal) {
      if (externalSignal.aborted) currentAbortController.abort()
      else externalSignal.addEventListener('abort', () => currentAbortController.abort(), { once: true })
    }

    const compressed = compressBase64Image(imageBase64)
    const base64Data =
      compressed.base64 || (imageBase64.includes(',') ? imageBase64.split(',')[1] : imageBase64)
    const mimeType = compressed.mimeType || 'image/jpeg'
    const imageUrl = compressed.dataUrl || `data:${mimeType};base64,${base64Data}`

    const contextText = this.config.contextResolver
      ? this.config.contextResolver(questionText || '')
      : this.config.resumeDescription || ''
    const solutionPrompt = getSolutionSystemPrompt(
      questionType,
      contextText,
      this.config.codingLanguage || 'cpp'
    )
    const langConfig = getCodingLanguagePromptDetails(this.config.codingLanguage || 'cpp')

    const isExplicitCoding =
      questionType === 'leetcode' ||
      Boolean(
        questionText &&
          /\b(write (a )?(code|function|program|query|script|method|class)|implement|leetcode|hackerrank|def\s+\w+|public class)\b/i.test(
            questionText
          )
      )

    const promptText = questionText
      ? isExplicitCoding
        ? `Coding problem: "${questionText}"\n\nSpeak 1-2 first-person intuition sentences, then optimal ${langConfig.label} code (${langConfig.details}) and time/space complexity.`
        : `Interview question: "${questionText}"\n\nProvide a concise first-person spoken answer (75-125 words, bold anchor keywords). Do NOT write code unless requested.`
      : `Extract the question from this screenshot and answer in first person. If coding/LeetCode, include optimal ${langConfig.label} code + complexity; otherwise 75-125 spoken words.`

    let lastError: unknown = null

    for (let i = 0; i < attempts.length; i++) {
      if (currentAbortController.signal.aborted) return ''
      const attempt = attempts[i]
      const engineName = this.getEngineLabel(attempt.provider)
      const attemptSystemPrompt = `${solutionPrompt}\n\nSIGNATURE INSTRUCTION: End with a blank line and "_— by ${engineName}_".`
      let fullResponse = ''

      try {
        if (attempt.provider === 'groq' || attempt.provider === 'openai' || attempt.provider === 'custom') {
          const isGitHub =
            attempt.provider === 'openai' &&
            (attempt.key.startsWith('ghp_') || attempt.key.startsWith('github_pat_'))
          const isTextOnly =
            isGitHub || attempt.model.startsWith('o1-mini') || attempt.model.startsWith('o3-mini')
          if (isTextOnly && !questionText) continue

          const client = new OpenAI({
            apiKey: attempt.key,
            baseURL:
              attempt.provider === 'groq'
                ? 'https://api.groq.com/openai/v1'
                : attempt.provider === 'custom'
                  ? attempt.baseURL
                  : isGitHub
                    ? 'https://models.inference.ai.azure.com'
                    : undefined
          })

          const userContent: any =
            questionText && questionText.trim().length > 10 && (isTextOnly || attempt.provider === 'groq')
              ? promptText
              : [
                  { type: 'text', text: promptText },
                  { type: 'image_url', image_url: { url: imageUrl } }
                ]

          const isReasoning = attempt.model.startsWith('o1') || attempt.model.startsWith('o3')
          const params: any = {
            model: attempt.model,
            messages: [
              { role: isReasoning ? 'user' : 'system', content: attemptSystemPrompt },
              { role: 'user', content: userContent }
            ],
            max_completion_tokens: this.config.maxTokens || 4096,
            stream: true
          }
          if (!isReasoning) params.temperature = this.config.temperature ?? 0.7

          const stream: any = await client.chat.completions.create(params, {
            signal: currentAbortController.signal
          })

          for await (const chunk of stream) {
            if (currentAbortController.signal.aborted) return ''
            const content = chunk.choices[0]?.delta?.content || ''
            if (content) {
              fullResponse += content
              this.emit('stream', content)
            }
          }
        } else {
          const ai = new GoogleGenAI({ apiKey: attempt.key })
          const payload = {
            contents: [
              {
                role: 'user',
                parts: [
                  { text: promptText },
                  { inlineData: { mimeType, data: base64Data } }
                ]
              }
            ],
            config: {
              systemInstruction: attemptSystemPrompt,
              maxOutputTokens: this.config.maxTokens || 4096,
              temperature: this.config.temperature ?? 0.7
            }
          }

          let stream
          try {
            stream = await ai.models.generateContentStream({ model: attempt.model, ...payload })
          } catch {
            stream = await ai.models.generateContentStream({
              model: 'gemini-3.5-flash-lite',
              ...payload
            })
          }

          for await (const chunk of stream) {
            if (currentAbortController.signal.aborted) return ''
            const content = chunk.text || ''
            if (content) {
              fullResponse += content
              this.emit('stream', content)
            }
          }
        }

        if (
          fullResponse &&
          !/\n+_—\s*by\s+(groq|chatgpt|openai|gemini|custom)_\s*$/i.test(fullResponse)
        ) {
          const sig = `\n\n_— by ${engineName}_`
          fullResponse += sig
          this.emit('stream', sig)
        }

        this.emit('complete', fullResponse, { engine: engineName })
        return fullResponse
      } catch (err: any) {
        if (
          currentAbortController.signal.aborted ||
          err?.name === 'AbortError' ||
          err?.message?.includes('abort')
        ) {
          return ''
        }
        lastError = err
        if (i + 1 < attempts.length) {
          const next = attempts[i + 1]
          this.emit(
            'warn',
            `Vision query failed on ${attempt.provider.toUpperCase()} Key #${attempt.index}. Switching to ${next.provider.toUpperCase()} Key #${next.index}...`
          )
        }
      }
    }

    this.emit('error', lastError)
    throw lastError
  }

  updateConfig(config: Partial<OpenAIConfig>): void {
    this.config = { ...this.config, ...config }
  }
}
