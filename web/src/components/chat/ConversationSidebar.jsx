/**
 * CertiNexus AI — Left Conversation Management Sidebar
 * Organizes threads into Pinned, Today, Yesterday, Previous 7 days, Previous 30 days, Older;
 * supports search, folders, rename, pin, archive/restore, duplicate, export, and delete.
 */

import { useState, useMemo } from 'react'
import {
  Plus, Search, Pin, Archive, Trash2, Edit3, Copy, Download,
  Folder, MoreHorizontal, Check, X, RotateCcw, ChevronLeft
} from 'lucide-react'
import * as DropdownMenu from '@radix-ui/react-dropdown-menu'

const CHAT_FOLDERS = [
  { id: 'all', label: 'All' },
  { id: 'academic', label: 'Academic' },
  { id: 'career', label: 'Career' },
  { id: 'resume', label: 'Resume' },
  { id: 'projects', label: 'Projects' },
  { id: 'documents', label: 'Documents' },
  { id: 'general', label: 'General' },
]

function bucketByTime(isoDate) {
  if (!isoDate) return 'Today'
  const diffDays = (Date.now() - new Date(isoDate).getTime()) / (1000 * 60 * 60 * 24)
  if (diffDays < 1) return 'Today'
  if (diffDays < 2) return 'Yesterday'
  if (diffDays <= 7) return 'Previous 7 days'
  if (diffDays <= 30) return 'Previous 30 days'
  return 'Older'
}

