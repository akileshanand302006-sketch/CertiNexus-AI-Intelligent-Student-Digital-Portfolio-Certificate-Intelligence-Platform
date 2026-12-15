/**
 * CertiNexus AI — Safe Markdown, Table, Citation & Code Block Renderer
 * Powered by react-markdown, remark-gfm, and rehype-highlight (never dangerouslySetInnerHTML).
 */

import { useState } from 'react'
import ReactMarkdown from 'react-markdown'
import remarkGfm from 'remark-gfm'
import rehypeHighlight from 'rehype-highlight'
import { Check, Copy, Maximize2, Minimize2, ExternalLink } from 'lucide-react'
import 'highlight.js/styles/github-dark.css'

function sanitizeHref(href) {
  if (!href || typeof href !== 'string') return null
  const trimmed = href.trim()
  if (trimmed.startsWith('/')) return trimmed
  try {
    const parsed = new URL(trimmed)
    if (['http:', 'https:', 'mailto:'].includes(parsed.protocol)) {
      return parsed.href
    }
  } catch {
    return null
  }
  return null
}

function CodeBlock({ language, rawCode, className, children, ...props }) {
  const [copied, setCopied] = useState(false)
  const [collapsed, setCollapsed] = useState(false)

  const handleCopy = () => {
    navigator.clipboard.writeText(rawCode)
    setCopied(true)
    setTimeout(() => setCopied(false), 1600)
  }

  const lineCount = rawCode.split('\n').length

  return (
    <div
      style={{
        margin: '10px 0',
        borderRadius: '12px',
        border: '1px solid rgba(23, 77, 56, 0.28)',
        background: '#14372A',
        overflow: 'hidden',
      }}
    >
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          padding: '6px 12px',
          background: '#1B4938',
          borderBottom: collapsed ? 'none' : '1px solid rgba(214, 247, 232, 0.16)',
          fontSize: '0.72rem',
          color: '#D6F7E8',
          fontFamily: 'var(--font-code)',
        }}
      >
        <span>{language || 'code'} ({lineCount} lines)</span>
        <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
          {lineCount > 6 && (
            <button
              type="button"
              onClick={() => setCollapsed((p) => !p)}
              style={codeBtnStyle}
              title={collapsed ? 'Expand code' : 'Collapse code'}
            >
              {collapsed ? <Maximize2 size={12} /> : <Minimize2 size={12} />}
              <span>{collapsed ? 'Expand' : 'Collapse'}</span>
            </button>
          )}
          <button type="button" onClick={handleCopy} style={codeBtnStyle}>
            {copied ? <Check size={12} style={{ color: '#5EBE97' }} /> : <Copy size={12} />}
            <span>{copied ? 'Copied' : 'Copy'}</span>
          </button>
        </div>
      </div>

      {!collapsed && (
        <pre
          style={{
            margin: 0,
            padding: '12px 14px',
            overflowX: 'auto',
            fontSize: '0.8rem',
            lineHeight: 1.55,
            fontFamily: 'var(--font-code)',
          }}
        >
          <code className={className} {...props}>
            {children}
          </code>
        </pre>
      )}
    </div>
  )
}

