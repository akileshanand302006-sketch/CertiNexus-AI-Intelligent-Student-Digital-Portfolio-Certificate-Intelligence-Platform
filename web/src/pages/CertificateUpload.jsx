import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { useDropzone } from 'react-dropzone';
import {
  ArrowRight,
  Award,
  BookOpen,
  Briefcase,
  Car,
  CreditCard,
  ExternalLink,
  FileCheck2,
  FileText,
  Fingerprint,
  GraduationCap,
  IdCard,
  Mail,
  Phone,
  RefreshCw,
  ScanLine,
  Shield,
  ShieldCheck,
  Sparkles,
  Trash2,
  UploadCloud,
  User,
  Vote,
  AlertTriangle,
  CheckCircle2,
  Eye,
  Layers,
  XCircle,
} from 'lucide-react';
import toast from 'react-hot-toast';
import { api } from '../lib/api.js';
import { useAuth } from '../lib/auth.jsx';
import { useTheme } from '../context/ThemeContext.jsx';
import { cleanDocumentTitle, useSkillStats } from '../hooks/useSkillStats.js';
import PageContainer from '../components/ui-kit/PageContainer.jsx';
import PageHeader from '../components/ui-kit/PageHeader.jsx';
import SectionCard from '../components/ui-kit/SectionCard.jsx';
import SegmentedTabs from '../components/ui-kit/SegmentedTabs.jsx';
import { CategoryBadge } from '../components/ui-kit/CategoryBadge.jsx';
import { ConfidenceMeter, PipelineStepper } from '../components/ui-kit/AiIndicators.jsx';
import { SkillChip } from '../components/ui-kit/SkillEvidence.jsx';
import DocumentViewerSheet from '../components/ui-kit/DocumentViewerSheet.jsx';
import DecryptedText from '../components/reactbits/DecryptedText.jsx';
import { ElectricBorder } from '../components/reactbits/SurfaceEffects.jsx';
import BorderGlow from '../components/common/BorderGlow.jsx';
import SpotlightCard from '../components/common/SpotlightCard.jsx';
import SpecularButton from '../components/common/SpecularButton.jsx';
import { ConfirmPopupModal, DeleteDocumentModal } from '../components/ui/DeleteDocumentModal.jsx';

const SUPPORTED_DOCS = [
  { id: 'aadhaar', group: 'gov', label: 'Aadhaar Card (UIDAI)', sub: 'PII-masked 12-digit UID, VID & QR fields', icon: Fingerprint, color: '#38BDF8' },
  { id: 'voter', group: 'gov', label: 'Voter ID (EPIC Card)', sub: 'EPIC identifier, constituency & elector metadata', icon: Vote, color: '#F59E0B' },
  { id: 'pan', group: 'gov', label: 'PAN Card', sub: 'Income Tax Department alphanumeric PAN', icon: CreditCard, color: '#A78BFA' },
  { id: 'dl', group: 'gov', label: 'Driving Licence', sub: 'Transport authority licence & validity classes', icon: Car, color: '#94A3B8' },
  { id: 'student_id', group: 'gov', label: 'College & Student ID', sub: 'Campus card, roll number & institution seal', icon: IdCard, color: '#14B8A6' },
  { id: 'marksheet', group: 'academic', label: 'Academic Marksheet / Transcript', sub: 'Semester table, grades, SGPA/CGPA & subjects', icon: GraduationCap, color: '#38BDF8' },
  { id: 'internship', group: 'academic', label: 'Internship & Course Certificates', sub: 'Organizations, skills, dates & credential IDs', icon: Briefcase, color: '#34D399' },
  { id: 'resume', group: 'academic', label: 'Resume / Curriculum Vitae', sub: 'Candidate profile, degrees, links & tech stack', icon: FileCheck2, color: '#10B981' },
];

function FieldBox({ label, value, mono = false, accent = false, decode = false, span2 = false }) {
  return (
    <div
      style={{
        padding: '11px 13px',
        borderRadius: '11px',
        border: '1px solid var(--border)',
        background: 'var(--surface-2)',
        gridColumn: span2 ? 'span 2' : undefined,
        minWidth: 0,
      }}
    >
      <div style={{ fontSize: '0.68rem', fontWeight: 600, textTransform: 'uppercase', letterSpacing: '0.06em', color: 'var(--text-3)' }}>
        {label}
      </div>
      <div
        style={{
          fontSize: mono ? '0.92rem' : '0.92rem',
          fontWeight: 600,
          fontFamily: mono ? 'var(--font-code)' : 'inherit',
          color: accent ? 'var(--primary-hi)' : 'var(--text-1)',
          marginTop: '3px',
          wordBreak: 'break-word',
        }}
      >
        {decode && value && value !== 'Not detected' ? (
          <DecryptedText text={String(value)} speed={28} maxIterations={8} />
        ) : (
          value
        )}
      </div>
    </div>
  );
}

const IN_PROGRESS_STATUSES = new Set([
  'uploaded',
  'queued',
  'processing',
  'pending',
  'ocr_processing',
  'extracting',
  'classifying',
  'analyzing',
]);

