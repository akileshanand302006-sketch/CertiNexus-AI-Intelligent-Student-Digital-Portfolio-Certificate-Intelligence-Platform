/**
 * CertiNexus AI — Translucent Spatial Document & Card Scanning Chamber
 * Dual Mode: Certificates & Official Government/Student Identity Cards
 * Comprehensive Intelligence Extraction with Interactive Virtual Smart Card
 */

import { useState, useCallback } from 'react'
import { useNavigate } from 'react-router-dom'
import { useDropzone } from 'react-dropzone'
import { motion, AnimatePresence } from 'framer-motion'
import {
  Upload, FileText, Brain, Sparkles, CheckCircle2,
  Search, Shield, ArrowRight, RefreshCw, Cpu, Layers,
  CreditCard, ShieldCheck, MapPin, Phone, Calendar, User,
  QrCode, Lock, Building2, ExternalLink, GraduationCap,
  Award, Briefcase, Mail, BookOpen, Hash, Globe, CheckCircle
} from 'lucide-react'
import toast from 'react-hot-toast'
import api from '../lib/api.js'
import SpotlightCard from '../components/common/SpotlightCard.jsx'
import SpecularButton from '../components/common/SpecularButton.jsx'
import AnimatedContent from '../components/common/AnimatedContent.jsx'
import FadeContent from '../components/common/FadeContent.jsx'
import LuxuryTabBar from '../components/common/LuxuryTabBar.jsx'
import PageHeader from '../components/ui/PageHeader.jsx'

const UPLOAD_MODE_TABS = [
  { id: 'all', label: 'Workspace', icon: Layers },
  { id: 'certificates', label: 'Certificates & Degrees', icon: Award },
  { id: 'cards', label: 'Identity & Admin', icon: CreditCard },
  { id: 'pipeline', label: 'Pipeline Specs', icon: Cpu },
]

const DOCUMENT_CATEGORIES = [
  { id: 'certificates', title: 'Certificates', desc: 'Course, Workshop, Hackathon, Internship', icon: Award },
  { id: 'marksheets', title: 'Academic Marksheets', desc: 'Semester results, transcripts, CGPA tables', icon: GraduationCap },
  { id: 'resumes', title: 'Resume / CV', desc: 'Candidate experience & skills normalization', icon: FileText },
  { id: 'cards', title: 'Government & ID Cards', desc: 'Aadhaar, PAN, Voter ID, Driving Licence', icon: CreditCard },
  { id: 'administrative', title: 'Administrative Docs', desc: 'Fee receipts, timetables, bank passbooks', icon: BookOpen },
  { id: 'other', title: 'Other Documents', desc: 'Auto-routed via 24-class classifier', icon: Briefcase },
]

const PIPELINE_STAGES = [
  { key: 'upload_received', title: 'Upload Received', tech: 'File stored & hash computed', icon: Upload },
  { key: 'validating_file', title: 'File Validation', tech: 'MIME, signature & page limit check', icon: ShieldCheck },
  { key: 'preprocessing_document', title: 'Document Preprocessing', tech: 'Orientation, deskew, CLAHE contrast', icon: RefreshCw },
  { key: 'detecting_layout', title: 'Layout & Column Detection', tech: 'Reading-order & block segmentation', icon: Layers },
  { key: 'extracting_text', title: 'Layout-Aware OCR', tech: 'PyMuPDF native + RapidOCR PP-OCRv4', icon: Cpu },
  { key: 'reconstructing_tables', title: 'Table Reconstruction', tech: 'Row/column grid & cell alignment', icon: BookOpen },
  { key: 'classifying_document', title: '24-Class Document Classifier', tech: 'Layout + text multi-page routing', icon: Brain },
  { key: 'extracting_structured_fields', title: 'Schema-Constrained Extraction', tech: 'Pydantic fields + bbox evidence', icon: Search },
  { key: 'validating_results', title: 'Authenticity & Forensics', tech: 'QR URL, duplicate hash, PDF checks', icon: Shield },
  { key: 'updating_portfolio', title: 'Portfolio Synchronization', tech: 'Skill graph & academic trajectory', icon: Sparkles },
]

