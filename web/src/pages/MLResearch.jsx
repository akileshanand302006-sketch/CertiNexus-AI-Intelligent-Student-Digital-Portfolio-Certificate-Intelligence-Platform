/**
 * CertiNexus AI — Empirical ML Research & MLOps Evaluation Laboratory
 * Organized tabular views for classification benchmarks, OCR/table extraction,
 * dataset storage governance, and RVL-CDIP visual model comparisons.
 * Strictly renders measured evaluation artifacts only ("Not evaluated" when absent).
 */

import { useState, useMemo } from 'react'
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import {
  ResponsiveContainer, BarChart, Bar, XAxis, YAxis, Tooltip, CartesianGrid
} from 'recharts'
import {
  Brain, Database, FlaskConical, Cpu, Layers, CheckCircle2,
  HardDrive, Trash2, ShieldCheck, BarChart2
} from 'lucide-react'
import api from '../lib/api.js'
import SpotlightCard from '../components/common/SpotlightCard.jsx'
import SpecularButton from '../components/common/SpecularButton.jsx'
import AnimatedContent from '../components/common/AnimatedContent.jsx'
import LuxuryTabBar from '../components/common/LuxuryTabBar.jsx'
import PageHeader from '../components/ui/PageHeader.jsx'
import MetricStripCard from '../components/ui/MetricStripCard.jsx'
import DataTable from '../components/ui/DataTable.jsx'
import { LoadingSkeleton, EmptyState, ErrorState } from '../components/ui/StateViews.jsx'

const fmtPct = (v) => (v != null && !Number.isNaN(Number(v)) ? `${(Number(v) * 100).toFixed(2)}%` : 'Not evaluated')
const fmtNum = (v, digits = 4) => (v != null && !Number.isNaN(Number(v)) ? Number(v).toFixed(digits) : 'Not evaluated')

const RESEARCH_TABS = [
  { id: 'classifier', label: 'Document Classifier', icon: Brain },
  { id: 'extraction', label: 'OCR & Extraction', icon: Cpu },
  { id: 'storage', label: 'Datasets & Storage', icon: HardDrive },
  { id: 'rvlcdip', label: 'RVL-CDIP Experiments', icon: BarChart2 },
]