export default function MarkdownMessageRenderer({ content = '' }) {
  return (
    <div className="ai-md-body">
      <ReactMarkdown
        remarkPlugins={[remarkGfm]}
        rehypePlugins={[rehypeHighlight]}
        components={{
          a({ href, children, ...props }) {
            const safe = sanitizeHref(href)
            if (!safe) return <span>{children}</span>
            return (
              <a
                href={safe}
                target={safe.startsWith('/') ? '_self' : '_blank'}
                rel="noopener noreferrer"
                style={{
                  color: 'var(--primary-hi)',
                  textDecoration: 'underline',
                  textUnderlineOffset: '3px',
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: '3px',
                }}
                {...props}
              >
                <span>{children}</span>
                {!safe.startsWith('/') && <ExternalLink size={11} />}
              </a>
            )
          },
          pre({ children }) {
            return <>{children}</>
          },
          code({ className, children, _node, ...props }) {
            const match = /language-([\w-]+)/.exec(className || '')
            const rawCode = String(children).replace(/\n$/, '')
            const isBlock = Boolean(match) || rawCode.includes('\n')
            if (isBlock) {
              return (
                <CodeBlock language={match?.[1] || 'text'} rawCode={rawCode} className={className} {...props}>
                  {children}
                </CodeBlock>
              )
            }
            return (
              <code
                style={{
                  padding: '2px 6px',
                  borderRadius: '6px',
                  background: 'var(--surface-soft)',
                  border: '1px solid var(--border)',
                  color: 'var(--text-on-mint)',
                  fontSize: '0.82em',
                  fontFamily: 'var(--font-code)',
                }}
                {...props}
              >
                {children}
              </code>
            )
          },
          table({ children }) {
            return (
              <div
                style={{
                  width: '100%',
                  overflowX: 'auto',
                  margin: '10px 0',
                  borderRadius: '11px',
                  border: '1px solid var(--border)',
                  background: 'var(--surface-1)',
                }}
              >
                <table
                  style={{
                    width: '100%',
                    borderCollapse: 'collapse',
                    fontSize: '0.82rem',
                    textAlign: 'left',
                  }}
                >
                  {children}
                </table>
              </div>
            )
          },
          th({ children }) {
            return (
              <th
                style={{
                  padding: '8px 11px',
                  borderBottom: '1px solid var(--border-strong)',
                  background: 'var(--surface-soft)',
                  color: 'var(--text-1)',
                  fontWeight: 700,
                  whiteSpace: 'nowrap',
                }}
              >
                {children}
              </th>
            )
          },
          td({ children }) {
            return (
              <td
                style={{
                  padding: '7px 11px',
                  borderBottom: '1px solid rgba(94, 190, 151, 0.12)',
                  color: 'var(--text-1)',
                  verticalAlign: 'top',
                }}
              >
                {children}
              </td>
            )
          },
          h1({ children }) {
            return <h2 style={{ fontSize: '1.12rem', fontWeight: 700, margin: '12px 0 6px', color: 'var(--text-1)' }}>{children}</h2>
          },
          h2({ children }) {
            return <h3 style={{ fontSize: '1.02rem', fontWeight: 700, margin: '11px 0 5px', color: 'var(--text-1)' }}>{children}</h3>
          },
          h3({ children }) {
            return <h4 style={{ fontSize: '0.94rem', fontWeight: 700, margin: '10px 0 4px', color: 'var(--primary-hi)' }}>{children}</h4>
          },
          blockquote({ children }) {
            return (
              <blockquote
                style={{
                  margin: '8px 0',
                  padding: '8px 12px',
                  borderLeft: '3px solid var(--primary-hi)',
                  background: 'rgba(94, 190, 151, 0.08)',
                  borderRadius: '0 8px 8px 0',
                  color: 'var(--text-2)',
                }}
              >
                {children}
              </blockquote>
            )
          },
        }}
      >
        {content}
      </ReactMarkdown>

      <style>{`
        .ai-md-body p { margin: 0 0 8px 0; line-height: 1.62; }
        .ai-md-body p:last-child { margin-bottom: 0; }
        .ai-md-body ul, .ai-md-body ol { margin: 4px 0 8px 0; padding-left: 20px; }
        .ai-md-body li { margin: 3px 0; line-height: 1.55; }
      `}</style>
    </div>
  )
}

const codeBtnStyle = {
  display: 'inline-flex',
  alignItems: 'center',
  gap: '4px',
  background: 'rgba(255,255,255,0.06)',
  border: '1px solid rgba(94, 190, 151, 0.25)',
  borderRadius: '6px',
  padding: '2px 8px',
  color: '#D6F7E8',
  cursor: 'pointer',
  fontSize: '0.7rem',
}
