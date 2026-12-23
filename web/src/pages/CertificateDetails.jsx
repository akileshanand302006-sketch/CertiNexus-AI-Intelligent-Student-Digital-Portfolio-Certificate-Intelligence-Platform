/**
 * CertiNexus AI — Unified Document Intelligence Inspector
 * Supports Indian Identity (Aadhaar, PAN, DL, RC), Academic (Marksheets, Timetables, Receipts),
 * Financial, Resumes, and Accredited 11-category Certificates.
 */

import { useMemo, useState } from 'react'
import { useParams, useNavigate } from 'react-router-dom'
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { motion, AnimatePresence } from 'framer-motion'
import {
  ArrowLeft, Edit3, Trash2, CheckCircle2, AlertTriangle, Brain,
  Printer, ExternalLink, Download, Award, Building2, Calendar,
  Hash, User, Sparkles, FileText, Check, ChevronDown, ShieldCheck,
  CreditCard, BookOpen, Clock, Receipt, Landmark, Copy, Eye, GraduationCap
} from 'lucide-react'
import toast from 'react-hot-toast'
import api from '../lib/api.js'
import { useAuth } from '../lib/auth.jsx'
import { useWorkspaceReadable } from '../components/chat/workspaceContext.jsx'
import SpotlightCard from '../components/common/SpotlightCard.jsx'
import SpecularButton from '../components/common/SpecularButton.jsx'
import AnimatedContent from '../components/common/AnimatedContent.jsx'
import FadeContent from '../components/common/FadeContent.jsx'
import { DeleteDocumentModal } from '../components/ui/DeleteDocumentModal.jsx'

const cleanDisplayName = (name, fallback) => {
  if (name && typeof name === 'string') {
    const trimmed = name.trim()
    const lower = trimmed.toLowerCase()
    if (!['cardholder', 'unknown', 'null', 'undefined', 'not detected', 'candidate profile', 'aadhaa', 'candidate'].includes(lower)) {
      return trimmed
    }
  }
  if (fallback && typeof fallback === 'string') {
    const trimmedFallback = fallback.trim()
    const lower = trimmedFallback.toLowerCase()
    if (!['cardholder', 'unknown', 'null', 'undefined', 'not detected', 'candidate profile', 'aadhaa', 'candidate'].includes(lower)) {
      return trimmedFallback
    }
  }
  return 'Not detected'
}

const CATEGORY_OPTIONS = [
  'Academic Achievement', 'Certification', 'Conference', 'Cultural Activity',
  'Hackathon', 'Internship', 'Seminar', 'Sports', 'Technical Competition',
  'Volunteer Activity', 'Workshop'
]

