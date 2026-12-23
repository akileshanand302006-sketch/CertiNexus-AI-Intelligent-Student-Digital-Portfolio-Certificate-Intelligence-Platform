/**
 * CertiNexus AI — Zod-Validated Generative UI Component Registry
 *
 * Security model:
 * - Never executes LLM-generated code or arbitrary JSX.
 * - Every tool-generated UI card is schema-validated via Zod (`safeParse`) against a strict allowlist.
 * - All mutating approval cards carry server-issued expiring approval tokens verified on FastAPI.
 */

import { useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { z } from 'zod'
import {
  ResponsiveContainer,
  AreaChart,
  Area,
  BarChart,
  Bar,
  PieChart,
  Pie,
  Cell,
  XAxis,
  YAxis,
  Tooltip,
  CartesianGrid,
} from 'recharts'
import {
  Award,
  BookOpen,
  CheckCircle2,
  AlertTriangle,
  FileText,
  ArrowUpRight,
  ShieldCheck,
  ShieldAlert,
  Loader2,
  XCircle,
  Compass,
  Briefcase,
  Layers,
  GitCompare,
} from 'lucide-react'

const AcademicChartSchema = z.object({
  latest_cgpa: z.union([z.number(), z.string()]).nullable().optional(),
  total_marksheets: z.number().optional().default(0),
  arrears: z.record(z.string(), z.any()).optional().default({}),
  semesters: z.array(
    z.object({
      semester: z.string().optional(),
      degree: z.string().nullable().optional(),
      sgpa: z.union([z.number(), z.string()]).nullable().optional(),
      cgpa: z.union([z.number(), z.string()]).nullable().optional(),
      result: z.string().nullable().optional(),
      confirmed: z.boolean().optional(),
      document_id: z.string().nullable().optional(),
    })
  ),
})

const SubjectMarksSchema = z.object({
  subject_count: z.number().optional().default(0),
  subjects: z.array(
    z.object({
      semester: z.string().nullable().optional(),
      subject_code: z.string().nullable().optional(),
      subject_name: z.string().nullable().optional(),
      total_marks: z.union([z.number(), z.string()]).nullable().optional(),
      grade: z.string().nullable().optional(),
      result: z.string().nullable().optional(),
      document_id: z.string().nullable().optional(),
    })
  ),
})

const SkillEvidenceSchema = z.object({
  total_skills: z.number().optional().default(0),
  corroborated_count: z.number().optional().default(0),
  skills: z.array(
    z.object({
      skill: z.string(),
      category: z.string().optional(),
      tier: z.string().optional(),
      score: z.union([z.number(), z.string()]).optional(),
      has_project: z.boolean().optional(),
      has_coursework: z.boolean().optional(),
    })
  ),
})

const ApprovalRequestSchema = z.object({
  approval_id: z.string(),
  approval_token: z.string(),
  tool_name: z.string(),
  action_description: z.string(),
  target_resource_type: z.string().optional(),
  target_resource_id: z.string().optional(),
  consequences: z.string().optional(),
  status: z.string().optional().default('pending'),
  execution_result: z.record(z.string(), z.any()).optional(),
  expires_at: z.string().nullable().optional(),
})

const PortfolioReadinessSchema = z.object({
  completeness_score: z.number().optional().default(0),
  total_documents: z.number().optional().default(0),
  unique_skills: z.number().optional().default(0),
  saved_resumes: z.number().optional().default(0),
  unreviewed_documents: z.number().optional().default(0),
  missing_sections: z.array(z.string()).optional().default([]),
})

const ResumeComparisonSchema = z.object({
  resumes: z.array(
    z.object({
      id: z.string(),
      title: z.string(),
      target_role: z.string().optional(),
      ats_score_pct: z.number().nullable().optional(),
      word_count: z.number().optional(),
      populated_sections: z.array(z.string()).optional(),
    })
  ),
  only_in_first: z.array(z.string()).optional().default([]),
  only_in_second: z.array(z.string()).optional().default([]),
})

const ResumePreviewSchema = z.object({
  resume_id: z.string().optional(),
  title: z.string().optional(),
  target_role: z.string().optional(),
  status: z.string().optional(),
  ats_score_pct: z.number().nullable().optional(),
  section_count: z.number().optional(),
})

const DocumentListSchema = z.object({
  documents: z.array(
    z.object({
      id: z.string(),
      title: z.string(),
      category: z.string().nullable().optional(),
      document_type: z.string().nullable().optional(),
      organization: z.string().nullable().optional(),
      confirmed: z.boolean().optional(),
      verified: z.boolean().optional(),
      confidence: z.number().optional(),
    })
  ),
})

const DocumentComparisonSchema = z.object({
  documents: z.array(
    z.object({
      id: z.string(),
      title: z.string(),
      category: z.string().nullable().optional(),
      organization: z.string().nullable().optional(),
      issue_date: z.string().nullable().optional(),
      skills: z.array(z.string()).optional().default([]),
      confirmed: z.boolean().optional(),
    })
  ),
})

const ValidationAuditSchema = z.object({
  issue_count: z.number().optional().default(0),
  issues: z.array(z.record(z.string(), z.any())).optional().default([]),
  pending_count: z.number().optional().default(0),
  pending_items: z.array(z.record(z.string(), z.any())).optional().default([]),
  consistency_score: z.union([z.number(), z.string()]).nullable().optional(),
})

const SkillGapSchema = z.object({
  role: z.string(),
  coverage_pct: z.number().optional().default(0),
  matched_skills: z.array(z.string()).optional().default([]),
  missing_skills: z.array(z.string()).optional().default([]),
})

const NavigationActionSchema = z.object({
  route: z.string().startsWith('/'),
  label: z.string(),
})

const AnalyticsDistributionSchema = z.object({
  title: z.string().optional().default('Distribution Analytics'),
  total: z.number().optional(),
  items: z.array(
    z.object({
      name: z.string(),
      value: z.number(),
    })
  ),
})

const ANALYTICS_PALETTE = ['#2E7D5B', '#5EBE97', '#C8A45D', '#4B9CD3', '#8B7AE8', '#E07A5F', '#174D38', '#95D5B2']

const SourceCitationSchema = z.object({
  citations: z.array(
    z.object({
      index: z.number().optional(),
      document_id: z.string().nullable().optional(),
      title: z.string(),
      page: z.number().optional().default(1),
      section_name: z.string().optional(),
      is_confirmed: z.boolean().optional(),
      excerpt: z.string().optional(),
    })
  ),
})

function AcademicChartView({ data }) {
  const chartData = (data.semesters || [])
    .map((s, i) => ({
      name: s.semester || `Sem ${i + 1}`,
      sgpa: Number.parseFloat(s.sgpa) || 0,
      cgpa: Number.parseFloat(s.cgpa) || null,
      result: s.result || 'N/A',
      docId: s.document_id,
    }))
    .filter((d) => d.sgpa > 0 || d.cgpa)

  return (
    <div style={cardShell}>
      <div style={cardHdr}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '7px' }}>
          <BookOpen size={14} style={{ color: 'var(--primary)' }} />
          <span>Academic Trajectory ({data.total_marksheets} marksheet{data.total_marksheets === 1 ? '' : 's'})</span>
        </div>
        {data.latest_cgpa != null && (
          <span style={pillPrimary}>CGPA {data.latest_cgpa}</span>
        )}
      </div>

      {chartData.length > 0 ? (
        <div style={{ width: '100%', height: 175 }}>
          <ResponsiveContainer width="100%" height="100%">
            <AreaChart data={chartData} margin={{ top: 8, right: 12, left: -18, bottom: 0 }}>
              <defs>
                <linearGradient id="aiSgpaGrad" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="5%" stopColor="#2E7D5B" stopOpacity={0.35} />
                  <stop offset="95%" stopColor="#2E7D5B" stopOpacity={0.02} />
                </linearGradient>
              </defs>
              <CartesianGrid strokeDasharray="3 3" stroke="rgba(38,58,48,0.08)" />
              <XAxis dataKey="name" tick={{ fontSize: 11, fill: '#526258' }} />
              <YAxis domain={[0, 10]} tick={{ fontSize: 11, fill: '#526258' }} />
              <Tooltip
                contentStyle={{
                  background: 'var(--surface-2)',
                  border: '1px solid var(--border)',
                  borderRadius: '10px',
                  fontSize: '0.76rem',
                }}
              />
              <Area type="monotone" dataKey="sgpa" stroke="#2E7D5B" strokeWidth={2.2} fill="url(#aiSgpaGrad)" name="SGPA" />
            </AreaChart>
          </ResponsiveContainer>
        </div>
      ) : (
        <div style={{ fontSize: '0.78rem', color: 'var(--text-2)' }}>
          {data.semesters.length} semester record(s) found; numeric SGPA chart appears when SGPA values are present.
        </div>
      )}

      <div style={{ display: 'flex', flexWrap: 'wrap', gap: '8px', marginTop: '6px' }}>
        {data.semesters.slice(0, 6).map((s, idx) => (
          <div key={idx} style={miniStatChip}>
            <strong>{s.semester || `Sem ${idx + 1}`}</strong>: SGPA {s.sgpa ?? 'N/A'} • {s.confirmed ? 'Confirmed' : 'Extracted'}
          </div>
        ))}
      </div>
    </div>
  )
}

