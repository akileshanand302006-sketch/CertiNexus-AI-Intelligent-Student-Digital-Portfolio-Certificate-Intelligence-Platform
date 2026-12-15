import React, { useState } from 'react';
import * as Dialog from '@radix-ui/react-dialog';
import {
  Award,
  Brain,
  ChevronDown,
  Copy,
  Download,
  ExternalLink,
  FileText,
  GraduationCap,
  ShieldCheck,
  Trash2,
  X,
} from 'lucide-react';
import toast from 'react-hot-toast';
import GlassSurface from '../common/GlassSurface.jsx';
import { api } from '../../lib/api.js';
import { cleanDocumentTitle } from '../../hooks/useSkillStats.js';
import { CategoryBadge } from './CategoryBadge.jsx';
import { ConfidenceMeter } from './AiIndicators.jsx';
import SegmentedTabs from './SegmentedTabs.jsx';
import { SkillChip } from './SkillEvidence.jsx';
import CredentialHoloCard from '../portfolio/CredentialHoloCard.jsx';
import { StatusBadge } from '../ui/StatusBadges.jsx';

const INVALID_NAMES = new Set([
  'unknown', 'none', 'n/a', 'na', 'null', 'undefined', 'not detected', 'unknown student',
  'student', 'candidate', 'recipient', 'verify', 'verification', 'certificate', 'marksheet',
]);

function cleanDisplayName(primary, secondary) {
  for (const cand of [primary, secondary]) {
    if (!cand || typeof cand !== 'string') continue;
    const trimmed = cand.trim();
    if (trimmed.length >= 2 && !INVALID_NAMES.has(trimmed.toLowerCase())) {
      return trimmed;
    }
  }
  return 'Verified Cardholder';
}

function MetaCell({ label, value, mono = false, accent = false, span2 = false, extra }) {
  return (
    <div
      style={{
        padding: '11px 13px',
        borderRadius: '12px',
        border: '1px solid var(--border)',
        background: 'var(--surface-2)',
        gridColumn: span2 ? 'span 2' : undefined,
        minWidth: 0,
      }}
    >
      <div
        style={{
          fontSize: '0.68rem',
          fontWeight: 600,
          textTransform: 'uppercase',
          letterSpacing: '0.06em',
          color: 'var(--text-3)',
        }}
      >
        {label}
      </div>
      <div
        style={{
          fontSize: mono ? '0.9rem' : '0.92rem',
          fontWeight: 600,
          fontFamily: mono ? 'var(--font-code)' : 'inherit',
          color: accent ? 'var(--primary-hi)' : 'var(--text-1)',
          marginTop: '3px',
          wordBreak: 'break-word',
          lineHeight: 1.4,
        }}
      >
        {value}
        {extra}
      </div>
    </div>
  );
}

