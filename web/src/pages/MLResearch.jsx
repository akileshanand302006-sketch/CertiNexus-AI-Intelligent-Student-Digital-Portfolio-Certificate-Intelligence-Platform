import React, { useMemo, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  Activity,
  Cpu,
  Database,
  FileSpreadsheet,
  FlaskConical,
  Layers,
  RefreshCw,
  ShieldCheck,
  Trash2,
} from 'lucide-react';
import toast from 'react-hot-toast';
import { api } from '../lib/api.js';
import { useWorkspaceReadable } from '../components/chat/workspaceContext.jsx';
import PageContainer from '../components/ui-kit/PageContainer.jsx';
import PageHeader from '../components/ui-kit/PageHeader.jsx';
import SectionCard from '../components/ui-kit/SectionCard.jsx';
import StatCard from '../components/ui-kit/StatCard.jsx';
import SegmentedTabs from '../components/ui-kit/SegmentedTabs.jsx';
import { HBarChart } from '../components/ui-kit/Charts.jsx';
import DataTable from '../components/ui/DataTable.jsx';
import SpecularButton from '../components/common/SpecularButton.jsx';
import { ErrorState, LoadingSkeleton } from '../components/ui/StateViews.jsx';

function formatMetric(val, isPct = true) {
  if (val === null || val === undefined || Number.isNaN(Number(val))) return 'Not evaluated';
  const num = Number(val);
  return isPct ? `${num <= 1 ? (num * 100).toFixed(1) : num.toFixed(1)}%` : String(num);
}

