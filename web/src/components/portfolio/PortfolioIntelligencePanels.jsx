import React, { useCallback, useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  AlertTriangle,
  CheckCircle2,
  Copy,
  Download,
  ExternalLink,
  FileCheck2,
  GitMerge,
  KeyRound,
  Link2,
  Network,
  RefreshCw,
  ShieldAlert,
  ShieldCheck,
  Trash2,
  XCircle,
} from 'lucide-react';
import toast from 'react-hot-toast';
import { api } from '../../lib/api.js';
import SectionCard from '../ui-kit/SectionCard.jsx';
import { ConfirmPopupModal } from '../ui/DeleteDocumentModal.jsx';

export function ReviewQueuePanel({ onChanged }) {
  const navigate = useNavigate();
  const [items, setItems] = useState([]);
  const [loading, setLoading] = useState(true);
  const [editingId, setEditingId] = useState(null);
  const [editTitle, setEditTitle] = useState('');
  const [editCategory, setEditCategory] = useState('');
  const [busyId, setBusyId] = useState(null);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await api.getReviewQueue();
      setItems(Array.isArray(res?.items) ? res.items : []);
    } catch (e) {
      toast.error(e?.message || 'Failed to load review queue');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const act = async (certId, payload, label) => {
    setBusyId(certId);
    try {
      await api.resolveReviewItem(certId, payload);
      toast.success(label);
      setEditingId(null);
      await load();
      onChanged?.();
    } catch (e) {
      toast.error(e?.message || 'Action failed');
    } finally {
      setBusyId(null);
    }
  };

  return (
    <SectionCard
      title={`Human-in-the-Loop Review Queue (${items.length})`}
      subtitle="Low-confidence classifications, format validation warnings, capture quality flags, and potential duplicates"
      icon={ShieldAlert}
      actions={(
        <button type="button" onClick={load} className="ei-btn-ghost" style={{ height: 32, padding: '0 10px', fontSize: '0.76rem' }}>
          <RefreshCw size={13} /> Refresh
        </button>
      )}
    >
      {loading ? (
        <div style={{ fontSize: '0.82rem', color: 'var(--text-2)' }}>Loading flagged credentials...</div>
      ) : items.length === 0 ? (
        <div style={{ padding: '24px 12px', textAlign: 'center', color: 'var(--text-2)', fontSize: '0.84rem' }}>
          <CheckCircle2 size={24} style={{ color: '#10b981', margin: '0 auto 8px' }} />
          All uploaded documents have been reviewed or cleared quality &amp; validation gates.
        </div>
      ) : (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
          {items.map((item) => {
            const isEditing = editingId === item.certificate_id;
            const busy = busyId === item.certificate_id;
            return (
              <div
                key={item.certificate_id}
                style={{
                  padding: '14px 16px',
                  borderRadius: 12,
                  border: '1px solid var(--border)',
                  background: 'var(--surface-2)',
                  display: 'flex',
                  flexDirection: 'column',
                  gap: 10,
                }}
              >
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 12, flexWrap: 'wrap' }}>
                  <div>
                    <div style={{ fontSize: '0.92rem', fontWeight: 700, color: 'var(--text-1)' }}>
                      {item.title || item.original_filename}
                    </div>
                    <div style={{ fontSize: '0.76rem', color: 'var(--text-2)', marginTop: 2 }}>
                      Predicted: <strong>{item.category}</strong> ({Math.round((item.confidence || 0) * 100)}%) · File: {item.original_filename}
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => navigate(`/certificates/${item.certificate_id}`)}
                    className="ei-btn-ghost"
                    style={{ height: 30, padding: '0 10px', fontSize: '0.74rem' }}
                  >
                    <ExternalLink size={12} /> Inspect
                  </button>
                </div>

                <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
                  {(item.reasons || []).map((r, i) => (
                    <span key={i} style={{ fontSize: '0.72rem', padding: '3px 8px', borderRadius: 999, background: 'rgba(217, 119, 6, 0.14)', color: '#d97706' }}>
                      {r}
                    </span>
                  ))}
                </div>

                {isEditing && (
                  <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center', padding: 10, borderRadius: 10, background: 'var(--surface-1)', border: '1px solid var(--border)' }}>
                    <input
                      value={editTitle}
                      onChange={(e) => setEditTitle(e.target.value)}
                      placeholder="Corrected document title"
                      style={{ flex: '1 1 200px', padding: '7px 10px', borderRadius: 8, border: '1px solid var(--border)', background: 'var(--surface-2)', color: 'var(--text-1)', fontSize: '0.8rem' }}
                    />
                    <input
                      value={editCategory}
                      onChange={(e) => setEditCategory(e.target.value)}
                      placeholder="Corrected category (e.g., Course)"
                      style={{ flex: '1 1 160px', padding: '7px 10px', borderRadius: 8, border: '1px solid var(--border)', background: 'var(--surface-2)', color: 'var(--text-1)', fontSize: '0.8rem' }}
                    />
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => act(item.certificate_id, { action: 'edit', title: editTitle, category: editCategory }, 'Saved correction for active learning')}
                      className="ei-btn-soft"
                      style={{ height: 32, padding: '0 12px', fontSize: '0.76rem' }}
                    >
                      Save Correction
                    </button>
                    <button type="button" onClick={() => setEditingId(null)} className="ei-btn-ghost" style={{ height: 32, padding: '0 10px', fontSize: '0.76rem' }}>
                      Cancel
                    </button>
                  </div>
                )}

                <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => act(item.certificate_id, { action: 'accept' }, 'Credential accepted and verified')}
                    className="ei-btn-soft"
                    style={{ height: 30, padding: '0 10px', fontSize: '0.74rem' }}
                  >
                    <CheckCircle2 size={13} /> Accept &amp; Verify
                  </button>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => {
                      setEditingId(item.certificate_id);
                      setEditTitle(item.title || '');
                      setEditCategory(item.category || '');
                    }}
                    className="ei-btn-ghost"
                    style={{ height: 30, padding: '0 10px', fontSize: '0.74rem' }}
                  >
                    Edit Fields
                  </button>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => act(item.certificate_id, { action: 'reprocess' }, 'Reprocessed document through AI pipeline')}
                    className="ei-btn-ghost"
                    style={{ height: 30, padding: '0 10px', fontSize: '0.74rem' }}
                  >
                    <RefreshCw size={12} /> Reprocess
                  </button>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => act(item.certificate_id, { action: 'unreadable' }, 'Marked unreadable')}
                    className="ei-btn-ghost"
                    style={{ height: 30, padding: '0 10px', fontSize: '0.74rem', color: '#d97706' }}
                  >
                    Unreadable
                  </button>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => act(item.certificate_id, { action: 'reject' }, 'Rejected from portfolio')}
                    className="ei-btn-ghost"
                    style={{ height: 30, padding: '0 10px', fontSize: '0.74rem', color: '#ef4444' }}
                  >
                    <XCircle size={12} /> Reject
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </SectionCard>
  );
}