function SubjectMarksTableView({ data }) {
  return (
    <div style={cardShell}>
      <div style={cardHdr}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '7px' }}>
          <Layers size={14} style={{ color: 'var(--info)' }} />
          <span>Extracted Subject Performance ({data.subject_count} total)</span>
        </div>
      </div>
      <div style={{ overflowX: 'auto' }}>
        <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.76rem' }}>
          <thead>
            <tr style={{ borderBottom: '1px solid var(--border)', textAlign: 'left', color: 'var(--text-3)' }}>
              <th style={thStyle}>Code</th>
              <th style={thStyle}>Subject</th>
              <th style={thStyle}>Marks</th>
              <th style={thStyle}>Grade</th>
              <th style={thStyle}>Result</th>
            </tr>
          </thead>
          <tbody>
            {data.subjects.slice(0, 10).map((sub, i) => (
              <tr key={i} style={{ borderBottom: '1px solid var(--border-subtle)' }}>
                <td style={tdStyle}>{sub.subject_code || '—'}</td>
                <td style={{ ...tdStyle, fontWeight: 600, color: 'var(--text-1)' }}>{sub.subject_name || 'Subject'}</td>
                <td style={tdStyle}>{sub.total_marks ?? '—'}</td>
                <td style={tdStyle}>{sub.grade || '—'}</td>
                <td style={{ ...tdStyle, color: String(sub.result || '').toLowerCase().includes('fail') ? 'var(--danger)' : 'var(--success)', fontWeight: 600 }}>
                  {sub.result || '—'}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  )
}

function SkillEvidenceView({ data }) {
  return (
    <div style={cardShell}>
      <div style={cardHdr}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '7px' }}>
          <Award size={14} style={{ color: 'var(--primary)' }} />
          <span>Evidence-Backed Skills ({data.total_skills} total • {data.corroborated_count} corroborated)</span>
        </div>
        <Link to="/skills" style={linkAction}>Explore Graph <ArrowUpRight size={12} /></Link>
      </div>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(185px, 1fr))', gap: '8px' }}>
        {data.skills.slice(0, 9).map((sk) => (
          <div key={sk.skill} style={subBox}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '6px' }}>
              <span style={{ fontWeight: 700, fontSize: '0.79rem', color: 'var(--text-1)' }}>{sk.skill}</span>
              <span style={{ fontSize: '0.67rem', color: 'var(--primary)', fontWeight: 700 }}>{sk.score ?? '—'}</span>
            </div>
            <div style={{ fontSize: '0.68rem', color: 'var(--text-3)', marginTop: '3px', display: 'flex', gap: '6px' }}>
              <span>{sk.tier || 'extracted'}</span>
              {sk.has_project && <span style={{ color: 'var(--success)' }}>• Project</span>}
              {sk.has_coursework && <span style={{ color: 'var(--info)' }}>• Coursework</span>}
            </div>
          </div>
        ))}
      </div>
    </div>
  )
}