export default function ConversationSidebar({
  conversations = [],
  activeId = null,
  searchQuery = '',
  onSearchChange,
  searchInputRef,
  folderFilter = 'all',
  onFolderFilterChange,
  showArchived = false,
  onToggleArchived,
  onNewChat,
  onSelectConversation,
  onRenameConversation,
  onPinConversation,
  onArchiveConversation,
  onChangeFolder,
  onDuplicateConversation,
  onExportConversation,
  onDeleteConversation,
  onCollapse,
}) {
  const [editingId, setEditingId] = useState(null)
  const [editTitle, setEditTitle] = useState('')
  const [confirmDeleteId, setConfirmDeleteId] = useState(null)

  const grouped = useMemo(() => {
    const pinned = conversations.filter((c) => c.is_pinned && !showArchived)
    const unpinned = conversations.filter((c) => !c.is_pinned || showArchived)

    const order = ['Today', 'Yesterday', 'Previous 7 days', 'Previous 30 days', 'Older']
    const map = {}
    if (pinned.length) map.Pinned = pinned
    for (const c of unpinned) {
      const bucket = bucketByTime(c.updated_at || c.created_at)
      if (!map[bucket]) map[bucket] = []
      map[bucket].push(c)
    }
    const keys = [...(pinned.length ? ['Pinned'] : []), ...order.filter((k) => map[k]?.length)]
    return keys.map((k) => ({ label: k, items: map[k] }))
  }, [conversations, showArchived])

  const startRename = (c) => {
    setEditingId(c.id)
    setEditTitle(c.title || '')
  }

  const commitRename = (id) => {
    if (editTitle.trim()) onRenameConversation?.(id, editTitle.trim())
    setEditingId(null)
  }

  return (
    <aside
      style={{
        display: 'flex',
        flexDirection: 'column',
        height: '100%',
        background: 'var(--surface-glass)',
        backdropFilter: 'blur(20px)',
        border: '1px solid var(--border)',
        borderRadius: '18px',
        padding: '12px',
        gap: '10px',
        overflow: 'hidden',
      }}
    >
      {/* Top Row: New Chat + Collapse */}
      <div style={{ display: 'flex', gap: '8px', alignItems: 'center' }}>
        <button
          type="button"
          onClick={onNewChat}
          style={{
            flex: 1,
            display: 'inline-flex',
            alignItems: 'center',
            justifyContent: 'center',
            gap: '7px',
            padding: '9px 12px',
            borderRadius: '11px',
            border: '1px solid var(--primary-hi)',
            background: 'linear-gradient(135deg, #2E7D5B, #174D38)',
            color: '#fff',
            fontWeight: 700,
            fontSize: '0.83rem',
            cursor: 'pointer',
          }}
        >
          <Plus size={15} /> New Chat
        </button>
        {onCollapse && (
          <button
            type="button"
            onClick={onCollapse}
            title="Collapse sidebar"
            style={iconBtnStyle}
          >
            <ChevronLeft size={15} />
          </button>
        )}
      </div>

      {/* Search (Ctrl+K) */}
      <div style={{ position: 'relative' }}>
        <Search size={14} style={{ position: 'absolute', left: '10px', top: '50%', transform: 'translateY(-50%)', color: 'var(--text-3)' }} />
        <input
          ref={searchInputRef}
          value={searchQuery}
          onChange={(e) => onSearchChange?.(e.target.value)}
          placeholder="Search chats & docs (Ctrl+K)"
          style={{
            width: '100%',
            padding: '7px 10px 7px 30px',
            borderRadius: '10px',
            border: '1px solid var(--border)',
            background: 'var(--surface-2)',
            color: 'var(--text-1)',
            fontSize: '0.78rem',
            outline: 'none',
            boxSizing: 'border-box',
          }}
        />
      </div>

      {/* Folders */}
      <div style={{ display: 'flex', gap: '4px', flexWrap: 'wrap' }}>
        {CHAT_FOLDERS.map((f) => {
          const active = folderFilter === f.id
          return (
            <button
              key={f.id}
              type="button"
              onClick={() => onFolderFilterChange?.(f.id)}
              style={{
                padding: '3px 8px',
                borderRadius: '999px',
                border: active ? '1px solid var(--primary)' : '1px solid var(--border)',
                background: active ? 'var(--primary)' : 'var(--surface-2)',
                color: active ? '#FFFFFF' : 'var(--text-2)',
                fontSize: '0.69rem',
                fontWeight: 600,
                cursor: 'pointer',
              }}
            >
              {f.label}
            </button>
          )
        })}
      </div>

      {/* Scrollable Conversations List */}
      <div style={{ flex: 1, overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: '12px', paddingRight: '2px' }}>
        {grouped.length === 0 ? (
          <div style={{ padding: '24px 10px', textAlign: 'center', fontSize: '0.78rem', color: 'var(--text-3)' }}>
            {showArchived ? 'No archived conversations.' : 'No matching conversations yet.'}
          </div>
        ) : (
          grouped.map((grp) => (
            <div key={grp.label} style={{ display: 'flex', flexDirection: 'column', gap: '4px' }}>
              <div style={{ fontSize: '0.67rem', fontWeight: 700, color: 'var(--text-3)', textTransform: 'uppercase', letterSpacing: '0.06em', padding: '0 4px' }}>
                {grp.label}
              </div>
              {grp.items.map((c) => {
                const isActive = c.id === activeId
                return (
                  <div
                    key={c.id}
                    style={{
                      borderRadius: '11px',
                      border: isActive ? '1px solid var(--border-strong)' : '1px solid transparent',
                      background: isActive ? 'var(--surface-2)' : 'transparent',
                      padding: '8px 9px',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      gap: '6px',
                    }}
                  >
                    {editingId === c.id ? (
                      <div style={{ display: 'flex', alignItems: 'center', gap: '4px', flex: 1 }}>
                        <input
                          value={editTitle}
                          onChange={(e) => setEditTitle(e.target.value)}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter') commitRename(c.id)
                            if (e.key === 'Escape') setEditingId(null)
                          }}
                          autoFocus
                          style={{
                            flex: 1, background: 'var(--surface-2)', border: '1px solid var(--primary)',
                            borderRadius: '6px', padding: '3px 6px', color: 'var(--text-1)', fontSize: '0.78rem', outline: 'none',
                          }}
                        />
                        <button type="button" onClick={() => commitRename(c.id)} style={miniActionBtn}><Check size={12} /></button>
                        <button type="button" onClick={() => setEditingId(null)} style={miniActionBtn}><X size={12} /></button>
                      </div>
                    ) : (
                      <>
                        <button
                          type="button"
                          onClick={() => onSelectConversation?.(c.id)}
                          style={{
                            flex: 1, minWidth: 0, textAlign: 'left', background: 'none', border: 'none',
                            padding: 0, cursor: 'pointer', color: 'var(--text-1)',
                          }}
                        >
                          <div style={{ fontSize: '0.8rem', fontWeight: 600, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis', display: 'flex', alignItems: 'center', gap: '5px' }}>
                            {c.is_pinned && <Pin size={10} style={{ color: 'var(--primary-hi)', flexShrink: 0 }} />}
                            <span style={{ overflow: 'hidden', textOverflow: 'ellipsis' }}>{c.title}</span>
                          </div>
                          <div style={{ fontSize: '0.68rem', color: 'var(--text-3)', marginTop: '2px', display: 'flex', gap: '6px' }}>
                            <span>{c.folder_id}</span>
                            <span>•</span>
                            <span>{c.message_count || 0} msgs</span>
                          </div>
                        </button>

                        {confirmDeleteId === c.id ? (
                          <button
                            type="button"
                            onClick={() => {
                              setConfirmDeleteId(null)
                              onDeleteConversation?.(c.id)
                            }}
                            style={{ background: '#b91c1c', color: '#fff', border: 'none', borderRadius: '6px', fontSize: '0.68rem', padding: '2px 7px', cursor: 'pointer' }}
                          >
                            Delete
                          </button>
                        ) : (
                          <DropdownMenu.Root>
                            <DropdownMenu.Trigger asChild>
                              <button type="button" style={miniActionBtn} aria-label="Conversation actions">
                                <MoreHorizontal size={14} />
                              </button>
                            </DropdownMenu.Trigger>
                            <DropdownMenu.Portal>
                              <DropdownMenu.Content
                                sideOffset={5}
                                style={{
                                  minWidth: '170px', background: '#071c14', border: '1px solid var(--border-strong)',
                                  borderRadius: '12px', padding: '5px', zIndex: 1200, boxShadow: '0 14px 36px rgba(0,0,0,0.6)',
                                }}
                              >
                                <DropdownMenu.Item onSelect={() => startRename(c)} style={menuItemStyle}>
                                  <Edit3 size={13} /> Rename
                                </DropdownMenu.Item>
                                <DropdownMenu.Item onSelect={() => onPinConversation?.(c.id, !c.is_pinned)} style={menuItemStyle}>
                                  <Pin size={13} /> {c.is_pinned ? 'Unpin' : 'Pin to top'}
                                </DropdownMenu.Item>
                                <DropdownMenu.Item onSelect={() => onDuplicateConversation?.(c.id)} style={menuItemStyle}>
                                  <Copy size={13} /> Duplicate
                                </DropdownMenu.Item>
                                <DropdownMenu.Sub>
                                  <DropdownMenu.SubTrigger style={menuItemStyle}>
                                    <Folder size={13} /> Move to Folder ▸
                                  </DropdownMenu.SubTrigger>
                                  <DropdownMenu.Portal>
                                    <DropdownMenu.SubContent style={{ minWidth: '130px', background: '#071c14', border: '1px solid var(--border-strong)', borderRadius: '10px', padding: '4px', zIndex: 1210 }}>
                                      {CHAT_FOLDERS.filter((f) => f.id !== 'all').map((f) => (
                                        <DropdownMenu.Item key={f.id} onSelect={() => onChangeFolder?.(c.id, f.id)} style={menuItemStyle}>
                                          {f.label}
                                        </DropdownMenu.Item>
                                      ))}
                                    </DropdownMenu.SubContent>
                                  </DropdownMenu.Portal>
                                </DropdownMenu.Sub>
                                <DropdownMenu.Item onSelect={() => onExportConversation?.(c.id, c.title, 'md')} style={menuItemStyle}>
                                  <Download size={13} /> Export Markdown
                                </DropdownMenu.Item>
                                <DropdownMenu.Item onSelect={() => onExportConversation?.(c.id, c.title, 'pdf')} style={menuItemStyle}>
                                  <Download size={13} /> Export PDF
                                </DropdownMenu.Item>
                                <DropdownMenu.Item onSelect={() => onArchiveConversation?.(c.id, !c.is_archived)} style={menuItemStyle}>
                                  {c.is_archived ? <RotateCcw size={13} /> : <Archive size={13} />}
                                  {c.is_archived ? 'Restore Chat' : 'Archive'}
                                </DropdownMenu.Item>
                                <DropdownMenu.Item onSelect={() => setConfirmDeleteId(c.id)} style={{ ...menuItemStyle, color: '#fca5a5' }}>
                                  <Trash2 size={13} /> Delete
                                </DropdownMenu.Item>
                              </DropdownMenu.Content>
                            </DropdownMenu.Portal>
                          </DropdownMenu.Root>
                        )}
                      </>
                    )}
                  </div>
                )
              })}
            </div>
          ))
        )}
      </div>

      {/* Footer: Active vs Archived Toggle */}
      <button
        type="button"
        onClick={onToggleArchived}
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          gap: '6px',
          padding: '7px 10px',
          borderRadius: '10px',
          border: '1px solid var(--border)',
          background: showArchived ? 'var(--mint-pale)' : 'var(--surface-2)',
          color: showArchived ? 'var(--text-on-mint)' : 'var(--text-2)',
          fontSize: '0.75rem',
          fontWeight: 600,
          cursor: 'pointer',
        }}
      >
        <Archive size={13} /> {showArchived ? 'Back to Active Chats' : 'View Archived Chats'}
      </button>
    </aside>
  )
}

const iconBtnStyle = {
  width: '34px',
  height: '34px',
  borderRadius: '10px',
  border: '1px solid var(--border)',
  background: 'var(--surface-2)',
  color: 'var(--text-1)',
  display: 'inline-flex',
  alignItems: 'center',
  justifyContent: 'center',
  cursor: 'pointer',
}

const miniActionBtn = {
  background: 'transparent',
  border: 'none',
  color: 'var(--text-3)',
  cursor: 'pointer',
  padding: '3px',
  display: 'inline-flex',
  alignItems: 'center',
}

const menuItemStyle = {
  display: 'flex',
  alignItems: 'center',
  gap: '8px',
  padding: '6px 9px',
  borderRadius: '7px',
  color: '#E5F3EC',
  fontSize: '0.77rem',
  cursor: 'pointer',
  outline: 'none',
}
