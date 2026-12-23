/**
 * CertiNexus AI — Global Cmd/Ctrl + K Workspace Command Bar
 * Built with `cmdk` for fast accessible keyboard navigation across:
 * - New conversations & AI modes
 * - Document search & direct inspection (/certificates/:id)
 * - Workspace navigation (/dashboard, /portfolio, /resume, /analytics, /skills, /research)
 * - Approved quick agent prompts
 */

import { useState, useEffect } from 'react'
import { Command } from 'cmdk'
import { useNavigate } from 'react-router-dom'
import {
  Search,
  Plus,
  FileText,
  Compass,
  Sparkles,
  MessageSquare,
  RefreshCw,
} from 'lucide-react'

export default function CommandPaletteModal({
  open,
  onOpenChange,
  conversations = [],
  documents = [],
  onNewChat,
  onSelectConversation,
  onRunPrompt,
  onReindexRag,
}) {
  const navigate = useNavigate()
  const [recentCommands, setRecentCommands] = useState([])

  useEffect(() => {
    const onKeyDown = (e) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault()
        onOpenChange?.(!open)
      }
    }
    document.addEventListener('keydown', onKeyDown)
    return () => document.removeEventListener('keydown', onKeyDown)
  }, [open, onOpenChange])

  const triggerAction = (label, fn) => {
    setRecentCommands((prev) => [label, ...prev.filter((x) => x !== label)].slice(0, 4))
    onOpenChange?.(false)
    fn?.()
  }

  return (
    <Command.Dialog
      open={open}
      onOpenChange={onOpenChange}
      label="CertiNexus Workspace Command Bar"
      style={{
        position: 'fixed',
        inset: 0,
        zIndex: 10050,
        display: 'grid',
        placeItems: 'start center',
        paddingTop: '11vh',
        background: 'rgba(14, 59, 46, 0.42)',
        backdropFilter: 'blur(6px)',
      }}
    >
      <div
        style={{
          width: 'min(640px, 92vw)',
          background: 'var(--surface-2)',
          border: '1px solid var(--border-strong)',
          borderRadius: '18px',
          boxShadow: 'var(--shadow-elevated)',
          overflow: 'hidden',
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: '10px', padding: '12px 16px', borderBottom: '1px solid var(--border)' }}>
          <Search size={16} style={{ color: 'var(--primary)' }} />
          <Command.Input
            placeholder="Search documents, conversations, routes, or ask CertiNexus AI..."
            style={{
              flex: 1,
              border: 'none',
              outline: 'none',
              background: 'transparent',
              color: 'var(--text-1)',
              fontSize: '0.9rem',
            }}
          />
          <span style={{ fontSize: '0.7rem', color: 'var(--text-3)', fontFamily: 'var(--font-code)' }}>ESC</span>
        </div>

        <Command.List style={{ maxHeight: '420px', overflowY: 'auto', padding: '8px' }}>
          <Command.Empty style={{ padding: '24px', textAlign: 'center', fontSize: '0.82rem', color: 'var(--text-3)' }}>
            No matching workspace action or document found.
          </Command.Empty>

          {recentCommands.length > 0 && (
            <Command.Group heading="Recent" style={groupStyle}>
              {recentCommands.map((rc) => (
                <Command.Item key={`rec-${rc}`} style={itemStyle} onSelect={() => onOpenChange?.(false)}>
                  <Sparkles size={13} style={{ color: 'var(--text-3)' }} />
                  <span>{rc}</span>
                </Command.Item>
              ))}
            </Command.Group>
          )}

          <Command.Group heading="Workspace Actions" style={groupStyle}>
            <Command.Item style={itemStyle} onSelect={() => triggerAction('New AI Conversation', onNewChat)}>
              <Plus size={14} style={{ color: 'var(--primary)' }} />
              <span>Start New Conversation</span>
            </Command.Item>
            <Command.Item
              style={itemStyle}
              onSelect={() => triggerAction('Analyze semester results', () => onRunPrompt?.('Analyze my latest semester results'))}
            >
              <Sparkles size={14} style={{ color: 'var(--primary)' }} />
              <span>Analyze my latest semester results</span>
            </Command.Item>
            <Command.Item
              style={itemStyle}
              onSelect={() => triggerAction('Find certificate inconsistencies', () => onRunPrompt?.('Find inconsistencies in my certificates'))}
            >
              <Sparkles size={14} style={{ color: 'var(--warn)' }} />
              <span>Find inconsistencies in my certificates</span>
            </Command.Item>
            <Command.Item
              style={itemStyle}
              onSelect={() => triggerAction('Prepare SDE resume draft', () => onRunPrompt?.('Prepare an SDE resume using my evidence'))}
            >
              <Sparkles size={14} style={{ color: 'var(--ai)' }} />
              <span>Prepare an SDE resume using my evidence</span>
            </Command.Item>
            <Command.Item style={itemStyle} onSelect={() => triggerAction('Re-index pgvector RAG', onReindexRag)}>
              <RefreshCw size={14} style={{ color: 'var(--info)' }} />
              <span>Sync & Re-index Document Embeddings (pgvector)</span>
            </Command.Item>
          </Command.Group>

          <Command.Group heading="Navigate Modules" style={groupStyle}>
            {[
              { label: 'Dashboard Overview', path: '/dashboard' },
              { label: 'Upload Documents & Marksheets', path: '/upload' },
              { label: 'Verified Portfolio & Vault', path: '/portfolio' },
              { label: 'Resume Studio', path: '/resume' },
              { label: 'Skills Evidence Graph', path: '/skills' },
              { label: 'Academic & Career Analytics', path: '/analytics' },
              { label: 'ML Research Lab', path: '/research' },
            ].map((nav) => (
              <Command.Item
                key={nav.path}
                style={itemStyle}
                onSelect={() => triggerAction(`Open ${nav.label}`, () => navigate(nav.path))}
              >
                <Compass size={14} style={{ color: 'var(--text-2)' }} />
                <span>{nav.label}</span>
              </Command.Item>
            ))}
          </Command.Group>

          {documents.length > 0 && (
            <Command.Group heading="Your Documents" style={groupStyle}>
              {documents.slice(0, 8).map((doc) => (
                <Command.Item
                  key={doc.id}
                  value={`doc ${doc.title} ${doc.document_type || ''}`}
                  style={itemStyle}
                  onSelect={() => triggerAction(`Inspect ${doc.title}`, () => navigate(`/certificates/${doc.id}`))}
                >
                  <FileText size={14} style={{ color: 'var(--primary)' }} />
                  <span>{doc.title}</span>
                </Command.Item>
              ))}
            </Command.Group>
          )}

          {conversations.length > 0 && (
            <Command.Group heading="Recent Conversations" style={groupStyle}>
              {conversations.slice(0, 8).map((c) => (
                <Command.Item
                  key={c.id}
                  value={`chat ${c.title}`}
                  style={itemStyle}
                  onSelect={() => triggerAction(`Open "${c.title}"`, () => onSelectConversation?.(c.id))}
                >
                  <MessageSquare size={14} style={{ color: 'var(--text-2)' }} />
                  <span>{c.title}</span>
                </Command.Item>
              ))}
            </Command.Group>
          )}
        </Command.List>
      </div>
    </Command.Dialog>
  )
}

const groupStyle = {
  fontSize: '0.7rem',
  fontWeight: 700,
  color: 'var(--text-3)',
  padding: '6px 8px 2px',
}

const itemStyle = {
  display: 'flex',
  alignItems: 'center',
  gap: '10px',
  padding: '9px 10px',
  borderRadius: '10px',
  fontSize: '0.82rem',
  fontWeight: 500,
  color: 'var(--text-1)',
  cursor: 'pointer',
}
