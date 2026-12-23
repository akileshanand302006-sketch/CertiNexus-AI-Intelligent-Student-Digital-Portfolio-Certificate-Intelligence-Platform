/**
 * CertiNexus AI — Left Workspace & Conversation Sidebar
 * Inspired by clean productivity workspaces:
 * - Workspace Navigation: Home, New Chat, My Documents, My Tasks, My Reports, Saved Responses
 * - Chronological Threads: Pinned, Today, Yesterday, Previous 7 days, Previous 30 days, Older
 * - Search, Folders, Rename, Pin, Duplicate, Share, Export (MD/PDF), Archive, Delete
 * - Student Profile & Settings footer
 */

import { useState, useMemo } from 'react'
import {
  Plus, Search, Pin, Archive, Trash2, Edit3, Copy, Download,
  Folder, MoreHorizontal, Check, X, RotateCcw, ChevronLeft,
  Home, FileText, CheckSquare, FileBarChart2, Bookmark, Settings,
  Share2, Sparkles, Command, Shield
} from 'lucide-react'
import { Link } from 'react-router-dom'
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
  user,
  activeView = 'home',
  onSelectView,
  pendingTasksCount = 0,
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
  onShareConversation,
  onExportConversation,
  onDeleteConversation,
  onOpenCommandBar,
  onOpenSettings,
  onCollapse,
  activeModelName = 'CertiNexus Portfolio AI',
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

  const navItems = [
    { id: 'home', label: 'Home', icon: Home },
    { id: 'new_chat', label: 'New Chat', icon: Plus, isAction: true },
    { id: 'documents', label: 'My Documents', icon: FileText },
    { id: 'tasks', label: 'My Tasks', icon: CheckSquare, badge: pendingTasksCount || null },
    { id: 'reports', label: 'My Reports', icon: FileBarChart2 },
    { id: 'saved', label: 'Saved Responses', icon: Bookmark },
  ]

  const userName = user?.full_name || user?.username || 'Student'
  const initials = userName
    .split(' ')
    .filter(Boolean)
    .slice(0, 2)
    .map((x) => x[0].toUpperCase())
    .join('') || 'S'

  return (
    <aside
      style={{
        display: 'flex',
        flexDirection: 'column',
        height: '100%',
        background: 'var(--surface-1)',
        border: '1px solid var(--border)',
        borderRadius: '20px',
        padding: '12px',
        gap: '10px',
        overflow: 'hidden',
        boxShadow: 'var(--shadow-card)',
      }}
    >
      {/* Top Row: User / Brand Identity + Collapse + Cmd+K */}
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '8px', padding: '2px 2px 4px' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '8px', minWidth: 0 }}>
          <div
            style={{
              width: '28px',
              height: '28px',
              borderRadius: '9px',
              background: 'linear-gradient(135deg, #2E7D5B, #174D38)',
              color: '#fff',
              display: 'grid',
              placeItems: 'center',
              fontSize: '0.72rem',
              fontWeight: 800,
              flexShrink: 0,
            }}
          >
            {initials}
          </div>
          <div style={{ minWidth: 0 }}>
            <div style={{ fontSize: '0.82rem', fontWeight: 700, color: 'var(--text-1)', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
              {userName}
            </div>
            <div style={{ fontSize: '0.67rem', color: 'var(--success)', fontWeight: 600, display: 'flex', alignItems: 'center', gap: '4px' }}>
              <span style={{ width: 6, height: 6, borderRadius: '50%', background: 'var(--success)' }} />
              AI Workspace Online
            </div>
          </div>
        </div>
        <div style={{ display: 'flex', alignItems: 'center', gap: '4px' }}>
          {onOpenCommandBar && (
            <button type="button" onClick={onOpenCommandBar} title="Command Bar (Ctrl+K)" style={iconBtnStyle}>
              <Command size={13} />
            </button>
          )}
          {onCollapse && (
            <button type="button" onClick={onCollapse} title="Collapse sidebar" style={iconBtnStyle}>
              <ChevronLeft size={14} />
            </button>
          )}
        </div>
      </div>

      {/* Primary Workspace Nav Links */}
      <nav aria-label="Workspace navigation" style={{ display: 'flex', flexDirection: 'column', gap: '2px' }}>
        {navItems.map((item) => {
          const Icon = item.icon
          const active = !item.isAction && activeView === item.id
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => (item.id === 'new_chat' ? onNewChat?.() : onSelectView?.(item.id))}
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                width: '100%',
                padding: '7px 10px',
                borderRadius: '10px',
                border: active ? '1px solid var(--border-strong)' : '1px solid transparent',
                background: active ? 'var(--surface-2)' : 'transparent',
                color: active ? 'var(--text-1)' : 'var(--text-2)',
                fontSize: '0.8rem',
                fontWeight: active ? 700 : 500,
                cursor: 'pointer',
                textAlign: 'left',
              }}
            >
              <span style={{ display: 'inline-flex', alignItems: 'center', gap: '8px' }}>
                <Icon size={14} style={{ color: active || item.isAction ? 'var(--primary)' : 'var(--text-2)' }} />
                <span>{item.label}</span>
              </span>
              {item.badge != null && (
                <span style={{ fontSize: '0.67rem', fontWeight: 700, padding: '1px 7px', borderRadius: '999px', background: 'var(--champagne-soft)', color: 'var(--champagne-ink)' }}>
                  {item.badge}
                </span>
              )}
            </button>
          )
        })}
      </nav>

      {/* Search + Compact Folders */}
      <div style={{ display: 'flex', flexDirection: 'column', gap: '6px', paddingTop: '4px', borderTop: '1px solid var(--border-subtle)' }}>
        <div style={{ position: 'relative' }}>
          <Search size={13} style={{ position: 'absolute', left: '9px', top: '50%', transform: 'translateY(-50%)', color: 'var(--text-3)' }} />
          <input
            ref={searchInputRef}
            value={searchQuery}
            onChange={(e) => onSearchChange?.(e.target.value)}
            placeholder="Search conversations..."
            style={{
              width: '100%',
              padding: '6px 9px 6px 28px',
              borderRadius: '9px',
              border: '1px solid var(--border)',
              background: 'var(--surface-2)',
              color: 'var(--text-1)',
              fontSize: '0.76rem',
              outline: 'none',
              boxSizing: 'border-box',
            }}
          />
        </div>
        <div style={{ display: 'flex', gap: '4px', overflowX: 'auto', paddingBottom: '2px', scrollbarWidth: 'none' }}>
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
                  fontSize: '0.67rem',
                  fontWeight: 600,
                  cursor: 'pointer',
                  whiteSpace: 'nowrap',
                }}
              >
                {f.label}
              </button>
            )
          })}
        </div>
      </div>

      {/* Chronological Conversation History */}
      <div style={{ flex: 1, overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: '10px', paddingRight: '2px' }}>
        {grouped.length === 0 ? (
          <div style={{ padding: '18px 8px', textAlign: 'center', fontSize: '0.75rem', color: 'var(--text-3)' }}>
            {showArchived ? 'No archived chats.' : 'Start a new conversation to see history.'}
          </div>
        ) : (
          grouped.map((grp) => (
            <div key={grp.label} style={{ display: 'flex', flexDirection: 'column', gap: '2px' }}>
              <div style={{ fontSize: '0.65rem', fontWeight: 700, color: 'var(--text-3)', textTransform: 'uppercase', letterSpacing: '0.06em', padding: '0 6px', marginBottom: '2px' }}>
                {grp.label}
              </div>
              {grp.items.map((c) => {
                const isActive = activeView === 'chat' && c.id === activeId
                return (
                  <div
                    key={c.id}
                    style={{
                      borderRadius: '10px',
                      border: isActive ? '1px solid var(--border-strong)' : '1px solid transparent',
                      background: isActive ? 'var(--surface-2)' : 'transparent',
                      padding: '6px 8px',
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
                            borderRadius: '6px', padding: '3px 6px', color: 'var(--text-1)', fontSize: '0.76rem', outline: 'none',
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
                          <div style={{ fontSize: '0.78rem', fontWeight: isActive ? 700 : 500, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis', display: 'flex', alignItems: 'center', gap: '5px' }}>
                            {c.is_pinned && <Pin size={10} style={{ color: 'var(--primary)', flexShrink: 0 }} />}
                            <span style={{ overflow: 'hidden', textOverflow: 'ellipsis' }}>{c.title}</span>
                          </div>
                        </button>

                        {confirmDeleteId === c.id ? (
                          <button
                            type="button"
                            onClick={() => {
                              setConfirmDeleteId(null)
                              onDeleteConversation?.(c.id)
                            }}
                            style={{ background: 'var(--danger)', color: '#fff', border: 'none', borderRadius: '6px', fontSize: '0.67rem', padding: '2px 7px', cursor: 'pointer' }}
                          >
                            Confirm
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
                                  minWidth: '175px', background: 'var(--surface-2)', border: '1px solid var(--border-strong)',
                                  borderRadius: '12px', padding: '5px', zIndex: 10040, boxShadow: 'var(--shadow-elevated)',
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
                                <DropdownMenu.Item onSelect={() => onShareConversation?.(c)} style={menuItemStyle}>
                                  <Share2 size={13} /> {c.is_shared ? 'Manage Share Link' : 'Share Privately'}
                                </DropdownMenu.Item>
                                <DropdownMenu.Sub>
                                  <DropdownMenu.SubTrigger style={menuItemStyle}>
                                    <Folder size={13} /> Move Folder ▸
                                  </DropdownMenu.SubTrigger>
                                  <DropdownMenu.Portal>
                                    <DropdownMenu.SubContent style={{ minWidth: '130px', background: 'var(--surface-2)', border: '1px solid var(--border-strong)', borderRadius: '10px', padding: '4px', zIndex: 10045, boxShadow: 'var(--shadow-elevated)' }}>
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
                                <DropdownMenu.Item onSelect={() => setConfirmDeleteId(c.id)} style={{ ...menuItemStyle, color: 'var(--danger)' }}>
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

      {/* Bottom Workspace Card: Active Model + Archived Toggle + Settings */}
      <div style={{ display: 'flex', flexDirection: 'column', gap: '6px', paddingTop: '6px', borderTop: '1px solid var(--border-subtle)' }}>
        <div
          style={{
            padding: '8px 10px',
            borderRadius: '12px',
            background: 'var(--surface-2)',
            border: '1px solid var(--border)',
            display: 'flex',
            flexDirection: 'column',
            gap: '4px',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: '6px', fontSize: '0.73rem', fontWeight: 700, color: 'var(--text-1)' }}>
            <Sparkles size={12} style={{ color: 'var(--primary)' }} />
            <span style={{ whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{activeModelName}</span>
          </div>
          <div style={{ fontSize: '0.67rem', color: 'var(--text-3)' }}>Evidence-grounded • RLS isolated</div>
        </div>

        <div style={{ display: 'flex', gap: '6px' }}>
          <button
            type="button"
            onClick={onToggleArchived}
            style={{
              flex: 1,
              display: 'inline-flex',
              alignItems: 'center',
              justifyContent: 'center',
              gap: '5px',
              padding: '6px 8px',
              borderRadius: '9px',
              border: '1px solid var(--border)',
              background: showArchived ? 'var(--mint-pale)' : 'var(--surface-2)',
              color: showArchived ? 'var(--text-on-mint)' : 'var(--text-2)',
              fontSize: '0.72rem',
              fontWeight: 600,
              cursor: 'pointer',
            }}
          >
            <Archive size={12} /> {showArchived ? 'Active' : 'Archived'}
          </button>
          <button
            type="button"
            onClick={onOpenSettings}
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              justifyContent: 'center',
              gap: '5px',
              padding: '6px 10px',
              borderRadius: '9px',
              border: '1px solid var(--border)',
              background: 'var(--surface-2)',
              color: 'var(--text-2)',
              fontSize: '0.72rem',
              fontWeight: 600,
              cursor: 'pointer',
            }}
            title="AI Settings & Metrics"
          >
            <Settings size={12} /> Settings
          </button>
          <Link
            to="/security"
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              justifyContent: 'center',
              gap: '4px',
              padding: '6px 9px',
              borderRadius: '9px',
              border: '1px solid var(--border)',
              background: 'var(--surface-2)',
              color: 'var(--text-2)',
              fontSize: '0.72rem',
              fontWeight: 600,
              textDecoration: 'none',
            }}
            title="Security & Privacy Center"
          >
            <Shield size={12} />
          </Link>
        </div>
      </div>
    </aside>
  )
}

const iconBtnStyle = {
  width: '28px',
  height: '28px',
  borderRadius: '8px',
  border: '1px solid var(--border)',
  background: 'var(--surface-2)',
  color: 'var(--text-2)',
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
  color: 'var(--text-1)',
  fontSize: '0.76rem',
  cursor: 'pointer',
  outline: 'none',
}