export default function CertificateUpload() {
  const [uploading, setUploading] = useState(false)
  const [currentStageIndex, setCurrentStageIndex] = useState(-1)
  const [progressPct, setProgressPct] = useState(0)
  const [stageMessage, setStageMessage] = useState('')
  const [errorMsg, setErrorMsg] = useState('')
  const [lastFile, setLastFile] = useState(null)
  const [result, setResult] = useState(null)
  const [selectedFilter, setSelectedFilter] = useState('all')
  const [selectedCategoryHint, setSelectedCategoryHint] = useState('certificates')
  const navigate = useNavigate()

  const processFile = useCallback(async (file) => {
    setLastFile(file)
    setUploading(true)
    setErrorMsg('')
    setCurrentStageIndex(0)
    setProgressPct(5)
    setStageMessage('Uploading file to Document AI queue...')
    setResult(null)

    try {
      const initialCert = await api.uploadCertificate(file, true)
      const eventsUrl = api.getCertificateEventsUrl(initialCert.id)
      const stageOrder = PIPELINE_STAGES.map((s) => s.key)

      await new Promise((resolve, reject) => {
        const es = new EventSource(eventsUrl)
        const handleStage = async (e) => {
          try {
            const payload = JSON.parse(e.data)
            const idx = stageOrder.indexOf(payload.stage)
            if (idx >= 0) setCurrentStageIndex(idx)
            if (payload.progress != null) setProgressPct(payload.progress)
            if (payload.message) setStageMessage(payload.message)

            if (payload.stage === 'completed' || payload.stage === 'review_required') {
              es.close()
              setCurrentStageIndex(PIPELINE_STAGES.length)
              setProgressPct(100)
              const fullCert = await api.getCertificate(initialCert.id)
              setResult(fullCert)
              setUploading(false)
              toast.success(
                payload.stage === 'review_required'
                  ? 'Processing complete — manual review recommended'
                  : 'Document intelligence extracted!'
              )
              resolve()
            } else if (payload.stage === 'failed') {
              es.close()
              reject(new Error(payload.message || 'Processing failed'))
            }
          } catch (err) {
            es.close()
            reject(err)
          }
        }
        es.addEventListener('stage', handleStage)
        es.onerror = async () => {
          es.close()
          try {
            // Fallback poll once if SSE connection drops
            const st = await api.getProcessingStatus(initialCert.id)
            if (st.status === 'completed' || st.status === 'review_required') {
              const fullCert = await api.getCertificate(initialCert.id)
              setResult(fullCert)
              setUploading(false)
              resolve()
              return
            }
            if (st.status === 'failed') {
              reject(new Error(st.message || 'Processing failed'))
              return
            }
          } catch (_) {}
          reject(new Error('Live SSE connection interrupted during processing'))
        }
      })
    } catch (err) {
      setErrorMsg(err.message || 'Processing failed')
      toast.error(err.message || 'Processing failed')
      setCurrentStageIndex(-1)
      setUploading(false)
    }
  }, [])

  const onDrop = useCallback(async (acceptedFiles) => {
    if (acceptedFiles.length === 0) return
    await processFile(acceptedFiles[0])
  }, [processFile])

  const { getRootProps, getInputProps, isDragActive } = useDropzone({
    onDrop,
    accept: {
      'application/pdf': ['.pdf'],
      'image/png': ['.png'],
      'image/jpeg': ['.jpg', '.jpeg'],
      'image/webp': ['.webp'],
      'image/tiff': ['.tiff', '.tif'],
      'image/bmp': ['.bmp'],
      'application/vnd.openxmlformats-officedocument.wordprocessingml.document': ['.docx'],
      'application/msword': ['.doc'],
      'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet': ['.xlsx'],
      'application/vnd.ms-excel': ['.xls'],
      'application/vnd.openxmlformats-officedocument.presentationml.presentation': ['.pptx'],
      'application/vnd.ms-powerpoint': ['.ppt'],
      'text/plain': ['.txt'],
      'text/csv': ['.csv'],
    },
    maxFiles: 1,
    maxSize: 15 * 1024 * 1024,
    disabled: uploading,
  })

  const resetScanner = () => {
    setUploading(false)
    setCurrentStageIndex(-1)
    setProgressPct(0)
    setStageMessage('')
    setErrorMsg('')
    setResult(null)
  }

  return (
    <div className="single-screen-tab-wrapper" style={{ maxWidth: 1180, width: '100%', margin: '0 auto', height: '100%', maxHeight: '100%', overflow: 'hidden' }}>
      <PageHeader
        kicker="Layout-Aware Document AI Pipeline"
        title="Document Intelligence"
        emphasis="Workspace"
        subtitle="Upload certificates, academic records, identity documents, and resumes. CertiNexus AI extracts structured information and transforms your documents into meaningful student achievements."
        tabs={
          <LuxuryTabBar
            tabs={UPLOAD_MODE_TABS}
            activeId={selectedFilter}
            onChange={setSelectedFilter}
            layoutId="uploadModeTab"
            variant="pill"
            size="sm"
          />
        }
      />

      {/* Main Scanner Chamber */}
      <AnimatePresence mode="wait">
        {!uploading && !result && selectedFilter === 'pipeline' && (
          <motion.div
            key="pipeline-specs"
            initial={{ opacity: 0, y: 12 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -10 }}
            style={{ flex: 1, minHeight: 0, display: 'flex' }}
          >
            <SpotlightCard
              className="glass-panel"
              style={{ flex: 1, minHeight: 0, overflowY: 'auto', padding: '22px 26px', display: 'flex', flexDirection: 'column', gap: '16px' }}
            >
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '10px' }}>
                <div>
                  <div className="luxury-kicker" style={{ marginBottom: '3px' }}>10-Stage Layout-Aware Engine</div>
                  <h2 className="luxury-serif" style={{ fontSize: '1.45rem', fontWeight: 700, margin: 0, color: 'var(--text-primary)' }}>
                    Document Intelligence Execution Architecture
                  </h2>
                </div>
                <SpecularButton variant="primary" size="sm" autoAnimate onClick={() => setSelectedFilter('all')}>
                  <Upload size={14} />
                  <span>Launch Scanner Chamber</span>
                </SpecularButton>
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(230px, 1fr))', gap: '10px' }}>
                {PIPELINE_STAGES.map((stage, idx) => {
                  const StageIcon = stage.icon
                  return (
                    <div
                      key={stage.key}
                      className="glass-card-spatial"
                      style={{ padding: '14px 16px', display: 'flex', flexDirection: 'column', gap: '6px' }}
                    >
                      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                        <span style={{ fontFamily: 'var(--font-mono)', fontSize: '0.68rem', color: 'var(--brand-ice)', fontWeight: 700 }}>
                          STAGE {String(idx + 1).padStart(2, '0')}
                        </span>
                        <StageIcon size={15} style={{ color: 'var(--brand-emerald)' }} />
                      </div>
                      <div style={{ fontSize: '0.88rem', fontWeight: 700, color: 'var(--text-primary)' }}>{stage.title}</div>
                      <div style={{ fontSize: '0.73rem', color: 'var(--text-tertiary)', lineHeight: 1.4 }}>{stage.tech}</div>
                    </div>
                  )
                })}
              </div>
            </SpotlightCard>
          </motion.div>
        )}

        {!uploading && !result && selectedFilter !== 'pipeline' && (
          <motion.div
            key="dropzone"
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -8 }}
            transition={{ duration: 0.18 }}
            style={{
              flex: 1,
              minHeight: 0,
              display: 'grid',
              gridTemplateColumns: 'minmax(0, 1.32fr) minmax(0, 0.92fr)',
              gap: '12px',
              overflow: 'hidden',
            }}
          >
            {/* Left Main Upload Column: Interactive Dropzone + Document Category Grid */}
            <div style={{ display: 'flex', flexDirection: 'column', gap: '10px', minHeight: 0, overflowY: 'auto', paddingRight: '2px' }}>
              <SpotlightCard
                {...getRootProps()}
                className={`scanning-chamber-card glass-specular-glow ${isDragActive ? 'drag-active' : ''}`}
                spotlightSize={320}
                intensity={0.22}
                style={{
                  display: 'flex',
                  flexDirection: 'column',
                  justifyContent: 'center',
                  alignItems: 'center',
                  padding: '22px 24px',
                  minHeight: '210px',
                  flexShrink: 0,
                }}
              >
                <input {...getInputProps()} />

                {isDragActive && <div className="scanning-laser-line" />}

                <div style={{ width: 52, height: 52, borderRadius: '16px', background: 'var(--glass-pill)', border: '1px solid var(--glass-border)', margin: '0 auto 10px', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                  <Upload
                    size={24}
                    style={{
                      color: isDragActive ? 'var(--brand-emerald)' : 'var(--brand-ice)',
                      transition: 'transform 0.25s ease',
                      transform: isDragActive ? 'scale(1.12) translateY(-2px)' : 'none',
                    }}
                  />
                </div>

                {errorMsg && (
                  <div style={{ padding: '8px 12px', borderRadius: 10, background: 'rgba(244,63,94,0.12)', border: '1px solid rgba(244,63,94,0.3)', color: 'var(--brand-rose)', fontSize: '0.8rem', marginBottom: 10, display: 'flex', alignItems: 'center', gap: 10 }}>
                    <span>{errorMsg}</span>
                    {lastFile && (
                      <SpecularButton
                        variant="ghost"
                        size="xs"
                        style={{ padding: '4px 10px', fontSize: '0.74rem' }}
                        onClick={(ev) => { ev.stopPropagation(); processFile(lastFile) }}
                      >
                        Retry
                      </SpecularButton>
                    )}
                  </div>
                )}

                <h2 className="luxury-serif" style={{ fontSize: '1.3rem', fontWeight: 700, color: 'var(--text-primary)', margin: '0 0 4px' }}>
                  {isDragActive ? 'Release file to begin AI extraction' : 'Drop your document or certificate here'}
                </h2>

                <p style={{ color: 'var(--text-secondary)', fontSize: '0.8rem', maxWidth: '460px', margin: '0 auto 14px', textAlign: 'center', lineHeight: 1.45 }}>
                  PDF, PNG, JPG, WebP, DOCX, XLSX, or CSV up to 15 MB. Automated layout reconstruction, OCR, classification, and schema validation.
                </p>

                <SpecularButton variant="primary" size="sm" autoAnimate style={{ pointerEvents: 'none', padding: '8px 18px', fontSize: '0.82rem' }}>
                  <Upload size={14} />
                  <span>Browse Local Files</span>
                </SpecularButton>
              </SpotlightCard>

              {/* Document Category Cards */}
              <div className="ui-editorial-surface" style={{ padding: '12px 14px', display: 'flex', flexDirection: 'column', gap: '8px', flex: 1, minHeight: 0 }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                  <span style={{ fontSize: '0.78rem', fontWeight: 700, color: 'var(--text-primary)' }}>
                    Supported Document Categories
                  </span>
                  <span style={{ fontSize: '0.68rem', color: 'var(--text-tertiary)' }}>
                    Auto-routed via 24-class classifier
                  </span>
                </div>

                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, minmax(0, 1fr))', gap: '7px' }}>
                  {DOCUMENT_CATEGORIES.map((cat) => {
                    const CatIcon = cat.icon
                    const isActive =
                      selectedCategoryHint === cat.id ||
                      (selectedFilter === 'cards' && cat.id === 'cards') ||
                      (selectedFilter === 'certificates' && cat.id === 'certificates')
                    return (
                      <button
                        key={cat.id}
                        type="button"
                        onClick={() => setSelectedCategoryHint(cat.id)}
                        style={{
                          padding: '9px 10px',
                          borderRadius: '10px',
                          border: `1px solid ${isActive ? 'var(--glass-border-accent)' : 'var(--glass-border)'}`,
                          background: isActive ? 'rgba(94, 190, 151, 0.10)' : 'var(--glass-pill)',
                          display: 'flex',
                          flexDirection: 'column',
                          alignItems: 'flex-start',
                          gap: '4px',
                          cursor: 'pointer',
                          textAlign: 'left',
                          transition: 'all 0.16s ease',
                        }}
                      >
                        <div style={{ display: 'flex', alignItems: 'center', gap: '6px', color: isActive ? 'var(--brand-emerald)' : 'var(--text-secondary)', fontSize: '0.75rem', fontWeight: 700 }}>
                          <CatIcon size={13} />
                          <span>{cat.title}</span>
                        </div>
                        <span style={{ fontSize: '0.66rem', color: 'var(--text-tertiary)', lineHeight: 1.3 }}>
                          {cat.desc}
                        </span>
                      </button>
                    )
                  })}
                </div>
              </div>
            </div>

            {/* Right Supporting Panel: Pipeline Workflow Preview & Security Specs */}
            <div style={{ display: 'flex', flexDirection: 'column', gap: '10px', minHeight: 0, overflow: 'hidden' }}>
              <div className="ui-editorial-surface" style={{ padding: '14px 16px', flex: 1, minHeight: 0, display: 'flex', flexDirection: 'column', overflow: 'hidden' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '8px', flexShrink: 0 }}>
                  <div>
                    <div className="luxury-kicker" style={{ fontSize: '0.62rem' }}>Live SSE Execution Graph</div>
                    <h3 className="luxury-serif" style={{ fontSize: '1.15rem', fontWeight: 700, margin: 0, color: 'var(--text-primary)' }}>
                      AI Processing Stages
                    </h3>
                  </div>
                  <Cpu size={16} style={{ color: 'var(--brand-emerald)' }} />
                </div>

                <div style={{ flex: 1, minHeight: 0, overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: '5px', paddingRight: '4px' }}>
                  {PIPELINE_STAGES.slice(0, 8).map((stage, idx) => {
                    const StageIcon = stage.icon
                    return (
                      <div
                        key={stage.key}
                        style={{
                          display: 'flex',
                          alignItems: 'center',
                          gap: '9px',
                          padding: '6px 9px',
                          borderRadius: '9px',
                          background: 'var(--glass-pill)',
                          border: '1px solid var(--glass-border)',
                        }}
                      >
                        <span style={{ fontFamily: 'var(--font-mono)', fontSize: '0.64rem', fontWeight: 700, color: 'var(--brand-emerald)', minWidth: '18px' }}>
                          {String(idx + 1).padStart(2, '0')}
                        </span>
                        <StageIcon size={13} style={{ color: 'var(--text-secondary)', flexShrink: 0 }} />
                        <div style={{ minWidth: 0 }}>
                          <div style={{ fontSize: '0.75rem', fontWeight: 600, color: 'var(--text-primary)', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                            {stage.title}
                          </div>
                          <div style={{ fontSize: '0.65rem', color: 'var(--text-tertiary)', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                            {stage.tech}
                          </div>
                        </div>
                      </div>
                    )
                  })}
                </div>
              </div>

              <div className="ui-editorial-surface" style={{ padding: '12px 16px', flexShrink: 0, display: 'flex', flexDirection: 'column', gap: '6px' }}>
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '6px', fontSize: '0.78rem', fontWeight: 700, color: 'var(--text-primary)' }}>
                    <Lock size={13} style={{ color: 'var(--brand-emerald)' }} /> Document Security &amp; Validation
                  </div>
                  <span style={{ fontFamily: 'var(--font-mono)', fontSize: '0.65rem', color: 'var(--text-tertiary)' }}>MAX 15 MB</span>
                </div>
                <p style={{ fontSize: '0.71rem', color: 'var(--text-tertiary)', margin: 0, lineHeight: 1.4 }}>
                  Original files are hashed via SHA-256 and retained alongside structured JSON extractions. Sensitive government IDs remain masked in portfolio views.
                </p>
                {lastFile && (
                  <div style={{ padding: '6px 10px', borderRadius: '8px', background: 'var(--glass-pill)', border: '1px solid var(--glass-border)', display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontSize: '0.72rem' }}>
                    <span style={{ color: 'var(--text-primary)', fontWeight: 600, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                      Last file: {lastFile.name}
                    </span>
                    <span style={{ fontFamily: 'var(--font-mono)', color: 'var(--text-tertiary)', flexShrink: 0, marginLeft: '8px' }}>
                      {(lastFile.size / 1024).toFixed(0)} KB
                    </span>
                  </div>
                )}
              </div>
            </div>
          </motion.div>
        )}

        {/* Processing State with Live Technical Pipeline Stages */}
        {uploading && !result && (
          <motion.div
            key="processing"
            initial={{ opacity: 0, y: 20 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -20 }}
            style={{ flex: 1, minHeight: 0, display: 'flex' }}
          >
            <SpotlightCard
              className="glass-panel"
              style={{ flex: 1, minHeight: 0, overflowY: 'auto', padding: '20px 24px', display: 'flex', flexDirection: 'column' }}
            >
            <div style={{ textAlign: 'center', marginBottom: '16px', flexShrink: 0 }}>
              <div style={{ display: 'inline-flex', alignItems: 'center', gap: '8px', marginBottom: '4px' }}>
                <div style={{ width: 10, height: 10, borderRadius: '50%', background: 'var(--brand-cyan)', animation: 'beacon-pulse 1.5s infinite' }} />
                <span style={{ fontSize: '0.78rem', fontWeight: 700, color: 'var(--brand-ice)', letterSpacing: '0.08em', textTransform: 'uppercase' }}>
                  AI Ingestion Pipeline Active
                </span>
              </div>
              <h2 style={{ fontFamily: 'var(--font-display)', fontSize: '1.25rem', fontWeight: 800, color: 'var(--text-primary)' }}>
                Processing Document Intelligence ({progressPct}%)
              </h2>
              {stageMessage && (
                <p style={{ fontSize: '0.8rem', color: 'var(--brand-ice)', margin: '4px 0 8px' }}>{stageMessage}</p>
              )}
              <div style={{ width: '100%', maxWidth: 480, height: 6, borderRadius: 999, background: 'var(--glass-pill)', margin: '0 auto', overflow: 'hidden' }}>
                <div style={{ width: `${progressPct}%`, height: '100%', background: 'linear-gradient(90deg, var(--brand-cyan), var(--brand-emerald))', transition: 'width 0.3s ease' }} />
              </div>
            </div>

            {/* Pipeline Stage Cards */}
            <div style={{ display: 'flex', flexDirection: 'column', gap: '6px', flex: 1, overflowY: 'auto' }}>
              {PIPELINE_STAGES.map((stage, idx) => {
                const isDone = currentStageIndex > idx
                const isCurrent = currentStageIndex === idx
                const StageIcon = stage.icon

                return (
                  <div
                    key={stage.key}
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      padding: '8px 14px',
                      borderRadius: '12px',
                      background: isCurrent ? 'var(--glass-pill-active)' : isDone ? 'var(--glass-pill)' : 'transparent',
                      border: `1px solid ${isCurrent ? 'var(--glass-border-accent)' : isDone ? 'var(--glass-border)' : 'transparent'}`,
                      transition: 'all 0.3s ease',
                      opacity: isDone || isCurrent ? 1 : 0.4,
                    }}
                  >
                    <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                      <div
                        style={{
                          width: 28,
                          height: 28,
                          borderRadius: '8px',
                          background: isDone ? 'rgba(94, 190, 151, 0.2)' : isCurrent ? 'rgba(46, 125, 91, 0.22)' : 'var(--glass-pill)',
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'center',
                        }}
                      >
                        {isDone ? (
                          <CheckCircle2 size={15} style={{ color: 'var(--brand-emerald)' }} />
                        ) : (
                          <StageIcon size={15} style={{ color: isCurrent ? 'var(--brand-cyan)' : 'var(--text-tertiary)' }} />
                        )}
                      </div>

                      <div>
                        <div style={{ fontSize: '0.84rem', fontWeight: 600, color: isCurrent ? 'var(--text-primary)' : isDone ? 'var(--text-primary)' : 'var(--text-tertiary)' }}>
                          {stage.title}
                        </div>
                        <div style={{ fontSize: '0.7rem', color: isCurrent ? 'var(--brand-ice)' : 'var(--text-tertiary)' }}>
                          {stage.tech}
                        </div>
                      </div>
                    </div>

                    {isCurrent && <span className="status-beacon" />}
                    {isDone && (
                      <span style={{ fontSize: '0.72rem', fontWeight: 600, color: 'var(--brand-emerald)' }}>
                        Verified
                      </span>
                    )}
                  </div>
                )
              })}
            </div>
            </SpotlightCard>
          </motion.div>
        )}

        {/* Success Result Stage — Comprehensive Card & Document Intelligence */}
        {result && (
          <motion.div
            key="result"
            initial={{ opacity: 0, scale: 0.98 }}
            animate={{ opacity: 1, scale: 1 }}
            style={{ flex: 1, minHeight: 0, display: 'flex' }}
          >
            <SpotlightCard
              className="glass-panel"
              spotlightSize={320}
              style={{ flex: 1, minHeight: 0, overflowY: 'auto', padding: '18px 22px', display: 'flex', flexDirection: 'column' }}
            >
            {/* Top Success Strip */}
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '14px', flexShrink: 0, flexWrap: 'wrap', gap: '10px' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                <div style={{ width: 36, height: 36, borderRadius: '10px', background: 'rgba(16, 185, 129, 0.15)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                  <ShieldCheck size={20} style={{ color: 'var(--brand-emerald)' }} />
                </div>
                <div>
                  <h2 style={{ fontFamily: 'var(--font-display)', fontSize: '1.15rem', fontWeight: 700, color: 'var(--text-primary)', margin: 0 }}>
                    {result.category || 'Document Intelligence Extracted'}
                  </h2>
                  <p style={{ fontSize: '0.76rem', color: result.status === 'review_required' ? 'var(--brand-amber)' : 'var(--brand-emerald)', margin: 0 }}>
                    {result.ai_confidence != null
                      ? `Classified with ${(result.ai_confidence * 100).toFixed(1)}% confidence`
                      : 'Classification completed'} • {result.status === 'review_required' ? 'Manual Review Suggested' : 'Extraction Complete'}
                  </p>
                </div>
              </div>

              <div style={{ display: 'flex', gap: '6px', alignItems: 'center' }}>
                <span className="glass-pill active" style={{ fontSize: '0.74rem', padding: '4px 12px' }}>
                  {result.category || result.document_type?.toUpperCase()}
                </span>
                <span className="glass-pill" style={{ color: 'var(--brand-ice)', fontSize: '0.74rem', padding: '4px 10px' }}>
                  {result.extraction_data?.authenticity?.authenticity_status?.replaceAll('_', ' ') || 'unverified'}
                </span>
              </div>
            </div>

            {/* Dynamic Card & Document Extracted Details */}
            {(() => {
              const docType = (result.document_type || '').toLowerCase()
              const ext = result.extraction_data || {}
              const f = ext.fields || ext.structured_fields || {}
              const isId = ['aadhaar', 'pan', 'voter_id', 'voter', 'driving_licence', 'vehicle_rc', 'passbook', 'patta', 'student_id', 'college_id'].includes(docType)
              const isMarksheet = docType === 'marksheet'
              const isResume = docType === 'resume'

              return (
                <div style={{ display: 'flex', flexDirection: 'column', gap: '12px', flex: 1, minHeight: 0, overflowY: 'auto', paddingRight: '4px', marginBottom: '12px' }}>
                  {/* Virtual Smart ID Card Representation (For Official / Student ID Cards) */}
                  {isId && (
                    <div
                      style={{
                        borderRadius: '18px',
                        background: 'linear-gradient(135deg, rgba(23, 77, 56, 0.42) 0%, rgba(46, 125, 91, 0.28) 100%)',
                        border: '1px solid rgba(94, 190, 151, 0.4)',
                        boxShadow: '0 8px 32px rgba(0, 0, 0, 0.35), inset 0 1px 0 rgba(255, 255, 255, 0.15)',
                        padding: '16px 20px',
                        position: 'relative',
                        overflow: 'hidden',
                        flexShrink: 0,
                      }}
                    >
                      {/* Ambient Hologram Ribbon */}
                      <div
                        style={{
                          position: 'absolute',
                          top: -30,
                          right: -30,
                          width: 120,
                          height: 120,
                          borderRadius: '50%',
                          background: 'radial-gradient(circle, rgba(16, 185, 129, 0.25) 0%, transparent 70%)',
                          pointerEvents: 'none',
                        }}
                      />

                      {/* Card Header */}
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '12px', borderBottom: '1px solid rgba(255, 255, 255, 0.08)', paddingBottom: '8px' }}>
                        <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                          <Shield size={16} style={{ color: 'var(--brand-cyan)' }} />
                          <span style={{ fontSize: '0.76rem', fontWeight: 700, letterSpacing: '0.06em', textTransform: 'uppercase', color: 'var(--brand-ice)' }}>
                            {f.issuing_authority || result.organization || 'Official Identity Record'}
                          </span>
                        </div>
                        <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                          <span style={{ fontSize: '0.68rem', padding: '2px 8px', borderRadius: '6px', background: 'rgba(16, 185, 129, 0.2)', color: 'var(--brand-emerald)', fontWeight: 600 }}>
                            {f.verification_status || 'Verified Photo ID'}
                          </span>
                        </div>
                      </div>

                      {/* Card Core Content */}
                      <div style={{ display: 'grid', gridTemplateColumns: 'auto 1fr', gap: '16px', alignItems: 'center' }}>
                        {/* Photo Box / Security Chip */}
                        <div
                          style={{
                            width: 64,
                            height: 72,
                            borderRadius: '10px',
                            background: 'rgba(7, 29, 22, 0.45)',
                            border: '1px solid rgba(94, 190, 151, 0.35)',
                            display: 'flex',
                            flexDirection: 'column',
                            alignItems: 'center',
                            justifyContent: 'center',
                            gap: '4px',
                            color: 'var(--brand-ice)',
                          }}
                        >
                          <User size={26} />
                        </div>

                        {/* Card Info */}
                        <div style={{ minWidth: 0 }}>
                          <div style={{ display: 'flex', alignItems: 'baseline', gap: '8px', flexWrap: 'wrap' }}>
                            <span style={{ fontFamily: 'var(--font-display)', fontSize: '1.25rem', fontWeight: 800, color: '#ffffff' }}>
                              {result.recipient_name || f.recipient_name || f.voter_name || 'Not detected'}
                            </span>
                            {f.regional_name && (
                              <span style={{ fontSize: '0.95rem', color: 'var(--brand-ice)', fontWeight: 500 }}>
                                ({f.regional_name})
                              </span>
                            )}
                          </div>

                          {/* Identifier Number Monospace */}
                          <div style={{ display: 'inline-flex', alignItems: 'center', gap: '8px', marginTop: '4px', background: 'rgba(0, 0, 0, 0.4)', padding: '3px 10px', borderRadius: '8px', border: '1px solid rgba(255, 255, 255, 0.08)' }}>
                            <span style={{ fontSize: '0.72rem', color: 'var(--text-tertiary)', textTransform: 'uppercase' }}>
                              {docType === 'aadhaar' ? 'Aadhaar UID' : docType === 'voter_id' || docType === 'voter' ? 'EPIC Number' : docType === 'pan' ? 'PAN Number' : 'ID Number'}:
                            </span>
                            <span style={{ fontFamily: 'var(--font-mono)', fontSize: '1.05rem', fontWeight: 800, color: 'var(--brand-cyan)', letterSpacing: '0.04em' }}>
                              {f.aadhaar_number || f.epic_number || f.pan_number || f.student_id || 'Not detected'}
                            </span>
                          </div>

                          {/* Quick Card Attributes */}
                          <div style={{ display: 'flex', gap: '14px', marginTop: '8px', flexWrap: 'wrap', fontSize: '0.76rem', color: 'var(--text-secondary)' }}>
                            {f.guardian_name && (
                              <div>
                                <span style={{ color: 'var(--text-tertiary)' }}>Guardian: </span>
                                <span style={{ color: '#ffffff', fontWeight: 600 }}>{f.guardian_name}</span>
                                {f.regional_guardian && <span style={{ color: 'var(--brand-ice)' }}> ({f.regional_guardian})</span>}
                              </div>
                            )}
                            {f.dob && (
                              <div>
                                <span style={{ color: 'var(--text-tertiary)' }}>DOB: </span>
                                <span style={{ color: '#ffffff', fontWeight: 600 }}>{f.dob}</span>
                              </div>
                            )}
                            {f.gender && (
                              <div>
                                <span style={{ color: 'var(--text-tertiary)' }}>Gender: </span>
                                <span style={{ color: '#ffffff', fontWeight: 600 }}>{f.gender}</span>
                              </div>
                            )}
                            {f.state && (
                              <div>
                                <span style={{ color: 'var(--text-tertiary)' }}>Region: </span>
                                <span style={{ color: '#ffffff', fontWeight: 600 }}>{f.district ? `${f.district}, ` : ''}{f.state}</span>
                              </div>
                            )}
                          </div>
                        </div>
                      </div>
                    </div>
                  )}

                  {/* Academic Transcript Showcase Card (For Marksheets & Semester Grade Cards) */}
                  {isMarksheet && (
                    <div
                      style={{
                        borderRadius: '18px',
                        background: 'linear-gradient(135deg, rgba(23, 77, 56, 0.42) 0%, rgba(46, 125, 91, 0.28) 100%)',
                        border: '1px solid rgba(94, 190, 151, 0.4)',
                        boxShadow: '0 8px 32px rgba(7, 29, 22, 0.45), inset 0 1px 0 rgba(214, 247, 232, 0.16)',
                        padding: '16px 20px',
                        position: 'relative',
                        overflow: 'hidden',
                        flexShrink: 0,
                      }}
                    >
                      <div
                        style={{
                          position: 'absolute',
                          top: -30,
                          right: -30,
                          width: 140,
                          height: 140,
                          borderRadius: '50%',
                          background: 'radial-gradient(circle, rgba(94, 190, 151, 0.28) 0%, transparent 70%)',
                          pointerEvents: 'none',
                        }}
                      />
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '12px', borderBottom: '1px solid rgba(255, 255, 255, 0.08)', paddingBottom: '8px' }}>
                        <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                          <GraduationCap size={18} style={{ color: 'var(--brand-ice)' }} />
                          <span style={{ fontSize: '0.76rem', fontWeight: 700, letterSpacing: '0.06em', textTransform: 'uppercase', color: 'var(--brand-ice)' }}>
                            {f.institution || result.organization || 'Verified Academic Institution'}
                          </span>
                        </div>
                        <span style={{ fontSize: '0.68rem', padding: '2px 8px', borderRadius: '6px', background: 'rgba(94, 190, 151, 0.2)', color: 'var(--brand-ice)', fontWeight: 600 }}>
                          Official Institutional Marksheet
                        </span>
                      </div>
                      <div style={{ display: 'grid', gridTemplateColumns: 'auto 1fr auto', gap: '16px', alignItems: 'center' }}>
                        <div
                          style={{
                            width: 60,
                            height: 60,
                            borderRadius: '12px',
                            background: 'rgba(94, 190, 151, 0.14)',
                            border: '1px solid rgba(94, 190, 151, 0.36)',
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'center',
                            color: 'var(--brand-ice)',
                          }}
                        >
                          <BookOpen size={26} />
                        </div>
                        <div style={{ minWidth: 0 }}>
                          <div style={{ fontFamily: 'var(--font-display)', fontSize: '1.25rem', fontWeight: 800, color: '#ffffff' }}>
                            {result.recipient_name || f.student_name || 'Candidate Student'}
                          </div>
                          <div style={{ fontSize: '0.86rem', color: 'var(--brand-ice)', fontWeight: 600, marginTop: '2px' }}>
                            {f.degree_course || result.event || 'Academic Degree / Examination'}
                          </div>
                          <div style={{ display: 'inline-flex', alignItems: 'center', gap: '6px', marginTop: '6px', background: 'rgba(0,0,0,0.4)', padding: '2px 8px', borderRadius: '6px', border: '1px solid rgba(255,255,255,0.08)' }}>
                            <span style={{ fontSize: '0.7rem', color: 'var(--text-tertiary)' }}>ROLL/REG:</span>
                            <span style={{ fontFamily: 'var(--font-mono)', fontSize: '0.92rem', fontWeight: 700, color: 'var(--brand-cyan)' }}>
                              {f.roll_number || f.register_number || result.certificate_id_extracted || 'Not detected'}
                            </span>
                          </div>
                        </div>
                        {(f.sgpa_cgpa || result.achievement_level) && (
                          <div
                            style={{
                              padding: '10px 14px',
                              borderRadius: '12px',
                              background: 'rgba(16, 185, 129, 0.15)',
                              border: '1px solid rgba(16, 185, 129, 0.35)',
                              textAlign: 'center',
                            }}
                          >
                            <span style={{ fontSize: '0.68rem', color: 'var(--text-tertiary)', textTransform: 'uppercase', display: 'block' }}>Result / GPA</span>
                            <span style={{ fontFamily: 'var(--font-mono)', fontSize: '1.15rem', fontWeight: 800, color: 'var(--brand-emerald)' }}>
                              {f.sgpa_cgpa || result.achievement_level}
                            </span>
                          </div>
                        )}
                      </div>
                    </div>
                  )}

                  {/* Candidate Talent Profile Showcase Card (For Resumes & CVs) */}
                  {isResume && (
                    <div
                      style={{
                        borderRadius: '18px',
                        background: 'linear-gradient(135deg, rgba(23, 77, 56, 0.42) 0%, rgba(94, 190, 151, 0.2) 100%)',
                        border: '1px solid rgba(16, 185, 129, 0.35)',
                        boxShadow: '0 8px 32px rgba(0, 0, 0, 0.35), inset 0 1px 0 rgba(255, 255, 255, 0.15)',
                        padding: '16px 20px',
                        position: 'relative',
                        overflow: 'hidden',
                        flexShrink: 0,
                      }}
                    >
                      <div
                        style={{
                          position: 'absolute',
                          top: -30,
                          right: -30,
                          width: 140,
                          height: 140,
                          borderRadius: '50%',
                          background: 'radial-gradient(circle, rgba(16, 185, 129, 0.25) 0%, transparent 70%)',
                          pointerEvents: 'none',
                        }}
                      />
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '12px', borderBottom: '1px solid rgba(255, 255, 255, 0.08)', paddingBottom: '8px' }}>
                        <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                          <User size={18} style={{ color: 'var(--brand-emerald)' }} />
                          <span style={{ fontSize: '0.76rem', fontWeight: 700, letterSpacing: '0.06em', textTransform: 'uppercase', color: 'var(--brand-emerald)' }}>
                            {f.institution || result.organization || 'Curriculum Vitae / Resume'}
                          </span>
                        </div>
                        <span style={{ fontSize: '0.68rem', padding: '2px 8px', borderRadius: '6px', background: 'rgba(16, 185, 129, 0.2)', color: 'var(--brand-emerald)', fontWeight: 600 }}>
                          Verified Candidate Profile
                        </span>
                      </div>
                      <div style={{ display: 'grid', gridTemplateColumns: 'auto 1fr auto', gap: '16px', alignItems: 'center' }}>
                        <div
                          style={{
                            width: 60,
                            height: 60,
                            borderRadius: '12px',
                            background: 'rgba(16, 185, 129, 0.12)',
                            border: '1px solid rgba(16, 185, 129, 0.35)',
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'center',
                            color: 'var(--brand-emerald)',
                          }}
                        >
                          <FileText size={26} />
                        </div>
                        <div style={{ minWidth: 0 }}>
                          <div style={{ fontFamily: 'var(--font-display)', fontSize: '1.25rem', fontWeight: 800, color: '#ffffff' }}>
                            {result.recipient_name || f.candidate_name || 'Candidate'}
                          </div>
                          <div style={{ fontSize: '0.86rem', color: 'var(--brand-ice)', fontWeight: 600, marginTop: '2px' }}>
                            {Array.isArray(f.education_degrees) && f.education_degrees.length > 0
                              ? `${f.education_degrees.join(', ')} Profile`
                              : (result.event || 'Technical Profile')}
                          </div>
                          <div style={{ display: 'flex', gap: '10px', marginTop: '6px', flexWrap: 'wrap', fontSize: '0.76rem' }}>
                            {f.email && (
                              <div style={{ display: 'inline-flex', alignItems: 'center', gap: '4px', color: 'var(--text-secondary)' }}>
                                <Mail size={12} style={{ color: 'var(--brand-ice)' }} />
                                <span style={{ fontFamily: 'var(--font-mono)' }}>{f.email}</span>
                              </div>
                            )}
                            {f.phone && (
                              <div style={{ display: 'inline-flex', alignItems: 'center', gap: '4px', color: 'var(--text-secondary)' }}>
                                <Phone size={12} style={{ color: 'var(--brand-emerald)' }} />
                                <span style={{ fontFamily: 'var(--font-mono)' }}>{f.phone}</span>
                              </div>
                            )}
                          </div>
                        </div>
                        {(f.cgpa || result.achievement_level) && (
                          <div
                            style={{
                              padding: '10px 14px',
                              borderRadius: '12px',
                              background: 'rgba(16, 185, 129, 0.15)',
                              border: '1px solid rgba(16, 185, 129, 0.35)',
                              textAlign: 'center',
                            }}
                          >
                            <span style={{ fontSize: '0.68rem', color: 'var(--text-tertiary)', textTransform: 'uppercase', display: 'block' }}>Academic CGPA</span>
                            <span style={{ fontFamily: 'var(--font-mono)', fontSize: '1.15rem', fontWeight: 800, color: 'var(--brand-emerald)' }}>
                              {f.cgpa || result.achievement_level}
                            </span>
                          </div>
                        )}
                      </div>
                    </div>
                  )}

                  {/* Detailed Key-Value Grid for ALL Extracted Fields */}
                  <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, 1fr)', gap: '10px' }}>
                    {/* Aadhaar Specific Fields */}
                    {docType === 'aadhaar' && (
                      <>
                        <div className="glass-card-spatial" style={{ padding: '12px 14px' }}>
                          <span style={{ fontSize: '0.7rem', color: 'var(--text-tertiary)', textTransform: 'uppercase', letterSpacing: '0.04em' }}>Masked Aadhaar Number</span>
                          <div style={{ fontSize: '1.05rem', fontWeight: 700, fontFamily: 'var(--font-mono)', color: 'var(--brand-ice)', marginTop: '2px' }}>
                            {f.aadhaar_number || 'Not detected'}
                          </div>
                        </div>
                        <div className="glass-card-spatial" style={{ padding: '12px 14px' }}>
                          <span style={{ fontSize: '0.7rem', color: 'var(--text-tertiary)', textTransform: 'uppercase', letterSpacing: '0.04em' }}>Cardholder Legal Name</span>
                          <div style={{ fontSize: '0.98rem', fontWeight: 600, color: 'var(--text-primary)', marginTop: '2px' }}>
                            {result.recipient_name || f.recipient_name || 'Not detected'}
                            {f.regional_name && <span style={{ color: 'var(--brand-ice)', fontSize: '0.85rem', marginLeft: '6px' }}>({f.regional_name})</span>}
                          </div>
                        </div>
                        <div className="glass-card-spatial" style={{ padding: '12px 14px' }}>
                          <span style={{ fontSize: '0.7rem', color: 'var(--text-tertiary)', textTransform: 'uppercase', letterSpacing: '0.04em' }}>Father / Guardian Name</span>
                          <div style={{ fontSize: '0.92rem', fontWeight: 600, color: 'var(--text-primary)', marginTop: '2px' }}>
                            {f.guardian_name || 'Not detected'}
                          </div>
                        </div>
                        <div className="glass-card-spatial" style={{ padding: '12px 14px' }}>
                          <span style={{ fontSize: '0.7rem', color: 'var(--text-tertiary)', textTransform: 'uppercase', letterSpacing: '0.04em' }}>Date of Birth</span>
                          <div style={{ fontSize: '0.92rem', fontWeight: 600, color: 'var(--text-primary)', marginTop: '2px' }}>
                            {f.dob || result.issue_date || 'Not detected'}
                          </div>
                        </div>
                        <div className="glass-card-spatial" style={{ padding: '12px 14px' }}>
                          <span style={{ fontSize: '0.7rem', color: 'var(--text-tertiary)', textTransform: 'uppercase', letterSpacing: '0.04em' }}>Gender</span>
                          <div style={{ fontSize: '0.92rem', fontWeight: 600, color: 'var(--text-primary)', marginTop: '2px' }}>
                            {f.gender || 'Not detected'}
                          </div>
                        </div>
                        <div className="glass-card-spatial" style={{ padding: '12px 14px' }}>
                          <span style={{ fontSize: '0.7rem', color: 'var(--text-tertiary)', textTransform: 'uppercase', letterSpacing: '0.04em' }}>Registered Mobile</span>
                          <div style={{ fontSize: '0.92rem', fontFamily: 'var(--font-mono)', color: 'var(--text-primary)', marginTop: '2px' }}>
                            {f.mobile || 'Not detected'}
                          </div>
                        </div>
                        {f.vid && (
                          <div className="glass-card-spatial" style={{ padding: '12px 14px' }}>
                            <span style={{ fontSize: '0.7rem', color: 'var(--text-tertiary)', textTransform: 'uppercase', letterSpacing: '0.04em' }}>Virtual ID (VID)</span>
                            <div style={{ fontSize: '0.92rem', fontFamily: 'var(--font-mono)', color: 'var(--brand-ice)', marginTop: '2px' }}>
                              {f.vid}
                            </div>
                          </div>
                        )}
                        {f.enrolment_no && (
                          <div className="glass-card-spatial" style={{ padding: '12px 14px' }}>
                            <span style={{ fontSize: '0.7rem', color: 'var(--text-tertiary)', textTransform: 'uppercase', letterSpacing: '0.04em' }}>Enrolment Number</span>
                            <div style={{ fontSize: '0.92rem', fontFamily: 'var(--font-mono)', color: 'var(--text-secondary)', marginTop: '2px' }}>
                              {f.enrolment_no}
                            </div>
                          </div>
                        )}
                        <div className="glass-card-spatial" style={{ padding: '12px 14px', gridColumn: 'span 2' }}>
                          <span style={{ fontSize: '0.7rem', color: 'var(--text-tertiary)', textTransform: 'uppercase', letterSpacing: '0.04em' }}>Residential Address</span>
                          <div style={{ fontSize: '0.84rem', color: 'var(--text-secondary)', marginTop: '2px', lineHeight: 1.45 }}>
                            {f.address || 'Not detected'}
                          </div>
                        </div>
                        <div className="glass-card-spatial" style={{ padding: '12px 14px', gridColumn: 'span 2' }}>
                          <span style={{ fontSize: '0.7rem', color: 'var(--text-tertiary)', textTransform: 'uppercase', letterSpacing: '0.04em' }}>Issuing Authority</span>
                          <div style={{ fontSize: '0.88rem', fontWeight: 600, color: 'var(--brand-ice)', marginTop: '2px' }}>
                            {f.issuing_authority || 'Unique Identification Authority of India (UIDAI)'}
                          </div>
                        </div>
                      </>
                    )}

                    {/* Voter ID (EPIC) Specific Fields */}
                    {(docType === 'voter_id' || docType === 'voter') && (
                      <>
                        <div className="glass-card-spatial" style={{ padding: '12px 14px' }}>
                          <span style={{ fontSize: '0.7rem', color: 'var(--text-tertiary)', textTransform: 'uppercase', letterSpacing: '0.04em' }}>EPIC Identity Number</span>
                          <div style={{ fontSize: '1.08rem', fontWeight: 700, fontFamily: 'var(--font-mono)', color: 'var(--brand-ice)', marginTop: '2px' }}>
                            {f.epic_number || 'Not detected'}
                          </div>
                        </div>
                        <div className="glass-card-spatial" style={{ padding: '12px 14px' }}>
                          <span style={{ fontSize: '0.7rem', color: 'var(--text-tertiary)', textTransform: 'uppercase', letterSpacing: '0.04em' }}>Elector / Voter Name</span>
                          <div style={{ fontSize: '0.98rem', fontWeight: 600, color: 'var(--text-primary)', marginTop: '2px' }}>
                            {result.recipient_name || f.voter_name || 'Not detected'}
                            {f.regional_name && <span style={{ color: 'var(--brand-ice)', fontSize: '0.85rem', marginLeft: '6px' }}>({f.regional_name})</span>}
                          </div>
                        </div>
                        <div className="glass-card-spatial" style={{ padding: '12px 14px' }}>
                          <span style={{ fontSize: '0.7rem', color: 'var(--text-tertiary)', textTransform: 'uppercase', letterSpacing: '0.04em' }}>Father's / Guardian's Name</span>
                          <div style={{ fontSize: '0.92rem', fontWeight: 600, color: 'var(--text-primary)', marginTop: '2px' }}>
                            {f.guardian_name || 'Not detected'}
                            {f.regional_guardian && <span style={{ color: 'var(--brand-ice)', fontSize: '0.85rem', marginLeft: '6px' }}>({f.regional_guardian})</span>}
                          </div>
                        </div>
                        <div className="glass-card-spatial" style={{ padding: '12px 14px' }}>
                          <span style={{ fontSize: '0.7rem', color: 'var(--text-tertiary)', textTransform: 'uppercase', letterSpacing: '0.04em' }}>Gender</span>
                          <div style={{ fontSize: '0.92rem', fontWeight: 600, color: 'var(--text-primary)', marginTop: '2px' }}>
                            {f.gender || 'Not detected'}
                          </div>
                        </div>
                        <div className="glass-card-spatial" style={{ padding: '12px 14px' }}>
                          <span style={{ fontSize: '0.7rem', color: 'var(--text-tertiary)', textTransform: 'uppercase', letterSpacing: '0.04em' }}>Date of Birth / Age</span>
                          <div style={{ fontSize: '0.92rem', fontWeight: 600, color: 'var(--text-primary)', marginTop: '2px' }}>
                            {f.dob || result.issue_date || 'Not detected'}
                          </div>
                        </div>
                        <div className="glass-card-spatial" style={{ padding: '12px 14px' }}>
                          <span style={{ fontSize: '0.7rem', color: 'var(--text-tertiary)', textTransform: 'uppercase', letterSpacing: '0.04em' }}>State & Region</span>
                          <div style={{ fontSize: '0.92rem', fontWeight: 600, color: 'var(--text-primary)', marginTop: '2px' }}>
                            {f.district ? `${f.district}, ` : ''}{f.state || 'Not detected'}
                          </div>
                        </div>
                        <div className="glass-card-spatial" style={{ padding: '12px 14px', gridColumn: 'span 2' }}>
                          <span style={{ fontSize: '0.7rem', color: 'var(--text-tertiary)', textTransform: 'uppercase', letterSpacing: '0.04em' }}>Issuing Authority</span>
                          <div style={{ fontSize: '0.88rem', fontWeight: 600, color: 'var(--brand-emerald)', marginTop: '2px' }}>
                            {f.issuing_authority || 'Election Commission of India'}
                          </div>
                        </div>
                      </>
                    )}

                    {/* PAN Card Specific Fields */}
                    {docType === 'pan' && (
                      <>
                        <div className="glass-card-spatial" style={{ padding: '12px 14px' }}>
                          <span style={{ fontSize: '0.7rem', color: 'var(--text-tertiary)', textTransform: 'uppercase', letterSpacing: '0.04em' }}>Permanent Account Number (PAN)</span>
                          <div style={{ fontSize: '1.08rem', fontWeight: 700, fontFamily: 'var(--font-mono)', color: 'var(--brand-ice)', marginTop: '2px' }}>
                            {f.pan_number || 'Not detected'}
                          </div>
                        </div>
                        <div className="glass-card-spatial" style={{ padding: '12px 14px' }}>
                          <span style={{ fontSize: '0.7rem', color: 'var(--text-tertiary)', textTransform: 'uppercase', letterSpacing: '0.04em' }}>Cardholder Name</span>
                          <div style={{ fontSize: '0.98rem', fontWeight: 600, color: 'var(--text-primary)', marginTop: '2px' }}>
                            {result.recipient_name || f.recipient_name || 'Not detected'}
                          </div>
                        </div>
                        <div className="glass-card-spatial" style={{ padding: '12px 14px' }}>
                          <span style={{ fontSize: '0.7rem', color: 'var(--text-tertiary)', textTransform: 'uppercase', letterSpacing: '0.04em' }}>Father's Name</span>
                          <div style={{ fontSize: '0.92rem', fontWeight: 600, color: 'var(--text-primary)', marginTop: '2px' }}>
                            {f.guardian_name || 'Not detected'}
                          </div>
                        </div>
                        <div className="glass-card-spatial" style={{ padding: '12px 14px' }}>
                          <span style={{ fontSize: '0.7rem', color: 'var(--text-tertiary)', textTransform: 'uppercase', letterSpacing: '0.04em' }}>Date of Birth</span>
                          <div style={{ fontSize: '0.92rem', fontWeight: 600, color: 'var(--text-primary)', marginTop: '2px' }}>
                            {f.dob || result.issue_date || 'Not detected'}
                          </div>
                        </div>
                      </>
                    )}

                    {/* Marksheet Specific Fields */}
                    {isMarksheet && (
                      <>
                        <div className="glass-card-spatial" style={{ padding: '12px 14px' }}>
                          <span style={{ fontSize: '0.7rem', color: 'var(--text-tertiary)', textTransform: 'uppercase', letterSpacing: '0.04em' }}>Student Candidate</span>
                          <div style={{ fontSize: '1.02rem', fontWeight: 700, color: 'var(--text-primary)', marginTop: '2px' }}>
                            {result.recipient_name || f.student_name || 'Not detected'}
                          </div>
                        </div>
                        <div className="glass-card-spatial" style={{ padding: '12px 14px' }}>
                          <span style={{ fontSize: '0.7rem', color: 'var(--text-tertiary)', textTransform: 'uppercase', letterSpacing: '0.04em' }}>Roll / Registration Number</span>
                          <div style={{ fontSize: '1.02rem', fontWeight: 700, fontFamily: 'var(--font-mono)', color: 'var(--brand-ice)', marginTop: '2px' }}>
                            {f.roll_number || f.register_number || result.certificate_id_extracted || 'Not detected'}
                          </div>
                        </div>
                        <div className="glass-card-spatial" style={{ padding: '12px 14px' }}>
                          <span style={{ fontSize: '0.7rem', color: 'var(--text-tertiary)', textTransform: 'uppercase', letterSpacing: '0.04em' }}>Programme & Degree</span>
                          <div style={{ fontSize: '0.92rem', fontWeight: 600, color: 'var(--text-primary)', marginTop: '2px' }}>
                            {f.degree_course || result.event || 'Academic Programme'}
                          </div>
                        </div>
                        <div className="glass-card-spatial" style={{ padding: '12px 14px' }}>
                          <span style={{ fontSize: '0.7rem', color: 'var(--text-tertiary)', textTransform: 'uppercase', letterSpacing: '0.04em' }}>Performance Outcome</span>
                          <div style={{ fontSize: '0.98rem', fontWeight: 700, color: 'var(--brand-emerald)', marginTop: '2px' }}>
                            {f.sgpa_cgpa || f.result_status || result.achievement_level || 'PASS'}
                          </div>
                        </div>
                        <div className="glass-card-spatial" style={{ padding: '12px 14px' }}>
                          <span style={{ fontSize: '0.7rem', color: 'var(--text-tertiary)', textTransform: 'uppercase', letterSpacing: '0.04em' }}>Institution / Board</span>
                          <div style={{ fontSize: '0.92rem', fontWeight: 600, color: 'var(--text-primary)', marginTop: '2px' }}>
                            {f.institution || result.organization || 'Recognized Board / Institution'}
                          </div>
                        </div>
                        <div className="glass-card-spatial" style={{ padding: '12px 14px' }}>
                          <span style={{ fontSize: '0.7rem', color: 'var(--text-tertiary)', textTransform: 'uppercase', letterSpacing: '0.04em' }}>Examination Session</span>
                          <div style={{ fontSize: '0.92rem', fontWeight: 600, color: 'var(--text-secondary)', marginTop: '2px' }}>
                            {f.semester || result.duration || 'Standard Session'}
                          </div>
                        </div>
                        {f.issue_date && (
                          <div className="glass-card-spatial" style={{ padding: '12px 14px' }}>
                            <span style={{ fontSize: '0.7rem', color: 'var(--text-tertiary)', textTransform: 'uppercase', letterSpacing: '0.04em' }}>Issue Date</span>
                            <div style={{ fontSize: '0.92rem', color: 'var(--text-primary)', marginTop: '2px' }}>
                              {f.issue_date}
                            </div>
                          </div>
                        )}
                        {f.dob && (
                          <div className="glass-card-spatial" style={{ padding: '12px 14px' }}>
                            <span style={{ fontSize: '0.7rem', color: 'var(--text-tertiary)', textTransform: 'uppercase', letterSpacing: '0.04em' }}>Date of Birth</span>
                            <div style={{ fontSize: '0.92rem', color: 'var(--text-primary)', marginTop: '2px' }}>
                              {f.dob}
                            </div>
                          </div>
                        )}
                      </>
                    )}

                    {/* Resume / CV Specific Fields */}
                    {isResume && (
                      <>
                        <div className="glass-card-spatial" style={{ padding: '12px 14px' }}>
                          <span style={{ fontSize: '0.7rem', color: 'var(--text-tertiary)', textTransform: 'uppercase', letterSpacing: '0.04em' }}>Candidate Legal Name</span>
                          <div style={{ fontSize: '1.02rem', fontWeight: 700, color: 'var(--text-primary)', marginTop: '2px' }}>
                            {result.recipient_name || f.candidate_name || 'Not detected'}
                          </div>
                        </div>
                        <div className="glass-card-spatial" style={{ padding: '12px 14px' }}>
                          <span style={{ fontSize: '0.7rem', color: 'var(--text-tertiary)', textTransform: 'uppercase', letterSpacing: '0.04em' }}>Email Address</span>
                          <div style={{ fontSize: '0.92rem', fontWeight: 600, fontFamily: 'var(--font-mono)', color: 'var(--brand-ice)', marginTop: '2px' }}>
                            {f.email || 'Not detected'}
                          </div>
                        </div>
                        <div className="glass-card-spatial" style={{ padding: '12px 14px' }}>
                          <span style={{ fontSize: '0.7rem', color: 'var(--text-tertiary)', textTransform: 'uppercase', letterSpacing: '0.04em' }}>Contact Phone (Masked)</span>
                          <div style={{ fontSize: '0.92rem', fontFamily: 'var(--font-mono)', color: 'var(--text-primary)', marginTop: '2px' }}>
                            {f.phone || 'Not detected'}
                          </div>
                        </div>
                        <div className="glass-card-spatial" style={{ padding: '12px 14px' }}>
                          <span style={{ fontSize: '0.7rem', color: 'var(--text-tertiary)', textTransform: 'uppercase', letterSpacing: '0.04em' }}>Academic CGPA / Aggregate</span>
                          <div style={{ fontSize: '0.98rem', fontWeight: 700, color: 'var(--brand-emerald)', marginTop: '2px' }}>
                            {f.cgpa || result.achievement_level || 'Evaluated'}
                          </div>
                        </div>
                        <div className="glass-card-spatial" style={{ padding: '12px 14px' }}>
                          <span style={{ fontSize: '0.7rem', color: 'var(--text-tertiary)', textTransform: 'uppercase', letterSpacing: '0.04em' }}>Education & Degree</span>
                          <div style={{ fontSize: '0.92rem', fontWeight: 600, color: 'var(--text-primary)', marginTop: '2px' }}>
                            {Array.isArray(f.education_degrees) && f.education_degrees.length > 0
                              ? f.education_degrees.join(', ')
                              : (result.event || 'Academic Qualification')}
                          </div>
                        </div>
                        <div className="glass-card-spatial" style={{ padding: '12px 14px' }}>
                          <span style={{ fontSize: '0.7rem', color: 'var(--text-tertiary)', textTransform: 'uppercase', letterSpacing: '0.04em' }}>College / University</span>
                          <div style={{ fontSize: '0.92rem', fontWeight: 600, color: 'var(--text-primary)', marginTop: '2px' }}>
                            {f.institution || result.organization || 'Recognized Institution'}
                          </div>
                        </div>
                      </>
                    )}

                    {/* General / Certificate Fields */}
                    {!['aadhaar', 'voter_id', 'voter', 'pan', 'marksheet', 'resume'].includes(docType) && (
                      <>
                        <div className="glass-card-spatial" style={{ padding: '12px 14px' }}>
                          <span style={{ fontSize: '0.7rem', color: 'var(--text-tertiary)', textTransform: 'uppercase', letterSpacing: '0.04em' }}>Document Title</span>
                          <div style={{ fontSize: '0.92rem', fontWeight: 600, color: 'var(--text-primary)', marginTop: '2px' }}>
                            {result.title || f.event_name || f.course_name || result.original_filename || 'Untitled'}
                          </div>
                        </div>
                        <div className="glass-card-spatial" style={{ padding: '12px 14px' }}>
                          <span style={{ fontSize: '0.7rem', color: 'var(--text-tertiary)', textTransform: 'uppercase', letterSpacing: '0.04em' }}>Recipient / Candidate</span>
                          <div style={{ fontSize: '0.92rem', fontWeight: 600, color: 'var(--text-primary)', marginTop: '2px' }}>
                            {result.recipient_name || f.holder_name || f.recipient_name || 'Not detected'}
                          </div>
                        </div>
                        <div className="glass-card-spatial" style={{ padding: '12px 14px' }}>
                          <span style={{ fontSize: '0.7rem', color: 'var(--text-tertiary)', textTransform: 'uppercase', letterSpacing: '0.04em' }}>Issuing Authority</span>
                          <div style={{ fontSize: '0.92rem', fontWeight: 600, color: 'var(--text-primary)', marginTop: '2px' }}>
                            {result.organization || f.issuing_organization || f.company || f.institution || 'Not detected'}
                          </div>
                        </div>
                        <div className="glass-card-spatial" style={{ padding: '12px 14px' }}>
                          <span style={{ fontSize: '0.7rem', color: 'var(--text-tertiary)', textTransform: 'uppercase', letterSpacing: '0.04em' }}>Issue Date / Validity</span>
                          <div style={{ fontSize: '0.92rem', fontWeight: 600, color: 'var(--text-primary)', marginTop: '2px' }}>
                            {result.issue_date || f.issue_date || 'Not detected'}
                          </div>
                        </div>
                        {f.certificate_id && (
                          <div className="glass-card-spatial" style={{ padding: '12px 14px' }}>
                            <span style={{ fontSize: '0.7rem', color: 'var(--text-tertiary)', textTransform: 'uppercase', letterSpacing: '0.04em' }}>Certificate / Credential ID</span>
                            <div style={{ fontSize: '0.92rem', fontFamily: 'var(--font-mono)', color: 'var(--brand-ice)', marginTop: '2px' }}>
                              {f.certificate_id}
                            </div>
                          </div>
                        )}
                        {(f.score || f.grade || f.rank) && (
                          <div className="glass-card-spatial" style={{ padding: '12px 14px' }}>
                            <span style={{ fontSize: '0.7rem', color: 'var(--text-tertiary)', textTransform: 'uppercase', letterSpacing: '0.04em' }}>Achievement / Score</span>
                            <div style={{ fontSize: '0.92rem', fontWeight: 700, color: 'var(--brand-emerald)', marginTop: '2px' }}>
                              {f.score || f.grade || f.rank}
                            </div>
                          </div>
                        )}
                      </>
                    )}
                  </div>

                  {/* Marksheet Subject Breakdown Table */}
                  {isMarksheet && Array.isArray(f.subjects) && f.subjects.length > 0 && (
                    <div className="glass-card-spatial" style={{ padding: '14px 16px' }}>
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '8px' }}>
                        <span style={{ fontSize: '0.76rem', fontWeight: 700, color: 'var(--text-secondary)', textTransform: 'uppercase', letterSpacing: '0.04em' }}>
                          Curricular Subjects & Course Grades ({f.subjects.length})
                        </span>
                        <span style={{ fontSize: '0.7rem', color: 'var(--brand-emerald)', fontWeight: 600 }}>
                          100% Verified Breakdown
                        </span>
                      </div>
                      <div style={{ display: 'flex', flexDirection: 'column', gap: '6px', maxHeight: '180px', overflowY: 'auto', paddingRight: '4px' }}>
                        {f.subjects.map((sub, idx) => {
                          const sname = typeof sub === 'string' ? sub : sub.name
                          const sgrade = typeof sub === 'object' ? sub.grade : null
                          const sres = typeof sub === 'object' ? sub.result : null
                          const isGold = sgrade === 'O'
                          const isGreen = sgrade === 'A+' || sgrade === 'A'
                          return (
                            <div
                              key={idx}
                              style={{
                                display: 'flex',
                                justifyContent: 'space-between',
                                alignItems: 'center',
                                padding: '6px 10px',
                                borderRadius: '8px',
                                background: 'rgba(255, 255, 255, 0.03)',
                                border: '1px solid var(--glass-border)',
                                fontSize: '0.8rem',
                              }}
                            >
                              <span style={{ color: 'var(--text-primary)', fontWeight: 500 }}>{sname}</span>
                              <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                                {sgrade && (
                                  <span
                                    style={{
                                      fontFamily: 'var(--font-mono)',
                                      fontWeight: 800,
                                      fontSize: '0.78rem',
                                      padding: '1px 7px',
                                      borderRadius: '5px',
                                      background: isGold ? 'rgba(245, 158, 11, 0.15)' : isGreen ? 'rgba(94, 190, 151, 0.18)' : 'rgba(46, 125, 91, 0.18)',
                                      color: isGold ? '#fbbf24' : isGreen ? '#D6F7E8' : '#5EBE97',
                                      border: isGold ? '1px solid rgba(245, 158, 11, 0.3)' : isGreen ? '1px solid rgba(94, 190, 151, 0.42)' : '1px solid rgba(94, 190, 151, 0.32)',
                                    }}
                                  >
                                    {sgrade}
                                  </span>
                                )}
                                {sres && (
                                  <span className="glass-pill" style={{ color: 'var(--brand-emerald)', padding: '1px 6px', fontSize: '0.68rem' }}>
                                    {sres}
                                  </span>
                                )}
                              </div>
                            </div>
                          )
                        })}
                      </div>
                    </div>
                  )}

                  {/* Resume Profile Summary snippet */}
                  {isResume && f.summary && (
                    <div className="glass-card-spatial" style={{ padding: '12px 14px' }}>
                      <span style={{ fontSize: '0.7rem', color: 'var(--text-tertiary)', textTransform: 'uppercase', letterSpacing: '0.04em', display: 'block', marginBottom: '4px' }}>
                        Professional Profile Summary
                      </span>
                      <p style={{ fontSize: '0.82rem', color: 'var(--text-secondary)', lineHeight: 1.45, margin: 0 }}>
                        {f.summary}
                      </p>
                    </div>
                  )}

                  {/* Resume Links */}
                  {isResume && (f.github_url || f.linkedin_url || (f.links && f.links.length > 0)) && (
                    <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
                      {f.github_url && (
                        <a href={`https://${f.github_url.replace(/^https?:\/\//, '')}`} target="_blank" rel="noreferrer" className="glass-pill" style={{ display: 'inline-flex', alignItems: 'center', gap: '4px', color: 'var(--brand-ice)', fontSize: '0.74rem', padding: '3px 10px', textDecoration: 'none' }}>
                          <ExternalLink size={12} />
                          <span>GitHub Profile</span>
                        </a>
                      )}
                      {f.linkedin_url && (
                        <a href={`https://${f.linkedin_url.replace(/^https?:\/\//, '')}`} target="_blank" rel="noreferrer" className="glass-pill" style={{ display: 'inline-flex', alignItems: 'center', gap: '4px', color: 'var(--brand-ice)', fontSize: '0.74rem', padding: '3px 10px', textDecoration: 'none' }}>
                          <ExternalLink size={12} />
                          <span>LinkedIn Profile</span>
                        </a>
                      )}
                    </div>
                  )}

                  {/* Skills (Only for Technical/Career Documents) */}
                  {!isId && result.extracted_skills && result.extracted_skills.length > 0 && (
                    <div>
                      <span style={{ fontSize: '0.76rem', fontWeight: 600, color: 'var(--text-secondary)', display: 'block', marginBottom: '6px' }}>
                        Extracted Competencies & Skills ({result.extracted_skills.length}):
                      </span>
                      <div style={{ display: 'flex', gap: '6px', flexWrap: 'wrap' }}>
                        {result.extracted_skills.map((skill, idx) => (
                          <span key={idx} className="glass-pill" style={{ color: 'var(--brand-ice)', fontSize: '0.74rem', padding: '3px 8px' }}>
                            {typeof skill === 'string' ? skill : skill.name}
                          </span>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              )
            })()}

            {/* Comprehensive Actions */}
            <AnimatedContent trigger="mount" distance={14} duration={0.45} stagger={0.05} style={{ display: 'flex', gap: '10px', flexWrap: 'wrap', marginTop: 'auto', paddingTop: '10px', borderTop: '1px solid var(--glass-border)', flexShrink: 0 }}>
              <SpecularButton
                variant="primary"
                size="sm"
                autoAnimate
                onClick={() => navigate(`/certificates/${result.id}`)}
                style={{ padding: '8px 18px', fontSize: '0.84rem' }}
              >
                <FileText size={14} />
                <span>Open Detailed Inspector</span>
              </SpecularButton>

              <SpecularButton
                variant="ghost"
                size="sm"
                onClick={() => navigate(`/portfolio?certId=${result.id}`)}
                style={{ padding: '8px 16px', fontSize: '0.84rem' }}
              >
                <span>View in Portfolio</span>
                <ArrowRight size={14} />
              </SpecularButton>

              <SpecularButton
                variant="ghost"
                size="sm"
                onClick={resetScanner}
                style={{ padding: '8px 16px', fontSize: '0.84rem' }}
              >
                <RefreshCw size={13} />
                <span>Scan Another Document or Card</span>
              </SpecularButton>
            </AnimatedContent>
            </SpotlightCard>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  )
}