function ApprovalRequestView({ data, onResolveApproval }) {
  const [busy, setBusy] = useState(false)
  const [localState, setLocalState] = useState(data.status || 'pending')
  const [resultObj, setResultObj] = useState(data.execution_result || null)
  const [err, setErr] = useState('')
  const navigate = useNavigate()

  const handleDecision = async (decision) => {
    setBusy(true)
    setErr('')
    try {
      const res = await onResolveApproval?.(data.approval_id, decision, data.approval_token)
      setLocalState(res?.status || (decision === 'approve' ? 'executed' : 'rejected'))
      setResultObj(res?.execution_result || null)
    } catch (e) {
      setErr(e?.message || 'Approval verification failed')
    } finally {
      setBusy(false)
    }
  }

  return (
    <div style={{ ...cardShell, border: '1px solid var(--warn)', background: 'var(--champagne-soft)' }}>
      <div style={cardHdr}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '7px', color: 'var(--champagne-ink)' }}>
          <ShieldAlert size={15} />
          <span>Human Approval Required ({data.tool_name})</span>
        </div>
        <span style={{ fontSize: '0.68rem', fontWeight: 700, textTransform: 'uppercase', color: 'var(--champagne-ink)' }}>
          {localState}
        </span>
      </div>

      <div style={{ fontSize: '0.82rem', fontWeight: 700, color: 'var(--text-1)' }}>{data.action_description}</div>
      {data.consequences && (
        <div style={{ fontSize: '0.75rem', color: 'var(--text-2)', marginTop: '4px', lineHeight: 1.45 }}>
          <strong>Impact:</strong> {data.consequences}
        </div>
      )}
      {err && <div style={{ fontSize: '0.74rem', color: 'var(--danger)', marginTop: '6px' }}>{err}</div>}

      {localState === 'pending' && (
        <div style={{ display: 'flex', gap: '8px', marginTop: '10px', flexWrap: 'wrap' }}>
          <button
            type="button"
            disabled={busy}
            onClick={() => handleDecision('approve')}
            className="ei-btn-primary"
            style={{ height: '32px', fontSize: '0.76rem', padding: '0 12px' }}
          >
            {busy ? <Loader2 size={13} className="animate-spin" /> : <CheckCircle2 size={13} />} Approve & Execute
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={() => handleDecision('reject')}
            className="ei-btn-ghost"
            style={{ height: '32px', fontSize: '0.76rem', padding: '0 12px' }}
          >
            <XCircle size={13} /> Cancel
          </button>
        </div>
      )}

      {localState === 'executed' && resultObj && (
        <div style={{ marginTop: '8px', padding: '8px 10px', borderRadius: '10px', background: 'var(--surface-2)', border: '1px solid var(--border)', fontSize: '0.75rem', color: 'var(--text-1)', display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '8px', flexWrap: 'wrap' }}>
          <span>{resultObj.message || 'Authorized action executed.'}</span>
          {(resultObj.navigate_to || resultObj.verify_path || resultObj.share_path) && (
            <button
              type="button"
              onClick={() => navigate(resultObj.navigate_to || resultObj.verify_path || resultObj.share_path)}
              style={linkAction}
            >
              Open Result <ArrowUpRight size={12} />
            </button>
          )}
        </div>
      )}
    </div>
  )
}