export default function MLResearch() {
  const queryClient = useQueryClient();
  const [activeTab, setActiveTab] = useState('benchmarks');

  const researchReadable = useMemo(
    () => ({ module: 'research', label: 'ML Research Lab', filters: { activeTab } }),
    [activeTab],
  );
  useWorkspaceReadable('activeModule', researchReadable);
  const [cleaning, setCleaning] = useState(false);
  const [explainInput, setExplainInput] = useState('ANNA UNIVERSITY CHENNAI STATEMENT OF MARKS B.E. COMPUTER SCIENCE SGPA 8.75');
  const [explainResult, setExplainResult] = useState(null);
  const [explaining, setExplaining] = useState(false);

  const { data: overview, isLoading: loadOverview, isError, error, refetch } = useQuery({
    queryKey: ['ml-eval-overview'],
    queryFn: () => api.getEvaluationOverview(),
    retry: 1,
  });

  const { data: comparison, isLoading: loadComp } = useQuery({
    queryKey: ['ml-model-comparison'],
    queryFn: () => api.getModelComparison(),
    retry: 1,
  });

  const { data: rvlCdip, isLoading: loadRvl } = useQuery({
    queryKey: ['ml-rvl-cdip'],
    queryFn: () => api.getRvlCdipOverview(),
    retry: 1,
  });

  const { data: confusionMatrix } = useQuery({
    queryKey: ['ml-confusion-matrix'],
    queryFn: () => api.getConfusionMatrix(),
    retry: 1,
  });

  const { data: errorAnalysis } = useQuery({
    queryKey: ['ml-error-analysis'],
    queryFn: () => api.getErrorAnalysis(),
    retry: 1,
  });

  const { data: ablation } = useQuery({
    queryKey: ['ml-ablation-summary'],
    queryFn: () => api.getAblationSummary(),
    retry: 1,
  });

  const handleExplainText = async (e) => {
    e.preventDefault();
    if (!explainInput.trim()) return;
    setExplaining(true);
    try {
      const res = await api.explainMlText(explainInput, 'live_tester.pdf');
      setExplainResult(res);
    } catch (err) {
      toast.error(err?.message || 'Attribution inference failed');
    } finally {
      setExplaining(false);
    }
  };

  const handleCleanup = async () => {
    setCleaning(true);
    try {
      const res = await api.cleanupDatasetTemp();
      toast.success(res?.message || 'Temporary dataset artifacts cleaned');
      queryClient.invalidateQueries({ queryKey: ['ml-eval-overview'] });
      queryClient.invalidateQueries({ queryKey: ['ml-rvl-cdip'] });
    } catch {
      toast.error('Failed to clean temporary artifacts');
    } finally {
      setCleaning(false);
    }
  };

  if (loadOverview && loadComp && loadRvl) {
    return (
      <PageContainer>
        <LoadingSkeleton rows={4} />
      </PageContainer>
    );
  }

  if (isError && !comparison && !rvlCdip) {
    return (
      <PageContainer>
        <ErrorState message={error?.message || 'Unable to load ML Lab evaluation benchmarks.'} onRetry={refetch} />
      </PageContainer>
    );
  }

  const models = Array.isArray(comparison?.models)
    ? comparison.models
    : Array.isArray(overview?.models)
      ? overview.models
      : [];

  const comparisonBars = models.map((m) => {
    const raw = m.accuracy ?? m.f1_macro ?? m.macro_f1 ?? 0;
    const pct = raw <= 1 ? Number((raw * 100).toFixed(1)) : Number(Number(raw).toFixed(1));
    return {
      name: m.model || m.name || 'Model',
      count: pct,
      sourcesSummary: 'Measured score (%)',
    };
  }).filter((d) => d.count > 0);

  const rvlMetrics = rvlCdip?.metrics || rvlCdip?.evaluation || {};
  const storageStats = overview?.dataset_storage || rvlCdip?.storage || {};

  return (
    <PageContainer>
      <PageHeader
        eyebrow="EXPERIMENTAL DOCUMENT AI BENCHMARK LAB"
        eyebrowIcon={FlaskConical}
        title="ML & Deep Learning Evaluation Lab"
        subtitle="Measured benchmarks across Traditional ML classifiers, Deep OCR layout extraction, dataset governance, and RVL-CDIP document image classification."
        actions={(
          <SpecularButton variant="ghost" size="sm" radius={12} onClick={refetch}>
            <RefreshCw size={14} />
            <span>Refresh Metrics</span>
          </SpecularButton>
        )}
      />

      <section className="ei-kpi-grid-4">
        <StatCard
          label="Evaluated Models"
          value={models.length || 'Not evaluated'}
          helper="Registered classifiers compared"
          icon={Cpu}
          iconColor="var(--ai)"
          iconBg="var(--ai-soft)"
        />
        <StatCard
          label="Best Measured Accuracy"
          value={formatMetric(comparison?.best_accuracy ?? overview?.best_accuracy ?? rvlMetrics?.accuracy)}
          helper="Measured holdout evaluation"
          icon={ShieldCheck}
          iconColor="var(--success)"
          iconBg="var(--mint-pale)"
        />
        <StatCard
          label="RVL-CDIP Classes"
          value={rvlCdip?.num_classes ?? rvlCdip?.classes?.length ?? 'Not evaluated'}
          helper={rvlCdip?.dataset_name || 'Visual document benchmark'}
          icon={Layers}
          iconColor="var(--info)"
          iconBg="var(--info-soft)"
        />
        <StatCard
          label="Dataset Storage Used"
          value={storageStats?.total_gb != null ? `${Number(storageStats.total_gb).toFixed(2)} GB` : 'Tracked on disk'}
          helper="Hard limit: 40 GB budget"
          icon={Database}
          iconColor="var(--warn)"
          iconBg="var(--champagne-soft)"
        />
      </section>

      <SegmentedTabs
        layoutId="mlLabTabs"
        value={activeTab}
        onChange={setActiveTab}
        tabs={[
          { id: 'benchmarks', label: 'Classifier Benchmarks', icon: Activity, count: models.length },
          { id: 'explain', label: 'Explainability & Matrix', icon: Cpu },
          { id: 'ocr', label: 'OCR & Extraction', icon: FileSpreadsheet },
          { id: 'governance', label: 'Dataset Governance', icon: Database },
          { id: 'rvl', label: 'RVL-CDIP Experiments', icon: FlaskConical },
        ]}
      />

      {activeTab === 'benchmarks' && (
        <section className="ei-bento-grid">
          <SectionCard
            className="ei-col-12"
            title="Classifier Model Comparison"
            subtitle="Authentic metrics returned by /api/evaluation/comparison (unmeasured values remain labeled Not evaluated)"
            icon={Activity}
          >
            {comparisonBars.length > 0 && (
              <div style={{ marginBottom: '18px' }}>
                <HBarChart data={comparisonBars} height={Math.max(180, comparisonBars.length * 42)} />
              </div>
            )}

            {models.length > 0 ? (
              <DataTable
                columns={[
                  { key: 'model', label: 'Model', render: (r) => <strong>{r.model || r.name || 'Unnamed'}</strong> },
                  { key: 'accuracy', label: 'Accuracy', render: (r) => <span className="tabular-nums">{formatMetric(r.accuracy)}</span> },
                  { key: 'f1', label: 'Macro F1', render: (r) => <span className="tabular-nums">{formatMetric(r.f1_macro ?? r.macro_f1 ?? r.f1)}</span> },
                  { key: 'precision', label: 'Precision', render: (r) => <span className="tabular-nums">{formatMetric(r.precision)}</span> },
                  { key: 'recall', label: 'Recall', render: (r) => <span className="tabular-nums">{formatMetric(r.recall)}</span> },
                ]}
                rows={models}
                pageSize={10}
              />
            ) : (
              <div style={{ padding: '20px', color: 'var(--text-3)', fontSize: '0.86rem' }}>
                No classifier benchmark run found yet. Run the training/evaluation suite to populate live metrics.
              </div>
            )}
          </SectionCard>
        </section>
      )}

      {activeTab === 'explain' && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '20px' }}>
          <SectionCard
            title="Live Document Classification & Feature Attribution Tester"
            subtitle="Test DocumentTypeRouter + calibrated confidence & unknown rejection threshold in real time"
            icon={Cpu}
          >
            <form onSubmit={handleExplainText} style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
              <textarea
                rows={4}
                value={explainInput}
                onChange={(e) => setExplainInput(e.target.value)}
                placeholder="Paste extracted document text to inspect predicted class, confidence, and contributing keywords..."
                style={{ width: '100%', padding: '10px 12px', borderRadius: '10px', border: '1px solid var(--border)', background: 'var(--surface-2)', color: 'var(--text-1)', fontSize: '0.82rem' }}
              />
              <SpecularButton type="submit" variant="primary" size="sm" radius={10} disabled={explaining} style={{ alignSelf: 'flex-start' }}>
                {explaining ? 'Evaluating...' : 'Run Explainable Classifier'}
              </SpecularButton>
            </form>

            {explainResult && (
              <div style={{ marginTop: '14px', padding: '14px', borderRadius: '12px', border: '1px solid var(--border)', background: 'var(--surface-2)', display: 'flex', flexDirection: 'column', gap: '10px' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', flexWrap: 'wrap', gap: '8px' }}>
                  <div>
                    <strong style={{ fontSize: '0.96rem', color: 'var(--primary-hi)' }}>{explainResult.label || explainResult.document_type}</strong>
                    <span style={{ marginLeft: '10px', fontSize: '0.78rem', color: 'var(--text-2)' }}>
                      Canonical: {explainResult.canonical_type} · Confidence: {Math.round((explainResult.confidence || 0) * 100)}% · {explainResult.inference_ms} ms
                    </span>
                  </div>
                  <span style={{ fontSize: '0.72rem', fontWeight: 700, padding: '2px 8px', borderRadius: '999px', background: explainResult.unknown_rejected || explainResult.requires_review ? 'rgba(217,119,6,0.16)' : 'rgba(16,185,129,0.16)', color: explainResult.unknown_rejected || explainResult.requires_review ? '#d97706' : '#10b981' }}>
                    {explainResult.unknown_rejected ? 'Rejected as Unknown' : (explainResult.requires_review ? 'Needs Review' : 'Confident Prediction')}
                  </span>
                </div>
                {explainResult.positive_terms?.length > 0 && (
                  <div style={{ display: 'flex', flexWrap: 'wrap', gap: '6px' }}>
                    {explainResult.positive_terms.map((t, idx) => (
                      <span key={idx} style={{ fontSize: '0.72rem', padding: '3px 8px', borderRadius: '999px', background: 'rgba(16,185,129,0.12)', color: '#10b981', border: '1px solid rgba(16,185,129,0.28)' }}>
                        +{t.term} ({t.weight})
                      </span>
                    ))}
                  </div>
                )}
                <div style={{ fontSize: '0.72rem', color: 'var(--text-3)' }}>
                  {explainResult.explainability_note}
                </div>
              </div>
            )}
          </SectionCard>

          <div className="ei-bento-grid">
            <SectionCard
              className="ei-col-8"
              title="Holdout Confusion Matrix"
              subtitle={`Measured across ${confusionMatrix?.labels?.length || 0} classes`}
              icon={Activity}
            >
              {Array.isArray(confusionMatrix?.matrix) && Array.isArray(confusionMatrix?.labels) ? (
                <div style={{ overflowX: 'auto' }}>
                  <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.72rem' }}>
                    <thead>
                      <tr>
                        <th style={{ textAlign: 'left', padding: '6px', borderBottom: '1px solid var(--border)' }}>True \\ Pred</th>
                        {confusionMatrix.labels.map((lbl, i) => (
                          <th key={i} title={lbl} style={{ padding: '6px', borderBottom: '1px solid var(--border)', textAlign: 'center' }}>
                            {lbl.slice(0, 6)}
                          </th>
                        ))}
                      </tr>
                    </thead>
                    <tbody>
                      {confusionMatrix.matrix.map((row, rIdx) => (
                        <tr key={rIdx}>
                          <td style={{ padding: '6px', fontWeight: 600, borderBottom: '1px solid var(--border)', whiteSpace: 'nowrap' }}>
                            {confusionMatrix.labels[rIdx]}
                          </td>
                          {row.map((val, cIdx) => (
                            <td
                              key={cIdx}
                              className="tabular-nums"
                              style={{
                                padding: '6px',
                                textAlign: 'center',
                                borderBottom: '1px solid var(--border)',
                                fontWeight: rIdx === cIdx ? 700 : 400,
                                background: rIdx === cIdx && val > 0 ? 'rgba(16,185,129,0.15)' : (val > 0 ? 'rgba(217,119,6,0.15)' : 'transparent'),
                                color: rIdx === cIdx ? '#10b981' : 'var(--text-2)',
                              }}
                            >
                              {val}
                            </td>
                          ))}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              ) : (
                <div style={{ fontSize: '0.82rem', color: 'var(--text-3)' }}>No confusion matrix JSON evaluated yet.</div>
              )}
            </SectionCard>

            <SectionCard
              className="ei-col-4"
              title="Error Analysis Diagnostics"
              subtitle="Holdout misclassification count & confusion pairs"
              icon={ShieldCheck}
            >
              {errorAnalysis ? (
                <div style={{ display: 'flex', flexDirection: 'column', gap: '8px', fontSize: '0.8rem' }}>
                  <div>Test Samples: <strong>{errorAnalysis.total_test_samples}</strong></div>
                  <div>Total Errors: <strong>{errorAnalysis.total_errors}</strong> ({(Number(errorAnalysis.error_rate || 0) * 100).toFixed(2)}%)</div>
                  {Object.keys(errorAnalysis.confusion_pairs || {}).length === 0 ? (
                    <div style={{ fontSize: '0.75rem', color: '#10b981' }}>Zero confusion pairs recorded on latest evaluation split.</div>
                  ) : (
                    Object.entries(errorAnalysis.confusion_pairs).map(([pair, cnt]) => (
                      <div key={pair} style={{ fontSize: '0.74rem', color: 'var(--text-2)' }}>{pair}: {cnt}</div>
                    ))
                  )}
                </div>
              ) : (
                <div style={{ fontSize: '0.8rem', color: 'var(--text-3)' }}>Error analysis report not found yet.</div>
              )}
            </SectionCard>
          </div>
        </div>
      )}

      {activeTab === 'ocr' && (
        <SectionCard
          title="OCR & Structured Field Extraction Pipeline"
          subtitle="Active layout-aware engine metrics & supported routing schemas"
          icon={FileSpreadsheet}
        >
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(230px, 1fr))', gap: '12px' }}>
            {[
              { label: 'Active OCR Engine', value: overview?.ocr_engine || 'Layout-Aware OCR Pipeline' },
              { label: 'Marksheet Table Parser', value: overview?.table_parser_status || 'Enabled (Subject / Grade Reconciliation)' },
              { label: 'Identity PII Redaction', value: 'Aadhaar UID, VID & Mobile Masking Active' },
              { label: 'Extraction Verification Rate', value: formatMetric(overview?.verification_rate) },
            ].map((item) => (
              <div key={item.label} style={{ padding: '14px', borderRadius: '12px', border: '1px solid var(--border)', background: 'var(--surface-2)' }}>
                <div style={{ fontSize: '0.7rem', textTransform: 'uppercase', color: 'var(--text-3)', fontWeight: 700 }}>{item.label}</div>
                <div style={{ fontSize: '0.92rem', fontWeight: 600, color: 'var(--text-1)', marginTop: '4px' }}>{item.value}</div>
              </div>
            ))}
          </div>
          {ablation?.available && (
            <div style={{ marginTop: '14px', padding: '12px 14px', borderRadius: '10px', border: '1px solid var(--border)', background: 'var(--surface-2)', fontSize: '0.78rem', color: 'var(--text-2)' }}>
              <strong>Measured Ablation &amp; Evaluation Artifacts Loaded:</strong>{' '}
              {['ocr_evaluation', 'field_extraction', 'comprehensive'].filter((k) => ablation[k]).join(', ')}
            </div>
          )}
        </SectionCard>
      )}

      {activeTab === 'governance' && (
        <SectionCard
          title="Dataset Storage Governance"
          subtitle="Tracks source datasets cleanly within the 35–40 GB workspace storage budget"
          icon={Database}
          actions={(
            <SpecularButton variant="cyan" size="xs" radius={10} onClick={handleCleanup} disabled={cleaning}>
              <Trash2 size={14} />
              <span>{cleaning ? 'Cleaning...' : 'Clean Temp Caches'}</span>
            </SpecularButton>
          )}
        >
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: '12px' }}>
            <div style={{ padding: '14px', borderRadius: '12px', border: '1px solid var(--border)', background: 'var(--surface-2)' }}>
              <div style={{ fontSize: '0.7rem', color: 'var(--text-3)', textTransform: 'uppercase' }}>Budget Ceiling</div>
              <div className="tabular-nums" style={{ fontSize: '1.15rem', fontWeight: 700, color: 'var(--primary-hi)', marginTop: '4px' }}>
                40.0 GB Hard Limit
              </div>
            </div>
            <div style={{ padding: '14px', borderRadius: '12px', border: '1px solid var(--border)', background: 'var(--surface-2)' }}>
              <div style={{ fontSize: '0.7rem', color: 'var(--text-3)', textTransform: 'uppercase' }}>Tracked Usage</div>
              <div className="tabular-nums" style={{ fontSize: '1.15rem', fontWeight: 700, color: 'var(--text-1)', marginTop: '4px' }}>
                {storageStats?.total_gb != null ? `${Number(storageStats.total_gb).toFixed(2)} GB` : 'Reported via manifest'}
              </div>
            </div>
            <div style={{ padding: '14px', borderRadius: '12px', border: '1px solid var(--border)', background: 'var(--surface-2)' }}>
              <div style={{ fontSize: '0.7rem', color: 'var(--text-3)', textTransform: 'uppercase' }}>Manifest Status</div>
              <div style={{ fontSize: '0.96rem', fontWeight: 600, color: 'var(--text-1)', marginTop: '4px' }}>
                {rvlCdip?.status || overview?.status || 'Active'}
              </div>
            </div>
          </div>
        </SectionCard>
      )}

      {activeTab === 'rvl' && (
        <section className="ei-bento-grid">
          <SectionCard
            className="ei-col-12"
            title="RVL-CDIP Document Classification Experiments"
            subtitle="Stratified 16-class document image benchmark diagnostics"
            icon={FlaskConical}
          >
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: '12px', marginBottom: '16px' }}>
              <div style={{ padding: '12px', borderRadius: '10px', border: '1px solid var(--border)', background: 'var(--surface-2)' }}>
                <div style={{ fontSize: '0.7rem', color: 'var(--text-3)', textTransform: 'uppercase' }}>Test Accuracy</div>
                <div className="tabular-nums" style={{ fontSize: '1.1rem', fontWeight: 700, color: 'var(--primary-hi)', marginTop: '4px' }}>
                  {formatMetric(rvlMetrics?.accuracy ?? rvlCdip?.test_accuracy)}
                </div>
              </div>
              <div style={{ padding: '12px', borderRadius: '10px', border: '1px solid var(--border)', background: 'var(--surface-2)' }}>
                <div style={{ fontSize: '0.7rem', color: 'var(--text-3)', textTransform: 'uppercase' }}>Macro F1 Score</div>
                <div className="tabular-nums" style={{ fontSize: '1.1rem', fontWeight: 700, color: 'var(--text-1)', marginTop: '4px' }}>
                  {formatMetric(rvlMetrics?.macro_f1 ?? rvlMetrics?.f1_macro)}
                </div>
              </div>
              <div style={{ padding: '12px', borderRadius: '10px', border: '1px solid var(--border)', background: 'var(--surface-2)' }}>
                <div style={{ fontSize: '0.7rem', color: 'var(--text-3)', textTransform: 'uppercase' }}>Backbone</div>
                <div style={{ fontSize: '0.92rem', fontWeight: 600, color: 'var(--text-1)', marginTop: '4px' }}>
                  {rvlCdip?.backbone || rvlCdip?.model_name || 'Not evaluated'}
                </div>
              </div>
            </div>

            {Array.isArray(rvlCdip?.charts) && rvlCdip.charts.length > 0 && (
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(280px, 1fr))', gap: '14px' }}>
                {rvlCdip.charts.map((chartName) => (
                  <div key={chartName} style={{ padding: '12px', borderRadius: '12px', border: '1px solid var(--border)', background: 'var(--surface-2)' }}>
                    <div style={{ fontSize: '0.78rem', fontWeight: 600, color: 'var(--text-2)', marginBottom: '8px' }}>
                      {chartName}
                    </div>
                    <img
                      src={api.getRvlCdipChartUrl(chartName)}
                      alt={chartName}
                      style={{ width: '100%', borderRadius: '8px', objectFit: 'contain' }}
                    />
                  </div>
                ))}
              </div>
            )}
          </SectionCard>
        </section>
      )}
    </PageContainer>
  );
}