export function IdentityConsistencyPanel({ onInspectCert }) {
  const [consistency, setConsistency] = useState(null);
  const [duplicates, setDuplicates] = useState(null);
  const [relationships, setRelationships] = useState(null);
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const [c, d, r] = await Promise.all([
        api.getCrossDocConsistency(),
        api.getDuplicateClusters(),
        api.getDocumentRelationships(),
      ]);
      setConsistency(c);
      setDuplicates(d);
      setRelationships(r);
    } catch (e) {
      toast.error(e?.message || 'Failed to compute cross-document intelligence');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  if (loading) {
    return (
      <SectionCard title="Identity Consistency & Duplicate Clustering" icon={GitMerge}>
        <div style={{ fontSize: '0.82rem', color: 'var(--text-2)' }}>Analyzing identity consistency, perceptual hashes, and semantic overlaps...</div>
      </SectionCard>
    );
  }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 20 }}>
      <SectionCard
        title="Cross-Document Identity & Academic Consistency"
        subtitle={`Overall alignment: ${consistency?.overall_status || 'unknown'} · ${consistency?.matches || 0} consistent · ${consistency?.mismatches || 0} mismatch(es)`}
        icon={ShieldCheck}
        actions={(
          <button type="button" onClick={load} className="ei-btn-ghost" style={{ height: 32, padding: '0 10px', fontSize: '0.76rem' }}>
            <RefreshCw size={13} /> Re-check
          </button>
        )}
      >
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(260px, 1fr))', gap: 12 }}>
          {(consistency?.dimensions || []).map((dim, idx) => (
            <div key={idx} style={{ padding: '12px 14px', borderRadius: 12, border: '1px solid var(--border)', background: 'var(--surface-2)', display: 'flex', flexDirection: 'column', gap: 6 }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <strong style={{ fontSize: '0.84rem', textTransform: 'capitalize', color: 'var(--text-1)' }}>
                  {dim.dimension?.replace(/_/g, ' ')}
                </strong>
                <span style={{ fontSize: '0.7rem', fontWeight: 700, padding: '2px 8px', borderRadius: 999, background: dim.status === 'consistent' ? 'rgba(16,185,129,0.14)' : dim.status === 'mismatch' ? 'rgba(239,68,68,0.14)' : 'rgba(148,163,184,0.18)', color: dim.status === 'consistent' ? '#10b981' : dim.status === 'mismatch' ? '#ef4444' : 'var(--text-2)' }}>
                  {dim.status}
                </span>
              </div>
              <div style={{ fontSize: '0.78rem', color: 'var(--text-2)' }}>{dim.reason}</div>
              {(dim.observations || []).slice(0, 4).map((obs, oIdx) => (
                <div key={oIdx} style={{ fontSize: '0.72rem', color: 'var(--text-3)' }}>
                  • <strong>{obs.value}</strong> ({obs.source_title || obs.certificate_id?.slice(0, 8)})
                </div>
              ))}
            </div>
          ))}
        </div>
      </SectionCard>

      <div className="ei-bento-grid">
        <SectionCard
          className="ei-col-6"
          title={`Duplicate Document Clusters (${duplicates?.total_clusters || 0})`}
          subtitle="Grouped via SHA-256 byte digest, perceptual image hash, and normalized text hash"
          icon={Layers}
        >
          {!(duplicates?.clusters?.length) ? (
            <div style={{ fontSize: '0.8rem', color: 'var(--text-2)' }}>No duplicate or near-duplicate files detected.</div>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
              {duplicates.clusters.map((cl) => (
                <div key={cl.cluster_id} style={{ padding: '10px 12px', borderRadius: 10, border: '1px solid var(--border)', background: 'var(--surface-2)' }}>
                  <div style={{ fontSize: '0.75rem', fontWeight: 700, color: '#d97706', marginBottom: 6 }}>
                    {(cl.reasons || []).join(' · ')}
                  </div>
                  {(cl.documents || []).map((d) => (
                    <div key={d.id} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontSize: '0.78rem', padding: '4px 0' }}>
                      <span>{d.title || d.original_filename}</span>
                      <button type="button" onClick={() => onInspectCert?.(d.id)} className="ei-btn-ghost" style={{ height: 24, padding: '0 8px', fontSize: '0.7rem' }}>
                        Inspect
                      </button>
                    </div>
                  ))}
                </div>
              ))}
            </div>
          )}
        </SectionCard>

        <SectionCard
          className="ei-col-6"
          title={`Cross-Document Relationships (${relationships?.total_relationships || 0})`}
          subtitle="Detected skill overlaps and corroborating credentials between documents"
          icon={GitMerge}
        >
          {!(relationships?.relationships?.length) ? (
            <div style={{ fontSize: '0.8rem', color: 'var(--text-2)' }}>Upload multiple academic, resume, and project certificates to map corroboration links.</div>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
              {relationships.relationships.slice(0, 8).map((rel, i) => (
                <div key={i} style={{ padding: '9px 11px', borderRadius: 10, border: '1px solid var(--border)', background: 'var(--surface-2)', fontSize: '0.77rem' }}>
                  <div style={{ fontWeight: 600, color: 'var(--text-1)' }}>
                    {rel.source_title} ↔ {rel.target_title}
                  </div>
                  <div style={{ fontSize: '0.72rem', color: 'var(--text-2)', marginTop: 3 }}>
                    {(rel.reasons || []).join(' · ')}{rel.shared_skills?.length ? ` · Shared: ${rel.shared_skills.slice(0, 5).join(', ')}` : ''}
                  </div>
                </div>
              ))}
            </div>
          )}
        </SectionCard>
      </div>
    </div>
  );
}

