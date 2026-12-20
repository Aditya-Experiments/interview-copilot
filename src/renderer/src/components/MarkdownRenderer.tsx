import 'katex/dist/katex.min.css'
import React from 'react'
import ReactMarkdown from 'react-markdown'
import { PrismLight as SyntaxHighlighter } from 'react-syntax-highlighter'
import bash from 'react-syntax-highlighter/dist/esm/languages/prism/bash'
import c from 'react-syntax-highlighter/dist/esm/languages/prism/c'
import cpp from 'react-syntax-highlighter/dist/esm/languages/prism/cpp'
import csharp from 'react-syntax-highlighter/dist/esm/languages/prism/csharp'
import css from 'react-syntax-highlighter/dist/esm/languages/prism/css'
import go from 'react-syntax-highlighter/dist/esm/languages/prism/go'
import java from 'react-syntax-highlighter/dist/esm/languages/prism/java'
import js from 'react-syntax-highlighter/dist/esm/languages/prism/javascript'
import json from 'react-syntax-highlighter/dist/esm/languages/prism/json'
import jsx from 'react-syntax-highlighter/dist/esm/languages/prism/jsx'
import html from 'react-syntax-highlighter/dist/esm/languages/prism/markup'
import markdown from 'react-syntax-highlighter/dist/esm/languages/prism/markdown'
import python from 'react-syntax-highlighter/dist/esm/languages/prism/python'
import sql from 'react-syntax-highlighter/dist/esm/languages/prism/sql'
import ts from 'react-syntax-highlighter/dist/esm/languages/prism/typescript'
import tsx from 'react-syntax-highlighter/dist/esm/languages/prism/tsx'
import { vscDarkPlus } from 'react-syntax-highlighter/dist/esm/styles/prism'
import rehypeKatex from 'rehype-katex'
import rehypeSanitize, { defaultSchema } from 'rehype-sanitize'
import remarkGfm from 'remark-gfm'
import remarkMath from 'remark-math'

SyntaxHighlighter.registerLanguage('javascript', js)
SyntaxHighlighter.registerLanguage('js', js)
SyntaxHighlighter.registerLanguage('typescript', ts)
SyntaxHighlighter.registerLanguage('ts', ts)
SyntaxHighlighter.registerLanguage('jsx', jsx)
SyntaxHighlighter.registerLanguage('tsx', tsx)
SyntaxHighlighter.registerLanguage('python', python)
SyntaxHighlighter.registerLanguage('py', python)
SyntaxHighlighter.registerLanguage('java', java)
SyntaxHighlighter.registerLanguage('cpp', cpp)
SyntaxHighlighter.registerLanguage('c++', cpp)
SyntaxHighlighter.registerLanguage('c', c)
SyntaxHighlighter.registerLanguage('csharp', csharp)
SyntaxHighlighter.registerLanguage('cs', csharp)
SyntaxHighlighter.registerLanguage('go', go)
SyntaxHighlighter.registerLanguage('sql', sql)
SyntaxHighlighter.registerLanguage('json', json)
SyntaxHighlighter.registerLanguage('bash', bash)
SyntaxHighlighter.registerLanguage('sh', bash)
SyntaxHighlighter.registerLanguage('html', html)
SyntaxHighlighter.registerLanguage('css', css)
SyntaxHighlighter.registerLanguage('markdown', markdown)
SyntaxHighlighter.registerLanguage('md', markdown)

// Allow KaTeX class/style/mathml attributes through sanitization while keeping XSS blocked
const sanitizeSchema = {
  ...defaultSchema,
  tagNames: [
    ...(defaultSchema.tagNames || []),
    'math',
    'semantics',
    'mrow',
    'mi',
    'mo',
    'mn',
    'msup',
    'msub',
    'mfrac',
    'msqrt',
    'mroot',
    'mtable',
    'mtr',
    'mtd',
    'mtext',
    'mspace',
    'annotation'
  ],
  attributes: {
    ...defaultSchema.attributes,
    '*': [...(defaultSchema.attributes?.['*'] || []), 'className', 'ariaHidden'],
    span: [...(defaultSchema.attributes?.span || []), 'style'],
    div: [...(defaultSchema.attributes?.div || []), 'style'],
    annotation: ['encoding'],
    code: [['className', /^language-[\w+-]+$/]]
  }
}

