import { GoogleGenAI } from '@google/genai'
import OpenAI from 'openai'
import { compressBase64Image } from './imageCompressor'

export interface VisionAnalysisResult {
  isQuestion: boolean
  questionText?: string
  questionType?: 'leetcode' | 'system-design' | 'other'
  confidence?: number
}

export interface VisionServiceConfig {
  provider: 'groq' | 'gemini' | 'openai' | 'custom'
  apiKey: string
  model?: string
  baseURL?: string
}

/**
 * Vision analysis service with AbortSignal support and zero deprecated fallback models.
 */
export class VisionService {
  private client: OpenAI | null = null
  private config: VisionServiceConfig

  constructor(config: VisionServiceConfig) {
    this.config = config
    const key = config.apiKey?.trim() || ''

    if (config.provider === 'groq') {
      this.client = new OpenAI({
        apiKey: key,
        baseURL: 'https://api.groq.com/openai/v1'
      })
    } else if (config.provider === 'custom' && config.baseURL) {
      this.client = new OpenAI({
        apiKey: key || 'local',
        baseURL: config.baseURL.trim()
      })
    } else if (config.provider === 'openai') {
      const isGitHub = key.startsWith('ghp_') || key.startsWith('github_pat_')
      this.client = new OpenAI({
        apiKey: key,
        baseURL: isGitHub ? 'https://models.inference.ai.azure.com' : undefined
      })
    }
  }

  async analyzeScreenshot(
    imageBase64: string,
    signal?: AbortSignal
  ): Promise<VisionAnalysisResult> {
    if (signal?.aborted) {
      throw new DOMException('Aborted', 'AbortError')
    }

    const key = this.config.apiKey?.trim() || ''
    const compressed = compressBase64Image(imageBase64)
    const base64Data =
      compressed.base64 || (imageBase64.includes(',') ? imageBase64.split(',')[1] : imageBase64)
    const mimeType = compressed.mimeType || 'image/jpeg'
    const dataUrl = compressed.dataUrl || `data:${mimeType};base64,${base64Data}`

    const systemPrompt = `You are an expert at analyzing screenshots to detect interview questions in real-time.
Determine if the screenshot contains ANY of:
1. A coding or algorithm problem (LeetCode, HackerRank, data structures, SQL, programming challenges)
2. A system design or architecture question
3. A scenario, project-based, incident-response, debugging, or behavioral question
4. A multiple-choice question (MCQ) or technical assessment prompt

Extract the FULL question text along with visible constraints, examples, or options.
Respond ONLY with valid JSON:
{
  "isQuestion": true/false,
  "questionText": "full question text and visible options/constraints",
  "questionType": "leetcode" | "system-design" | "other",
  "confidence": 0.0-1.0
}`

    let content = ''

    if (this.config.provider === 'groq') {
      // Note: llama-3.2-11b-vision-preview is decommissioned on Groq — do NOT fall back to it.
      const groqVisionModel =
        this.config.model &&
        !this.config.model.includes('llama-3.1') &&
        !this.config.model.includes('gpt-oss') &&
        !this.config.model.includes('llama-3.2-11b-vision-preview')
          ? this.config.model
          : 'qwen/qwen3.8-27b'

      const response = await this.client!.chat.completions.create(
        {
          model: groqVisionModel,
          messages: [
            {
              role: 'user',
              content: [
                { type: 'text', text: `${systemPrompt}\n\nAnalyze this screenshot and respond with JSON.` },
                { type: 'image_url', image_url: { url: dataUrl } }
              ]
            }
          ],
          response_format: { type: 'json_object' },
          temperature: 0.2,
          max_completion_tokens: 1024
        },
        { signal }
      )
      content = response.choices[0]?.message?.content || ''
    } else if (this.config.provider === 'gemini') {
      const ai = new GoogleGenAI({ apiKey: key })
      const candidates = [
        this.config.model,
        'gemini-3.8-flash',
        'gemini-3.5-flash-lite',
        'gemini-3.1-flash-lite'
      ].filter((m, idx, arr): m is string => Boolean(m) && arr.indexOf(m) === idx)

      let lastErr: unknown = null
      for (const model of candidates) {
        if (signal?.aborted) throw new DOMException('Aborted', 'AbortError')
        try {
          const response = await ai.models.generateContent({
            model,
            contents: [
              {
                role: 'user',
                parts: [
                  { text: `${systemPrompt}\n\nAnalyze this screenshot carefully.` },
                  { inlineData: { mimeType, data: base64Data } }
                ]
              }
            ],
            config: {
              responseMimeType: 'application/json',
              temperature: 0.2
            }
          })
          content = response.text || ''
          break
        } catch (err) {
          lastErr = err
        }
      }
      if (!content && lastErr) throw lastErr
    } else {
      let visionModel = this.config.model || 'gpt-4o-mini'
      if (visionModel.startsWith('o1-mini') || visionModel.startsWith('o3-mini')) {
        visionModel = 'gpt-4o'
      }
      const response = await this.client!.chat.completions.create(
        {
          model: visionModel,
          messages: [
            { role: 'system', content: systemPrompt },
            {
              role: 'user',
              content: [
                { type: 'text', text: 'Analyze this screenshot and respond with JSON.' },
                { type: 'image_url', image_url: { url: dataUrl } }
              ]
            }
          ],
          max_completion_tokens: 1000,
          temperature: 0.2,
          response_format: { type: 'json_object' }
        },
        { signal }
      )
      content = response.choices[0]?.message?.content || ''
    }

    if (!content) {
      return { isQuestion: false, confidence: 0 }
    }

    try {
      const cleaned = content
        .trim()
        .replace(/^```(?:json)?\s*/i, '')
        .replace(/```\s*$/i, '')
      const parsed = JSON.parse(cleaned)
      const result: VisionAnalysisResult = {
        isQuestion: parsed.isQuestion === true || parsed.isQuestion === 'true',
        questionText: parsed.questionText || parsed.question_text || '',
        questionType: parsed.questionType || parsed.question_type || 'other',
        confidence: typeof parsed.confidence === 'number' ? parsed.confidence : 0.5
      }
      if (result.questionText && result.questionText.trim().length > 10) {
        result.isQuestion = true
        result.confidence = Math.max(result.confidence || 0, 0.7)
      }
      return result
    } catch {
      const lower = content.toLowerCase()
      const isQuestion = /(leetcode|system design|coding problem|algorithm|interview question|implement|function|array|tree|graph)/.test(
        lower
      )
      const lines = content.split('\n').filter((line) => line.trim().length > 20)
      return {
        isQuestion,
        questionText: isQuestion ? lines.slice(0, 5).join(' ').slice(0, 500) : undefined,
        questionType: 'other',
        confidence: isQuestion ? 0.6 : 0.2
      }
    }
  }
}