export default function MLResearch() {
  const queryClient = useQueryClient()
  const [activeTab, setActiveTab] = useState('classifier')
  const [cleanupMsg, setCleanupMsg] = useState(null)

  const { data: overview, isLoading, isError, error, refetch } = useQuery({
    queryKey: ['ml-evaluation-overview'],
    queryFn: () => api.getEvaluationOverview(),
  })
  const { data: modelComparison } = useQuery({
    queryKey: ['model-comparison'],
    queryFn: () => api.getModelComparison(),
  })
  const { data: rvlData } = useQuery({
    queryKey: ['rvl-cdip-overview'],
    queryFn: () => api.getRvlCdipOverview(),
  })

  const cleanupMutation = useMutation({
    mutationFn: () => api.cleanupDatasetTemp(false),
    onSuccess: (res) => {
      setCleanupMsg(`Freed ${res.freed_mb ?? 0} MB from temporary download shards. Source datasets, annotations, models, and user uploads remain protected.`)
      queryClient.invalidateQueries({ queryKey: ['ml-evaluation-overview'] })
    },
  })

  const rvlChartExperiments = useMemo(() => {
    const exps = rvlData?.experiments_comparison?.experiments || []
    return exps.map((e) => ({
      name: e.architecture || e.experiment_id,
      valAccuracy: e.best_val_accuracy != null ? Number((e.best_val_accuracy * 100).toFixed(2)) : 0,
      valMacroF1: e.val_macro_f1 != null ? Number((e.val_macro_f1 * 100).toFixed(2)) : 0,
    }))
  }, [rvlData])

  if (isLoading) {
    return (
      <div className="single-screen-tab-wrapper" style={{ maxWidth: 1240, width: '100%', margin: '0 auto' }}>
        <LoadingSkeleton cards={5} rows={5} />
      </div>
    )
  }

  if (isError && !overview) {
    return (
      <div className="single-screen-tab-wrapper" style={{ maxWidth: 1240, width: '100%', margin: '0 auto' }}>
        <ErrorState title="Could not load ML evaluation overview" message={error?.message} onRetry={refetch} />
      </div>
    )
  }

  const comp = overview?.comprehensive_evaluation
  const cls24 = overview?.classification_24
  const ocr = comp?.ocr_metrics
  const fieldExt = comp?.field_extraction_metrics
  const msMetrics = comp?.marksheet_extraction_metrics
  const e2e = comp?.end_to_end_metrics
  const registry = overview?.model_registry || []
  const taskRegistry = overview?.task_registry || []
  const dsReport = overview?.dataset_storage_report
  const storageAudit = dsReport?.storage_audit
  const verificationList = dsReport?.verification?.results || []
  const acquiredMap = dsReport?.acquired_datasets || {}
  const validationMap = dsReport?.validation || {}
  const synCorpus = dsReport?.synthetic_corpus
  const splitManifest = dsReport?.split_manifest
  const pubCandidates = overview?.public_datasets?.candidates || []
  const allDatasetRows = verificationList.length > 0 ? verificationList : pubCandidates
  const allRegistryRows = [...registry, ...taskRegistry]

  return (
    <div style={{ maxWidth: 1240, width: '100%', height: '100%', overflowY: 'auto', margin: '0 auto', paddingBottom: '28px', paddingRight: '4px' }}>
      <PageHeader
        kicker="MLOps & Empirical Evaluation Lab"
        title="Model & Pipeline"
        emphasis="Benchmarks"
        subtitle="Measured metrics loaded exclusively from held-out evaluation runs, dataset manifests, and versioned model registries."
        tabs={
          <LuxuryTabBar
            tabs={RESEARCH_TABS}
            activeId={activeTab}
            onChange={setActiveTab}
            layoutId="mlLabSectionTab"
            variant="pill"
            size="sm"
          />
        }
      />

      <AnimatedContent key={`ml-tab-${activeTab}`} trigger="mount" distance={14} duration={0.4}>
        {/* TAB 1: 24-CLASS DOCUMENT CLASSIFIER & REGISTRY */}
        {activeTab === 'classifier' && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}>
            <SpotlightCard className="glass-panel" style={{ padding: '18px 22px' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '12px', flexWrap: 'wrap', gap: '10px' }}>
                <div>
                  <h2 className="luxury-serif" style={{ fontSize: '1.25rem', fontWeight: 700, margin: 0, color: 'var(--text-primary)' }}>
                    {cls24?.model_name || '24-Category Layout + Text Document Classifier'}
                  </h2>
                  <span style={{ fontSize: '0.75rem', color: 'var(--text-tertiary)' }}>
                    Version: {cls24?.model_version || 'Not evaluated'} • Evaluated: {cls24?.evaluated_at || 'Not evaluated'}
                  </span>
                </div>
                {cls24?.dataset_splits && (
                  <span className="glass-pill" style={{ fontSize: '0.72rem', fontFamily: 'var(--font-mono)' }}>
                    Splits: Train {cls24.dataset_splits.train} / Val {cls24.dataset_splits.val} / Test {cls24.dataset_splits.test}
                  </span>
                )}
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(175px, 1fr))', gap: '10px' }}>
                <MetricStripCard label="Overall Test Accuracy" value={fmtPct(cls24?.metrics?.accuracy)} animateNumber={false} icon={CheckCircle2} sublabel="Held-out test split" />
                <MetricStripCard label="Macro F1" value={fmtNum(cls24?.metrics?.macro_f1)} animateNumber={false} icon={Brain} sublabel={`Precision: ${fmtNum(cls24?.metrics?.macro_precision)}`} />
                <MetricStripCard label="Weighted F1" value={fmtNum(cls24?.metrics?.weighted_f1)} animateNumber={false} icon={Layers} sublabel={`Recall: ${fmtNum(cls24?.metrics?.macro_recall)}`} />
                <MetricStripCard label="Synthetic Visual Acc" value={fmtPct(cls24?.metrics?.synthetic_visual_test_accuracy)} animateNumber={false} icon={Cpu} sublabel="Template-disjoint split" />
                <MetricStripCard label="CAPCC Corpus Acc" value={fmtPct(cls24?.metrics?.capcc_test_accuracy)} animateNumber={false} icon={FlaskConical} sublabel="11-class cert corpus" />
              </div>
            </SpotlightCard>

            {/* Versioned Model & Task-Pipeline Registry */}
            <div className="ui-editorial-surface" style={{ padding: '16px 20px' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '10px' }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                  <Database size={16} style={{ color: 'var(--brand-emerald)' }} />
                  <h2 className="luxury-serif" style={{ fontSize: '1.15rem', fontWeight: 700, margin: 0, color: 'var(--text-primary)' }}>
                    Versioned Model &amp; Task Registry
                  </h2>
                </div>
                {modelComparison && typeof modelComparison === 'object' && Object.keys(modelComparison).length > 0 && (
                  <span style={{ fontFamily: 'var(--font-mono)', fontSize: '0.68rem', color: 'var(--text-tertiary)' }}>
                    Baseline: model_comparison.json loaded
                  </span>
                )}
              </div>

              <DataTable
                rows={allRegistryRows}
                rowKey={(m, i) => `${m.model_name}-${i}`}
                emptyText="No models registered yet."
                columns={[
                  {
                    key: 'model_name',
                    label: 'Model',
                    render: (m) => (
                      <div>
                        <div style={{ fontWeight: 700, color: 'var(--text-primary)' }}>
                          {m.task ? `[${m.task}] ` : ''}{m.model_name}
                        </div>
                        <div style={{ fontSize: '0.72rem', color: 'var(--text-tertiary)' }}>{m.architecture}</div>
                      </div>
                    ),
                  },
                  {
                    key: 'version',
                    label: 'Version',
                    render: (m) => <span style={{ fontFamily: 'var(--font-mono)' }}>v{m.model_version || '1.0'}</span>,
                  },
                  {
                    key: 'metrics',
                    label: 'Measured Metrics',
                    render: (m) => (
                      <span style={{ fontFamily: 'var(--font-mono)', fontSize: '0.74rem', color: 'var(--brand-emerald)' }}>
                        {m.metrics?.accuracy != null
                          ? `Acc: ${fmtPct(m.metrics.accuracy)} | Macro-F1: ${fmtNum(m.metrics.macro_f1)}`
                          : m.metrics
                            ? Object.entries(m.metrics).slice(0, 2).map(([k, v]) => `${k}: ${typeof v === 'object' ? JSON.stringify(v) : v}`).join(' | ')
                            : 'Not evaluated'}
                      </span>
                    ),
                  },
                  {
                    key: 'status',
                    label: 'Status',
                    render: (m) => (
                      <span className="glass-pill" style={{ fontSize: '0.7rem', color: (m.evaluation_status || m.status || '').includes('completed') || m.evaluation_status === 'evaluated' ? 'var(--brand-emerald)' : 'var(--brand-amber)' }}>
                        {m.evaluation_status || m.status || 'Unknown'}
                      </span>
                    ),
                  },
                ]}
              />
            </div>
          </div>
        )}

        {/* TAB 2: OCR, FIELD EXTRACTION & MARKSHEET BENCHMARKS */}
        {activeTab === 'extraction' && (
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(360px, 1fr))', gap: '12px' }}>
            <SpotlightCard className="glass-panel" style={{ padding: '18px 20px' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '8px', marginBottom: '12px' }}>
                <Cpu size={17} style={{ color: 'var(--brand-emerald)' }} />
                <h3 className="luxury-serif" style={{ fontSize: '1.15rem', fontWeight: 700, margin: 0 }}>
                  OCR Recognition ({ocr?.engine || 'Not evaluated'})
                </h3>
              </div>
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '10px', marginBottom: '10px' }}>
                <MetricStripCard label="Character Error Rate" value={fmtPct(ocr?.avg_cer)} animateNumber={false} sublabel="CER lower is better" />
                <MetricStripCard label="Word Error Rate" value={fmtPct(ocr?.avg_wer)} animateNumber={false} sublabel="WER lower is better" />
              </div>
              <div style={{ fontSize: '0.76rem', color: 'var(--text-tertiary)' }}>
                Evaluated on {ocr?.samples_evaluated ?? 0} degraded scan images against native PDF reference ground truth.
              </div>
            </SpotlightCard>

            <SpotlightCard className="glass-panel" style={{ padding: '18px 20px' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '8px', marginBottom: '12px' }}>
                <Layers size={17} style={{ color: 'var(--brand-emerald)' }} />
                <h3 className="luxury-serif" style={{ fontSize: '1.15rem', fontWeight: 700, margin: 0 }}>
                  Schema Field Extraction
                </h3>
              </div>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: '8px', marginBottom: '10px' }}>
                <MetricStripCard label="Precision" value={fmtPct(fieldExt?.exact_precision)} animateNumber={false} />
                <MetricStripCard label="Recall" value={fmtPct(fieldExt?.exact_recall)} animateNumber={false} />
                <MetricStripCard label="F1 Score" value={fmtNum(fieldExt?.f1)} animateNumber={false} />
              </div>
              <div style={{ fontSize: '0.75rem', color: 'var(--text-tertiary)' }}>
                Missing-field rate: {fmtPct(fieldExt?.missing_field_rate)} • False extraction rate: {fmtPct(fieldExt?.false_extraction_rate)} ({fieldExt?.total_gt_fields ?? 0} GT fields)
              </div>
            </SpotlightCard>

            <div className="ui-editorial-surface" style={{ padding: '18px 20px' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '8px', marginBottom: '12px' }}>
                <FlaskConical size={17} style={{ color: 'var(--brand-emerald)' }} />
                <h3 className="luxury-serif" style={{ fontSize: '1.15rem', fontWeight: 700, margin: 0 }}>
                  Marksheet Table Reconstruction ({msMetrics?.total_subject_rows ?? 0} rows)
                </h3>
              </div>
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '8px', fontSize: '0.8rem' }}>
                <div style={{ padding: '8px 10px', borderRadius: '8px', background: 'var(--glass-pill)' }}>Subject Code Acc: <strong>{fmtPct(msMetrics?.subject_code_accuracy)}</strong></div>
                <div style={{ padding: '8px 10px', borderRadius: '8px', background: 'var(--glass-pill)' }}>Subject Name Acc: <strong>{fmtPct(msMetrics?.subject_name_accuracy)}</strong></div>
                <div style={{ padding: '8px 10px', borderRadius: '8px', background: 'var(--glass-pill)' }}>Internal Marks Acc: <strong>{fmtPct(msMetrics?.internal_mark_accuracy)}</strong></div>
                <div style={{ padding: '8px 10px', borderRadius: '8px', background: 'var(--glass-pill)' }}>External Marks Acc: <strong>{fmtPct(msMetrics?.external_mark_accuracy)}</strong></div>
                <div style={{ padding: '8px 10px', borderRadius: '8px', background: 'var(--glass-pill)' }}>Total Marks Acc: <strong>{fmtPct(msMetrics?.total_mark_accuracy)}</strong></div>
                <div style={{ padding: '8px 10px', borderRadius: '8px', background: 'var(--glass-pill)' }}>Grade Acc: <strong>{fmtPct(msMetrics?.grade_accuracy)}</strong></div>
                <div style={{ padding: '8px 10px', borderRadius: '8px', background: 'var(--glass-pill)' }}>Row Association: <strong>{fmtPct(msMetrics?.subject_to_marks_association_accuracy)}</strong></div>
                <div style={{ padding: '8px 10px', borderRadius: '8px', background: 'var(--glass-pill)' }}>SGPA Acc: <strong>{fmtPct(msMetrics?.sgpa_accuracy)}</strong></div>
              </div>
            </div>

            <div className="ui-editorial-surface" style={{ padding: '18px 20px' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '8px', marginBottom: '12px' }}>
                <CheckCircle2 size={17} style={{ color: 'var(--brand-emerald)' }} />
                <h3 className="luxury-serif" style={{ fontSize: '1.15rem', fontWeight: 700, margin: 0 }}>
                  End-to-End Scan Pipeline
                </h3>
              </div>
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '8px', fontSize: '0.8rem' }}>
                <div style={{ padding: '10px', borderRadius: '8px', background: 'var(--glass-pill)' }}>Scan Routing Acc: <strong>{fmtPct(e2e?.scan_classification_accuracy)}</strong></div>
                <div style={{ padding: '10px', borderRadius: '8px', background: 'var(--glass-pill)' }}>Avg Latency: <strong>{e2e?.avg_latency_ms != null ? `${e2e.avg_latency_ms} ms` : 'Not evaluated'}</strong></div>
                <div style={{ padding: '10px', borderRadius: '8px', background: 'var(--glass-pill)' }}>Manual Review Rate: <strong>{fmtPct(e2e?.manual_review_rate)}</strong></div>
                <div style={{ padding: '10px', borderRadius: '8px', background: 'var(--glass-pill)' }}>Failure Rate: <strong>{fmtPct(e2e?.failure_rate)}</strong></div>
              </div>
            </div>
          </div>
        )}

        {/* TAB 3: DATASET VERIFICATION & CENTRALIZED STORAGE BUDGET */}
        {activeTab === 'storage' && (
          <SpotlightCard className="glass-panel" style={{ padding: '18px 22px', display: 'flex', flexDirection: 'column', gap: '14px' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '10px' }}>
              <div>
                <h2 className="luxury-serif" style={{ fontSize: '1.22rem', fontWeight: 700, margin: 0, color: 'var(--text-primary)' }}>
                  Dataset Storage Governance (35 GB Target / 40 GB Hard Ceiling)
                </h2>
                <span style={{ fontSize: '0.75rem', color: 'var(--text-tertiary)' }}>
                  Model checkpoints and user uploads are tracked separately from the dataset storage allocation.
                </span>
              </div>
              <div style={{ display: 'flex', gap: '8px', alignItems: 'center', flexWrap: 'wrap' }}>
                {storageAudit && (
                  <span className="glass-pill" style={{ fontFamily: 'var(--font-mono)', fontSize: '0.72rem' }}>
                    {storageAudit.dataset_used_gb} GB / {storageAudit.hard_max_gb} GB ({storageAudit.utilization_pct_of_hard_limit}%)
                  </span>
                )}
                <SpecularButton
                  variant="ghost"
                  size="xs"
                  onClick={() => cleanupMutation.mutate()}
                  disabled={cleanupMutation.isPending}
                  style={{ fontSize: '0.74rem', padding: '6px 12px' }}
                >
                  <Trash2 size={13} /> {cleanupMutation.isPending ? 'Cleaning...' : 'Clean Temp Shards'}
                </SpecularButton>
              </div>
            </div>

            {cleanupMsg && (
              <div style={{ padding: '10px 14px', borderRadius: '10px', background: 'rgba(94, 190, 151, 0.12)', border: '1px solid var(--glass-border-accent)', fontSize: '0.78rem', color: 'var(--brand-emerald)' }}>
                {cleanupMsg}
              </div>
            )}

            {storageAudit && (
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))', gap: '10px' }}>
                <MetricStripCard label="Dataset Storage Used" value={`${storageAudit.dataset_used_gb} GB`} animateNumber={false} icon={HardDrive} sublabel={`Status: ${storageAudit.status}`} />
                <MetricStripCard label="Remaining Safe Capacity" value={`${storageAudit.remaining_safe_gb} GB`} animateNumber={false} icon={Database} sublabel={`Margin: ${storageAudit.safety_margin_gb} GB reserved`} />
                <MetricStripCard label="Models & Hub Cache" value={`${storageAudit.separate_accounting?.models_checkpoints_and_hub_gb ?? 0} GB`} animateNumber={false} icon={Cpu} sublabel={`Disk free: ${storageAudit.disk?.disk_free_gb ?? 'N/A'} GB`} />
                <MetricStripCard
                  label="Split Leakage Audit"
                  value={splitManifest?.leakage_audit?.leakage_free ? 'Leakage-Free' : 'Not audited'}
                  animateNumber={false}
                  icon={ShieldCheck}
                  sublabel={`Tr ${splitManifest?.counts?.train ?? 0} / Va ${splitManifest?.counts?.validation ?? 0} / Te ${splitManifest?.counts?.test ?? 0}`}
                />
              </div>
            )}

            {synCorpus?.total_samples > 0 && (
              <div style={{ fontSize: '0.8rem', color: 'var(--text-secondary)' }}>
                Synthetic Indian Corpus: <strong>{synCorpus.dataset_name}</strong> — {synCorpus.total_samples} documents ({synCorpus.disk_mb} MB) across {(synCorpus.categories || []).length} categories.
              </div>
            )}

            <DataTable
              rows={allDatasetRows}
              rowKey={(c, idx) => c.key || c.name || c.repo_id || idx}
              emptyText="No datasets indexed in verification manifest."
              columns={[
                { key: 'name', label: 'Dataset', render: (c) => <strong style={{ color: 'var(--text-primary)' }}>{c.display_name || c.name}</strong> },
                { key: 'source', label: 'Verified Source', render: (c) => <span style={{ fontFamily: 'var(--font-mono)', fontSize: '0.73rem' }}>{c.verified_source || c.repo_id}</span> },
                { key: 'license', label: 'License', render: (c) => c.license || 'See Hub' },
                {
                  key: 'budget',
                  label: 'Budget / Used',
                  render: (c) => {
                    const acq = acquiredMap[c.key || c.name]
                    return (
                      <span style={{ fontFamily: 'var(--font-mono)', fontSize: '0.74rem' }}>
                        {c.planned_budget_gb != null ? `${c.planned_budget_gb} GB` : 'N/A'} / {acq?.processed_mb != null ? `${acq.processed_mb} MB` : '0 MB'}
                      </span>
                    )
                  },
                },
                {
                  key: 'samples',
                  label: 'Samples',
                  render: (c) => {
                    const acq = acquiredMap[c.key || c.name]
                    return (
                      <span style={{ fontFamily: 'var(--font-mono)', fontSize: '0.72rem' }}>
                        {acq ? `${acq.sample_count} (${JSON.stringify(acq.splits || {})})` : JSON.stringify(c.imported_counts || {})}
                      </span>
                    )
                  },
                },
                {
                  key: 'validation',
                  label: 'Audit',
                  render: (c) => {
                    const val = validationMap[c.key || c.name]
                    return (
                      <span style={{ fontSize: '0.73rem', fontWeight: 700, color: val?.validation_status === 'PASS' ? 'var(--brand-emerald)' : 'var(--text-tertiary)' }}>
                        {val?.validation_status || 'N/A'}
                      </span>
                    )
                  },
                },
                {
                  key: 'status',
                  label: 'Status',
                  render: (c) => {
                    const acq = acquiredMap[c.key || c.name]
                    const label = acq?.download_status || c.verification_status || c.import_status
                    const ok = String(label || '').includes('Downloaded') || c.import_status === 'IMPORTED'
                    return (
                      <span className="glass-pill" style={{ fontSize: '0.7rem', color: ok ? 'var(--brand-emerald)' : 'var(--brand-amber)' }}>
                        {label}
                      </span>
                    )
                  },
                },
              ]}
            />
          </SpotlightCard>
        )}

        {/* TAB 4: RVL-CDIP 16-CLASS EXPERIMENTS & CHARTS */}
        {activeTab === 'rvlcdip' && (
          rvlData ? (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}>
              <SpotlightCard className="glass-panel" style={{ padding: '18px 22px' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '12px', flexWrap: 'wrap', gap: '8px' }}>
                  <div>
                    <h2 className="luxury-serif" style={{ fontSize: '1.22rem', fontWeight: 700, margin: 0, color: 'var(--text-primary)' }}>
                      RVL-CDIP Visual Document Classifier (16 Categories)
                    </h2>
                    <span style={{ fontSize: '0.75rem', color: 'var(--text-tertiary)' }}>
                      Source: {rvlData.dataset_manifest?.source || 'Not acquired'} • Version: {rvlData.production_meta?.model_version || 'Not promoted'}
                    </span>
                  </div>
                  {rvlData.production_meta && (
                    <span className="glass-pill" style={{ fontSize: '0.73rem', color: 'var(--brand-emerald)' }}>
                      Deployed: {rvlData.production_meta.architecture} ({rvlData.production_meta.dependencies?.gpu_name || 'CPU'})
                    </span>
                  )}
                </div>

                {rvlData.dataset_manifest && (
                  <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(175px, 1fr))', gap: '10px', marginBottom: '14px' }}>
                    <MetricStripCard label="Downloaded Samples" value={rvlData.dataset_manifest.total_samples} icon={Database} sublabel={`Tr ${rvlData.dataset_manifest.split_totals?.train ?? 0} / Va ${rvlData.dataset_manifest.split_totals?.validation ?? 0} / Te ${rvlData.dataset_manifest.split_totals?.test ?? 0}`} />
                    <MetricStripCard label="RVL-CDIP Storage" value={`${rvlData.dataset_manifest.storage_used_gb} GB`} animateNumber={false} icon={HardDrive} sublabel={`Budget: ${rvlData.dataset_manifest.allocated_budget_gb} GB`} />
                    <MetricStripCard label="Final Test Accuracy" value={fmtPct(rvlData.final_report?.final_test_evaluation?.accuracy)} animateNumber={false} icon={CheckCircle2} sublabel={`Top-2: ${fmtPct(rvlData.final_report?.final_test_evaluation?.top2_accuracy)}`} />
                    <MetricStripCard label="Macro / Weighted F1" value={`${fmtNum(rvlData.final_report?.final_test_evaluation?.macro_f1)} / ${fmtNum(rvlData.final_report?.final_test_evaluation?.weighted_f1)}`} animateNumber={false} icon={Brain} sublabel={`ECE: ${fmtNum(rvlData.final_report?.final_test_evaluation?.expected_calibration_error)}`} />
                  </div>
                )}

                {rvlChartExperiments.length > 0 && (
                  <div className="ui-editorial-surface" style={{ padding: '14px 16px', marginBottom: '14px' }}>
                    <div style={{ fontSize: '0.82rem', fontWeight: 700, color: 'var(--text-primary)', marginBottom: '8px' }}>
                      Experiment Validation Comparison (%)
                    </div>
                    <ResponsiveContainer width="100%" height={200}>
                      <BarChart data={rvlChartExperiments} margin={{ top: 6, right: 14, left: -12, bottom: 4 }}>
                        <CartesianGrid strokeDasharray="3 3" stroke="var(--glass-border)" />
                        <XAxis dataKey="name" stroke="var(--text-muted)" fontSize={11} />
                        <YAxis stroke="var(--text-muted)" fontSize={10} domain={[0, 100]} />
                        <Tooltip contentStyle={{ background: 'var(--glass-elevated)', borderColor: 'var(--glass-border-light)', borderRadius: 10, fontSize: '0.78rem' }} />
                        <Bar dataKey="valAccuracy" name="Val Accuracy %" fill="#5EBE97" radius={[5, 5, 0, 0]} isAnimationActive={false} />
                        <Bar dataKey="valMacroF1" name="Val Macro F1 %" fill="#2E7D5B" radius={[5, 5, 0, 0]} isAnimationActive={false} />
                      </BarChart>
                    </ResponsiveContainer>
                  </div>
                )}

                <DataTable
                  rows={rvlData.experiments_comparison?.experiments || []}
                  rowKey={(ex) => ex.experiment_id}
                  emptyText="No RVL-CDIP experiments recorded."
                  columns={[
                    { key: 'id', label: 'Experiment ID', render: (ex) => <span style={{ fontFamily: 'var(--font-mono)', fontSize: '0.74rem' }}>{ex.experiment_id}</span> },
                    { key: 'arch', label: 'Architecture', render: (ex) => <strong style={{ color: 'var(--text-primary)' }}>{ex.architecture}</strong> },
                    { key: 'dataset', label: 'Dataset', render: (ex) => `${ex.dataset_version} (${ex.train_images})` },
                    { key: 'valAcc', label: 'Val Acc', render: (ex) => <strong>{fmtPct(ex.best_val_accuracy)}</strong> },
                    { key: 'valF1', label: 'Val Macro F1', render: (ex) => <strong style={{ color: 'var(--brand-emerald)' }}>{fmtNum(ex.val_macro_f1)}</strong> },
                    { key: 'lat', label: 'Latency', render: (ex) => `${ex.inference_ms_per_image} ms` },
                    { key: 'size', label: 'Size', render: (ex) => `${ex.checkpoint_size_mb} MB` },
                    {
                      key: 'status',
                      label: 'Role',
                      render: (ex) => {
                        const isWinner = ex.experiment_id === rvlData.experiments_comparison?.selected_experiment
                        return (
                          <span className="glass-pill" style={{ fontSize: '0.7rem', color: isWinner ? 'var(--brand-emerald)' : 'var(--text-secondary)' }}>
                            {isWinner ? 'Selected / Deployed' : 'Candidate'}
                          </span>
                        )
                      },
                    },
                  ]}
                />
              </SpotlightCard>

              {rvlData.final_report?.selected_experiment && (
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(300px, 1fr))', gap: '12px' }}>
                  <div className="ui-editorial-surface" style={{ padding: '12px' }}>
                    <div style={{ fontSize: '0.76rem', fontWeight: 600, marginBottom: 8, color: 'var(--text-secondary)' }}>
                      Training Curves ({rvlData.final_report.selected_experiment})
                    </div>
                    <img src={api.getRvlCdipChartUrl(rvlData.final_report.selected_experiment, 'training_curves.png')} alt="Training curves" style={{ width: '100%', borderRadius: 8 }} />
                  </div>
                  <div className="ui-editorial-surface" style={{ padding: '12px' }}>
                    <div style={{ fontSize: '0.76rem', fontWeight: 600, marginBottom: 8, color: 'var(--text-secondary)' }}>
                      Held-Out Test Confusion Matrix
                    </div>
                    <img src={api.getRvlCdipChartUrl(rvlData.final_report.selected_experiment, 'test_confusion_matrix.png')} alt="Confusion matrix" style={{ width: '100%', borderRadius: 8 }} />
                  </div>
                  <div className="ui-editorial-surface" style={{ padding: '12px' }}>
                    <div style={{ fontSize: '0.76rem', fontWeight: 600, marginBottom: 8, color: 'var(--text-secondary)' }}>
                      Per-Class F1 (Test Split)
                    </div>
                    <img src={api.getRvlCdipChartUrl(rvlData.final_report.selected_experiment, 'test_per_class_f1.png')} alt="Per-class F1" style={{ width: '100%', borderRadius: 8 }} />
                  </div>
                </div>
              )}
            </div>
          ) : (
            <EmptyState icon={BarChart2} title="RVL-CDIP experiment report not evaluated yet" description="Run the RVL-CDIP training pipeline to populate validation curves and test confusion matrices." />
          )
        )}
      </AnimatedContent>
    </div>
  )
}