export function GenerativeUiCard({ spec, onResolveApproval }) {
  const navigate = useNavigate()
  if (!spec || !spec.component || !spec.props) return null

  switch (spec.component) {
    case 'AcademicChartCard': {
      const parsed = AcademicChartSchema.safeParse(spec.props)
      return parsed.success ? <AcademicChartView data={parsed.data} /> : null
    }
    case 'SubjectMarksTableCard': {
      const parsed = SubjectMarksSchema.safeParse(spec.props)
      return parsed.success ? <SubjectMarksTableView data={parsed.data} /> : null
    }
    case 'SkillEvidenceCard': {
      const parsed = SkillEvidenceSchema.safeParse(spec.props)
      return parsed.success ? <SkillEvidenceView data={parsed.data} /> : null
    }
    case 'ApprovalRequestCard': {
      const parsed = ApprovalRequestSchema.safeParse(spec.props)
      return parsed.success ? <ApprovalRequestView data={parsed.data} onResolveApproval={onResolveApproval} /> : null
    }
    case 'PortfolioReadinessCard': {
      const parsed = PortfolioReadinessSchema.safeParse(spec.props)
      if (!parsed.success) return null
      const d = parsed.data
      return (
        <div style={cardShell}>
          <div style={cardHdr}>
            <span>Portfolio Readiness Snapshot</span>
            <span style={pillPrimary}>{d.completeness_score}% Ready</span>
          </div>
          <div style={{ display: 'flex', gap: '12px', flexWrap: 'wrap', fontSize: '0.76rem', color: 'var(--text-2)' }}>
            <span><strong>{d.total_documents}</strong> Docs</span>
            <span><strong>{d.unique_skills}</strong> Skills</span>
            <span><strong>{d.saved_resumes}</strong> Resumes</span>
            <span><strong>{d.unreviewed_documents}</strong> Pending Review</span>
          </div>
          {d.missing_sections.length > 0 && (
            <div style={{ marginTop: '6px', fontSize: '0.74rem', color: 'var(--warn)' }}>
              Missing: {d.missing_sections.join(' • ')}
            </div>
          )}
        </div>
      )
    }
    case 'ResumeComparisonCard': {
      const parsed = ResumeComparisonSchema.safeParse(spec.props)
      if (!parsed.success) return null
      const d = parsed.data
      return (
        <div style={cardShell}>
          <div style={cardHdr}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
              <GitCompare size={14} style={{ color: 'var(--ai)' }} />
              <span>Resume Comparison</span>
            </div>
            <Link to="/resume" style={linkAction}>Open Resume Studio <ArrowUpRight size={12} /></Link>
          </div>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(210px, 1fr))', gap: '10px' }}>
            {d.resumes.map((r) => (
              <div key={r.id} style={subBox}>
                <div style={{ fontWeight: 700, fontSize: '0.8rem', color: 'var(--text-1)' }}>{r.title}</div>
                <div style={{ fontSize: '0.71rem', color: 'var(--text-2)', marginTop: '3px' }}>
                  {r.target_role || 'General'} • ATS {r.ats_score_pct ?? 'N/A'}% • {r.word_count ?? 0} words
                </div>
              </div>
            ))}
          </div>
        </div>
      )
    }
    case 'ResumePreviewCard': {
      const parsed = ResumePreviewSchema.safeParse(spec.props)
      if (!parsed.success) return null
      const d = parsed.data
      return (
        <div style={cardShell}>
          <div style={cardHdr}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
              <Briefcase size={14} style={{ color: 'var(--primary)' }} />
              <span>{d.title || 'Resume Studio'}</span>
            </div>
            <Link to="/resume" style={linkAction}>Edit in Studio <ArrowUpRight size={12} /></Link>
          </div>
          <div style={{ fontSize: '0.76rem', color: 'var(--text-2)' }}>
            Target: <strong>{d.target_role || 'General'}</strong> • Status: {d.status || 'Draft'}
            {d.ats_score_pct != null ? ` • ATS Score: ${d.ats_score_pct}%` : ''}
          </div>
        </div>
      )
    }
    case 'DocumentListCard': {
      const parsed = DocumentListSchema.safeParse(spec.props)
      if (!parsed.success) return null
      return (
        <div style={cardShell}>
          <div style={cardHdr}><span>Authorized Documents ({parsed.data.documents.length})</span></div>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(210px, 1fr))', gap: '8px' }}>
            {parsed.data.documents.map((doc) => (
              <Link key={doc.id} to={`/certificates/${doc.id}`} style={{ ...subBox, textDecoration: 'none' }}>
                <div style={{ fontWeight: 700, fontSize: '0.77rem', color: 'var(--text-1)', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                  {doc.title}
                </div>
                <div style={{ fontSize: '0.69rem', color: 'var(--text-3)', marginTop: '2px' }}>
                  {doc.category || doc.document_type || 'Document'} • {(doc.confirmed || doc.verified) ? 'Confirmed' : 'Extracted'}
                </div>
              </Link>
            ))}
          </div>
        </div>
      )
    }
    case 'DocumentComparisonCard': {
      const parsed = DocumentComparisonSchema.safeParse(spec.props)
      if (!parsed.success) return null
      return (
        <div style={cardShell}>
          <div style={cardHdr}><span>Side-by-Side Document Comparison</span></div>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(210px, 1fr))', gap: '8px' }}>
            {parsed.data.documents.map((doc) => (
              <div key={doc.id} style={subBox}>
                <div style={{ fontWeight: 700, fontSize: '0.78rem', color: 'var(--text-1)' }}>{doc.title}</div>
                <div style={{ fontSize: '0.7rem', color: 'var(--text-2)', marginTop: '3px' }}>
                  {doc.category || 'Document'} • {doc.organization || 'N/A'}
                </div>
                <div style={{ fontSize: '0.68rem', color: 'var(--text-3)', marginTop: '3px' }}>
                  Skills: {(doc.skills || []).slice(0, 5).join(', ') || 'None extracted'}
                </div>
              </div>
            ))}
          </div>
        </div>
      )
    }
    case 'ValidationAuditCard': {
      const parsed = ValidationAuditSchema.safeParse(spec.props)
      if (!parsed.success) return null
      const d = parsed.data
      return (
        <div style={cardShell}>
          <div style={cardHdr}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
              <ShieldCheck size={14} style={{ color: d.issue_count > 0 ? 'var(--warn)' : 'var(--success)' }} />
              <span>Document Consistency & Review Audit</span>
            </div>
            <Link to="/portfolio" style={linkAction}>Open Review Queue <ArrowUpRight size={12} /></Link>
          </div>
          <div style={{ fontSize: '0.76rem', color: 'var(--text-2)' }}>
            {d.issue_count} cross-document finding(s) • {d.pending_count} document(s) pending confirmation
          </div>
        </div>
      )
    }
    case 'SkillGapCard': {
      const parsed = SkillGapSchema.safeParse(spec.props)
      if (!parsed.success) return null
      const d = parsed.data
      return (
        <div style={cardShell}>
          <div style={cardHdr}>
            <span>Role Fit: {d.role}</span>
            <span style={pillPrimary}>{d.coverage_pct}% Covered</span>
          </div>
          <div style={{ fontSize: '0.74rem', color: 'var(--text-1)' }}>
            <strong>Matched:</strong> {d.matched_skills.join(', ') || 'None yet'}
          </div>
          {d.missing_skills.length > 0 && (
            <div style={{ fontSize: '0.74rem', color: 'var(--warn)', marginTop: '4px' }}>
              <strong>Gaps to build:</strong> {d.missing_skills.join(', ')}
            </div>
          )}
        </div>
      )
    }
    case 'AnalyticsBarCard': {
      const parsed = AnalyticsDistributionSchema.safeParse(spec.props)
      if (!parsed.success || parsed.data.items.length === 0) return null
      const d = parsed.data
      return (
        <div style={cardShell}>
          <div style={cardHdr}>
            <span>{d.title}</span>
            {d.total != null && <span style={pillPrimary}>{d.total} total</span>}
          </div>
          <div style={{ width: '100%', height: 170 }}>
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={d.items} margin={{ top: 8, right: 10, left: -18, bottom: 4 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="rgba(38,58,48,0.08)" />
                <XAxis dataKey="name" tick={{ fontSize: 10, fill: '#526258' }} />
                <YAxis allowDecimals={false} tick={{ fontSize: 10, fill: '#526258' }} />
                <Tooltip />
                <Bar dataKey="value" fill="#2E7D5B" radius={[6, 6, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>
      )
    }
    case 'AnalyticsPieCard': {
      const parsed = AnalyticsDistributionSchema.safeParse(spec.props)
      if (!parsed.success || parsed.data.items.length === 0) return null
      const d = parsed.data
      return (
        <div style={cardShell}>
          <div style={cardHdr}>
            <span>{d.title}</span>
            {d.total != null && <span style={pillPrimary}>{d.total} records</span>}
          </div>
          <div style={{ display: 'flex', alignItems: 'center', gap: '12px', flexWrap: 'wrap' }}>
            <div style={{ width: 150, height: 140 }}>
              <ResponsiveContainer width="100%" height="100%">
                <PieChart>
                  <Pie data={d.items} dataKey="value" nameKey="name" innerRadius={34} outerRadius={58} paddingAngle={3}>
                    {d.items.map((_, idx) => (
                      <Cell key={idx} fill={ANALYTICS_PALETTE[idx % ANALYTICS_PALETTE.length]} />
                    ))}
                  </Pie>
                  <Tooltip />
                </PieChart>
              </ResponsiveContainer>
            </div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: '4px', flex: 1, minWidth: '140px' }}>
              {d.items.map((it, idx) => (
                <div key={it.name} style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', fontSize: '0.73rem' }}>
                  <span style={{ display: 'inline-flex', alignItems: 'center', gap: '6px', color: 'var(--text-1)' }}>
                    <span style={{ width: 8, height: 8, borderRadius: '50%', background: ANALYTICS_PALETTE[idx % ANALYTICS_PALETTE.length] }} />
                    {it.name}
                  </span>
                  <strong style={{ color: 'var(--text-2)' }}>{it.value}</strong>
                </div>
              ))}
            </div>
          </div>
        </div>
      )
    }
    case 'NavigationActionCard': {
      const parsed = NavigationActionSchema.safeParse(spec.props)
      if (!parsed.success) return null
      return (
        <div style={{ ...cardShell, display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexDirection: 'row' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '8px', fontSize: '0.8rem', fontWeight: 600, color: 'var(--text-1)' }}>
            <Compass size={15} style={{ color: 'var(--primary)' }} />
            <span>Workspace Navigation: {parsed.data.label}</span>
          </div>
          <button
            type="button"
            onClick={() => navigate(parsed.data.route)}
            className="ei-btn-soft"
            style={{ height: '30px', fontSize: '0.74rem', padding: '0 10px' }}
          >
            Go to {parsed.data.label} <ArrowUpRight size={12} />
          </button>
        </div>
      )
    }
    case 'SourceCitationCard': {
      const parsed = SourceCitationSchema.safeParse(spec.props)
      if (!parsed.success || parsed.data.citations.length === 0) return null
      return (
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: '6px', marginTop: '6px' }}>
          {parsed.data.citations.map((c, idx) =>
            c.document_id ? (
              <Link key={`${c.document_id}-${idx}`} to={`/certificates/${c.document_id}`} style={citeChip}>
                <FileText size={11} />
                <span>[{c.index || idx + 1}] {c.title} • p.{c.page}</span>
              </Link>
            ) : (
              <span key={idx} style={citeChip}>
                <FileText size={11} /> [{c.index || idx + 1}] {c.title}
              </span>
            )
          )}
        </div>
      )
    }
    default:
      return null
  }
}