export function ensureParagraphSeparation(content: string): string {
  if (!content) return ''
  const parts = content.split(/(```[\s\S]*?```|\$\$[\s\S]*?\$\$)/g)
  return parts
    .map((part) => {
      if (part.startsWith('```') || part.startsWith('$$')) return part
      return part.replace(/([^\n|])\n([^\n#\-*>\d\s|])/g, '$1\n\n$2')
    })
    .join('')
}

interface MarkdownRendererProps {
  content: string
}

function extractTextFromReactNode(node: React.ReactNode): string {
  if (typeof node === 'string' || typeof node === 'number') {
    return String(node)
  }
  if (!node) return ''
  if (Array.isArray(node)) {
    return node.map(extractTextFromReactNode).join('')
  }
  if (React.isValidElement(node) && (node.props as any)?.children) {
    return extractTextFromReactNode((node.props as any).children)
  }
  return ''
}

export function MarkdownRenderer({ content }: MarkdownRendererProps): React.JSX.Element {
  const formattedContent = React.useMemo(() => ensureParagraphSeparation(content), [content])

  return (
    <div className="markdown-content">
      <ReactMarkdown
        remarkPlugins={[remarkGfm, remarkMath]}
        rehypePlugins={[rehypeKatex, [rehypeSanitize, sanitizeSchema]]}
        components={{
          h1: ({ ...props }) => (
            <h1 className="text-xl font-bold text-dark-100 mt-4 mb-2 first:mt-0" {...props} />
          ),
          h2: ({ ...props }) => (
            <h2 className="text-lg font-bold text-dark-100 mt-3 mb-2 first:mt-0" {...props} />
          ),
          h3: ({ ...props }) => (
            <h3 className="text-base font-semibold text-dark-100 mt-3 mb-2 first:mt-0" {...props} />
          ),
          h4: ({ ...props }) => (
            <h4 className="text-sm font-semibold text-dark-200 mt-2 mb-1 first:mt-0" {...props} />
          ),
          p: ({ children, ...props }) => {
            const rawText = extractTextFromReactNode(children).trim()
            const isSignature = /^(?:—\s*by)\s+(groq|chatgpt|openai|gemini|custom)$/i.test(rawText)

            if (isSignature) {
              const engineColor = /groq/i.test(rawText)
                ? 'bg-amber-400'
                : /chatgpt|openai/i.test(rawText)
                  ? 'bg-emerald-400'
                  : /custom/i.test(rawText)
                    ? 'bg-purple-400'
                    : 'bg-blue-400'

              return (
                <div className="flex items-center gap-1.5 text-xs text-dark-400 font-medium italic mt-3 pt-2.5 border-t border-dark-700/40 select-none">
                  <span className={`inline-block w-1.5 h-1.5 rounded-full ${engineColor} opacity-80`} />
                  <span>{rawText}</span>
                </div>
              )
            }

            return (
              <p
                className="text-sm text-dark-100 leading-relaxed mb-4 last:mb-0 first-of-type:text-[14.5px] first-of-type:font-medium first-of-type:text-blue-100 first-of-type:leading-relaxed first-of-type:mb-4"
                {...props}
              >
                {children}
              </p>
            )
          },
          ul: ({ ...props }) => (
            <ul
              className="list-disc list-inside text-sm text-dark-100 mb-2 space-y-1.5 ml-2"
              {...props}
            />
          ),
          ol: ({ ...props }) => (
            <ol
              className="list-decimal list-inside text-sm text-dark-100 mb-2 space-y-1 ml-4"
              {...props}
            />
          ),
          li: ({ ...props }) => <li className="text-sm text-dark-100 leading-relaxed" {...props} />,
          code: ({ className, children, ...props }) => {
            const match = /language-([\w+-]+)/.exec(className || '')
            const language = match ? match[1] : ''
            const codeString = String(children).replace(/\n$/, '')
            const isInline = !match

            return !isInline && match ? (
              <div className="my-3 rounded-lg overflow-hidden">
                <SyntaxHighlighter
                  style={vscDarkPlus}
                  language={language}
                  PreTag="div"
                  className="!m-0 !rounded-lg text-sm leading-relaxed"
                >
                  {codeString}
                </SyntaxHighlighter>
              </div>
            ) : (
              <code
                className="px-1.5 py-0.5 bg-dark-700/50 text-blue-300 rounded text-xs font-mono"
                {...props}
              >
                {children}
              </code>
            )
          },
          blockquote: ({ ...props }) => (
            <blockquote
              className="border-l-4 border-blue-500/50 pl-3 py-1 my-2 bg-blue-500/5 text-sm text-dark-200 italic"
              {...props}
            />
          ),
          a: ({ ...props }) => (
            <a
              className="text-blue-400 hover:text-blue-300 underline underline-offset-2"
              target="_blank"
              rel="noopener noreferrer"
              {...props}
            />
          ),
          hr: ({ ...props }) => <hr className="my-3 border-dark-700/50" {...props} />,
          strong: ({ ...props }) => <strong className="font-semibold text-emerald-300" {...props} />,
          em: ({ ...props }) => <em className="italic text-dark-200" {...props} />,
          table: ({ ...props }) => (
            <div className="overflow-x-auto my-3">
              <table className="min-w-full border-collapse border border-dark-700/50" {...props} />
            </div>
          ),
          thead: ({ ...props }) => <thead className="bg-dark-700/30" {...props} />,
          tbody: ({ ...props }) => <tbody {...props} />,
          tr: ({ ...props }) => <tr className="border-b border-dark-700/50" {...props} />,
          th: ({ ...props }) => (
            <th
              className="px-3 py-2 text-left text-xs font-semibold text-dark-200 border border-dark-700/50"
              {...props}
            />
          ),
          td: ({ ...props }) => (
            <td className="px-3 py-2 text-sm text-dark-100 border border-dark-700/50" {...props} />
          )
        }}
      >
        {formattedContent}
      </ReactMarkdown>
    </div>
  )
}