export default function DocumentViewerSheet({
  cert,
  open,
  onOpenChange,
  user,
  holoPreset = 'emerald',
  onDelete,
  onNavigateInspector,
}) {
  const [previewMode, setPreviewMode] = useState('document');
  const [showRawOcr, setShowRawOcr] = useState(false);

  if (!cert) return null;

  const docType = (cert.document_type || '').toLowerCase();
  const ext = cert.extraction_data || {};
  const f = ext.fields || ext.structured_fields || {};
  const isMarksheet = docType === 'marksheet'
    || (cert.category || '').toLowerCase().includes('marksheet')
    || (cert.category || '').toLowerCase().includes('transcript');
  const isId = !isMarksheet && ['aadhaar', 'pan', 'voter_id', 'voter', 'driving_licence', 'vehicle_rc', 'passbook', 'patta'].includes(docType);
  const cName = cleanDisplayName(cert.recipient_name, f.recipient_name || f.student_name || f.voter_name);
  const displayTitle = cleanDocumentTitle(cert);
  const isFlowResume = cert.organization === 'CertiNexus FlowCV Resume Studio' || (cert.document_type === 'resume' && ext.template);
  const isImage = cert.file_type?.startsWith('image/') || /\.(png|jpe?g|webp|gif|bmp)$/i.test(cert.original_filename || '');
  const skills = cert.extracted_skills || cert.skills || [];

  const copyText = (value, msg) => {
    navigator.clipboard.writeText(value);
    toast.success(msg);
  };

  return (
    <Dialog.Root open={open} onOpenChange={onOpenChange}>
      <Dialog.Portal>
        <Dialog.Overlay className="uk-sheet-overlay" />
        <Dialog.Content className="uk-sheet-content">
          {/* Header */}
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: '12px',
              padding: '16px 22px',
              borderBottom: '1px solid var(--border)',
              flexWrap: 'wrap',
            }}
          >
            <div style={{ minWidth: 0, flex: '1 1 280px' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap', marginBottom: '4px' }}>
                <CategoryBadge category={cert.category} documentType={cert.document_type} />
                <StatusBadge status={cert.verification_status || cert.status} />
              </div>
              <Dialog.Title
                style={{
                  fontFamily: "'Sora', sans-serif",
                  fontSize: '1.1rem',
                  fontWeight: 700,
                  color: 'var(--text-1)',
                  margin: 0,
                  overflow: 'hidden',
                  textOverflow: 'ellipsis',
                  whiteSpace: 'nowrap',
                }}
              >
                {displayTitle}
              </Dialog.Title>
              <Dialog.Description style={{ fontSize: '0.78rem', color: 'var(--text-2)', margin: '2px 0 0' }}>
                {cert.organization || f.issuing_organization || cert.original_filename || 'Verified Credential'}
              </Dialog.Description>
            </div>

            <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexShrink: 0 }}>
              <a
                href={api.getCertificateFileUrl(cert.id)}
                download
                title="Download original document"
                aria-label="Download original document"
                className="ei-btn-ghost"
                style={{ width: '36px', height: '36px', padding: 0, justifyContent: 'center' }}
              >
                <Download size={15} />
              </a>
              {onDelete && (
                <button
                  type="button"
                  title="Delete document"
                  aria-label="Delete document"
                  onClick={() => onDelete(cert)}
                  className="ei-btn-ghost"
                  style={{ width: '36px', height: '36px', padding: 0, justifyContent: 'center', color: 'var(--danger)' }}
                >
                  <Trash2 size={15} />
                </button>
              )}
              <Dialog.Close asChild>
                <button
                  type="button"
                  title="Close drawer"
                  aria-label="Close document preview"
                  className="ei-btn-ghost"
                  style={{ width: '36px', height: '36px', padding: 0, justifyContent: 'center' }}
                >
                  <X size={16} />
                </button>
              </Dialog.Close>
            </div>
          </div>

          {/* Body Split View */}
          <div
            style={{
              display: 'grid',
              gridTemplateColumns: 'repeat(auto-fit, minmax(320px, 1fr))',
              gap: '18px',
              padding: '20px 22px',
              overflowY: 'auto',
              flex: 1,
            }}
          >
            {/* Preview Column wrapped in GlassSurface */}
            <GlassSurface
              width="100%"
              height="auto"
              borderRadius={16}
              blur={10}
              opacity={0.93}
              displace={0.35}
              backgroundOpacity={0.12}
              saturation={1.15}
              refraction={false}
              className="glass-surface--panel"
              style={{ border: '1px solid var(--border)', background: 'var(--surface-2)' }}
            >
            <div
              style={{
                padding: '14px',
                display: 'flex',
                flexDirection: 'column',
                minHeight: '400px',
                gap: '12px',
                width: '100%',
              }}
            >
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
                <SegmentedTabs
                  layoutId="sheetPreviewTab"
                  value={previewMode}
                  onChange={setPreviewMode}
                  tabs={[
                    { id: 'document', label: 'Document', icon: FileText },
                    { id: 'holo', label: 'Holo Seal', icon: Award },
                  ]}
                />
                <a
                  href={api.getCertificateFileUrl(cert.id)}
                  target="_blank"
                  rel="noreferrer"
                  className="ei-btn-ghost"
                  style={{ padding: '6px 10px', fontSize: '0.74rem' }}
                >
                  <ExternalLink size={12} /> Open Raw
                </a>
              </div>

              <div style={{ flex: 1, display: 'flex', alignItems: 'center', justifyContent: 'center', overflow: 'hidden' }}>
                {previewMode === 'holo' ? (
                  <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '10px' }}>
                    <CredentialHoloCard
                      cert={cert}
                      fallbackRecipient={user?.full_name || user?.username}
                      fallbackOrg={user?.institution || 'CertiNexus Accreditation'}
                      preset={holoPreset}
                      width={260}
                      radius={18}
                    />
                    <span className="ei-eyebrow" style={{ fontSize: '0.68rem' }}>
                      Interactive WebGL2 Seal · Click Card to Flip
                    </span>
                  </div>
                ) : isFlowResume ? (
                  <div
                    style={{
                      width: '100%',
                      maxHeight: '420px',
                      overflowY: 'auto',
                      padding: '18px',
                      background: '#ffffff',
                      color: '#263A30',
                      borderRadius: '10px',
                      display: 'flex',
                      flexDirection: 'column',
                      gap: '10px',
                    }}
                  >
                    <div style={{ borderBottom: '2px solid #2E7D5B', paddingBottom: '8px' }}>
                      <div style={{ fontSize: '1.15rem', fontWeight: 800, color: '#263A30' }}>
                        {user?.full_name || user?.username || 'Candidate'}
                      </div>
                      <div style={{ fontSize: '0.8rem', fontWeight: 600, color: '#2E7D5B' }}>
                        {ext.headline || cert.title}
                      </div>
                    </div>
                    <div style={{ fontSize: '0.76rem', color: '#526258', lineHeight: 1.5 }}>
                      {ext.summary || cert.ai_summary}
                    </div>
                    {skills.length > 0 && (
                      <div style={{ display: 'flex', flexWrap: 'wrap', gap: '4px', paddingTop: '6px', borderTop: '1px solid #EEF3EC' }}>
                        {skills.map((sk) => {
                          const sName = typeof sk === 'string' ? sk : sk.name;
                          return (
                            <span key={sName} style={{ fontSize: '0.68rem', fontWeight: 600, padding: '2px 6px', background: '#D6F7E8', color: '#174D38', borderRadius: '4px' }}>
                              {sName}
                            </span>
                          );
                        })}
                      </div>
                    )}
                  </div>
                ) : isImage ? (
                  <img
                    src={api.getCertificateFileUrl(cert.id)}
                    alt={displayTitle}
                    style={{
                      maxWidth: '100%',
                      maxHeight: '440px',
                      objectFit: 'contain',
                      borderRadius: '10px',
                    }}
                  />
                ) : (
                  <iframe
                    src={api.getCertificateFileUrl(cert.id)}
                    title={displayTitle}
                    style={{
                      width: '100%',
                      height: '440px',
                      border: 'none',
                      borderRadius: '10px',
                      background: '#ffffff',
                    }}
                  />
                )}
              </div>
            </div>
            </GlassSurface>

            {/* Structured Extraction Column */}
            <div style={{ display: 'flex', flexDirection: 'column', gap: '12px', minWidth: 0 }}>
              {isId && (
                <div
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: '10px',
                    padding: '10px 13px',
                    borderRadius: '10px',
                    background: 'color-mix(in srgb, var(--primary) 12%, transparent)',
                    border: '1px solid color-mix(in srgb, var(--primary) 28%, transparent)',
                    fontSize: '0.78rem',
                    color: 'var(--primary-hi)',
                  }}
                >
                  <ShieldCheck size={16} style={{ flexShrink: 0 }} />
                  <span>
                    <strong>Strict PII Masking Active:</strong> Sensitive identifiers redacted on ingest.
                  </span>
                </div>
              )}

              {isMarksheet && (
                <div
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: '10px',
                    padding: '10px 13px',
                    borderRadius: '10px',
                    background: 'color-mix(in srgb, var(--info) 12%, transparent)',
                    border: '1px solid color-mix(in srgb, var(--info) 28%, transparent)',
                    fontSize: '0.78rem',
                    color: 'var(--info)',
                  }}
                >
                  <GraduationCap size={16} style={{ flexShrink: 0 }} />
                  <span>
                    <strong>Academic Transcript:</strong> Institutional grade & subject table structured.
                  </span>
                </div>
              )}

              {docType === 'aadhaar' ? (
                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '8px' }}>
                  <MetaCell label="Aadhaar Number (Masked)" value={f.aadhaar_number || 'Not detected'} mono accent />
                  <MetaCell label="Cardholder Legal Name" value={cName} extra={f.regional_name ? ` (${f.regional_name})` : null} />
                  <MetaCell label="Father / Guardian" value={f.guardian_name || 'Not detected'} />
                  <MetaCell label="Date of Birth" value={f.dob || cert.issue_date || 'Not detected'} />
                  <MetaCell label="Gender" value={f.gender || 'Not detected'} />
                  <MetaCell label="Registered Mobile" value={f.mobile || 'Not detected'} mono />
                  {f.vid && <MetaCell label="Virtual ID (VID)" value={f.vid} mono />}
                  {f.enrolment_no && <MetaCell label="Enrolment Number" value={f.enrolment_no} mono />}
                  <MetaCell label="Residential Address" value={f.address || 'Not detected'} span2 />
                  <MetaCell label="Issuing Authority" value={f.issuing_authority || 'Unique Identification Authority of India (UIDAI)'} accent span2 />
                </div>
              ) : (docType === 'voter_id' || docType === 'voter') ? (
                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '8px' }}>
                  <MetaCell label="EPIC Identity Number" value={f.epic_number || 'Not detected'} mono accent />
                  <MetaCell label="Voter Name" value={cName} extra={f.regional_name ? ` (${f.regional_name})` : null} />
                  <MetaCell label="Father / Guardian" value={f.guardian_name || 'Not detected'} />
                  <MetaCell label="Gender" value={f.gender || 'Not detected'} />
                  <MetaCell label="Date of Birth / Age" value={f.dob || cert.issue_date || 'Not detected'} />
                  <MetaCell label="State & Region" value={`${f.district ? `${f.district}, ` : ''}${f.state || 'Not detected'}`} />
                  <MetaCell label="Issuing Authority" value={f.issuing_authority || 'Election Commission of India'} accent span2 />
                </div>
              ) : docType === 'pan' ? (
                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '8px' }}>
                  <MetaCell label="PAN Number" value={f.pan_number || 'Not detected'} mono accent />
                  <MetaCell label="Cardholder Name" value={cName} />
                  <MetaCell label="Father's Name" value={f.guardian_name || 'Not detected'} />
                  <MetaCell label="Date of Birth" value={f.dob || cert.issue_date || 'Not detected'} />
                  <MetaCell label="Issuing Authority" value={f.issuing_authority || 'Income Tax Department, Government of India'} accent span2 />
                </div>
              ) : isMarksheet ? (
                <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
                  <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '8px' }}>
                    <MetaCell label="Student Candidate" value={cName} />
                    <MetaCell label="Roll / Reg Number" value={f.roll_number || f.register_number || cert.certificate_id_extracted || cert.credential_id || 'Not detected'} mono accent />
                    <MetaCell label="Programme & Degree" value={f.degree_course || cert.event || 'Academic Programme'} />
                    <MetaCell label="Outcome" value={f.sgpa_cgpa || f.result_status || cert.achievement_level || 'PASS'} accent />
                    <MetaCell label="Institution / Board" value={f.institution || cert.organization || cert.institution || 'Recognized Institution'} span2={!f.school_name} />
                    {f.school_name && <MetaCell label="School Name" value={f.school_name} />}
                    <MetaCell label="Examination Session" value={f.semester || cert.duration || 'Standard Session'} />
                    <MetaCell label="Issue Date" value={f.issue_date || cert.issue_date || 'Verified'} />
                  </div>
                  {Array.isArray(f.subjects) && f.subjects.length > 0 && (
                    <div style={{ padding: '12px', borderRadius: '12px', border: '1px solid var(--border)', background: 'var(--surface-2)' }}>
                      <div style={{ fontSize: '0.72rem', fontWeight: 700, textTransform: 'uppercase', color: 'var(--text-3)', marginBottom: '8px' }}>
                        Subject & Grade Breakdown ({f.subjects.length})
                      </div>
                      <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
                        {f.subjects.map((sub, idx) => (
                          <div
                            key={idx}
                            style={{
                              display: 'flex',
                              justifyContent: 'space-between',
                              alignItems: 'center',
                              gap: '8px',
                              padding: '7px 10px',
                              borderRadius: '8px',
                              background: 'var(--surface-1)',
                              border: '1px solid var(--border)',
                              fontSize: '0.78rem',
                            }}
                          >
                            <span style={{ color: 'var(--text-1)', fontWeight: 500 }}>
                              {typeof sub === 'string' ? sub : sub.name}
                            </span>
                            <span style={{ display: 'inline-flex', alignItems: 'center', gap: '8px', flexShrink: 0 }}>
                              {typeof sub === 'object' && sub.grade && (
                                <span style={{ fontFamily: 'var(--font-code)', fontWeight: 700, color: 'var(--primary-hi)' }}>
                                  {sub.grade}
                                </span>
                              )}
                              {typeof sub === 'object' && sub.result && (
                                <span style={{ fontSize: '0.7rem', color: 'var(--text-2)' }}>{sub.result}</span>
                              )}
                            </span>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              ) : docType === 'resume' ? (
                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '8px' }}>
                  <MetaCell label="Candidate Name" value={cName} />
                  <MetaCell label="Email Address" value={f.email || 'Not detected'} mono accent />
                  <MetaCell label="Phone (Masked)" value={f.phone || 'Not detected'} mono />
                  <MetaCell label="CGPA / Outcome" value={f.cgpa || cert.achievement_level || 'Evaluated'} accent />
                  <MetaCell
                    label="Education"
                    value={Array.isArray(f.education_degrees) && f.education_degrees.length > 0 ? f.education_degrees.join(', ') : (cert.event || 'Academic Qualification')}
                  />
                  <MetaCell label="Institution" value={f.institution || cert.organization || cert.institution || 'Recognized Institution'} />
                  {f.summary && <MetaCell label="Summary" value={f.summary} span2 />}
                </div>
              ) : (
                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '8px' }}>
                  <MetaCell label="Recipient / Candidate" value={cName} />
                  <MetaCell label="Issuing Organization" value={cert.organization || f.issuing_organization || 'Recognized Organization'} />
                  <MetaCell label="Credential / Event" value={cert.event || cert.title || 'Accredited Record'} />
                  <MetaCell label="Issue Date" value={cert.issue_date || (cert.created_at ? new Date(cert.created_at).toLocaleDateString() : 'Verified')} />
                  {cert.credential_id && (
                    <MetaCell
                      label="Credential ID"
                      value={cert.credential_id}
                      mono
                      accent
                      span2
                      extra={(
                        <button
                          type="button"
                          onClick={() => copyText(cert.credential_id, 'Credential ID copied')}
                          aria-label="Copy credential ID"
                          style={{
                            marginLeft: '8px',
                            background: 'transparent',
                            border: 'none',
                            color: 'var(--text-2)',
                            cursor: 'pointer',
                            verticalAlign: 'middle',
                          }}
                        >
                          <Copy size={12} />
                        </button>
                      )}
                    />
                  )}
                </div>
              )}

              {!isId && skills.length > 0 && (
                <div style={{ padding: '12px 14px', borderRadius: '12px', border: '1px solid var(--border)', background: 'var(--surface-2)' }}>
                  <div style={{ fontSize: '0.72rem', fontWeight: 700, textTransform: 'uppercase', color: 'var(--text-3)', marginBottom: '8px' }}>
                    Demonstrated Skills ({skills.length})
                  </div>
                  <div style={{ display: 'flex', flexWrap: 'wrap', gap: '6px' }}>
                    {skills.map((sk, idx) => {
                      const label = typeof sk === 'string' ? sk : sk.name;
                      return (
                        <SkillChip
                          key={`${label}-${idx}`}
                          name={label}
                          verified={docType !== 'resume'}
                          compact
                        />
                      );
                    })}
                  </div>
                </div>
              )}

              {/* Intelligence Classification Matrix */}
              <div style={{ padding: '14px', borderRadius: '12px', border: '1px solid var(--border)', background: 'var(--surface-2)', display: 'flex', flexDirection: 'column', gap: '10px' }}>
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '10px' }}>
                  <div style={{ display: 'inline-flex', alignItems: 'center', gap: '7px' }}>
                    <Brain size={15} style={{ color: 'var(--primary-hi)' }} />
                    <span style={{ fontSize: '0.84rem', fontWeight: 700, color: 'var(--text-1)' }}>
                      AI Classification & Confidence
                    </span>
                  </div>
                  <span style={{ fontSize: '0.74rem', color: 'var(--text-3)' }}>
                    {isId ? 'Hierarchical Indian Router' : 'Document AI Pipeline'}
                  </span>
                </div>

                {cert.ai_confidence != null && (
                  <ConfidenceMeter confidence={cert.ai_confidence} label="Extraction Confidence" />
                )}

                {cert.raw_ocr_text && (
                  <div style={{ borderTop: '1px solid var(--border)', paddingTop: '10px' }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '8px' }}>
                      <span style={{ fontSize: '0.74rem', fontWeight: 600, color: 'var(--text-2)' }}>
                        Raw OCR Transcript
                      </span>
                      <div style={{ display: 'flex', gap: '6px' }}>
                        <button
                          type="button"
                          onClick={() => copyText(cert.raw_ocr_text, 'Raw OCR transcript copied')}
                          className="ei-btn-ghost"
                          style={{ padding: '4px 8px', fontSize: '0.72rem' }}
                        >
                          <Copy size={11} /> Copy
                        </button>
                        <button
                          type="button"
                          onClick={() => setShowRawOcr(!showRawOcr)}
                          className="ei-btn-ghost"
                          style={{ padding: '4px 8px', fontSize: '0.72rem' }}
                        >
                          <span>{showRawOcr ? 'Hide' : 'Inspect'} ({cert.raw_ocr_text.length} chars)</span>
                          <ChevronDown size={12} style={{ transform: showRawOcr ? 'rotate(180deg)' : 'none', transition: 'transform 0.2s' }} />
                        </button>
                      </div>
                    </div>
                    {showRawOcr && (
                      <pre
                        style={{
                          marginTop: '8px',
                          padding: '10px',
                          borderRadius: '8px',
                          background: 'var(--surface-1)',
                          border: '1px solid var(--border)',
                          fontFamily: 'var(--font-code)',
                          fontSize: '0.72rem',
                          color: 'var(--text-2)',
                          maxHeight: '150px',
                          overflowY: 'auto',
                          whiteSpace: 'pre-wrap',
                          wordBreak: 'break-word',
                        }}
                      >
                        {cert.raw_ocr_text}
                      </pre>
                    )}
                  </div>
                )}
              </div>

              {/* Footer Actions */}
              <div style={{ marginTop: 'auto', display: 'flex', gap: '10px', paddingTop: '4px' }}>
                {onNavigateInspector && (
                  <button
                    type="button"
                    onClick={() => {
                      onOpenChange(false);
                      onNavigateInspector(cert.id);
                    }}
                    className="ei-btn-ghost"
                    style={{ flex: 1, justifyContent: 'center' }}
                  >
                    <FileText size={15} />
                    <span>Detailed Inspector</span>
                  </button>
                )}
                <a
                  href={api.getCertificateFileUrl(cert.id)}
                  target="_blank"
                  rel="noreferrer"
                  className="ei-btn-primary"
                  style={{ flex: 1, justifyContent: 'center' }}
                >
                  <ExternalLink size={15} />
                  <span>Open Original</span>
                </a>
              </div>
            </div>
          </div>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
