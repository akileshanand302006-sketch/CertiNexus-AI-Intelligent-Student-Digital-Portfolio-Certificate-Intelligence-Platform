/**
 * CertiNexus AI — Security, Privacy, Sessions, Faculty Grants & Collaborative Review Center
 */

import { useState, useEffect, useRef } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import {
  ShieldCheck, KeyRound, Users, Bell, Download, Trash2, LogOut,
  Plus, X, Check, AlertTriangle, GitBranch, Lock, Sparkles
} from 'lucide-react'
import toast from 'react-hot-toast'
import api from '../lib/api.js'
import { useAuth } from '../lib/auth.jsx'
import { connectYjsCollaborationRoom } from '../lib/collab.js'

export default function SecurityCenter() {
  const { user, logoutAll } = useAuth()
  const qc = useQueryClient()

  const [tab, setTab] = useState('sessions') // 'sessions' | 'grants' | 'collab' | 'privacy'
  const [facultyIdent, setFacultyIdent] = useState('')
  const [facultyScope, setFacultyScope] = useState('resume_review')

  const [collabTitle, setCollabTitle] = useState('Mentor Resume Feedback Room')
  const [collabInvite, setCollabInvite] = useState('')
  const [activeCollabId, setActiveCollabId] = useState(null)
  const [collabNotes, setCollabNotes] = useState('')
  const [collabPeers, setCollabPeers] = useState([])
  const collabRoomRef = useRef(null)

  const [confirmDelete, setConfirmDelete] = useState('')

  const sessionsQuery = useQuery({
    queryKey: ['auth-sessions', user?.id],
    queryFn: () => api.listAuthSessions(),
    enabled: !!user?.id,
  })

  const grantsQuery = useQuery({
    queryKey: ['faculty-grants', user?.id],
    queryFn: () => api.listFacultyGrants(),
    enabled: !!user?.id,
  })

  const collabQuery = useQuery({
    queryKey: ['collab-sessions', user?.id],
    queryFn: () => api.listCollabSessions(),
    enabled: !!user?.id,
  })

  const notifQuery = useQuery({
    queryKey: ['notifications', user?.id],
    queryFn: () => api.listNotifications(),
    enabled: !!user?.id,
  })

  const resumesQuery = useQuery({
    queryKey: ['resumes-list', user?.id],
    queryFn: () => api.listResumes(),
    enabled: !!user?.id && tab === 'collab',
  })

  const isAdminRole = ['institution_admin', 'platform_admin', 'admin'].includes(String(user?.role || '').toLowerCase())
  const aiOpsQuery = useQuery({
    queryKey: ['admin-ai-ops', user?.id],
    queryFn: () => api.getAdminAiOperations(),
    enabled: !!user?.id && isAdminRole && tab === 'ai-ops',
  })

  // Connect Yjs CRDT collaboration room when selected
  useEffect(() => {
    if (!activeCollabId) return undefined
    let active = true
    ;(async () => {
      try {
        const detail = await api.getCollabSession(activeCollabId)
        if (!active) return
        collabRoomRef.current?.destroy()
        const room = connectYjsCollaborationRoom(activeCollabId, {
          initialStateB64: detail.yjs_state_b64 || '',
          user,
          onNotesChange: (txt) => setCollabNotes(txt),
          onPresenceChange: (peers) => setCollabPeers(peers),
        })
        collabRoomRef.current = room
        setCollabNotes(room.getText())
      } catch (err) {
        toast.error(err.message || 'Could not join collaborative session')
      }
    })()
    return () => {
      active = false
      collabRoomRef.current?.destroy()
      collabRoomRef.current = null
    }
  }, [activeCollabId, user])

  const handleGrantSubmit = async (e) => {
    e.preventDefault()
    if (!facultyIdent.trim()) return
    try {
      await api.createFacultyGrant({ faculty_email_or_username: facultyIdent.trim(), scope: facultyScope })
      setFacultyIdent('')
      toast.success('Scoped faculty/mentor access granted')
      qc.invalidateQueries({ queryKey: ['faculty-grants', user?.id] })
    } catch (err) {
      toast.error(err.message || 'Could not grant access')
    }
  }

  const handleCreateCollab = async () => {
    const firstResumeId = (resumesQuery.data?.resumes || [])[0]?.id || 'portfolio-main'
    const resourceType = firstResumeId === 'portfolio-main' ? 'portfolio' : 'resume'
    try {
      const created = await api.createCollabSession({
        resource_type: resourceType,
        resource_id: firstResumeId,
        title: collabTitle || 'Collaborative Review',
        invite_email_or_username: collabInvite.trim() || null,
      })
      toast.success('Yjs collaborative review room created')
      setCollabInvite('')
      setActiveCollabId(created.id)
      qc.invalidateQueries({ queryKey: ['collab-sessions', user?.id] })
    } catch (err) {
      toast.error(err.message || 'Could not create collaboration room')
    }
  }

  const handleExportAccount = async () => {
    try {
      const data = await api.exportMyAccountData()
      const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' })
      const url = URL.createObjectURL(blob)
      const a = document.createElement('a')
      a.href = url
      a.download = `certinexus_export_${user?.username || 'account'}.json`
      a.click()
      URL.revokeObjectURL(url)
      toast.success('Personal workspace export downloaded')
    } catch (err) {
      toast.error(err.message || 'Export failed')
    }
  }

  const handleDeleteAccount = async () => {
    if (confirmDelete !== 'DELETE MY ACCOUNT') {
      toast.error('Type DELETE MY ACCOUNT exactly to confirm')
      return
    }
    try {
      await api.deleteMyAccount()
      toast.success('Account and private storage objects deleted')
      window.location.href = '/'
    } catch (err) {
      toast.error(err.message || 'Deletion failed')
    }
  }

  const sessions = sessionsQuery.data?.sessions || []
  const permissions = sessionsQuery.data?.permissions || []
  const role = sessionsQuery.data?.role || user?.role || 'student'
  const grants = grantsQuery.data?.grants || []
  const collabs = collabQuery.data?.sessions || []
  const notifications = notifQuery.data?.notifications || []

  return (
    <div className="ei-page-container" style={{ maxWidth: 1120 }}>
      <div className="ei-card-solid" style={{ padding: '22px 24px', display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '12px' }}>
        <div>
          <div className="ei-eyebrow" style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
            <ShieldCheck size={13} style={{ color: 'var(--primary)' }} /> Multi-User Security & Collaboration
          </div>
          <h1 style={{ margin: '4px 0 0', fontSize: '1.45rem' }}>Account Security, Access Grants & Co-Editing</h1>
          <p style={{ margin: '4px 0 0', fontSize: '0.84rem', color: 'var(--text-2)' }}>
            Active Role: <strong style={{ textTransform: 'capitalize', color: 'var(--primary)' }}>{role.replace('_', ' ')}</strong> • HttpOnly Cookie + JWT Session • Supabase RLS Isolated
          </p>
        </div>

        <button type="button" onClick={logoutAll} className="ei-btn-ghost" style={{ color: 'var(--danger)' }}>
          <LogOut size={14} /> Sign Out All Devices
        </button>
      </div>

      {/* Tabs */}
      <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
        {[
          { id: 'sessions', label: 'Sessions & RBAC', icon: KeyRound },
          { id: 'grants', label: 'Faculty Access Grants', icon: Users },
          { id: 'collab', label: 'Yjs Co-Editing Rooms', icon: GitBranch },
          { id: 'notifications', label: `Notifications (${notifications.filter((n) => !n.is_read).length})`, icon: Bell },
          ...(isAdminRole ? [{ id: 'ai-ops', label: 'AI Operations', icon: ShieldCheck }] : []),
          { id: 'privacy', label: 'Data Rights & Privacy', icon: Lock },
        ].map((t) => {
          const Icon = t.icon
          const active = tab === t.id
          return (
            <button
              key={t.id}
              type="button"
              onClick={() => setTab(t.id)}
              className={active ? 'ei-btn-primary' : 'ei-btn-ghost'}
              style={{ height: '36px', fontSize: '0.8rem' }}
            >
              <Icon size={14} /> {t.label}
            </button>
          )
        })}
      </div>

      {/* TAB: SESSIONS & RBAC */}
      {tab === 'sessions' && (
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(320px, 1fr))', gap: '16px' }}>
          <div className="ei-card-solid" style={{ padding: '18px 20px' }}>
            <h3 style={{ margin: '0 0 12px', fontSize: '1rem' }}>Active Authenticated Sessions ({sessions.length})</h3>
            {sessions.length === 0 ? (
              <div style={{ fontSize: '0.82rem', color: 'var(--text-3)' }}>No tracked sessions found.</div>
            ) : (
              <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
                {sessions.map((s) => (
                  <div key={s.id} style={subItem}>
                    <div style={{ minWidth: 0 }}>
                      <div style={{ fontSize: '0.8rem', fontWeight: 700, color: 'var(--text-1)', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                        {s.user_agent || 'Authenticated Session'}
                      </div>
                      <div style={{ fontSize: '0.71rem', color: 'var(--text-3)' }}>
                        Network: {s.ip_prefix || 'Local'} • Expires {s.expires_at ? new Date(s.expires_at).toLocaleDateString() : 'N/A'}
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={async () => {
                        await api.revokeAuthSession(s.id)
                        toast.success('Session revoked')
                        qc.invalidateQueries({ queryKey: ['auth-sessions', user?.id] })
                      }}
                      className="ei-btn-ghost"
                      style={{ height: '28px', fontSize: '0.72rem', color: 'var(--danger)' }}
                    >
                      Revoke
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="ei-card-solid" style={{ padding: '18px 20px' }}>
            <h3 style={{ margin: '0 0 12px', fontSize: '1rem' }}>Server-Enforced Permissions ({permissions.length})</h3>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: '6px' }}>
              {permissions.map((p) => (
                <span key={p} style={{ padding: '4px 9px', borderRadius: '999px', background: 'var(--mint-pale)', color: 'var(--text-on-mint)', fontSize: '0.72rem', fontWeight: 600, fontFamily: 'var(--font-code)' }}>
                  {p}
                </span>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* TAB: EXPLICIT FACULTY ACCESS GRANTS */}
      {tab === 'grants' && (
        <div className="ei-card-solid" style={{ padding: '20px', display: 'flex', flexDirection: 'column', gap: '16px' }}>
          <div>
            <h3 style={{ margin: 0, fontSize: '1.05rem' }}>Explicit Student-Controlled Faculty Access</h3>
            <p style={{ margin: '4px 0 0', fontSize: '0.82rem', color: 'var(--text-2)' }}>
              Faculty members never have default access to your private records. Grant or revoke temporary review scopes here.
            </p>
          </div>
          <form onSubmit={handleGrantSubmit} style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
            <input
              value={facultyIdent}
              onChange={(e) => setFacultyIdent(e.target.value)}
              placeholder="Faculty email or username"
              style={{ ...fieldInput, flex: 1, minWidth: '220px' }}
            />
            <select value={facultyScope} onChange={(e) => setFacultyScope(e.target.value)} style={fieldInput}>
              <option value="resume_review">Resume Review</option>
              <option value="portfolio_feedback">Portfolio Feedback</option>
              <option value="academic_advising">Academic Advising</option>
            </select>
            <button type="submit" className="ei-btn-primary">
              <Plus size={14} /> Grant Scoped Access
            </button>
          </form>

          {grants.length === 0 ? (
            <div style={{ fontSize: '0.82rem', color: 'var(--text-3)' }}>No active faculty grants.</div>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
              {grants.map((g) => (
                <div key={g.id} style={subItem}>
                  <div>
                    <div style={{ fontWeight: 700, fontSize: '0.84rem' }}>{g.faculty_name} ↔ {g.student_name}</div>
                    <div style={{ fontSize: '0.73rem', color: 'var(--text-3)' }}>Scope: {g.scope} • Expires {g.expires_at ? new Date(g.expires_at).toLocaleDateString() : 'Never'}</div>
                  </div>
                  {g.student_id === user?.id && (
                    <button
                      type="button"
                      onClick={async () => {
                        await api.revokeFacultyGrant(g.id)
                        toast.success('Faculty access revoked')
                        qc.invalidateQueries({ queryKey: ['faculty-grants', user?.id] })
                      }}
                      className="ei-btn-ghost"
                      style={{ height: '30px', fontSize: '0.74rem', color: 'var(--danger)' }}
                    >
                      Revoke
                    </button>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* TAB: YJS COLLABORATIVE EDITING ROOMS */}
      {tab === 'collab' && (
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(320px, 1fr))', gap: '16px' }}>
          <div className="ei-card-solid" style={{ padding: '18px 20px', display: 'flex', flexDirection: 'column', gap: '10px' }}>
            <h3 style={{ margin: 0, fontSize: '1rem' }}>Create Yjs Co-Editing Room</h3>
            <input value={collabTitle} onChange={(e) => setCollabTitle(e.target.value)} placeholder="Session title" style={fieldInput} />
            <input value={collabInvite} onChange={(e) => setCollabInvite(e.target.value)} placeholder="Optional collaborator email/username" style={fieldInput} />
            <button type="button" onClick={handleCreateCollab} className="ei-btn-primary">
              <Sparkles size={14} /> Start CRDT Room
            </button>

            <div style={{ borderTop: '1px solid var(--border)', paddingTop: '10px', display: 'flex', flexDirection: 'column', gap: '6px' }}>
              <div style={{ fontSize: '0.76rem', fontWeight: 700, color: 'var(--text-2)' }}>Authorized Rooms ({collabs.length})</div>
              {collabs.map((c) => (
                <button
                  key={c.id}
                  type="button"
                  onClick={() => setActiveCollabId(c.id)}
                  style={{
                    ...subItem,
                    width: '100%',
                    textAlign: 'left',
                    cursor: 'pointer',
                    borderColor: activeCollabId === c.id ? 'var(--primary)' : 'var(--border)',
                  }}
                >
                  <div>
                    <div style={{ fontSize: '0.8rem', fontWeight: 700 }}>{c.title}</div>
                    <div style={{ fontSize: '0.7rem', color: 'var(--text-3)' }}>v{c.version} • {c.resource_type}</div>
                  </div>
                </button>
              ))}
            </div>
          </div>

          <div className="ei-card-solid" style={{ padding: '18px 20px', display: 'flex', flexDirection: 'column', gap: '10px' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <h3 style={{ margin: 0, fontSize: '1rem' }}>Live CRDT Shared Feedback Editor</h3>
              <span style={{ fontSize: '0.72rem', color: 'var(--primary)', fontWeight: 700 }}>
                {collabPeers.length ? `${collabPeers.length} live peer(s)` : activeCollabId ? 'Yjs synced' : 'Select a room'}
              </span>
            </div>
            <textarea
              rows={10}
              disabled={!activeCollabId}
              value={collabNotes}
              onChange={(e) => {
                setCollabNotes(e.target.value)
                collabRoomRef.current?.setText(e.target.value)
              }}
              placeholder={activeCollabId ? 'Write concurrent resume/portfolio feedback merged losslessly via Yjs CRDT...' : 'Create or select an authorized room on the left.'}
              style={{ ...fieldInput, resize: 'vertical', lineHeight: 1.5 }}
            />
          </div>
        </div>
      )}

      {/* TAB: NOTIFICATIONS */}
      {tab === 'notifications' && (
        <div className="ei-card-solid" style={{ padding: '20px', display: 'flex', flexDirection: 'column', gap: '10px' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <h3 style={{ margin: 0, fontSize: '1rem' }}>Realtime Activity & Security Notifications</h3>
            <button
              type="button"
              onClick={async () => {
                await api.markAllNotificationsRead()
                qc.invalidateQueries({ queryKey: ['notifications', user?.id] })
              }}
              className="ei-btn-soft"
              style={{ height: '30px', fontSize: '0.74rem' }}
            >
              <Check size={13} /> Mark All Read
            </button>
          </div>
          {notifications.length === 0 ? (
            <div style={{ fontSize: '0.82rem', color: 'var(--text-3)' }}>No notifications recorded yet.</div>
          ) : (
            notifications.map((n) => (
              <div key={n.id} style={{ ...subItem, opacity: n.is_read ? 0.72 : 1 }}>
                <div>
                  <div style={{ fontWeight: 700, fontSize: '0.83rem' }}>{n.title}</div>
                  {n.body && <div style={{ fontSize: '0.74rem', color: 'var(--text-2)' }}>{n.body}</div>}
                </div>
                {!n.is_read && (
                  <button
                    type="button"
                    onClick={async () => {
                      await api.markNotificationRead(n.id)
                      qc.invalidateQueries({ queryKey: ['notifications', user?.id] })
                    }}
                    className="ei-btn-ghost"
                    style={{ height: '28px', fontSize: '0.72rem' }}
                  >
                    Mark Read
                  </button>
                )}
              </div>
            ))
          )}
        </div>
      )}

      {/* TAB: ADMIN AI OPERATIONS TELEMETRY */}
      {tab === 'ai-ops' && isAdminRole && (
        <div className="ei-card-solid" style={{ padding: '20px', display: 'flex', flexDirection: 'column', gap: '12px' }}>
          <h3 style={{ margin: 0, fontSize: '1.05rem' }}>Internal AI Operations Telemetry (Aggregated)</h3>
          <p style={{ margin: 0, fontSize: '0.8rem', color: 'var(--text-2)' }}>
            Scope: {aiOpsQuery.data?.scope || 'institution'} • Strictly aggregated latency, token usage, cost estimates, and tool health without private student prompts.
          </p>
          {aiOpsQuery.isLoading ? (
            <div style={{ fontSize: '0.82rem', color: 'var(--text-3)' }}>Loading AI telemetry...</div>
          ) : (
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(170px, 1fr))', gap: '10px' }}>
              <div style={subItem}><span>Total Requests</span><strong>{aiOpsQuery.data?.total_requests ?? 0}</strong></div>
              <div style={subItem}><span>Active Users</span><strong>{aiOpsQuery.data?.active_users ?? 0}</strong></div>
              <div style={subItem}><span>Avg Latency</span><strong>{aiOpsQuery.data?.avg_latency_ms ?? 0} ms</strong></div>
              <div style={subItem}><span>Failure Rate</span><strong>{aiOpsQuery.data?.failure_rate_pct ?? 0}%</strong></div>
              <div style={subItem}><span>Tool Success</span><strong>{aiOpsQuery.data?.tool_executions?.success_rate_pct ?? 100}%</strong></div>
              <div style={subItem}><span>Est. Provider Cost</span><strong>${aiOpsQuery.data?.estimated_cost_usd ?? 0}</strong></div>
            </div>
          )}
        </div>
      )}

      {/* TAB: DATA RIGHTS & PRIVACY */}
      {tab === 'privacy' && (
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(320px, 1fr))', gap: '16px' }}>
          <div className="ei-card-solid" style={{ padding: '20px', display: 'flex', flexDirection: 'column', gap: '10px' }}>
            <h3 style={{ margin: 0, fontSize: '1rem' }}>Export Personal Data</h3>
            <p style={{ margin: 0, fontSize: '0.82rem', color: 'var(--text-2)' }}>
              Download a structured JSON bundle of your profile, extracted certificates, skills, achievements, share links, and audit trail.
            </p>
            <button type="button" onClick={handleExportAccount} className="ei-btn-primary" style={{ alignSelf: 'flex-start' }}>
              <Download size={14} /> Export My Data (JSON)
            </button>
          </div>

          <div className="ei-card-solid" style={{ padding: '20px', border: '1px solid var(--danger)', display: 'flex', flexDirection: 'column', gap: '10px' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '8px', color: 'var(--danger)' }}>
              <AlertTriangle size={16} />
              <h3 style={{ margin: 0, fontSize: '1rem', color: 'var(--danger)' }}>Delete Account & Private Storage</h3>
            </div>
            <p style={{ margin: 0, fontSize: '0.8rem', color: 'var(--text-2)' }}>
              Permanently deletes your user record, Supabase Auth user, uploaded certificate/resume storage blobs, vector embeddings, and conversation history.
            </p>
            <input
              value={confirmDelete}
              onChange={(e) => setConfirmDelete(e.target.value)}
              placeholder="Type DELETE MY ACCOUNT"
              style={fieldInput}
            />
            <button type="button" onClick={handleDeleteAccount} className="ei-btn-ghost" style={{ alignSelf: 'flex-start', color: 'var(--danger)', borderColor: 'var(--danger)' }}>
              <Trash2 size={14} /> Permanently Delete Account
            </button>
          </div>
        </div>
      )}
    </div>
  )
}

const subItem = {
  display: 'flex',
  alignItems: 'center',
  justifyContent: 'space-between',
  gap: '10px',
  padding: '10px 12px',
  borderRadius: '12px',
  border: '1px solid var(--border)',
  background: 'var(--surface-2)',
}

const fieldInput = {
  padding: '8px 11px',
  borderRadius: '10px',
  border: '1px solid var(--border)',
  background: 'var(--surface-2)',
  color: 'var(--text-1)',
  fontSize: '0.82rem',
  outline: 'none',
}