export default function CertificateUpload() {
  const { user } = useAuth();
  const { isDark } = useTheme() ?? { isDark: false };
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const { certificates, refetchAll } = useSkillStats();

  const [categoryGroup, setCategoryGroup] = useState(
    ['gov', 'academic'].includes(searchParams.get('group')) ? searchParams.get('group') : 'all',
  );
  const [uploading, setUploading] = useState(false);
  const [stageIndex, setStageIndex] = useState(0);
  const [stageProgress, setStageProgress] = useState(0);
  const [stageMessage, setStageMessage] = useState('');
  const [liveOcrText, setLiveOcrText] = useState('');
  const [showResultOcr, setShowResultOcr] = useState(false);
  const [stagedFile, setStagedFile] = useState(null);
  const [stagedPreviewUrl, setStagedPreviewUrl] = useState(null);
  const [result, setResult] = useState(null);
  const [errorMsg, setErrorMsg] = useState(null);
  const [recentViewerCert, setRecentViewerCert] = useState(null);
  const [deleteTarget, setDeleteTarget] = useState(null);
  const [deletingDoc, setDeletingDoc] = useState(false);
  const [cleanupOpen, setCleanupOpen] = useState(false);
  const [cleaningEmpty, setCleaningEmpty] = useState(false);
  const [jobs, setJobs] = useState([]);
  const [loadingJobs, setLoadingJobs] = useState(false);
  const [bulkUploading, setBulkUploading] = useState(false);
  const [previewMode, setPreviewMode] = useState('corrected');

  const fetchJobs = useCallback(async () => {
    setLoadingJobs(true);
    try {
      const res = await api.getProcessingJobs();
      setJobs(Array.isArray(res?.jobs) ? res.jobs : []);
    } catch {
      // silent
    } finally {
      setLoadingJobs(false);
    }
  }, []);

  useEffect(() => {
    fetchJobs();
  }, [fetchJobs]);

  const eventSourceRef = useRef(null);
  const pollTimerRef = useRef(null);
  const finalizedRef = useRef(false);

  const cleanupStreams = useCallback(() => {
    if (eventSourceRef.current) {
      eventSourceRef.current.close();
      eventSourceRef.current = null;
    }
    if (pollTimerRef.current) {
      clearInterval(pollTimerRef.current);
      pollTimerRef.current = null;
    }
  }, []);

  useEffect(() => () => {
    cleanupStreams();
    if (stagedPreviewUrl) URL.revokeObjectURL(stagedPreviewUrl);
  }, [cleanupStreams, stagedPreviewUrl]);

  const resetScanner = useCallback(() => {
    cleanupStreams();
    finalizedRef.current = false;
    if (stagedPreviewUrl) URL.revokeObjectURL(stagedPreviewUrl);
    setStagedFile(null);
    setStagedPreviewUrl(null);
    setResult(null);
    setErrorMsg(null);
    setUploading(false);
    setStageIndex(0);
    setStageProgress(0);
    setStageMessage('');
    setLiveOcrText('');
    setShowResultOcr(false);
  }, [cleanupStreams, stagedPreviewUrl]);

  const finalizeResult = useCallback((certData) => {
    if (finalizedRef.current) return;
    finalizedRef.current = true;
    cleanupStreams();
    setStageIndex(4);
    setStageProgress(100);
    setUploading(false);
    setResult(certData);
    refetchAll();
    toast.success(`Processed as ${certData?.category || certData?.document_type || 'Accredited Document'}`);
  }, [cleanupStreams, refetchAll]);

  const handleUpload = useCallback(async (file) => {
    if (!file) return;
    cleanupStreams();
    finalizedRef.current = false;
    setResult(null);
    setErrorMsg(null);
    setLiveOcrText('');
    setShowResultOcr(false);
    setUploading(true);
    setStageIndex(0);
    setStageProgress(6);
    setStageMessage(`Uploading & validating ${file.name}...`);
    setStagedFile(file);

    if (file.type?.startsWith('image/')) {
      setStagedPreviewUrl(URL.createObjectURL(file));
    } else {
      setStagedPreviewUrl(null);
    }

    try {
      setStageIndex(0);
      setStageProgress(12);
      setStageMessage('Preprocessing image resolution & orientation...');
      const response = await api.uploadCertificate(file, true);
      const initialStatus = String(response?.status || '').toLowerCase();

      // Synchronous completion response (only if backend returned a terminal status)
      if (response && initialStatus && !IN_PROGRESS_STATUSES.has(initialStatus)) {
        finalizeResult(response);
        return;
      }

      const certId = response?.id || response?.certificate_id;
      if (!certId) {
        finalizeResult(response);
        return;
      }

      setStageIndex(1);
      setStageProgress(22);
      setStageMessage('Running AI layout detection & extracting text from certificate...');

      let ocrFetchedMidRun = false;

      // Try SSE first with polling backup
      try {
        const es = new EventSource(api.getCertificateEventsUrl(certId));
        eventSourceRef.current = es;

        es.onmessage = async (event) => {
          try {
            const payload = JSON.parse(event.data);
            const rawStage = String(payload.stage || payload.step || payload.status || '').toLowerCase();
            if (typeof payload.progress === 'number') {
              setStageProgress((prev) => Math.max(prev, payload.progress));
            }
            if (payload.message) setStageMessage(payload.message);
            if (payload.extra?.ocr_preview) {
              setLiveOcrText(payload.extra.ocr_preview);
            }

            if (rawStage.includes('classif')) setStageIndex(2);
            else if (rawStage.includes('structur') || rawStage.includes('validat') || rawStage.includes('saving') || rawStage.includes('portfolio')) setStageIndex(3);
            else if (rawStage.includes('extract') || rawStage.includes('ocr') || rawStage.includes('layout') || rawStage.includes('table') || rawStage.includes('ner')) setStageIndex(1);

            if (['completed', 'verified', 'review_required', 'done'].includes(String(payload.status || '').toLowerCase())) {
              const full = await api.getCertificate(certId);
              finalizeResult(full);
            } else if (String(payload.status || '').toLowerCase() === 'failed') {
              cleanupStreams();
              setUploading(false);
              setErrorMsg(payload.error || payload.message || 'Document processing failed.');
              toast.error(payload.error || payload.message || 'Processing failed');
            }
          } catch {
            // ignore keepalive frames
          }
        };

        es.onerror = () => {
          es.close();
          eventSourceRef.current = null;
        };
      } catch {
        // fallback handled by poll timer below
      }

      pollTimerRef.current = setInterval(async () => {
        try {
          const statusData = await api.getProcessingStatus(certId);
          const st = String(statusData?.status || '').toLowerCase();
          const prog = Number(statusData?.progress || 0);
          if (prog > 0) setStageProgress((prev) => Math.max(prev, prog));
          if (statusData?.message) setStageMessage(statusData.message);

          if (st === 'classifying' || prog >= 70) setStageIndex(2);
          else if (prog >= 82) setStageIndex(3);
          else if (st === 'ocr_processing' || st === 'extracting' || prog >= 20) setStageIndex(1);

          // Pull extracted OCR text live once OCR step writes raw_ocr_text
          if (!ocrFetchedMidRun && (st === 'extracting' || st === 'classifying' || prog >= 50)) {
            ocrFetchedMidRun = true;
            api.getCertificate(certId).then((partial) => {
              const txt = partial?.clean_text || partial?.raw_ocr_text || '';
              if (txt) setLiveOcrText(txt.slice(0, 1200));
            }).catch(() => {});
          }

          if (['completed', 'verified', 'review_required'].includes(st)) {
            const full = await api.getCertificate(certId);
            finalizeResult(full);
          } else if (st === 'failed') {
            cleanupStreams();
            setUploading(false);
            setErrorMsg(statusData?.error || statusData?.message || 'Document processing failed.');
          }
        } catch {
          // keep polling briefly
        }
      }, 1500);
    } catch (err) {
      cleanupStreams();
      setUploading(false);
      setErrorMsg(err?.message || 'Upload failed.');
      toast.error(err?.message || 'Upload failed.');
    }
  }, [cleanupStreams, finalizeResult]);

  const handleBulkUpload = useCallback(async (files) => {
    if (!files?.length) return;
    setBulkUploading(true);
    setErrorMsg(null);
    try {
      const res = await api.uploadBulkCertificates(files, true);
      const okCount = res?.uploaded?.length || 0;
      const errCount = res?.errors?.length || 0;
      toast.success(`Queued ${okCount} document(s)${errCount ? ` (${errCount} rejected)` : ''}`);
      await fetchJobs();
      refetchAll();
    } catch (err) {
      toast.error(err?.message || 'Bulk upload failed');
    } finally {
      setBulkUploading(false);
    }
  }, [fetchJobs, refetchAll]);

  const onDrop = useCallback((acceptedFiles) => {
    if (!acceptedFiles || acceptedFiles.length === 0) return;
    if (acceptedFiles.length === 1) {
      handleUpload(acceptedFiles[0]);
    } else {
      handleBulkUpload(acceptedFiles);
    }
  }, [handleUpload, handleBulkUpload]);

  const { getRootProps, getInputProps, isDragActive, open: openFilePicker } = useDropzone({
    onDrop,
    multiple: true,
    maxSize: 15 * 1024 * 1024,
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
    disabled: uploading,
  });

  const pipelineSteps = useMemo(() => {
    const labels = [
      { key: 'prep', label: 'Ingestion & Prep', detail: 'OpenCV normalize' },
      { key: 'ocr', label: 'Layout & Deep OCR', detail: 'Reading order & tables' },
      { key: 'ml', label: 'ML Classification', detail: 'Category routing' },
      { key: 'struct', label: 'Field & Skill Extract', detail: 'Schema & PII masking' },
    ];
    return labels.map((item, idx) => ({
      ...item,
      status: errorMsg && idx === stageIndex
        ? 'error'
        : stageIndex > idx
          ? 'done'
          : uploading && stageIndex === idx
            ? 'active'
            : 'pending',
    }));
  }, [stageIndex, uploading, errorMsg]);

  const filteredSupported = useMemo(() => (
    categoryGroup === 'all' ? SUPPORTED_DOCS : SUPPORTED_DOCS.filter((d) => d.group === categoryGroup)
  ), [categoryGroup]);

  const recentScans = useMemo(() => certificates.slice(0, 4), [certificates]);

  return (
    <PageContainer>
      <PageHeader
        eyebrow="NEURAL DOCUMENT & CARD SCANNER"
        eyebrowIcon={ScanLine}
        title="Certificate & Credential Intelligence Ingestion"
        subtitle="Upload PDFs or images up to 15 MB. OpenCV preprocessing, Deep OCR layout parsing, and ML classification structure every credential automatically."
        actions={(
          <Link to="/portfolio" className="ei-btn-ghost">
            <Award size={15} style={{ color: 'var(--primary-hi)' }} />
            <span>View Portfolio ({certificates.length})</span>
          </Link>
        )}
      />

      <section className="ei-bento-grid">
        {/* Left Column: Dropzone / Pipeline / Result */}
        <div className="ei-col-7" style={{ display: 'flex', flexDirection: 'column', gap: '20px' }}>
          {!result && (
            <SectionCard
              title={uploading ? 'Processing Document Intelligence' : 'Upload Document or Identity Card'}
              subtitle={uploading ? stageMessage : 'Supports PDF, PNG, JPG, and WebP up to 15 MB'}
              icon={UploadCloud}
            >
              {!uploading ? (
                <BorderGlow
                  borderRadius={16}
                  glowRadius={28}
                  glowIntensity={0.9}
                  animated
                  backgroundColor={isDark ? '#144432' : '#F8F7F0'}
                  colors={isDark ? ['#5EBE97', '#D5B779', '#C8BCE8'] : ['#2E7D5B', '#D5B779', '#477EAA']}
                  glowColor="155 64 52"
                >
                <ElectricBorder color="var(--primary)" borderRadius={16}>
                  <div
                    {...getRootProps()}
                    style={{
                      padding: '36px 24px',
                      borderRadius: '16px',
                      border: `1.5px dashed ${isDragActive ? 'var(--primary)' : 'var(--border-strong)'}`,
                      background: isDragActive
                        ? 'var(--mint-pale)'
                        : 'linear-gradient(155deg, var(--surface-2) 0%, var(--surface-1) 60%, var(--surface-soft) 100%)',
                      display: 'flex',
                      flexDirection: 'column',
                      alignItems: 'center',
                      justifyContent: 'center',
                      textAlign: 'center',
                      gap: '12px',
                      cursor: 'pointer',
                      minHeight: '280px',
                      transition: 'background-color 180ms ease, border-color 180ms ease',
                    }}
                  >
                    <input {...getInputProps()} />
                    <div
                      style={{
                        width: '58px',
                        height: '58px',
                        borderRadius: '16px',
                        background: 'color-mix(in srgb, var(--primary) 16%, transparent)',
                        border: '1px solid color-mix(in srgb, var(--primary) 35%, transparent)',
                        color: 'var(--primary-hi)',
                        display: 'inline-flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                      }}
                    >
                      <UploadCloud size={26} />
                    </div>
                    <div style={{ fontFamily: "'Sora', sans-serif", fontSize: '1.12rem', fontWeight: 700, color: 'var(--text-1)' }}>
                      {isDragActive ? 'Drop document(s) to begin neural extraction' : 'Drop one or multiple Certificates, Marksheets, Resumes or IDs'}
                    </div>
                    <p style={{ margin: 0, fontSize: '0.82rem', color: 'var(--text-2)', maxWidth: '48ch', lineHeight: 1.5 }}>
                      Single file streams live 4-stage OCR telemetry; multi-file drops enqueue isolated parallel jobs with Retry & Cancel controls.
                    </p>
                    <SpecularButton
                      variant="primary"
                      size="sm"
                      radius={12}
                      autoAnimate
                      disabled={bulkUploading}
                      onClick={(e) => {
                        e.stopPropagation();
                        openFilePicker();
                      }}
                      style={{ marginTop: '4px' }}
                    >
                      <ScanLine size={15} />
                      <span>{bulkUploading ? 'Queuing Batch...' : 'Choose File(s)'}</span>
                    </SpecularButton>
                  </div>
                </ElectricBorder>
                </BorderGlow>
              ) : (
                <div style={{ display: 'flex', flexDirection: 'column', gap: '16px', padding: '12px 4px' }}>
                  <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontSize: '0.78rem' }}>
                      <span style={{ color: 'var(--primary-hi)', fontWeight: 600 }}>
                        AI Document Intelligence Pipeline Active
                      </span>
                      <span className="tabular-nums" style={{ fontFamily: 'var(--font-code)', fontWeight: 700, color: 'var(--text-1)' }}>
                        {Math.max(5, Math.min(99, stageProgress))}%
                      </span>
                    </div>
                    <div style={{ height: '7px', borderRadius: '999px', background: 'var(--surface-muted)', overflow: 'hidden', border: '1px solid var(--border)' }}>
                      <div
                        style={{
                          width: `${Math.max(5, Math.min(99, stageProgress))}%`,
                          height: '100%',
                          borderRadius: '999px',
                          background: 'linear-gradient(90deg, var(--primary), var(--mint), var(--champagne))',
                          transition: 'width 320ms cubic-bezier(0.22, 1, 0.36, 1)',
                        }}
                      />
                    </div>
                  </div>

                  <PipelineStepper steps={pipelineSteps} />

                  <div
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      gap: '14px',
                      padding: '14px',
                      borderRadius: '12px',
                      border: '1px solid var(--border-strong)',
                      background: 'var(--surface-2)',
                    }}
                  >
                    {stagedPreviewUrl ? (
                      <img src={stagedPreviewUrl} alt="Upload preview" style={{ width: '60px', height: '60px', objectFit: 'cover', borderRadius: '10px', border: '1px solid var(--border)' }} />
                    ) : (
                      <FileText size={32} style={{ color: 'var(--primary-hi)', flexShrink: 0 }} />
                    )}
                    <div style={{ minWidth: 0, flex: 1 }}>
                      <div style={{ fontSize: '0.9rem', fontWeight: 600, color: 'var(--text-1)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                        {stagedFile?.name}
                      </div>
                      <div style={{ fontSize: '0.8rem', color: 'var(--primary-hi)', marginTop: '3px', fontWeight: 500 }}>
                        {stageMessage || 'Executing Document AI stages...'}
                      </div>
                    </div>
                  </div>

                  {liveOcrText && (
                    <div
                      style={{
                        padding: '12px 14px',
                        borderRadius: '12px',
                        border: '1px solid var(--border)',
                        background: 'var(--surface-1)',
                      }}
                    >
                      <div style={{ fontSize: '0.72rem', fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.07em', color: 'var(--primary-hi)', marginBottom: '6px' }}>
                        Live Extracted Document Text (OCR)
                      </div>
                      <pre
                        style={{
                          margin: 0,
                          maxHeight: '150px',
                          overflowY: 'auto',
                          whiteSpace: 'pre-wrap',
                          wordBreak: 'break-word',
                          fontFamily: 'var(--font-code)',
                          fontSize: '0.74rem',
                          lineHeight: 1.5,
                          color: 'var(--text-2)',
                        }}
                      >
                        {liveOcrText}
                      </pre>
                    </div>
                  )}
                </div>
              )}

              {errorMsg && (
                <div
                  style={{
                    marginTop: '14px',
                    padding: '12px 14px',
                    borderRadius: '10px',
                    border: '1px solid color-mix(in srgb, var(--danger) 40%, transparent)',
                    background: 'color-mix(in srgb, var(--danger) 12%, transparent)',
                    color: 'var(--danger)',
                    fontSize: '0.82rem',
                    display: 'flex',
                    justifyContent: 'space-between',
                    alignItems: 'center',
                    gap: '10px',
                  }}
                >
                  <span>{errorMsg}</span>
                  <button type="button" onClick={resetScanner} className="ei-btn-ghost" style={{ height: '30px', fontSize: '0.76rem' }}>
                    Retry
                  </button>
                </div>
              )}
            </SectionCard>
          )}

          {/* Live Pipeline Guide when idle */}
          {!result && !uploading && (
            <SectionCard
              title="4-Stage Document AI Execution Pipeline"
              subtitle="What happens behind the scenes when you scan any student credential"
              icon={Sparkles}
            >
              <PipelineStepper steps={pipelineSteps} />
            </SectionCard>
          )}

          {/* Extracted Result Showcase */}
          {result && (() => {
            const docType = (result.document_type || '').toLowerCase();
            const ext = result.extraction_data || {};
            const f = ext.fields || ext.structured_fields || {};
            const isId = ['aadhaar', 'pan', 'voter_id', 'voter', 'driving_licence', 'vehicle_rc', 'passbook', 'patta', 'student_id', 'college_id'].includes(docType);
            const isMarksheet = docType === 'marksheet';
            const isResume = docType === 'resume';

            return (
              <SectionCard
                title={result.category || 'Document Intelligence Extracted'}
                subtitle={result.status === 'review_required' ? 'Manual Review Suggested' : 'Extraction Verified & Saved to Portfolio'}
                icon={ShieldCheck}
                variant="highlight"
                actions={(
                  <div style={{ display: 'flex', alignItems: 'center', gap: '10px', flexWrap: 'wrap' }}>
                    <CategoryBadge category={result.category} documentType={result.document_type} />
                    {result.ai_confidence != null && (
                      <div style={{ width: '96px' }}>
                        <ConfidenceMeter confidence={result.ai_confidence} />
                      </div>
                    )}
                  </div>
                )}
              >
                <div style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}>
                  {/* Showcase Card for ID / Marksheet / Resume */}
                  {isId && (
                    <div
                      style={{
                        borderRadius: '14px',
                        border: '1px solid color-mix(in srgb, var(--primary) 40%, transparent)',
                        background: 'linear-gradient(135deg, color-mix(in srgb, var(--primary) 16%, var(--surface-2)), var(--surface-1))',
                        padding: '16px',
                        display: 'grid',
                        gridTemplateColumns: 'auto 1fr',
                        gap: '14px',
                        alignItems: 'center',
                      }}
                    >
                      <div style={{ width: '54px', height: '62px', borderRadius: '10px', border: '1px solid var(--border-strong)', background: 'var(--surface-2)', display: 'flex', alignItems: 'center', justifyContent: 'center', color: 'var(--primary-hi)' }}>
                        <User size={24} />
                      </div>
                      <div style={{ minWidth: 0 }}>
                        <div style={{ fontSize: '0.7rem', textTransform: 'uppercase', letterSpacing: '0.07em', color: 'var(--primary-hi)', fontWeight: 700, display: 'flex', alignItems: 'center', gap: '6px' }}>
                          <Shield size={13} />
                          <span>{f.issuing_authority || result.organization || 'Official Identity Record'}</span>
                        </div>
                        <div style={{ fontFamily: "'Sora', sans-serif", fontSize: '1.15rem', fontWeight: 700, color: 'var(--text-1)', marginTop: '2px' }}>
                          <DecryptedText text={result.recipient_name || f.recipient_name || f.voter_name || 'Verified Holder'} />
                        </div>
                        <div style={{ marginTop: '6px', display: 'inline-flex', alignItems: 'center', gap: '8px', padding: '3px 10px', borderRadius: '8px', background: 'var(--surface-1)', border: '1px solid var(--border)', fontFamily: 'var(--font-code)', fontSize: '0.92rem', color: 'var(--primary-hi)', fontWeight: 700 }}>
                          <DecryptedText text={f.aadhaar_number || f.epic_number || f.pan_number || f.student_id || 'MASKED'} />
                        </div>
                      </div>
                    </div>
                  )}

                  {isMarksheet && (
                    <div
                      style={{
                        borderRadius: '14px',
                        border: '1px solid color-mix(in srgb, var(--info) 38%, transparent)',
                        background: 'linear-gradient(135deg, color-mix(in srgb, var(--info) 14%, var(--surface-2)), var(--surface-1))',
                        padding: '16px',
                        display: 'grid',
                        gridTemplateColumns: 'auto 1fr auto',
                        gap: '14px',
                        alignItems: 'center',
                      }}
                    >
                      <div style={{ width: '52px', height: '52px', borderRadius: '12px', border: '1px solid var(--border-strong)', background: 'var(--surface-2)', display: 'flex', alignItems: 'center', justifyContent: 'center', color: 'var(--info)' }}>
                        <BookOpen size={24} />
                      </div>
                      <div style={{ minWidth: 0 }}>
                        <div style={{ fontSize: '0.7rem', textTransform: 'uppercase', letterSpacing: '0.06em', color: 'var(--info)', fontWeight: 700 }}>
                          {f.institution || result.organization || 'Verified Academic Institution'}
                        </div>
                        <div style={{ fontFamily: "'Sora', sans-serif", fontSize: '1.12rem', fontWeight: 700, color: 'var(--text-1)' }}>
                          {result.recipient_name || f.student_name || 'Candidate Student'}
                        </div>
                        <div style={{ fontSize: '0.8rem', color: 'var(--text-2)', marginTop: '2px' }}>
                          {f.degree_course || result.event || 'Academic Programme'}
                        </div>
                      </div>
                      {(f.sgpa_cgpa || result.achievement_level) && (
                        <div style={{ padding: '8px 14px', borderRadius: '10px', border: '1px solid var(--border-strong)', background: 'var(--surface-1)', textAlign: 'center' }}>
                          <div style={{ fontSize: '0.65rem', color: 'var(--text-3)', textTransform: 'uppercase' }}>Result</div>
                          <div style={{ fontFamily: 'var(--font-code)', fontSize: '1.05rem', fontWeight: 800, color: 'var(--primary-hi)' }}>
                            {f.sgpa_cgpa || result.achievement_level}
                          </div>
                        </div>
                      )}
                    </div>
                  )}

                  {isResume && (
                    <div
                      style={{
                        borderRadius: '14px',
                        border: '1px solid color-mix(in srgb, var(--primary) 35%, transparent)',
                        background: 'var(--surface-2)',
                        padding: '16px',
                        display: 'flex',
                        justifyContent: 'space-between',
                        alignItems: 'center',
                        gap: '14px',
                        flexWrap: 'wrap',
                      }}
                    >
                      <div>
                        <div style={{ fontFamily: "'Sora', sans-serif", fontSize: '1.12rem', fontWeight: 700, color: 'var(--text-1)' }}>
                          {result.recipient_name || f.candidate_name || 'Candidate'}
                        </div>
                        <div style={{ fontSize: '0.8rem', color: 'var(--primary-hi)', marginTop: '2px' }}>
                          {Array.isArray(f.education_degrees) && f.education_degrees.length > 0 ? f.education_degrees.join(', ') : (result.event || 'Technical Profile')}
                        </div>
                        <div style={{ display: 'flex', gap: '12px', flexWrap: 'wrap', marginTop: '6px', fontSize: '0.76rem', color: 'var(--text-2)' }}>
                          {f.email && <span><Mail size={12} style={{ display: 'inline', verticalAlign: '-2px', marginRight: '4px' }} />{f.email}</span>}
                          {f.phone && <span><Phone size={12} style={{ display: 'inline', verticalAlign: '-2px', marginRight: '4px' }} />{f.phone}</span>}
                        </div>
                      </div>
                      {(f.cgpa || result.achievement_level) && (
                        <div style={{ padding: '8px 14px', borderRadius: '10px', border: '1px solid var(--border-strong)', background: 'var(--surface-1)', textAlign: 'center' }}>
                          <div style={{ fontSize: '0.65rem', color: 'var(--text-3)', textTransform: 'uppercase' }}>CGPA</div>
                          <div style={{ fontFamily: 'var(--font-code)', fontSize: '1.05rem', fontWeight: 800, color: 'var(--primary-hi)' }}>
                            {f.cgpa || result.achievement_level}
                          </div>
                        </div>
                      )}
                    </div>
                  )}

                  {/* Extracted Fields Grid */}
                  <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(210px, 1fr))', gap: '8px' }}>
                    {docType === 'aadhaar' ? (
                      <>
                        <FieldBox label="Masked Aadhaar Number" value={f.aadhaar_number || 'Not detected'} mono accent decode />
                        <FieldBox label="Cardholder Legal Name" value={result.recipient_name || f.recipient_name || 'Not detected'} />
                        <FieldBox label="Father / Guardian" value={f.guardian_name || 'Not detected'} />
                        <FieldBox label="Date of Birth" value={f.dob || result.issue_date || 'Not detected'} />
                        <FieldBox label="Gender" value={f.gender || 'Not detected'} />
                        <FieldBox label="Registered Mobile" value={f.mobile || 'Not detected'} mono />
                        <FieldBox label="Residential Address" value={f.address || 'Not detected'} span2 />
                      </>
                    ) : (docType === 'voter_id' || docType === 'voter') ? (
                      <>
                        <FieldBox label="EPIC Number" value={f.epic_number || 'Not detected'} mono accent decode />
                        <FieldBox label="Voter Name" value={result.recipient_name || f.voter_name || 'Not detected'} />
                        <FieldBox label="Guardian Name" value={f.guardian_name || 'Not detected'} />
                        <FieldBox label="Date of Birth" value={f.dob || result.issue_date || 'Not detected'} />
                        <FieldBox label="Region" value={`${f.district ? `${f.district}, ` : ''}${f.state || 'Not detected'}`} span2 />
                      </>
                    ) : docType === 'pan' ? (
                      <>
                        <FieldBox label="PAN Number" value={f.pan_number || 'Not detected'} mono accent decode />
                        <FieldBox label="Cardholder Name" value={result.recipient_name || f.recipient_name || 'Not detected'} />
                        <FieldBox label="Father's Name" value={f.guardian_name || 'Not detected'} />
                        <FieldBox label="Date of Birth" value={f.dob || result.issue_date || 'Not detected'} />
                      </>
                    ) : isMarksheet ? (
                      <>
                        <FieldBox label="Student Candidate" value={result.recipient_name || f.student_name || 'Not detected'} />
                        <FieldBox label="Roll / Reg Number" value={f.roll_number || f.register_number || result.certificate_id_extracted || 'Not detected'} mono accent decode />
                        <FieldBox label="Programme" value={f.degree_course || result.event || 'Academic Programme'} />
                        <FieldBox label="Session" value={f.semester || result.duration || 'Standard Session'} />
                        <FieldBox label="Institution" value={f.institution || result.organization || 'Recognized Institution'} span2 />
                      </>
                    ) : (
                      <>
                        <FieldBox label="Document Title" value={result.title || f.event_name || f.course_name || result.original_filename || 'Untitled'} />
                        <FieldBox label="Recipient" value={result.recipient_name || f.holder_name || f.recipient_name || 'Not detected'} />
                        <FieldBox label="Issuing Authority" value={result.organization || f.issuing_organization || f.company || f.institution || 'Not detected'} />
                        <FieldBox label="Issue Date" value={result.issue_date || f.issue_date || 'Not detected'} />
                      </>
                    )}
                  </div>

                  {/* Subject Table for Marksheets */}
                  {isMarksheet && Array.isArray(f.subjects) && f.subjects.length > 0 && (
                    <div style={{ padding: '12px 14px', borderRadius: '12px', border: '1px solid var(--border)', background: 'var(--surface-2)' }}>
                      <div style={{ fontSize: '0.74rem', fontWeight: 700, textTransform: 'uppercase', color: 'var(--text-3)', marginBottom: '8px' }}>
                        Curricular Subjects & Grades ({f.subjects.length})
                      </div>
                      <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
                        {f.subjects.map((sub, idx) => {
                          const sname = typeof sub === 'string' ? sub : sub.name;
                          const sgrade = typeof sub === 'object' ? sub.grade : null;
                          const sres = typeof sub === 'object' ? sub.result : null;
                          return (
                            <div
                              key={idx}
                              style={{
                                display: 'flex',
                                justifyContent: 'space-between',
                                alignItems: 'center',
                                padding: '6px 10px',
                                borderRadius: '8px',
                                background: 'var(--surface-1)',
                                border: '1px solid var(--border)',
                                fontSize: '0.8rem',
                              }}
                            >
                              <span style={{ color: 'var(--text-1)', fontWeight: 500 }}>{sname}</span>
                              <span style={{ display: 'inline-flex', alignItems: 'center', gap: '8px' }}>
                                {sgrade && <span style={{ fontFamily: 'var(--font-code)', fontWeight: 700, color: 'var(--primary-hi)' }}>{sgrade}</span>}
                                {sres && <span style={{ fontSize: '0.72rem', color: 'var(--text-2)' }}>{sres}</span>}
                              </span>
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  )}

                  {/* Resume Links */}
                  {isResume && (f.github_url || f.linkedin_url) && (
                    <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
                      {f.github_url && (
                        <a href={`https://${f.github_url.replace(/^https?:\/\//, '')}`} target="_blank" rel="noreferrer" className="ei-btn-ghost" style={{ height: '32px', fontSize: '0.76rem' }}>
                          <ExternalLink size={12} /> GitHub Profile
                        </a>
                      )}
                      {f.linkedin_url && (
                        <a href={`https://${f.linkedin_url.replace(/^https?:\/\//, '')}`} target="_blank" rel="noreferrer" className="ei-btn-ghost" style={{ height: '32px', fontSize: '0.76rem' }}>
                          <ExternalLink size={12} /> LinkedIn Profile
                        </a>
                      )}
                    </div>
                  )}

                  {/* Extracted Skills */}
                  {!isId && Array.isArray(result.extracted_skills) && result.extracted_skills.length > 0 && (
                    <div>
                      <div style={{ fontSize: '0.74rem', fontWeight: 700, textTransform: 'uppercase', color: 'var(--text-3)', marginBottom: '7px' }}>
                        Extracted Skills ({result.extracted_skills.length})
                      </div>
                      <div style={{ display: 'flex', flexWrap: 'wrap', gap: '6px' }}>
                        {result.extracted_skills.map((skill, idx) => (
                          <SkillChip
                            key={`${typeof skill === 'string' ? skill : skill.name}-${idx}`}
                            name={typeof skill === 'string' ? skill : skill.name}
                            verified={!isResume}
                            compact
                          />
                        ))}
                      </div>
                    </div>
                  )}

                  {/* Quality Score & Original vs Corrected Preview */}
                  {result.quality_score?.assessed && (
                    <div style={{ padding: '12px 14px', borderRadius: '12px', border: '1px solid var(--border)', background: 'var(--surface-2)', display: 'flex', flexDirection: 'column', gap: '10px' }}>
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '8px' }}>
                        <div style={{ display: 'inline-flex', alignItems: 'center', gap: '8px', fontSize: '0.78rem', fontWeight: 700, color: 'var(--text-1)' }}>
                          <Eye size={14} style={{ color: 'var(--primary-hi)' }} />
                          <span>Capture Quality Diagnostics · {result.quality_score.overall_quality}/100</span>
                          {result.quality_score.needs_retake && (
                            <span style={{ fontSize: '0.7rem', padding: '2px 7px', borderRadius: '999px', background: 'rgba(217, 119, 6, 0.16)', color: '#d97706' }}>
                              Retake Suggested
                            </span>
                          )}
                        </div>
                        <div style={{ display: 'inline-flex', gap: '4px', padding: '2px', borderRadius: '8px', border: '1px solid var(--border)', background: 'var(--surface-1)' }}>
                          {['original', 'corrected'].map((m) => (
                            <button
                              key={m}
                              type="button"
                              onClick={() => setPreviewMode(m)}
                              style={{
                                padding: '3px 9px',
                                borderRadius: '6px',
                                border: 0,
                                fontSize: '0.71rem',
                                fontWeight: 600,
                                cursor: 'pointer',
                                background: previewMode === m ? 'var(--primary)' : 'transparent',
                                color: previewMode === m ? '#fff' : 'var(--text-2)',
                              }}
                            >
                              {m === 'original' ? 'Original' : 'Preprocessed'}
                            </button>
                          ))}
                        </div>
                      </div>
                      <img
                        src={api.getCertificateQualityPreviewUrl(result.id, previewMode)}
                        alt={`${previewMode} preview`}
                        style={{ width: '100%', maxHeight: '200px', objectFit: 'contain', borderRadius: '8px', background: 'rgba(0,0,0,0.06)' }}
                      />
                      {Array.isArray(result.quality_score.recommendations) && result.quality_score.recommendations.length > 0 && (
                        <div style={{ fontSize: '0.74rem', color: 'var(--text-2)' }}>
                          {result.quality_score.recommendations.join(' · ')}
                        </div>
                      )}
                    </div>
                  )}

                  {/* Deterministic Field Validation Report */}
                  {result.extraction_data?.validation?.checks?.length > 0 && (
                    <div style={{ padding: '12px 14px', borderRadius: '12px', border: '1px solid var(--border)', background: 'var(--surface-2)', display: 'flex', flexDirection: 'column', gap: '8px' }}>
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                        <span style={{ fontSize: '0.74rem', fontWeight: 700, textTransform: 'uppercase', color: 'var(--text-3)' }}>
                          Deterministic Format &amp; Rule Validation
                        </span>
                        <span style={{ fontSize: '0.72rem', fontWeight: 700, color: result.extraction_data.validation.overall_status === 'passed' ? '#10b981' : '#d97706' }}>
                          {result.extraction_data.validation.overall_status}
                        </span>
                      </div>
                      {result.extraction_data.validation.checks.map((chk, idx) => (
                        <div key={idx} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontSize: '0.78rem', padding: '5px 8px', borderRadius: '8px', background: 'var(--surface-1)', border: '1px solid var(--border)' }}>
                          <span style={{ fontWeight: 600, color: 'var(--text-1)', textTransform: 'capitalize' }}>{chk.field.replace(/_/g, ' ')}</span>
                          <span style={{ display: 'inline-flex', alignItems: 'center', gap: '6px', color: chk.status === 'valid' ? '#10b981' : (chk.status === 'invalid' ? '#ef4444' : '#d97706') }}>
                            {chk.status === 'valid' ? <CheckCircle2 size={13} /> : <AlertTriangle size={13} />}
                            <span>{chk.detail}</span>
                          </span>
                        </div>
                      ))}
                      <div style={{ fontSize: '0.7rem', color: 'var(--text-3)' }}>
                        {result.extraction_data.validation.authenticity_disclaimer}
                      </div>
                    </div>
                  )}

                  {/* Extracted Raw / Clean OCR Text Preview */}
                  {(result.clean_text || result.raw_ocr_text) && (
                    <div style={{ borderRadius: '12px', border: '1px solid var(--border)', background: 'var(--surface-2)', overflow: 'hidden' }}>
                      <button
                        type="button"
                        onClick={() => setShowResultOcr((prev) => !prev)}
                        style={{
                          width: '100%',
                          padding: '10px 14px',
                          background: 'transparent',
                          border: 0,
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'space-between',
                          cursor: 'pointer',
                          color: 'var(--text-1)',
                          fontSize: '0.78rem',
                          fontWeight: 600,
                        }}
                      >
                        <span>
                          Extracted Document Text ({result.ocr_engine || 'Deep OCR'} · {(result.clean_text || result.raw_ocr_text).length} chars)
                        </span>
                        <span style={{ color: 'var(--primary-hi)' }}>{showResultOcr ? 'Hide' : 'View Text'}</span>
                      </button>
                      {showResultOcr && (
                        <pre
                          style={{
                            margin: 0,
                            padding: '0 14px 14px',
                            maxHeight: '220px',
                            overflowY: 'auto',
                            whiteSpace: 'pre-wrap',
                            wordBreak: 'break-word',
                            fontFamily: 'var(--font-code)',
                            fontSize: '0.74rem',
                            lineHeight: 1.5,
                            color: 'var(--text-2)',
                          }}
                        >
                          {result.clean_text || result.raw_ocr_text}
                        </pre>
                      )}
                    </div>
                  )}

                  {/* Actions */}
                  <div style={{ display: 'flex', gap: '10px', flexWrap: 'wrap', paddingTop: '10px', borderTop: '1px solid var(--border)' }}>
                    <SpecularButton variant="primary" size="sm" radius={11} autoAnimate onClick={() => navigate(`/certificates/${result.id}`)}>
                      <FileText size={15} />
                      <span>Open Detailed Inspector</span>
                    </SpecularButton>
                    <SpecularButton variant="ghost" size="sm" radius={11} onClick={() => navigate(`/portfolio?certId=${result.id}`)}>
                      <span>View in Portfolio</span>
                      <ArrowRight size={14} />
                    </SpecularButton>
                    <SpecularButton variant="cyan" size="sm" radius={11} onClick={resetScanner}>
                      <RefreshCw size={14} />
                      <span>Scan Another Document</span>
                    </SpecularButton>
                  </div>
                </div>
              </SectionCard>
            );
          })()}
        </div>

        {/* Right Column: Supported Schemas Tabs + Recent Scans */}
        <div className="ei-col-5" style={{ display: 'flex', flexDirection: 'column', gap: '20px' }}>
          <SectionCard
            title="Supported Schema Classifiers"
            subtitle="Compact overview of auto-detected document schemas"
            icon={ShieldCheck}
          >
            <SegmentedTabs
              layoutId="uploadCategoryTabs"
              value={categoryGroup}
              onChange={setCategoryGroup}
              stretch
              tabs={[
                { id: 'all', label: 'All', count: SUPPORTED_DOCS.length },
                { id: 'gov', label: 'ID Cards', count: SUPPORTED_DOCS.filter((d) => d.group === 'gov').length },
                { id: 'academic', label: 'Academic', count: SUPPORTED_DOCS.filter((d) => d.group === 'academic').length },
              ]}
            />

            <div
              style={{
                display: 'grid',
                gridTemplateColumns: 'repeat(auto-fit, minmax(175px, 1fr))',
                gap: '7px',
                marginTop: '10px',
              }}
            >
              {filteredSupported.map((item) => {
                const Icon = item.icon;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={openFilePicker}
                    className="ei-card-interactive"
                    title={item.sub}
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      gap: '9px',
                      padding: '8px 10px',
                      borderRadius: '10px',
                      border: '1px solid var(--border)',
                      background: 'var(--surface-2)',
                      cursor: 'pointer',
                      textAlign: 'left',
                      minWidth: 0,
                    }}
                  >
                    <span
                      style={{
                        width: '26px',
                        height: '26px',
                        borderRadius: '7px',
                        background: `color-mix(in srgb, ${item.color} 15%, transparent)`,
                        color: item.color,
                        display: 'inline-flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        flexShrink: 0,
                      }}
                    >
                      <Icon size={13} />
                    </span>
                    <span
                      style={{
                        fontSize: '0.77rem',
                        fontWeight: 600,
                        color: 'var(--text-1)',
                        overflow: 'hidden',
                        textOverflow: 'ellipsis',
                        whiteSpace: 'nowrap',
                      }}
                    >
                      {item.label}
                    </span>
                  </button>
                );
              })}
            </div>
          </SectionCard>

          {jobs.length > 0 && (
            <SectionCard
              title="Bulk & Async Job Queue"
              subtitle="Per-document processing jobs with retry & cancel control"
              icon={Layers}
              actions={(
                <button
                  type="button"
                  onClick={fetchJobs}
                  disabled={loadingJobs}
                  className="ei-btn-ghost"
                  style={{ height: '28px', padding: '0 9px', fontSize: '0.72rem' }}
                >
                  <RefreshCw size={12} />
                  <span>{loadingJobs ? 'Refreshing...' : 'Refresh'}</span>
                </button>
              )}
            >
              <div style={{ display: 'flex', flexDirection: 'column', gap: '7px', maxHeight: '260px', overflowY: 'auto' }}>
                {jobs.slice(0, 8).map((job) => (
                  <div
                    key={job.id}
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      gap: '10px',
                      padding: '8px 10px',
                      borderRadius: '10px',
                      border: '1px solid var(--border)',
                      background: 'var(--surface-2)',
                    }}
                  >
                    <div style={{ minWidth: 0, flex: 1 }}>
                      <div style={{ fontSize: '0.78rem', fontWeight: 600, color: 'var(--text-1)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                        {job.metadata?.filename || job.certificate_id}
                      </div>
                      <div style={{ fontSize: '0.7rem', color: 'var(--text-2)' }}>
                        {job.status} · {job.stage} ({job.progress}%) · attempts {job.attempts}/{job.max_attempts}
                      </div>
                    </div>
                    <div style={{ display: 'flex', gap: '5px', flexShrink: 0 }}>
                      {(job.status === 'queued' || job.status === 'running') && (
                        <button
                          type="button"
                          onClick={async () => {
                            await api.cancelProcessingJob(job.id);
                            fetchJobs();
                          }}
                          className="ei-btn-ghost"
                          style={{ height: '26px', padding: '0 7px', fontSize: '0.7rem', color: '#ef4444' }}
                        >
                          <XCircle size={12} /> Cancel
                        </button>
                      )}
                      {(job.status === 'failed' || job.status === 'cancelled') && (
                        <button
                          type="button"
                          onClick={async () => {
                            await api.retryProcessingJob(job.id, true);
                            fetchJobs();
                          }}
                          className="ei-btn-ghost"
                          style={{ height: '26px', padding: '0 7px', fontSize: '0.7rem', color: 'var(--primary-hi)' }}
                        >
                          <RefreshCw size={12} /> Retry
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => navigate(`/certificates/${job.certificate_id}`)}
                        className="ei-btn-ghost"
                        style={{ height: '26px', padding: '0 7px', fontSize: '0.7rem' }}
                      >
                        Inspect
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </SectionCard>
          )}

          {recentScans.length > 0 && (
            <SectionCard
              title="Recent Scans"
              subtitle="Click to preview or delete scanned documents"
              icon={Award}
              actions={(
                <button
                  type="button"
                  onClick={() => setCleanupOpen(true)}
                  className="ei-btn-ghost"
                  style={{ height: '30px', padding: '0 9px', fontSize: '0.72rem', color: 'var(--danger)' }}
                >
                  <Trash2 size={12} />
                  <span>Clear Empty</span>
                </button>
              )}
            >
              <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
                {recentScans.map((cert) => (
                  <div
                    key={cert.id}
                    onClick={() => setRecentViewerCert(cert)}
                    role="button"
                    tabIndex={0}
                    onKeyDown={(e) => e.key === 'Enter' && setRecentViewerCert(cert)}
                    className="ei-card-interactive"
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      gap: '10px',
                      padding: '10px 12px',
                      borderRadius: '10px',
                      border: '1px solid var(--border)',
                      background: 'var(--surface-2)',
                      cursor: 'pointer',
                      textAlign: 'left',
                    }}
                  >
                    <div style={{ minWidth: 0, flex: 1 }}>
                      <div style={{ fontSize: '0.82rem', fontWeight: 600, color: 'var(--text-1)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                        {cleanDocumentTitle(cert)}
                      </div>
                      <div style={{ marginTop: '4px' }}>
                        <CategoryBadge category={cert.category} documentType={cert.document_type} />
                      </div>
                    </div>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexShrink: 0 }}>
                      {cert.ai_confidence != null && (
                        <div style={{ width: '74px' }}>
                          <ConfidenceMeter confidence={cert.ai_confidence} />
                        </div>
                      )}
                      <button
                        type="button"
                        aria-label="Delete scanned document"
                        title="Delete scanned document"
                        onClick={(e) => {
                          e.stopPropagation();
                          setDeleteTarget(cert);
                        }}
                        style={{
                          width: '28px',
                          height: '28px',
                          borderRadius: '8px',
                          border: '1px solid var(--border)',
                          background: 'var(--surface-1)',
                          color: 'var(--danger)',
                          display: 'inline-flex',
                          alignItems: 'center',
                          justifyContent: 'center',
                          cursor: 'pointer',
                        }}
                      >
                        <Trash2 size={13} />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </SectionCard>
          )}
        </div>
      </section>

      <DocumentViewerSheet
        cert={recentViewerCert}
        open={Boolean(recentViewerCert)}
        onOpenChange={(open) => !open && setRecentViewerCert(null)}
        user={user}
        onDelete={(c) => setDeleteTarget(c)}
        onNavigateInspector={(id) => navigate(`/certificates/${id}`)}
      />

      <DeleteDocumentModal
        open={Boolean(deleteTarget)}
        title={deleteTarget ? cleanDocumentTitle(deleteTarget) : ''}
        loading={deletingDoc}
        onClose={() => !deletingDoc && setDeleteTarget(null)}
        onConfirm={async (cascadeData) => {
          if (!deleteTarget) return;
          setDeletingDoc(true);
          try {
            const res = await api.deleteCertificate(deleteTarget.id, cascadeData);
            toast.success(
              cascadeData
                ? `Removed file & cleaned ${res?.removed_skills || 0} linked skill(s)`
                : 'File removed (extracted skills kept)',
            );
            if (recentViewerCert?.id === deleteTarget.id) setRecentViewerCert(null);
            if (result?.id === deleteTarget.id) resetScanner();
            setDeleteTarget(null);
            refetchAll();
          } catch {
            toast.error('Failed to remove scanned file');
          } finally {
            setDeletingDoc(false);
          }
        }}
      />

      <ConfirmPopupModal
        open={cleanupOpen}
        title="Clear Empty & Failed Scans?"
        description="Remove failed/empty scan records, orphaned skills, and orphaned document chunks."
        confirmLabel="Clear Empty Data"
        tone="warn"
        loading={cleaningEmpty}
        onClose={() => !cleaningEmpty && setCleanupOpen(false)}
        onConfirm={async () => {
          setCleaningEmpty(true);
          try {
            const res = await api.cleanupEmptyData({
              prune_orphaned_skills: true,
              prune_empty_certificates: true,
              prune_empty_chats: false,
            });
            toast.success(
              res?.total_removed > 0
                ? `Cleaned ${res.deleted_certificates} empty scan(s) & ${res.deleted_skills} orphaned skill(s)`
                : 'No empty scan data found',
            );
            setCleanupOpen(false);
            refetchAll();
          } catch {
            toast.error('Cleanup failed');
          } finally {
            setCleaningEmpty(false);
          }
        }}
      />
    </PageContainer>
  );
}
