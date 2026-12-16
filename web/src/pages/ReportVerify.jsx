import { useState } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { CheckCircle2, FileCheck2, ShieldAlert, ArrowLeft } from 'lucide-react';
import api from '../lib/api.js';
import SpotlightCard from '../components/common/SpotlightCard.jsx';
import SpecularButton from '../components/common/SpecularButton.jsx';

export default function ReportVerify() {
  const { reportId } = useParams();
  const navigate = useNavigate();
  const [manualHash, setManualHash] = useState('');

  const { data, isLoading, error } = useQuery({
    queryKey: ['verify-report', reportId],
    queryFn: () => api.verifyReport(reportId),
    enabled: Boolean(reportId),
  });

  const normalizedInput = manualHash.trim().toLowerCase();
  const storedHash = (data?.report_sha256 || '').toLowerCase();
  const hashMatches = normalizedInput ? (storedHash && (normalizedInput === storedHash || storedHash.startsWith(normalizedInput))) : null;

  return (
    <div style={{ minHeight: '100vh', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '24px', position: 'relative', zIndex: 1 }}>
      <SpotlightCard className="glass-panel" style={{ padding: '32px', maxWidth: 620, width: '100%' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 16 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <FileCheck2 size={24} style={{ color: 'var(--brand-ice)' }} />
            <h1 style={{ margin: 0, fontSize: '1.28rem', fontWeight: 700, color: 'var(--text-primary)' }}>
              CertiNexus Report Verification
            </h1>
          </div>
          <SpecularButton variant="ghost" size="xs" onClick={() => navigate('/')}>
            <ArrowLeft size={14} /> Home
          </SpecularButton>
        </div>

        {isLoading && <div style={{ color: 'var(--text-secondary)', fontSize: '0.9rem' }}>Checking report digest...</div>}

        {error && (
          <div style={{ padding: 16, borderRadius: 12, background: 'rgba(239,68,68,0.1)', border: '1px solid rgba(239,68,68,0.3)', color: '#ef4444', fontSize: '0.86rem' }}>
            <ShieldAlert size={18} style={{ display: 'inline', marginRight: 6 }} />
            Report ID not found or verification unavailable.
          </div>
        )}

        {data && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
            <div style={{ padding: 14, borderRadius: 12, background: 'rgba(16,185,129,0.1)', border: '1px solid rgba(16,185,129,0.3)', color: '#10b981', display: 'flex', alignItems: 'center', gap: 8, fontSize: '0.86rem', fontWeight: 600 }}>
              <CheckCircle2 size={18} />
              Integrity Record Found · Status: {data.integrity_status}
            </div>

            <div style={{ display: 'grid', gap: 8, fontSize: '0.82rem', color: 'var(--text-secondary)' }}>
              <div><strong>Report ID:</strong> <code>{data.report_id}</code></div>
              <div><strong>Report Type:</strong> {data.report_type} (v{data.report_version})</div>
              <div><strong>Issued At:</strong> {data.issued_at || 'Recorded'}</div>
              <div><strong>SHA-256 Digest:</strong> <code style={{ wordBreak: 'break-all' }}>{data.report_sha256}</code></div>
            </div>

            <div style={{ paddingTop: 10, borderTop: '1px solid var(--border)' }}>
              <label style={{ display: 'block', fontSize: '0.76rem', fontWeight: 600, color: 'var(--text-secondary)', marginBottom: 6 }}>
                Compare with your local PDF SHA-256 header or checksum:
              </label>
              <input
                value={manualHash}
                onChange={(e) => setManualHash(e.target.value)}
                placeholder="Paste SHA-256 hex digest (or prefix)..."
                style={{ width: '100%', padding: '8px 10px', borderRadius: 8, border: '1px solid var(--border)', background: 'var(--surface-soft)', color: 'var(--text-primary)', fontSize: '0.8rem', fontFamily: 'var(--font-mono)' }}
              />
              {hashMatches !== null && (
                <div style={{ marginTop: 6, fontSize: '0.78rem', fontWeight: 600, color: hashMatches ? '#10b981' : '#ef4444' }}>
                  {hashMatches ? 'SHA-256 digest matches stored report signature.' : 'Digest does not match the recorded signature.'}
                </div>
              )}
            </div>

            <div style={{ fontSize: '0.74rem', color: 'var(--text-tertiary)' }}>
              {data.verification_scope_note}
            </div>
          </div>
        )}
      </SpotlightCard>
    </div>
  );
}