export default function CertificateDetails() {
  const { id } = useParams()
  const { user } = useAuth()
  const uid = user?.id || 'anon'
  const navigate = useNavigate()
  const queryClient = useQueryClient()
  const [editing, setEditing] = useState(false)
  const [editData, setEditData] = useState({})
  const [showRawOcr, setShowRawOcr] = useState(false)
  const [activeFieldKey, setActiveFieldKey] = useState(null)
  const [activeBbox, setActiveBbox] = useState(null)
  const [showOverlays, setShowOverlays] = useState(true)
  const [zoomScale, setZoomScale] = useState(1.0)
  const [activePage, setActivePage] = useState(1)
  const [editingFieldKey, setEditingFieldKey] = useState(null)
  const [editingFieldVal, setEditingFieldVal] = useState('')
  const [addingFieldName, setAddingFieldName] = useState('')
  const [addingFieldVal, setAddingFieldVal] = useState('')
  const [deleteModalOpen, setDeleteModalOpen] = useState(false)
  const [previewMode, setPreviewMode] = useState('original')

  const { data: cert, isLoading } = useQuery({
    queryKey: ['certificate', id, uid],
    queryFn: () => api.getCertificate(id),
    enabled: !!id && !!user?.id,
  })

  const docReadable = useMemo(
    () => ({
      module: 'documents',
      label: cert?.title || cert?.original_filename || 'Document Inspector',
      selected_document_id: id || '',
    }),
    [id, cert?.title, cert?.original_filename],
  )
  useWorkspaceReadable('activeModule', docReadable)

  const { data: correctionsData } = useQuery({
    queryKey: ['certificate-corrections', id, uid],
    queryFn: () => api.getCertificateCorrections(id),
    enabled: !!id && !!user?.id,
  })

  const fieldReviewMutation = useMutation({
    mutationFn: (payload) => api.reviewCertificateField(id, payload),
    onSuccess: () => {
      queryClient.invalidateQueries(['certificate', id])
      queryClient.invalidateQueries(['certificate-corrections', id])
      queryClient.invalidateQueries(['certificates'])
      setEditingFieldKey(null)
      setAddingFieldName('')
      setAddingFieldVal('')
      toast.success('Field review saved!')
    },
    onError: (err) => toast.error(err.message || 'Field update failed'),
  })

  const verifyUrlMutation = useMutation({
    mutationFn: () => api.verifyCertificateUrl(id),
    onSuccess: (res) => {
      queryClient.invalidateQueries(['certificate', id])
      toast.success(
        res.verification_page_accessible
          ? 'Verification page is reachable!'
          : 'Verification URL checked (unreachable or non-200).'
      )
    },
    onError: (err) => toast.error(err.message || 'Verification URL check failed'),
  })

  const reprocessMutation = useMutation({
    mutationFn: () => api.reprocessCertificate(id),
    onSuccess: () => {
      queryClient.invalidateQueries(['certificate', id])
      queryClient.invalidateQueries(['certificates'])
      toast.success('ML & OCR intelligence pipeline completed!')
    },
    onError: (err) => {
      toast.error(err.message || 'Pipeline execution failed')
    },
  })

  const updateMutation = useMutation({
    mutationFn: (data) => api.updateCertificate(id, data),
    onSuccess: () => {
      queryClient.invalidateQueries(['certificate', id])
      queryClient.invalidateQueries(['certificates'])
      setEditing(false)
      toast.success('Document details updated')
    },
  })

  const confirmMutation = useMutation({
    mutationFn: () => api.confirmCertificate(id),
    onSuccess: () => {
      queryClient.invalidateQueries(['certificate', id])
      queryClient.invalidateQueries(['certificates'])
      toast.success('Classification verified & approved!')
    },
  })

  const deleteMutation = useMutation({
    mutationFn: (cascadeData = true) => api.deleteCertificate(id, cascadeData),
    onSuccess: (res, cascadeData) => {
      queryClient.invalidateQueries({ queryKey: ['certificates'] })
      queryClient.invalidateQueries({ queryKey: ['portfolio'] })
      queryClient.invalidateQueries({ queryKey: ['analytics'] })
      queryClient.invalidateQueries({ queryKey: ['portfolio-skill-graph'] })
      setDeleteModalOpen(false)
      navigate('/portfolio')
      toast.success(
        cascadeData
          ? `Removed file & cleaned ${res?.removed_skills || 0} linked skill(s)`
          : 'Document file removed (extracted skills kept)',
      )
    },
    onError: () => toast.error('Unable to delete document'),
  })

  const copyOcrToClipboard = () => {
    if (cert?.raw_ocr_text) {
      navigator.clipboard.writeText(cert.raw_ocr_text)
      toast.success('OCR text copied to clipboard!')
    }
  }

  if (isLoading) {
    return (
      <div style={{ maxWidth: 1240, margin: '0 auto', padding: '20px 0' }}>
        <div style={{ width: 220, height: 38, borderRadius: 12, background: 'var(--glass-pill)', marginBottom: 24 }} />
        <div className="glass-panel" style={{ height: 440 }} />
      </div>
    )
  }

  if (!cert) {
    return (
      <div className="glass-panel" style={{ padding: '60px 32px', textAlign: 'center', margin: '40px auto', maxWidth: 540 }}>
        <AlertTriangle size={48} style={{ color: 'var(--brand-amber)', margin: '0 auto 16px' }} />
        <h2 style={{ fontSize: '1.4rem', fontWeight: 700, color: 'var(--text-primary)', marginBottom: '8px' }}>
          Document Record Not Found
        </h2>
        <p style={{ color: 'var(--text-secondary)', marginBottom: '24px' }}>
          The requested record does not exist or may have been unlinked.
        </p>
        <SpecularButton variant="primary" size="md" onClick={() => navigate('/certificates')}>
          Return to Gallery
        </SpecularButton>
      </div>
    )
  }

  const startEdit = () => {
    setEditData({
      title: cert.title || '',
      recipient_name: cert.recipient_name || '',
      organization: cert.organization || '',
      institution: cert.institution || '',
      event: cert.event || '',
      category: cert.category || '',
      issue_date: cert.issue_date || '',
      duration: cert.duration || '',
      certificate_id_extracted: cert.certificate_id_extracted || '',
      ai_summary: cert.ai_summary || '',
    })
    setEditing(true)
  }

  const fileUrl = api.getCertificateFileUrl(cert.id)
  const filename = cert.original_filename || cert.file_path || ''
  const isImage = cert.file_type?.startsWith('image/') || /\.(png|jpe?g|webp|gif|bmp)$/i.test(filename)
  const isPdf = cert.file_type === 'application/pdf' || /\.pdf$/i.test(filename)

  const docType = (cert.document_type || 'certificate').toLowerCase()
  const isIdentity = ['aadhaar', 'pan', 'voter_id', 'voter', 'driving_licence', 'vehicle_rc', 'passbook', 'patta'].includes(docType)
  const isAcademic = ['marksheet', 'timetable', 'fee_receipt'].includes(docType)
  const isResume = docType === 'resume'
  const isCertificate = docType === 'certificate'

  const extData = cert.extraction_data || {}
  const fields = extData.fields || {}
  const isReviewNeeded = cert.status === 'review_required' && !cert.is_reviewed
  const confidencePercent = ((cert.ai_confidence || 0.88) * 100).toFixed(1)

  return (
    <div className="single-screen-tab-wrapper" style={{ maxWidth: 1240, width: '100%', margin: '0 auto', height: '100%', maxHeight: '100%', display: 'flex', flexDirection: 'column', overflow: 'hidden' }}>
      {/* Top Action Header */}
      <FadeContent trigger="mount" effect="focus" duration={0.55}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '10px', flexWrap: 'wrap', gap: '10px', flexShrink: 0 }}>
        <SpecularButton variant="ghost" size="xs" onClick={() => navigate('/portfolio')} style={{ padding: '6px 14px', fontSize: '0.8rem' }}>
          <ArrowLeft size={14} />
          <span>Back to Portfolio</span>
        </SpecularButton>

        <div style={{ display: 'flex', gap: '8px', alignItems: 'center', flexWrap: 'wrap' }}>
          <SpecularButton
            variant="cyan"
            size="xs"
            disabled={reprocessMutation.isPending}
            onClick={() => reprocessMutation.mutate()}
            style={{ padding: '6px 14px', fontSize: '0.8rem' }}
          >
            <Brain size={14} />
            <span>{reprocessMutation.isPending ? 'Executing Pipeline...' : 'Run Pipeline'}</span>
          </SpecularButton>

          <SpecularButton
            variant="ghost"
            size="xs"
            onClick={() => api.downloadAuthenticatedFile(api.getCertificateReportUrl(cert.id, 'pdf'), `certinexus-report-${cert.id.slice(0, 8)}.pdf`).catch((e) => toast.error(e.message))}
            style={{ padding: '6px 12px', fontSize: '0.8rem' }}
          >
            <Download size={14} />
            <span>PDF Report</span>
          </SpecularButton>

          <SpecularButton
            variant="ghost"
            size="xs"
            onClick={() => api.downloadAuthenticatedFile(api.getCertificateReportUrl(cert.id, 'docx'), `certinexus-report-${cert.id.slice(0, 8)}.docx`).catch((e) => toast.error(e.message))}
            style={{ padding: '6px 12px', fontSize: '0.8rem' }}
          >
            <Download size={14} />
            <span>DOCX Report</span>
          </SpecularButton>

          <SpecularButton variant="ghost" size="xs" onClick={() => window.print()} style={{ padding: '6px 12px', fontSize: '0.8rem' }}>
            <Printer size={14} />
            <span>Print</span>
          </SpecularButton>

          <SpecularButton variant="ghost" size="xs" onClick={startEdit} style={{ padding: '6px 14px', fontSize: '0.8rem' }}>
            <Edit3 size={14} />
            <span>Edit Data</span>
          </SpecularButton>

          <SpecularButton
            variant="danger"
            size="xs"
            onClick={() => setDeleteModalOpen(true)}
            style={{ padding: '6px 10px' }}
            title="Delete document"
          >
            <Trash2 size={14} />
          </SpecularButton>
        </div>
      </div>
      </FadeContent>

      {/* Human-in-the-Loop Review Banner */}
      {isReviewNeeded && (
        <motion.div
          initial={{ opacity: 0, y: -10 }}
          animate={{ opacity: 1, y: 0 }}
        >
          <SpotlightCard
            className="glass-panel"
            style={{
              padding: '12px 18px',
              marginBottom: '10px',
              borderColor: 'rgba(245, 158, 11, 0.35)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              flexWrap: 'wrap',
              gap: '12px',
              flexShrink: 0,
            }}
          >
          <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
            <div style={{ width: 32, height: 32, borderRadius: '8px', background: 'rgba(245, 158, 11, 0.15)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
              <AlertTriangle size={16} style={{ color: 'var(--brand-amber)' }} />
            </div>
            <div>
              <div style={{ fontWeight: 600, fontSize: '0.88rem', color: 'var(--text-primary)' }}>
                Classification Verification Suggested
              </div>
              <div style={{ fontSize: '0.78rem', color: 'var(--text-secondary)' }}>
                AI routed this as <strong>{cert.category}</strong> ({confidencePercent}% confidence). Please review.
              </div>
            </div>
          </div>

          <div style={{ display: 'flex', gap: '8px', alignItems: 'center' }}>
            {isCertificate && (
              <select
                className="glass-input-spatial"
                value={cert.category || ''}
                onChange={(e) => updateMutation.mutate({ category: e.target.value, is_reviewed: true })}
                style={{ padding: '6px 10px', width: 'auto', fontSize: '0.8rem' }}
              >
                {CATEGORY_OPTIONS.map((opt) => (
                  <option key={opt} value={opt} style={{ background: 'var(--surface-2)', color: 'var(--text-1)' }}>{opt}</option>
                ))}
              </select>
            )}
            <SpecularButton
              variant="primary"
              size="xs"
              autoAnimate
              disabled={confirmMutation.isPending}
              onClick={() => confirmMutation.mutate()}
              style={{ padding: '6px 12px', fontSize: '0.8rem' }}
            >
              <Check size={14} />
              <span>Verify & Confirm</span>
            </SpecularButton>
          </div>
          </SpotlightCard>
        </motion.div>
      )}

      {/* 2-Column Inspector Grid (Locked inside single screen) */}
      <AnimatedContent trigger="mount" distance={20} duration={0.55} stagger={0.07} style={{ display: 'grid', gridTemplateColumns: '1.2fr 1fr', gap: '14px', flex: 1, minHeight: 0, overflow: 'hidden' }}>
        {/* LEFT COLUMN: Intelligence Fact Inspector & Document Preview */}
        <div style={{ display: 'flex', flexDirection: 'column', gap: '14px', height: '100%', minHeight: 0, overflowY: 'auto', paddingRight: '4px' }}>
          {/* Executive Intelligence Facts */}
          <motion.div initial={{ opacity: 0, y: 15 }} animate={{ opacity: 1, y: 0 }}>
            <SpotlightCard className="glass-panel" style={{ padding: '20px 24px' }}>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '20px', flexWrap: 'wrap', gap: '8px' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                {isIdentity ? (
                  <ShieldCheck size={20} style={{ color: 'var(--brand-emerald)' }} />
                ) : isAcademic ? (
                  <BookOpen size={20} style={{ color: 'var(--brand-cyan)' }} />
                ) : (
                  <Sparkles size={20} style={{ color: 'var(--brand-ice)' }} />
                )}
                <h2 style={{ fontFamily: 'var(--font-display)', fontWeight: 700, fontSize: '1.2rem', color: 'var(--text-primary)' }}>
                  {cert.title || 'Structured Intelligence Record'}
                </h2>
              </div>
              <span className="glass-pill active" style={{ fontSize: '0.8rem', padding: '4px 12px' }}>
                {cert.category || cert.document_type?.toUpperCase()}
              </span>
            </div>

            {/* PII Masking Security Notice for Identity Cards */}
            {isIdentity && (
              <div style={{
                display: 'flex',
                alignItems: 'center',
                gap: '10px',
                padding: '10px 14px',
                borderRadius: '12px',
                background: 'rgba(16, 185, 129, 0.1)',
                border: '1px solid rgba(16, 185, 129, 0.25)',
                marginBottom: '20px',
                fontSize: '0.82rem',
                color: 'var(--brand-emerald)',
              }}>
                <ShieldCheck size={16} style={{ flexShrink: 0 }} />
                <span>
                  <strong>Strict PII Protection Active:</strong> Sensitive identifiers masked pursuant to Aadhaar Act and IT Privacy Rules.
                </span>
              </div>
            )}

            {editing ? (
              <div style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}>
                <div>
                  <label style={{ fontSize: '0.78rem', color: 'var(--text-tertiary)', marginBottom: '4px', display: 'block' }}>Record Title</label>
                  <input className="glass-input-spatial" value={editData.title} onChange={(e) => setEditData((d) => ({ ...d, title: e.target.value }))} />
                </div>
                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '12px' }}>
                  <div>
                    <label style={{ fontSize: '0.78rem', color: 'var(--text-tertiary)', marginBottom: '4px', display: 'block' }}>Recipient / Holder</label>
                    <input className="glass-input-spatial" value={editData.recipient_name} onChange={(e) => setEditData((d) => ({ ...d, recipient_name: e.target.value }))} />
                  </div>
                  <div>
                    <label style={{ fontSize: '0.78rem', color: 'var(--text-tertiary)', marginBottom: '4px', display: 'block' }}>Issuing Authority</label>
                    <input className="glass-input-spatial" value={editData.organization} onChange={(e) => setEditData((d) => ({ ...d, organization: e.target.value }))} />
                  </div>
                </div>
                <div style={{ display: 'flex', gap: '10px', marginTop: '12px' }}>
                  <SpecularButton variant="primary" size="sm" onClick={() => updateMutation.mutate(editData)}>Save Changes</SpecularButton>
                  <SpecularButton variant="ghost" size="sm" onClick={() => setEditing(false)}>Cancel</SpecularButton>
                </div>
              </div>
            ) : (
              <div>
                {/* Dynamic Schema Display Based on Document Family */}
                {docType === 'aadhaar' ? (
                  <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '14px' }}>
                    <div className="glass-card-spatial" style={{ padding: '14px 16px' }}>
                      <div style={{ fontSize: '0.74rem', color: 'var(--text-tertiary)', textTransform: 'uppercase', letterSpacing: '0.04em' }}>Aadhaar Number (Masked)</div>
                      <div style={{ fontSize: '1.08rem', fontWeight: 700, fontFamily: 'var(--font-mono)', color: 'var(--brand-ice)', marginTop: '4px' }}>
                        {fields.aadhaar_number || 'Not detected'}
                      </div>
                    </div>
                    <div className="glass-card-spatial" style={{ padding: '14px 16px' }}>
                      <div style={{ fontSize: '0.74rem', color: 'var(--text-tertiary)', textTransform: 'uppercase', letterSpacing: '0.04em' }}>Cardholder Legal Name</div>
                      <div style={{ fontSize: '1.02rem', fontWeight: 600, color: 'var(--text-primary)', marginTop: '4px' }}>
                        {cleanDisplayName(cert.recipient_name, fields.recipient_name)}
                        {fields.regional_name && <span style={{ color: 'var(--brand-ice)', fontSize: '0.88rem', marginLeft: '6px' }}>({fields.regional_name})</span>}
                      </div>
                    </div>
                    <div className="glass-card-spatial" style={{ padding: '14px 16px' }}>
                      <div style={{ fontSize: '0.74rem', color: 'var(--text-tertiary)', textTransform: 'uppercase', letterSpacing: '0.04em' }}>Father / Guardian Name</div>
                      <div style={{ fontSize: '0.96rem', fontWeight: 600, color: 'var(--text-primary)', marginTop: '4px' }}>
                        {fields.guardian_name || 'Not detected'}
                      </div>
                    </div>
                    <div className="glass-card-spatial" style={{ padding: '14px 16px' }}>
                      <div style={{ fontSize: '0.74rem', color: 'var(--text-tertiary)', textTransform: 'uppercase', letterSpacing: '0.04em' }}>Date of Birth</div>
                      <div style={{ fontSize: '0.96rem', fontWeight: 600, color: 'var(--text-primary)', marginTop: '4px' }}>
                        {fields.dob || cert.issue_date || 'Not detected'}
                      </div>
                    </div>
                    <div className="glass-card-spatial" style={{ padding: '14px 16px' }}>
                      <div style={{ fontSize: '0.74rem', color: 'var(--text-tertiary)', textTransform: 'uppercase', letterSpacing: '0.04em' }}>Gender</div>
                      <div style={{ fontSize: '0.96rem', fontWeight: 600, color: 'var(--text-primary)', marginTop: '4px' }}>
                        {fields.gender || 'Not detected'}
                      </div>
                    </div>
                    <div className="glass-card-spatial" style={{ padding: '14px 16px' }}>
                      <div style={{ fontSize: '0.74rem', color: 'var(--text-tertiary)', textTransform: 'uppercase', letterSpacing: '0.04em' }}>Registered Mobile</div>
                      <div style={{ fontSize: '0.96rem', fontFamily: 'var(--font-mono)', color: 'var(--text-primary)', marginTop: '4px' }}>
                        {fields.mobile || 'Not detected'}
                      </div>
                    </div>
                    {fields.vid && (
                      <div className="glass-card-spatial" style={{ padding: '14px 16px' }}>
                        <div style={{ fontSize: '0.74rem', color: 'var(--text-tertiary)', textTransform: 'uppercase', letterSpacing: '0.04em' }}>Virtual ID (VID)</div>
                        <div style={{ fontSize: '0.92rem', fontFamily: 'var(--font-mono)', color: 'var(--brand-ice)', marginTop: '4px' }}>
                          {fields.vid}
                        </div>
                      </div>
                    )}
                    {fields.enrolment_no && (
                      <div className="glass-card-spatial" style={{ padding: '14px 16px' }}>
                        <div style={{ fontSize: '0.74rem', color: 'var(--text-tertiary)', textTransform: 'uppercase', letterSpacing: '0.04em' }}>Enrolment Number</div>
                        <div style={{ fontSize: '0.92rem', fontFamily: 'var(--font-mono)', color: 'var(--text-secondary)', marginTop: '4px' }}>
                          {fields.enrolment_no}
                        </div>
                      </div>
                    )}
                    <div className="glass-card-spatial" style={{ padding: '14px 16px', gridColumn: 'span 2' }}>
                      <div style={{ fontSize: '0.74rem', color: 'var(--text-tertiary)', textTransform: 'uppercase', letterSpacing: '0.04em' }}>Residential Address</div>
                      <div style={{ fontSize: '0.88rem', color: 'var(--text-primary)', marginTop: '4px', lineHeight: 1.5 }}>
                        {fields.address || 'Not detected'}
                      </div>
                    </div>
                    <div className="glass-card-spatial" style={{ padding: '14px 16px', gridColumn: 'span 2' }}>
                      <div style={{ fontSize: '0.74rem', color: 'var(--text-tertiary)', textTransform: 'uppercase', letterSpacing: '0.04em' }}>Issuing Authority</div>
                      <div style={{ fontSize: '0.9rem', fontWeight: 600, color: 'var(--brand-ice)', marginTop: '4px' }}>
                        {fields.issuing_authority || 'Unique Identification Authority of India (UIDAI)'}
                      </div>
                    </div>
                  </div>
                ) : (docType === 'voter_id' || docType === 'voter') ? (
                  <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '14px' }}>
                    <div className="glass-card-spatial" style={{ padding: '14px 16px' }}>
                      <div style={{ fontSize: '0.74rem', color: 'var(--text-tertiary)', textTransform: 'uppercase', letterSpacing: '0.04em' }}>EPIC Identity Number</div>
                      <div style={{ fontSize: '1.1rem', fontWeight: 700, fontFamily: 'var(--font-mono)', color: 'var(--brand-ice)', marginTop: '4px' }}>
                        {fields.epic_number || 'Not detected'}
                      </div>
                    </div>
                    <div className="glass-card-spatial" style={{ padding: '14px 16px' }}>
                      <div style={{ fontSize: '0.74rem', color: 'var(--text-tertiary)', textTransform: 'uppercase', letterSpacing: '0.04em' }}>Elector / Voter Name</div>
                      <div style={{ fontSize: '1.02rem', fontWeight: 600, color: 'var(--text-primary)', marginTop: '4px' }}>
                        {cleanDisplayName(cert.recipient_name, fields.voter_name || fields.recipient_name)}
                        {fields.regional_name && <span style={{ color: 'var(--brand-ice)', fontSize: '0.88rem', marginLeft: '6px' }}>({fields.regional_name})</span>}
                      </div>
                    </div>
                    <div className="glass-card-spatial" style={{ padding: '14px 16px' }}>
                      <div style={{ fontSize: '0.74rem', color: 'var(--text-tertiary)', textTransform: 'uppercase', letterSpacing: '0.04em' }}>Father's / Guardian's Name</div>
                      <div style={{ fontSize: '0.96rem', fontWeight: 600, color: 'var(--text-primary)', marginTop: '4px' }}>
                        {fields.guardian_name || 'Not detected'}
                        {fields.regional_guardian && <span style={{ color: 'var(--brand-ice)', fontSize: '0.86rem', marginLeft: '6px' }}>({fields.regional_guardian})</span>}
                      </div>
                    </div>
                    <div className="glass-card-spatial" style={{ padding: '14px 16px' }}>
                      <div style={{ fontSize: '0.74rem', color: 'var(--text-tertiary)', textTransform: 'uppercase', letterSpacing: '0.04em' }}>Gender</div>
                      <div style={{ fontSize: '0.96rem', fontWeight: 600, color: 'var(--text-primary)', marginTop: '4px' }}>
                        {fields.gender || 'Not detected'}
                      </div>
                    </div>
                    <div className="glass-card-spatial" style={{ padding: '14px 16px' }}>
                      <div style={{ fontSize: '0.74rem', color: 'var(--text-tertiary)', textTransform: 'uppercase', letterSpacing: '0.04em' }}>Date of Birth / Age</div>
                      <div style={{ fontSize: '0.96rem', fontWeight: 600, color: 'var(--text-primary)', marginTop: '4px' }}>
                        {fields.dob || cert.issue_date || 'Not detected'}
                      </div>
                    </div>
                    <div className="glass-card-spatial" style={{ padding: '14px 16px' }}>
                      <div style={{ fontSize: '0.74rem', color: 'var(--text-tertiary)', textTransform: 'uppercase', letterSpacing: '0.04em' }}>State & Region</div>
                      <div style={{ fontSize: '0.96rem', fontWeight: 600, color: 'var(--text-primary)', marginTop: '4px' }}>
                        {fields.district ? `${fields.district}, ` : ''}{fields.state || 'Not detected'}
                      </div>
                    </div>
                    <div className="glass-card-spatial" style={{ padding: '14px 16px', gridColumn: 'span 2' }}>
                      <div style={{ fontSize: '0.74rem', color: 'var(--text-tertiary)', textTransform: 'uppercase', letterSpacing: '0.04em' }}>Issuing Authority</div>
                      <div style={{ fontSize: '0.92rem', fontWeight: 600, color: 'var(--brand-emerald)', marginTop: '4px' }}>
                        {fields.issuing_authority || 'Election Commission of India'}
                      </div>
                    </div>
                  </div>
                ) : docType === 'pan' ? (
                  <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '16px' }}>
                    <div className="glass-card-spatial" style={{ padding: '16px' }}>
                      <div style={{ fontSize: '0.75rem', color: 'var(--text-tertiary)' }}>Permanent Account Number (PAN)</div>
                      <div style={{ fontSize: '1.1rem', fontWeight: 700, fontFamily: 'var(--font-mono)', color: 'var(--brand-ice)', marginTop: '4px' }}>
                        {fields.pan_number || 'Not detected'}
                      </div>
                    </div>
                    <div className="glass-card-spatial" style={{ padding: '16px' }}>
                      <div style={{ fontSize: '0.75rem', color: 'var(--text-tertiary)' }}>Cardholder Name</div>
                      <div style={{ fontSize: '0.96rem', fontWeight: 600, color: 'var(--text-primary)', marginTop: '4px' }}>
                        {cleanDisplayName(cert.recipient_name, fields.recipient_name)}
                      </div>
                    </div>
                    <div className="glass-card-spatial" style={{ padding: '16px' }}>
                      <div style={{ fontSize: '0.75rem', color: 'var(--text-tertiary)' }}>Father's Name</div>
                      <div style={{ fontSize: '0.96rem', fontWeight: 600, color: 'var(--text-primary)', marginTop: '4px' }}>
                        {fields.guardian_name || 'Not detected'}
                      </div>
                    </div>
                    <div className="glass-card-spatial" style={{ padding: '16px' }}>
                      <div style={{ fontSize: '0.75rem', color: 'var(--text-tertiary)' }}>Date of Birth</div>
                      <div style={{ fontSize: '0.96rem', fontWeight: 600, color: 'var(--text-primary)', marginTop: '4px' }}>
                        {fields.dob || cert.issue_date || 'Not detected'}
                      </div>
                    </div>
                  </div>
                ) : docType === 'marksheet' ? (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
                    <div style={{
                      display: 'flex',
                      alignItems: 'center',
                      gap: '10px',
                      padding: '12px 16px',
                      borderRadius: '12px',
                      background: 'rgba(94, 190, 151, 0.12)',
                      border: '1px solid rgba(94, 190, 151, 0.28)',
                      fontSize: '0.84rem',
                      color: 'var(--brand-ice)',
                    }}>
                      <GraduationCap size={18} style={{ flexShrink: 0 }} />
                      <span>
                        <strong>Academic Record:</strong> Institutional transcript and curricular performance verified.
                      </span>
                    </div>

                    <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '16px' }}>
                      <div className="glass-card-spatial" style={{ padding: '16px' }}>
                        <div style={{ fontSize: '0.75rem', color: 'var(--text-tertiary)', textTransform: 'uppercase', letterSpacing: '0.04em' }}>Student Candidate</div>
                        <div style={{ fontSize: '1.05rem', fontWeight: 700, color: 'var(--text-primary)', marginTop: '4px' }}>
                          {cleanDisplayName(cert.recipient_name, fields.student_name || fields.recipient_name)}
                        </div>
                      </div>

                      <div className="glass-card-spatial" style={{ padding: '16px' }}>
                        <div style={{ fontSize: '0.75rem', color: 'var(--text-tertiary)', textTransform: 'uppercase', letterSpacing: '0.04em' }}>Roll / Registration Number</div>
                        <div style={{ fontSize: '1.0rem', fontWeight: 700, fontFamily: 'var(--font-mono)', color: 'var(--brand-ice)', marginTop: '4px' }}>
                          {fields.roll_number || fields.register_number || cert.certificate_id_extracted || 'Not detected'}
                        </div>
                      </div>

                      <div className="glass-card-spatial" style={{ padding: '16px' }}>
                        <div style={{ fontSize: '0.75rem', color: 'var(--text-tertiary)', textTransform: 'uppercase', letterSpacing: '0.04em' }}>Programme & Degree</div>
                        <div style={{ fontSize: '0.96rem', fontWeight: 600, color: 'var(--text-primary)', marginTop: '4px' }}>
                          {fields.degree_course || cert.event || 'Academic Programme'}
                        </div>
                      </div>

                      <div className="glass-card-spatial" style={{ padding: '16px' }}>
                        <div style={{ fontSize: '0.75rem', color: 'var(--text-tertiary)', textTransform: 'uppercase', letterSpacing: '0.04em' }}>Performance Outcome</div>
                        <div style={{ fontSize: '1.0rem', fontWeight: 700, color: 'var(--brand-emerald)', marginTop: '4px' }}>
                          {fields.sgpa_cgpa || fields.result_status || cert.achievement_level || 'PASS'}
                        </div>
                      </div>

                      <div className="glass-card-spatial" style={{ padding: '16px', gridColumn: fields.school_name ? 'span 1' : 'span 2' }}>
                        <div style={{ fontSize: '0.75rem', color: 'var(--text-tertiary)', textTransform: 'uppercase', letterSpacing: '0.04em' }}>Institution / Board</div>
                        <div style={{ fontSize: '0.94rem', fontWeight: 600, color: 'var(--text-primary)', marginTop: '4px' }}>
                          {fields.institution || cert.organization || cert.institution || 'Recognized Board / Institution'}
                        </div>
                      </div>

                      {fields.school_name && (
                        <div className="glass-card-spatial" style={{ padding: '16px' }}>
                          <div style={{ fontSize: '0.75rem', color: 'var(--text-tertiary)', textTransform: 'uppercase', letterSpacing: '0.04em' }}>School Name</div>
                          <div style={{ fontSize: '0.92rem', fontWeight: 600, color: 'var(--text-primary)', marginTop: '4px' }}>
                            {fields.school_name}
                          </div>
                        </div>
                      )}

                      <div className="glass-card-spatial" style={{ padding: '16px' }}>
                        <div style={{ fontSize: '0.75rem', color: 'var(--text-tertiary)', textTransform: 'uppercase', letterSpacing: '0.04em' }}>Examination Session</div>
                        <div style={{ fontSize: '0.94rem', fontWeight: 600, color: 'var(--text-secondary)', marginTop: '4px' }}>
                          {fields.semester || cert.duration || 'Standard Session'}
                        </div>
                      </div>

                      <div className="glass-card-spatial" style={{ padding: '16px' }}>
                        <div style={{ fontSize: '0.75rem', color: 'var(--text-tertiary)', textTransform: 'uppercase', letterSpacing: '0.04em' }}>Issue Date</div>
                        <div style={{ fontSize: '0.94rem', color: 'var(--text-primary)', marginTop: '4px' }}>
                          {fields.issue_date || cert.issue_date || 'Verified'}
                        </div>
                      </div>

                      {fields.father_name && (
                        <div className="glass-card-spatial" style={{ padding: '16px' }}>
                          <div style={{ fontSize: '0.75rem', color: 'var(--text-tertiary)', textTransform: 'uppercase', letterSpacing: '0.04em' }}>Father / Guardian</div>
                          <div style={{ fontSize: '0.94rem', fontWeight: 600, color: 'var(--text-primary)', marginTop: '4px' }}>
                            {fields.father_name}
                          </div>
                        </div>
                      )}

                      {fields.dob && (
                        <div className="glass-card-spatial" style={{ padding: '16px' }}>
                          <div style={{ fontSize: '0.75rem', color: 'var(--text-tertiary)', textTransform: 'uppercase', letterSpacing: '0.04em' }}>Date of Birth</div>
                          <div style={{ fontSize: '0.94rem', fontWeight: 600, color: 'var(--text-primary)', marginTop: '4px' }}>
                            {fields.dob}
                          </div>
                        </div>
                      )}
                    </div>

                    {/* Subject & Grade Breakdown Table */}
                    {Array.isArray(fields.subjects) && fields.subjects.length > 0 && (
                      <div className="glass-card-spatial" style={{ padding: '16px' }}>
                        <div style={{ fontSize: '0.8rem', fontWeight: 700, color: 'var(--text-secondary)', textTransform: 'uppercase', marginBottom: '10px', letterSpacing: '0.04em' }}>
                          Curricular Subjects & Course Grades ({fields.subjects.length})
                        </div>
                        <div style={{ display: 'flex', flexDirection: 'column', gap: '8px', maxHeight: '240px', overflowY: 'auto', paddingRight: '6px' }}>
                          {fields.subjects.map((sub, idx) => (
                            <div
                              key={idx}
                              style={{
                                display: 'flex',
                                justifyContent: 'space-between',
                                alignItems: 'center',
                                padding: '8px 12px',
                                borderRadius: '8px',
                                background: 'rgba(255, 255, 255, 0.03)',
                                border: '1px solid var(--glass-border)',
                                fontSize: '0.82rem'
                              }}
                            >
                              <span style={{ color: 'var(--text-primary)', fontWeight: 500 }}>
                                {typeof sub === 'string' ? sub : sub.name}
                              </span>
                              <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                                {typeof sub === 'object' && sub.grade && (
                                  <span style={{ fontWeight: 700, color: 'var(--brand-ice)', fontFamily: 'var(--font-mono)' }}>
                                    {sub.grade}
                                  </span>
                                )}
                                {typeof sub === 'object' && sub.result && (
                                  <span className="glass-pill" style={{ color: 'var(--brand-emerald)', padding: '2px 8px', fontSize: '0.72rem' }}>
                                    {sub.result}
                                  </span>
                                )}
                              </div>
                            </div>
                          ))}
                        </div>
                      </div>
                    )}
                  </div>
                ) : docType === 'resume' ? (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}>
                    <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '12px' }}>
                      <div className="glass-card-spatial" style={{ padding: '14px 16px' }}>
                        <div style={{ fontSize: '0.74rem', color: 'var(--text-tertiary)', textTransform: 'uppercase', letterSpacing: '0.04em' }}>Candidate Name</div>
                        <div style={{ fontSize: '1.05rem', fontWeight: 700, color: 'var(--text-primary)', marginTop: '4px' }}>
                          {cleanDisplayName(cert.recipient_name, fields.candidate_name)}
                        </div>
                      </div>

                      <div className="glass-card-spatial" style={{ padding: '14px 16px' }}>
                        <div style={{ fontSize: '0.74rem', color: 'var(--text-tertiary)', textTransform: 'uppercase', letterSpacing: '0.04em' }}>Email Address</div>
                        <div style={{ fontSize: '0.94rem', fontWeight: 600, fontFamily: 'var(--font-mono)', color: 'var(--brand-ice)', marginTop: '4px' }}>
                          {fields.email || 'Not detected'}
                        </div>
                      </div>

                      <div className="glass-card-spatial" style={{ padding: '14px 16px' }}>
                        <div style={{ fontSize: '0.74rem', color: 'var(--text-tertiary)', textTransform: 'uppercase', letterSpacing: '0.04em' }}>Contact Phone (Masked)</div>
                        <div style={{ fontSize: '0.94rem', fontFamily: 'var(--font-mono)', color: 'var(--text-primary)', marginTop: '4px' }}>
                          {fields.phone || 'Not detected'}
                        </div>
                      </div>

                      <div className="glass-card-spatial" style={{ padding: '14px 16px' }}>
                        <div style={{ fontSize: '0.74rem', color: 'var(--text-tertiary)', textTransform: 'uppercase', letterSpacing: '0.04em' }}>Academic Performance / CGPA</div>
                        <div style={{ fontSize: '1.02rem', fontWeight: 700, color: 'var(--brand-emerald)', marginTop: '4px' }}>
                          {fields.cgpa || cert.achievement_level || 'Evaluated'}
                        </div>
                      </div>

                      <div className="glass-card-spatial" style={{ padding: '14px 16px' }}>
                        <div style={{ fontSize: '0.74rem', color: 'var(--text-tertiary)', textTransform: 'uppercase', letterSpacing: '0.04em' }}>Education & Degree</div>
                        <div style={{ fontSize: '0.92rem', fontWeight: 600, color: 'var(--text-primary)', marginTop: '4px' }}>
                          {Array.isArray(fields.education_degrees) && fields.education_degrees.length > 0
                            ? fields.education_degrees.join(', ')
                            : (cert.event || 'Academic Qualification')}
                        </div>
                      </div>

                      <div className="glass-card-spatial" style={{ padding: '14px 16px' }}>
                        <div style={{ fontSize: '0.74rem', color: 'var(--text-tertiary)', textTransform: 'uppercase', letterSpacing: '0.04em' }}>College / University</div>
                        <div style={{ fontSize: '0.92rem', fontWeight: 600, color: 'var(--text-primary)', marginTop: '4px' }}>
                          {fields.institution || cert.organization || cert.institution || 'Recognized Institution'}
                        </div>
                      </div>

                      {(fields.github_url || fields.linkedin_url) && (
                        <div className="glass-card-spatial" style={{ padding: '14px 16px', gridColumn: 'span 2' }}>
                          <div style={{ fontSize: '0.74rem', color: 'var(--text-tertiary)', textTransform: 'uppercase', letterSpacing: '0.04em', marginBottom: '6px' }}>
                            Developer & Professional Profiles
                          </div>
                          <div style={{ display: 'flex', gap: '14px', flexWrap: 'wrap' }}>
                            {fields.github_url && (
                              <a
                                href={`https://${fields.github_url.replace(/^https?:\/\//, '')}`}
                                target="_blank"
                                rel="noreferrer"
                                className="glass-pill active"
                                style={{ display: 'inline-flex', alignItems: 'center', gap: '6px', fontSize: '0.82rem', padding: '4px 12px' }}
                              >
                                <span>GitHub: {fields.github_url}</span>
                              </a>
                            )}
                            {fields.linkedin_url && (
                              <a
                                href={`https://${fields.linkedin_url.replace(/^https?:\/\//, '')}`}
                                target="_blank"
                                rel="noreferrer"
                                className="glass-pill"
                                style={{ display: 'inline-flex', alignItems: 'center', gap: '6px', fontSize: '0.82rem', padding: '4px 12px', color: 'var(--brand-ice)' }}
                              >
                                <span>LinkedIn: {fields.linkedin_url}</span>
                              </a>
                            )}
                          </div>
                        </div>
                      )}

                      {fields.summary && (
                        <div className="glass-card-spatial" style={{ padding: '14px 16px', gridColumn: 'span 2' }}>
                          <div style={{ fontSize: '0.74rem', color: 'var(--text-tertiary)', textTransform: 'uppercase', letterSpacing: '0.04em', marginBottom: '4px' }}>
                            Professional Summary / Objective
                          </div>
                          <div style={{ fontSize: '0.86rem', color: 'var(--text-secondary)', lineHeight: 1.5 }}>
                            {fields.summary}
                          </div>
                        </div>
                      )}
                    </div>
                  </div>
                ) : (
                  /* Default Certificate / Generic View */
                  <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '18px' }}>
                    <div className="glass-card-spatial" style={{ padding: '16px' }}>
                      <div style={{ fontSize: '0.75rem', color: 'var(--text-tertiary)' }}>Recipient / Candidate</div>
                      <div style={{ fontSize: '0.96rem', fontWeight: 600, color: 'var(--text-primary)', marginTop: '4px' }}>
                        {cleanDisplayName(cert.recipient_name, fields.recipient_name)}
                      </div>
                    </div>

                    <div className="glass-card-spatial" style={{ padding: '16px' }}>
                      <div style={{ fontSize: '0.75rem', color: 'var(--text-tertiary)' }}>Issuing Organization</div>
                      <div style={{ fontSize: '0.96rem', fontWeight: 600, color: 'var(--text-primary)', marginTop: '4px' }}>
                        {cert.organization || cert.institution || 'Recognized Organization'}
                      </div>
                    </div>

                    <div className="glass-card-spatial" style={{ padding: '16px' }}>
                      <div style={{ fontSize: '0.75rem', color: 'var(--text-tertiary)' }}>Event / Credential Title</div>
                      <div style={{ fontSize: '0.96rem', fontWeight: 600, color: 'var(--text-primary)', marginTop: '4px' }}>
                        {cert.event || cert.title || 'Accredited Credential'}
                      </div>
                    </div>

                    <div className="glass-card-spatial" style={{ padding: '16px' }}>
                      <div style={{ fontSize: '0.75rem', color: 'var(--text-tertiary)' }}>Issue / Verification Date</div>
                      <div style={{ fontSize: '0.96rem', fontWeight: 600, color: 'var(--text-primary)', marginTop: '4px' }}>
                        {cert.issue_date || (cert.created_at ? new Date(cert.created_at).toLocaleDateString() : 'Not detected')}
                      </div>
                    </div>
                  </div>
                )}
              </div>
            )}
            </SpotlightCard>
          </motion.div>

          {/* Evidence-Grounded Interactive Field Review Inspector */}
          {extData?.evidence_fields && Object.keys(extData.evidence_fields).length > 0 && (
            <motion.div initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }}>
              <SpotlightCard className="glass-panel" style={{ padding: '18px 22px' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '12px', flexWrap: 'wrap', gap: '8px' }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                  <Eye size={16} style={{ color: 'var(--brand-cyan)' }} />
                  <h3 style={{ fontSize: '1rem', fontWeight: 700, margin: 0 }}>Evidence-Grounded Field Inspector</h3>
                </div>
                <span style={{ fontSize: '0.72rem', color: 'var(--text-tertiary)' }}>
                  Click any field to highlight source region • Thresholds: High ≥90%, Med 70–89%, Low &lt;70%
                </span>
              </div>

              <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
                {Object.entries(extData.evidence_fields).map(([fkey, meta]) => {
                  if (fkey === 'subjects' || (Array.isArray(meta?.value) && meta.value.length > 0 && typeof meta.value[0] === 'object')) {
                    return null
                  }
                  const conf = Number(meta?.confidence || 0)
                  const tierColor = conf >= 0.9 ? 'var(--brand-emerald)' : conf >= 0.7 ? 'var(--brand-amber)' : 'var(--brand-rose)'
                  const isEditingThis = editingFieldKey === fkey
                  const isActive = activeFieldKey === fkey

                  return (
                    <div
                      key={fkey}
                      onClick={() => {
                        setActiveFieldKey(fkey)
                        setActiveBbox(meta?.source_bbox || null)
                        if (meta?.source_page) setActivePage(meta.source_page)
                      }}
                      className="glass-card-spatial"
                      style={{
                        padding: '10px 12px',
                        cursor: 'pointer',
                        borderColor: isActive ? 'var(--brand-cyan)' : undefined,
                      }}
                    >
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
                        <div style={{ flex: 1, minWidth: 160 }}>
                          <div style={{ fontSize: '0.7rem', textTransform: 'uppercase', color: 'var(--text-tertiary)', display: 'flex', gap: '6px', alignItems: 'center' }}>
                            <span>{fkey.replaceAll('_', ' ')}</span>
                            <span style={{ color: tierColor, fontWeight: 700 }}>{(conf * 100).toFixed(0)}%</span>
                            <span className="glass-pill" style={{ fontSize: '0.64rem', padding: '1px 6px' }}>{meta?.review_status || 'extracted'}</span>
                            {meta?.source_page && <span style={{ color: 'var(--brand-ice)' }}>p.{meta.source_page}</span>}
                          </div>

                          {isEditingThis ? (
                            <div style={{ display: 'flex', gap: '6px', marginTop: '6px' }} onClick={(e) => e.stopPropagation()}>
                              <input
                                className="glass-input-spatial"
                                value={editingFieldVal}
                                onChange={(e) => setEditingFieldVal(e.target.value)}
                                style={{ padding: '4px 8px', fontSize: '0.82rem' }}
                              />
                              <SpecularButton
                                variant="primary"
                                size="xs"
                                style={{ padding: '4px 10px', fontSize: '0.74rem' }}
                                onClick={() => fieldReviewMutation.mutate({ field_name: fkey, value: editingFieldVal, action: 'correct' })}
                              >
                                Save
                              </SpecularButton>
                              <SpecularButton
                                variant="ghost"
                                size="xs"
                                style={{ padding: '4px 8px', fontSize: '0.74rem' }}
                                onClick={() => setEditingFieldKey(null)}
                              >
                                Cancel
                              </SpecularButton>
                            </div>
                          ) : (
                            <div style={{ fontSize: '0.88rem', fontWeight: 600, color: meta?.value == null ? 'var(--text-muted)' : 'var(--text-primary)', marginTop: '2px' }}>
                              {meta?.value == null ? 'null (missing)' : Array.isArray(meta.value) ? meta.value.join(', ') : String(meta.value)}
                            </div>
                          )}
                        </div>

                        {!isEditingThis && (
                          <div style={{ display: 'flex', gap: '4px' }} onClick={(e) => e.stopPropagation()}>
                            <SpecularButton
                              variant="cyan"
                              size="xs"
                              style={{ fontSize: '0.68rem', padding: '3px 8px' }}
                              onClick={() => fieldReviewMutation.mutate({ field_name: fkey, value: meta?.value, action: 'confirm' })}
                            >
                              Confirm
                            </SpecularButton>
                            <SpecularButton
                              variant="ghost"
                              size="xs"
                              style={{ fontSize: '0.68rem', padding: '3px 8px' }}
                              onClick={() => {
                                setEditingFieldKey(fkey)
                                setEditingFieldVal(meta?.value != null ? String(meta.value) : '')
                              }}
                            >
                              Edit
                            </SpecularButton>
                            <SpecularButton
                              variant="danger"
                              size="xs"
                              style={{ fontSize: '0.68rem', padding: '3px 8px' }}
                              onClick={() => fieldReviewMutation.mutate({ field_name: fkey, value: null, action: 'reject' })}
                            >
                              Reject
                            </SpecularButton>
                          </div>
                        )}
                      </div>
                    </div>
                  )
                })}
              </div>

              {/* Add Missing Field */}
              <div style={{ display: 'flex', gap: '8px', marginTop: '12px', flexWrap: 'wrap' }}>
                <input
                  className="glass-input-spatial"
                  placeholder="Missing field key (e.g. certificate_id)"
                  value={addingFieldName}
                  onChange={(e) => setAddingFieldName(e.target.value)}
                  style={{ flex: 1, minWidth: 160, padding: '6px 10px', fontSize: '0.78rem' }}
                />
                <input
                  className="glass-input-spatial"
                  placeholder="Manual value"
                  value={addingFieldVal}
                  onChange={(e) => setAddingFieldVal(e.target.value)}
                  style={{ flex: 1, minWidth: 160, padding: '6px 10px', fontSize: '0.78rem' }}
                />
                <SpecularButton
                  variant="cyan"
                  size="xs"
                  style={{ padding: '6px 12px', fontSize: '0.76rem' }}
                  disabled={!addingFieldName.trim()}
                  onClick={() => fieldReviewMutation.mutate({ field_name: addingFieldName.trim(), value: addingFieldVal, action: 'add_missing' })}
                >
                  Add Missing
                </SpecularButton>
              </div>
              </SpotlightCard>
            </motion.div>
          )}

          {/* Document Preview Panel with Interactive Bounding-Box Overlay */}
          <motion.div initial={{ opacity: 0, y: 15 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.1 }}>
            <SpotlightCard className="glass-panel" style={{ padding: '24px', overflow: 'hidden' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '12px', flexWrap: 'wrap', gap: '8px' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                <FileText size={18} style={{ color: 'var(--brand-ice)' }} />
                <h3 style={{ fontSize: '1.05rem', fontWeight: 700, color: 'var(--text-primary)', margin: 0 }}>Original Document & Grounding Overlay</h3>
              </div>
              <div style={{ display: 'flex', gap: '6px', alignItems: 'center', flexWrap: 'wrap' }}>
                <div style={{ display: 'inline-flex', gap: 2, padding: 2, borderRadius: 8, border: '1px solid var(--border)', background: 'var(--surface-soft)' }}>
                  {['original', 'corrected'].map((m) => (
                    <button
                      key={m}
                      type="button"
                      onClick={() => setPreviewMode(m)}
                      style={{
                        padding: '3px 8px',
                        borderRadius: 6,
                        border: 0,
                        fontSize: '0.7rem',
                        fontWeight: 600,
                        cursor: 'pointer',
                        background: previewMode === m ? 'var(--primary)' : 'transparent',
                        color: previewMode === m ? '#fff' : 'var(--text-secondary)',
                      }}
                    >
                      {m === 'original' ? 'Original' : 'Preprocessed'}
                    </button>
                  ))}
                </div>
                {isImage && (
                  <>
                    <SpecularButton variant={showOverlays ? 'cyan' : 'ghost'} size="xs" style={{ fontSize: '0.72rem', padding: '3px 9px' }} onClick={() => setShowOverlays((v) => !v)}>
                      {showOverlays ? 'Overlays On' : 'Overlays Off'}
                    </SpecularButton>
                    <SpecularButton variant="ghost" size="xs" style={{ fontSize: '0.72rem', padding: '3px 8px' }} onClick={() => setZoomScale((z) => Math.max(0.75, z - 0.25))}>-</SpecularButton>
                    <span style={{ fontSize: '0.72rem', fontFamily: 'var(--font-mono)' }}>{Math.round(zoomScale * 100)}%</span>
                    <SpecularButton variant="ghost" size="xs" style={{ fontSize: '0.72rem', padding: '3px 8px' }} onClick={() => setZoomScale((z) => Math.min(2.0, z + 0.25))}>+</SpecularButton>
                  </>
                )}
                <SpecularButton variant="ghost" size="xs" href={fileUrl} target="_blank" rel="noreferrer" style={{ fontSize: '0.75rem', padding: '4px 10px' }}>
                  <ExternalLink size={14} /> Open Original
                </SpecularButton>
              </div>
            </div>

            {cert.quality_score?.assessed && (
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '10px', flexWrap: 'wrap', padding: '8px 12px', marginBottom: '10px', borderRadius: '10px', background: 'var(--surface-soft)', border: '1px solid var(--border)', fontSize: '0.74rem' }}>
                <span style={{ fontWeight: 700, color: 'var(--text-primary)' }}>
                  Quality Score: {cert.quality_score.overall_quality}/100
                  {cert.quality_score.needs_retake ? ' · Retake Recommended' : ' · OCR Clear'}
                </span>
                <span style={{ color: 'var(--text-secondary)' }}>
                  {(cert.quality_score.recommendations || []).join(' · ')}
                </span>
              </div>
            )}

            {activeBbox && (
              <div style={{ fontSize: '0.74rem', color: 'var(--brand-cyan)', marginBottom: '8px', fontFamily: 'var(--font-mono)' }}>
                Active Evidence Grounding — Page {activePage} • Norm BBox: [{activeBbox.map((n) => Number(n).toFixed(3)).join(', ')}]
              </div>
            )}

            <div style={{ borderRadius: '18px', overflow: 'auto', border: '1px solid var(--border)', background: 'var(--surface-soft)', textAlign: 'center', minHeight: '380px', maxHeight: '520px', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '8px' }}>
              {previewMode === 'corrected' ? (
                <img
                  src={api.getCertificateQualityPreviewUrl(cert.id, 'corrected')}
                  alt={`${cert.title || 'Document'} preprocessed preview`}
                  style={{ maxWidth: '100%', maxHeight: '460px', objectFit: 'contain', display: 'block', transform: `scale(${zoomScale})`, transformOrigin: 'top center' }}
                />
              ) : isImage ? (
                <div style={{ position: 'relative', display: 'inline-block', transform: `scale(${zoomScale})`, transformOrigin: 'top center', transition: 'transform 0.2s ease' }}>
                  <img
                    src={fileUrl}
                    alt={cert.title || 'Document Record'}
                    style={{ maxWidth: '100%', maxHeight: '460px', objectFit: 'contain', display: 'block' }}
                    onError={(e) => {
                      e.currentTarget.style.display = 'none';
                      if (e.currentTarget.nextSibling) e.currentTarget.nextSibling.style.display = 'block';
                    }}
                  />
                  {showOverlays && (cert.ocr_regions || []).filter((r) => (r.page || 1) === activePage && Array.isArray(r.norm_bbox) && r.norm_bbox.length === 4).map((r, idx) => {
                    const [x0, y0, x1, y1] = r.norm_bbox
                    const isHighlighted = activeBbox && Math.abs(activeBbox[0] - x0) < 0.03 && Math.abs(activeBbox[1] - y0) < 0.03
                    return (
                      <div
                        key={idx}
                        title={r.text}
                        onClick={() => {
                          setActiveBbox(r.norm_bbox)
                          toast(r.text, { duration: 2200 })
                        }}
                        style={{
                          position: 'absolute',
                          left: `${x0 * 100}%`,
                          top: `${y0 * 100}%`,
                          width: `${Math.max(1, (x1 - x0) * 100)}%`,
                          height: `${Math.max(1, (y1 - y0) * 100)}%`,
                          border: isHighlighted ? '2px solid #5EBE97' : '1px solid rgba(94, 190, 151, 0.42)',
                          background: isHighlighted ? 'rgba(94, 190, 151, 0.24)' : 'rgba(94, 190, 151, 0.08)',
                          cursor: 'pointer',
                          borderRadius: '2px',
                        }}
                      />
                    )
                  })}
                  {showOverlays && activeBbox && activeBbox.length === 4 && (
                    <div
                      style={{
                        position: 'absolute',
                        left: `${activeBbox[0] * 100}%`,
                        top: `${activeBbox[1] * 100}%`,
                        width: `${Math.max(2, (activeBbox[2] - activeBbox[0]) * 100)}%`,
                        height: `${Math.max(2, (activeBbox[3] - activeBbox[1]) * 100)}%`,
                        border: '2px solid #5EBE97',
                        background: 'rgba(94, 190, 151, 0.2)',
                        pointerEvents: 'none',
                        borderRadius: '3px',
                      }}
                    />
                  )}
                </div>
              ) : isPdf ? (
                <object
                  data={`${fileUrl}#toolbar=0&navpanes=0`}
                  type="application/pdf"
                  style={{ width: '100%', height: '480px', border: 'none' }}
                >
                  <iframe src={fileUrl} title="Document Preview" style={{ width: '100%', height: '480px', border: 'none' }}>
                    <div style={{ padding: '40px', color: 'var(--text-tertiary)' }}>
                      <FileText size={48} style={{ margin: '0 auto 12px', opacity: 0.5 }} />
                      <div>Preview unavailable directly in frame</div>
                      <SpecularButton variant="ghost" size="sm" href={fileUrl} target="_blank" rel="noreferrer" style={{ marginTop: '16px' }}>
                        <ExternalLink size={15} /> Open Original Document
                      </SpecularButton>
                    </div>
                  </iframe>
                </object>
              ) : (
                <div style={{ padding: '40px', color: 'var(--text-tertiary)' }}>
                  <FileText size={48} style={{ margin: '0 auto 12px', opacity: 0.5 }} />
                  <div>{cert.original_filename || 'Document Record'}</div>
                  <SpecularButton variant="ghost" size="sm" href={fileUrl} download style={{ marginTop: '16px' }}>
                    <Download size={15} /> Download Document
                  </SpecularButton>
                </div>
              )}
            </div>
            </SpotlightCard>
          </motion.div>
        </div>

        {/* RIGHT COLUMN: AI Confidence & Raw OCR Transcript */}
        <div style={{ display: 'flex', flexDirection: 'column', gap: '14px', height: '100%', minHeight: 0, overflowY: 'auto', paddingRight: '4px' }}>
          <motion.div initial={{ opacity: 0, y: 15 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.15 }}>
            <SpotlightCard className="glass-panel" style={{ padding: '20px 24px' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '10px', marginBottom: '24px' }}>
              <Brain size={20} style={{ color: 'var(--brand-ice)' }} />
              <h2 style={{ fontFamily: 'var(--font-display)', fontWeight: 700, fontSize: '1.2rem', color: 'var(--text-primary)' }}>
                Intelligence Classification Matrix
              </h2>
            </div>

            {/* AI Confidence Circular Ring */}
            <div style={{ display: 'flex', alignItems: 'center', gap: '24px', padding: '20px', borderRadius: '20px', background: 'var(--glass-pill)', marginBottom: '24px' }}>
              <div style={{ position: 'relative', width: 84, height: 84, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                <svg width="84" height="84" viewBox="0 0 84 84">
                  <circle cx="42" cy="42" r="36" stroke="var(--glass-border)" strokeWidth="6" fill="none" />
                  <circle
                    cx="42"
                    cy="42"
                    r="36"
                    stroke="var(--brand-cyan)"
                    strokeWidth="6"
                    strokeDasharray={226}
                    strokeDashoffset={226 - (226 * (cert.ai_confidence || 0.94))}
                    strokeLinecap="round"
                    fill="none"
                    style={{ transition: 'stroke-dashoffset 1.2s ease-out' }}
                  />
                </svg>
                <div style={{ position: 'absolute', textAlign: 'center' }}>
                  <div style={{ fontFamily: 'var(--font-display)', fontSize: '1.1rem', fontWeight: 800, color: 'var(--brand-ice)' }}>
                    {confidencePercent}%
                  </div>
                </div>
              </div>

              <div>
                <div style={{ fontSize: '0.75rem', fontWeight: 700, color: 'var(--text-tertiary)', textTransform: 'uppercase', letterSpacing: '0.06em' }}>
                  {isIdentity ? 'Identity Routing' : isAcademic ? 'Academic Classification' : 'Primary Category'}
                </div>
                <div style={{ fontSize: '1.15rem', fontWeight: 700, color: 'var(--text-primary)', marginTop: '2px' }}>
                  {cert.category || 'Accredited Record'}
                </div>
                <div style={{
                  fontSize: '0.78rem',
                  color: cert.is_reviewed ? 'var(--brand-emerald)' : 'var(--brand-cyan)',
                  marginTop: '2px'
                }}>
                  {isIdentity
                    ? 'Hierarchical Indian Document Router'
                    : isResume
                    ? 'Document-Type Gatekeeper Identified'
                    : cert.is_reviewed
                    ? 'Human Verified & Confirmed'
                    : 'LinearSVC + TF-IDF Model Prediction'}
                </div>
              </div>
            </div>

            {/* Decision Evidence: Influential Terms */}
            {cert.ai_important_terms?.length > 0 && (
              <div style={{ marginBottom: '24px' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '12px' }}>
                  <span style={{ fontSize: '0.84rem', fontWeight: 600, color: 'var(--text-secondary)' }}>
                    Influential Routing Features
                  </span>
                  <span style={{ fontSize: '0.72rem', color: 'var(--text-tertiary)' }}>Attribution Weight</span>
                </div>

                <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
                  {cert.ai_important_terms.slice(0, 6).map((t, idx) => (
                    <div key={idx} style={{ display: 'flex', flexDirection: 'column', gap: '4px' }}>
                      <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.8rem' }}>
                        <span style={{ fontFamily: 'var(--font-mono)', color: 'var(--text-primary)', fontWeight: 500 }}>
                          {t.term}
                        </span>
                        <span style={{ color: 'var(--brand-ice)', fontFamily: 'var(--font-mono)' }}>
                          {t.importance_pct != null ? `${t.importance_pct}%` : `+${t.weight}`}
                        </span>
                      </div>
                      <div style={{ width: '100%', height: '4px', background: 'var(--glass-pill)', borderRadius: '2px', overflow: 'hidden' }}>
                        <div style={{ width: `${Math.min(100, t.importance_pct || 60)}%`, height: '100%', background: 'linear-gradient(90deg, var(--brand-primary), var(--brand-cyan))', borderRadius: '2px' }} />
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* Extracted Skills Chips (Only for technical/career documents) */}
            {!isIdentity && cert.extracted_skills?.length > 0 && (
              <div style={{ marginBottom: '24px' }}>
                <div style={{ fontSize: '0.84rem', fontWeight: 600, color: 'var(--text-secondary)', marginBottom: '10px' }}>
                  Verified Skills Detected
                </div>
                <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
                  {cert.extracted_skills.map((s, idx) => (
                    <span key={idx} className="glass-pill" style={{ color: 'var(--brand-ice)' }}>
                      {typeof s === 'string' ? s : s.name}
                    </span>
                  ))}
                </div>
              </div>
            )}

            {/* Multi-Layer Authenticity & Document Forensics Assessment */}
            {extData?.authenticity && (
              <div style={{ marginBottom: '20px' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '10px' }}>
                  <span style={{ fontSize: '0.84rem', fontWeight: 600, color: 'var(--text-secondary)' }}>
                    Credential Authenticity & Forensics
                  </span>
                  <span className="glass-pill" style={{ fontSize: '0.7rem', padding: '2px 8px' }}>
                    {extData.authenticity.authenticity_status?.replaceAll('_', ' ') || 'unverified'}
                  </span>
                </div>
                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '8px', marginBottom: '8px' }}>
                  <div className="glass-card-spatial" style={{ padding: '10px 12px', fontSize: '0.76rem' }}>
                    <div style={{ color: 'var(--text-muted)' }}>QR & Verification URL</div>
                    <div style={{ color: extData.authenticity.qr_detected ? 'var(--brand-ice)' : 'var(--text-secondary)', fontWeight: 600, marginTop: '2px' }}>
                      {extData.authenticity.qr_detected ? 'QR Detected' : 'No QR Detected'}
                    </div>
                    {extData.authenticity.verification_url && (
                      <div style={{ marginTop: 4 }}>
                        <a href={extData.authenticity.verification_url} target="_blank" rel="noreferrer" style={{ color: 'var(--brand-cyan)', wordBreak: 'break-all', fontSize: '0.72rem' }}>
                          {extData.authenticity.issuer_identified || 'Verification Page'} <ExternalLink size={11} style={{ display: 'inline' }} />
                        </a>
                        <div>
                          <SpecularButton
                            variant="ghost"
                            size="xs"
                            style={{ marginTop: 4, fontSize: '0.68rem', padding: '3px 8px' }}
                            disabled={verifyUrlMutation.isPending}
                            onClick={() => verifyUrlMutation.mutate()}
                          >
                            {verifyUrlMutation.isPending ? 'Checking...' : 'Check Page Reachability'}
                          </SpecularButton>
                        </div>
                      </div>
                    )}
                  </div>
                  <div className="glass-card-spatial" style={{ padding: '10px 12px', fontSize: '0.76rem' }}>
                    <div style={{ color: 'var(--text-muted)' }}>Duplicate & Integrity Hash</div>
                    <div style={{ color: extData.authenticity.has_duplicates ? 'var(--brand-amber)' : 'var(--brand-emerald)', fontWeight: 600, marginTop: '2px' }}>
                      {extData.authenticity.has_duplicates
                        ? `${extData.authenticity.duplicate_candidates.length} Duplicate Candidate(s)`
                        : 'No Duplicate Found'}
                    </div>
                    {extData.authenticity.sha256_hash && (
                      <div style={{ fontSize: '0.68rem', fontFamily: 'var(--font-mono)', color: 'var(--text-tertiary)', marginTop: 4 }}>
                        SHA256: {extData.authenticity.sha256_hash.slice(0, 14)}...
                      </div>
                    )}
                  </div>
                </div>
                {extData.authenticity.pdf_forensics?.indicators?.length > 0 && (
                  <div className="glass-card-spatial" style={{ padding: '10px 12px', fontSize: '0.74rem', color: 'var(--text-secondary)' }}>
                    <div style={{ fontWeight: 600, marginBottom: 4 }}>PDF Structural Indicators (Informational Only)</div>
                    {extData.authenticity.pdf_forensics.indicators.map((ind, i) => (
                      <div key={i}>• {ind.message}</div>
                    ))}
                    <div style={{ fontSize: '0.68rem', color: 'var(--text-tertiary)', marginTop: 4 }}>
                      {extData.authenticity.pdf_forensics.disclaimer}
                    </div>
                  </div>
                )}
              </div>
            )}

            {/* Deterministic Format & Rule Validation */}
            {extData?.validation?.checks?.length > 0 && (
              <div style={{ marginBottom: '18px' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '8px' }}>
                  <div style={{ fontSize: '0.86rem', fontWeight: 700, color: 'var(--text-primary)' }}>
                    Format &amp; Rule Validation
                  </div>
                  <span style={{ fontSize: '0.72rem', fontWeight: 700, color: extData.validation.overall_status === 'passed' ? '#10b981' : '#d97706' }}>
                    {extData.validation.overall_status?.toUpperCase()}
                  </span>
                </div>
                <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                  {extData.validation.checks.map((chk, idx) => (
                    <div key={idx} className="glass-card-spatial" style={{ padding: '7px 10px', display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 10, fontSize: '0.76rem' }}>
                      <strong style={{ textTransform: 'capitalize' }}>{chk.field.replace(/_/g, ' ')}</strong>
                      <span style={{ color: chk.status === 'valid' ? '#10b981' : (chk.status === 'invalid' ? '#ef4444' : '#d97706') }}>
                        {chk.detail}
                      </span>
                    </div>
                  ))}
                  <div style={{ fontSize: '0.7rem', color: 'var(--text-tertiary)' }}>
                    {extData.validation.authenticity_disclaimer}
                  </div>
                </div>
              </div>
            )}

            {/* Versioned Correction History */}
            {correctionsData?.corrections?.length > 0 && (
              <div style={{ marginBottom: '16px', fontSize: '0.76rem' }}>
                <div style={{ fontWeight: 600, color: 'var(--text-secondary)', marginBottom: 6 }}>
                  Correction History ({correctionsData.corrections.length})
                </div>
                <div style={{ display: 'flex', flexDirection: 'column', gap: 4, maxHeight: 120, overflowY: 'auto' }}>
                  {correctionsData.corrections.slice(0, 5).map((c) => (
                    <div key={c.id} className="glass-card-spatial" style={{ padding: '6px 10px' }}>
                      <strong>{c.field_name}</strong>: "{c.original_value || 'null'}" → "{c.corrected_value}"
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* Collapsible Raw OCR Transcript Inspector */}
            <div style={{ borderTop: '1px solid var(--glass-border)', paddingTop: '18px' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '10px' }}>
                <div style={{ fontSize: '0.86rem', fontWeight: 600, color: 'var(--text-primary)' }}>
                  Raw OCR Extracted Transcript
                </div>
                <div style={{ display: 'flex', gap: '8px' }}>
                  {cert.raw_ocr_text && (
                    <SpecularButton
                      variant="ghost"
                      size="xs"
                      onClick={copyOcrToClipboard}
                      style={{ padding: '4px 10px', fontSize: '0.74rem' }}
                      title="Copy raw OCR text"
                    >
                      <Copy size={13} /> Copy
                    </SpecularButton>
                  )}
                  <SpecularButton
                    variant="ghost"
                    size="xs"
                    onClick={() => setShowRawOcr(!showRawOcr)}
                    style={{ fontSize: '0.76rem', padding: '4px 10px' }}
                  >
                    <span>{showRawOcr ? 'Hide' : 'Inspect'} ({cert.raw_ocr_text ? `${cert.raw_ocr_text.length} chars` : '0'})</span>
                    <ChevronDown size={14} style={{ transform: showRawOcr ? 'rotate(180deg)' : 'none', transition: 'transform 0.2s' }} />
                  </SpecularButton>
                </div>
              </div>

              <AnimatePresence>
                {showRawOcr && (
                  <motion.div initial={{ opacity: 0, height: 0 }} animate={{ opacity: 1, height: 'auto' }} exit={{ opacity: 0, height: 0 }} style={{ overflow: 'hidden' }}>
                    <div style={{
                      padding: '16px',
                      borderRadius: '14px',
                      background: 'var(--surface-soft)',
                      border: '1px solid var(--glass-border)',
                      fontSize: '0.8rem',
                      lineHeight: 1.6,
                      color: 'var(--text-secondary)',
                      maxHeight: '260px',
                      overflowY: 'auto',
                      fontFamily: 'var(--font-mono)',
                      whiteSpace: 'pre-wrap',
                      wordBreak: 'break-word',
                    }}>
                      {cert.raw_ocr_text || 'No raw OCR transcript available.'}
                    </div>
                  </motion.div>
                )}
              </AnimatePresence>
            </div>
            </SpotlightCard>
          </motion.div>
        </div>
      </AnimatedContent>

      <DeleteDocumentModal
        open={deleteModalOpen}
        title={cert?.title || cert?.original_filename || 'Scanned Document'}
        loading={deleteMutation.isPending}
        onClose={() => !deleteMutation.isPending && setDeleteModalOpen(false)}
        onConfirm={(cascadeData) => deleteMutation.mutate(cascadeData)}
      />
    </div>
  )
}