export function ProvenanceSharingPrivacyPanel() {
  const { logout } = { logout: () => { api.clearTokens(); window.location.href = '/login'; } };
  const [graph, setGraph] = useState(null);
  const [shareLinks, setShareLinks] = useState([]);
  const [reports, setReports] = useState([]);
  const [auditEvents, setAuditEvents] = useState([]);
  const [newTitle, setNewTitle] = useState('Campus Placement Snapshot');
  const [expiresHours, setExpiresHours] = useState(168);
  const [hideIdentity, setHideIdentity] = useState(true);
  const [creatingLink, setCreatingLink] = useState(false);
  const [deleteAcctOpen, setDeleteAcctOpen] = useState(false);
  const [deletingAcct, setDeletingAcct] = useState(false);

  const loadAll = useCallback(async () => {
    try {
      const [g, s, r, a] = await Promise.all([
        api.getProvenanceGraph(),
        api.listShareLinks(),
        api.listReports(),
        api.getAuditLog(),
      ]);
      setGraph(g);
      setShareLinks(s?.share_links || []);
      setReports(r?.reports || []);
      setAuditEvents(a?.events || []);
    } catch (e) {
      toast.error(e?.message || 'Failed to load provenance & sharing panels');
    }
  }, []);

  useEffect(() => {
    loadAll();
  }, [loadAll]);

  const handleCreateShare = async (e) => {
    e.preventDefault();
    setCreatingLink(true);
    try {
      await api.createShareLink({
        title: newTitle,
        expires_days: Math.max(1, Math.round((Number(expiresHours) || 168) / 24)),
        hide_identity_fields: hideIdentity,
        recruiter_mode: true,
      });
      toast.success('Scoped share link created');
      await loadAll();
    } catch (err) {
      toast.error(err?.message || 'Could not create share link');
    } finally {
      setCreatingLink(false);
    }
  };

  const handleExportArchive = async () => {
    try {
      const data = await api.exportMyData();
      const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `certinexus-dpdp-export-${new Date().toISOString().slice(0, 10)}.json`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 4000);
      toast.success('Downloaded personal data archive');
    } catch (err) {
      toast.error(err?.message || 'Export failed');
    }
  };

  const confirmDeleteAccount = async () => {
    setDeletingAcct(true);
    try {
      await api.deleteMyAccount();
      toast.success('Account & stored records permanently deleted');
      logout();
    } catch (err) {
      toast.error(err?.message || 'Failed to delete account');
      setDeletingAcct(false);
    }
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 20 }}>
      {/* Provenance Graph Summary */}
      <SectionCard
        title={`Evidence Provenance Graph (${graph?.node_count || 0} nodes · ${graph?.edge_count || 0} edges)`}
        subtitle="Traceable lineage connecting Documents → Extracted Entities → Competency Skills → Portfolio Achievements"
        icon={Network}
      >
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, maxHeight: 220, overflowY: 'auto' }}>
          {(graph?.edges || []).slice(0, 24).map((edge, idx) => {
            const srcNode = (graph?.nodes || []).find((n) => n.id === edge.source);
            const tgtNode = (graph?.nodes || []).find((n) => n.id === edge.target);
            return (
              <div key={idx} style={{ padding: '6px 10px', borderRadius: 8, border: '1px solid var(--border)', background: 'var(--surface-2)', fontSize: '0.74rem' }}>
                <span style={{ fontWeight: 600, color: 'var(--text-1)' }}>{srcNode?.label || edge.source}</span>
                <span style={{ margin: '0 6px', color: 'var(--primary-hi)' }}>—[{edge.label}]→</span>
                <span style={{ color: 'var(--text-2)' }}>{tgtNode?.label || edge.target}</span>
              </div>
            );
          })}
          {!(graph?.edges?.length) && (
            <div style={{ fontSize: '0.8rem', color: 'var(--text-2)' }}>Upload or process documents to construct your provenance lineage graph.</div>
          )}
        </div>
      </SectionCard>

      <div className="ei-bento-grid">
        {/* Scoped Share Links */}
        <SectionCard
          className="ei-col-6"
          title="Recruiter & Scoped Share Links"
          subtitle="Time-limited, PII-redacted links that can be revoked immediately"
          icon={Link2}
        >
          <form onSubmit={handleCreateShare} style={{ display: 'flex', flexDirection: 'column', gap: 8, marginBottom: 14 }}>
            <input
              value={newTitle}
              onChange={(e) => setNewTitle(e.target.value)}
              placeholder="Share link title"
              required
              style={{ padding: '8px 10px', borderRadius: 8, border: '1px solid var(--border)', background: 'var(--surface-2)', color: 'var(--text-1)', fontSize: '0.8rem' }}
            />
            <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
              <select
                value={expiresHours}
                onChange={(e) => setExpiresHours(Number(e.target.value))}
                style={{ padding: '7px 10px', borderRadius: 8, border: '1px solid var(--border)', background: 'var(--surface-2)', color: 'var(--text-1)', fontSize: '0.78rem' }}
              >
                <option value={24}>Expires in 24 hours</option>
                <option value={168}>Expires in 7 days</option>
                <option value={720}>Expires in 30 days</option>
              </select>
              <label style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontSize: '0.76rem', color: 'var(--text-2)' }}>
                <input type="checkbox" checked={hideIdentity} onChange={(e) => setHideIdentity(e.target.checked)} />
                Hide Gov/ID docs (PII)
              </label>
              <button type="submit" disabled={creatingLink} className="ei-btn-soft" style={{ height: 32, padding: '0 12px', fontSize: '0.76rem' }}>
                {creatingLink ? 'Creating...' : 'Create Share Link'}
              </button>
            </div>
          </form>

          <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
            {shareLinks.map((lnk) => {
              const url = `${window.location.origin}/shared/${lnk.token}`;
              return (
                <div key={lnk.id} style={{ padding: '9px 11px', borderRadius: 10, border: '1px solid var(--border)', background: 'var(--surface-2)', display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
                  <div style={{ minWidth: 0 }}>
                    <div style={{ fontSize: '0.8rem', fontWeight: 600, color: 'var(--text-1)' }}>
                      {lnk.title} {lnk.is_active ? '' : '(Revoked)'}
                    </div>
                    <div style={{ fontSize: '0.7rem', color: 'var(--text-3)' }}>
                      Views: {lnk.view_count} · Expires: {lnk.expires_at ? new Date(lnk.expires_at).toLocaleDateString() : 'Never'}
                    </div>
                  </div>
                  <div style={{ display: 'flex', gap: 6 }}>
                    <button
                      type="button"
                      onClick={() => {
                        navigator.clipboard.writeText(url);
                        toast.success('Copied scoped share link');
                      }}
                      className="ei-btn-ghost"
                      style={{ height: 26, padding: '0 8px', fontSize: '0.7rem' }}
                    >
                      <Copy size={12} /> Copy
                    </button>
                    {lnk.is_active && (
                      <button
                        type="button"
                        onClick={async () => {
                          await api.revokeShareLink(lnk.id);
                          toast.success('Share link revoked');
                          loadAll();
                        }}
                        className="ei-btn-ghost"
                        style={{ height: 26, padding: '0 8px', fontSize: '0.7rem', color: '#ef4444' }}
                      >
                        Revoke
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </SectionCard>

        {/* Verifiable Report SHA-256 Registry & DPDP Privacy Controls */}
        <SectionCard
          className="ei-col-6"
          title="Verifiable Reports & Privacy Controls"
          subtitle="SHA-256 report verification, DPDP/GDPR data export, audit log & deletion"
          icon={KeyRound}
        >
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginBottom: 14 }}>
            <button type="button" onClick={handleExportArchive} className="ei-btn-soft" style={{ height: 32, padding: '0 12px', fontSize: '0.76rem' }}>
              <Download size={13} /> Export Personal Archive (JSON)
            </button>
            <button type="button" onClick={() => setDeleteAcctOpen(true)} className="ei-btn-ghost" style={{ height: 32, padding: '0 12px', fontSize: '0.76rem', color: '#ef4444' }}>
              <Trash2 size={13} /> Delete Account
            </button>
          </div>

          <div style={{ fontSize: '0.74rem', fontWeight: 700, textTransform: 'uppercase', color: 'var(--text-3)', marginBottom: 6 }}>
            Generated Reports ({reports.length})
          </div>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 6, maxHeight: 140, overflowY: 'auto', marginBottom: 12 }}>
            {reports.map((rep) => (
              <div key={rep.id} style={{ padding: '7px 10px', borderRadius: 8, border: '1px solid var(--border)', background: 'var(--surface-2)', display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontSize: '0.74rem' }}>
                <span>
                  <FileCheck2 size={12} style={{ display: 'inline', marginRight: 5 }} />
                  {rep.report_type} · <code>{(rep.report_sha256 || '').slice(0, 12)}...</code>
                </span>
                <Link to={`/verify/${rep.id}`} className="ei-btn-ghost" style={{ height: 24, padding: '0 8px', fontSize: '0.7rem' }}>
                  Verify Hash
                </Link>
              </div>
            ))}
          </div>

          <div style={{ fontSize: '0.74rem', fontWeight: 700, textTransform: 'uppercase', color: 'var(--text-3)', marginBottom: 6 }}>
            Recent Security &amp; AI Audit Events ({auditEvents.length})
          </div>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 4, maxHeight: 130, overflowY: 'auto' }}>
            {auditEvents.slice(0, 8).map((ev) => (
              <div key={ev.id} style={{ fontSize: '0.72rem', color: 'var(--text-2)', padding: '4px 8px', borderRadius: 6, background: 'var(--surface-2)' }}>
                <strong>{ev.action}</strong> · {ev.resource_type} · {ev.created_at ? new Date(ev.created_at).toLocaleString() : ''}
              </div>
            ))}
          </div>
        </SectionCard>
      </div>

      <ConfirmPopupModal
        open={deleteAcctOpen}
        title="Permanently Delete Account?"
        description="This deletes your profile, uploaded files, extracted skills, resumes, share links, and chat history. This action cannot be undone."
        confirmLabel="Permanently Delete Account"
        tone="warn"
        loading={deletingAcct}
        onClose={() => !deletingAcct && setDeleteAcctOpen(false)}
        onConfirm={confirmDeleteAccount}
      />
    </div>
  );
}