const cardShell = {
  background: 'var(--surface-1)',
  border: '1px solid var(--border)',
  borderRadius: '14px',
  padding: '12px 14px',
  display: 'flex',
  flexDirection: 'column',
  gap: '8px',
  marginTop: '8px',
}

const cardHdr = {
  display: 'flex',
  alignItems: 'center',
  justifyContent: 'space-between',
  gap: '8px',
  flexWrap: 'wrap',
  fontSize: '0.8rem',
  fontWeight: 700,
  color: 'var(--text-1)',
}

const pillPrimary = {
  fontSize: '0.7rem',
  fontWeight: 700,
  padding: '2px 9px',
  borderRadius: '999px',
  background: 'var(--mint-pale)',
  color: 'var(--text-on-mint)',
}

const miniStatChip = {
  fontSize: '0.7rem',
  padding: '4px 8px',
  borderRadius: '8px',
  background: 'var(--surface-2)',
  border: '1px solid var(--border-subtle)',
  color: 'var(--text-2)',
}

const subBox = {
  padding: '8px 10px',
  borderRadius: '10px',
  background: 'var(--surface-2)',
  border: '1px solid var(--border-subtle)',
}

const thStyle = { padding: '5px 6px', fontWeight: 700, fontSize: '0.69rem' }
const tdStyle = { padding: '5px 6px', color: 'var(--text-2)' }

const linkAction = {
  display: 'inline-flex',
  alignItems: 'center',
  gap: '3px',
  fontSize: '0.72rem',
  fontWeight: 700,
  color: 'var(--primary)',
  textDecoration: 'none',
  background: 'none',
  border: 'none',
  cursor: 'pointer',
  padding: 0,
}

const citeChip = {
  display: 'inline-flex',
  alignItems: 'center',
  gap: '5px',
  padding: '4px 9px',
  borderRadius: '9px',
  border: '1px solid var(--border-strong)',
  background: 'var(--surface-soft)',
  color: 'var(--text-1)',
  fontSize: '0.71rem',
  fontWeight: 600,
  textDecoration: 'none',
}
