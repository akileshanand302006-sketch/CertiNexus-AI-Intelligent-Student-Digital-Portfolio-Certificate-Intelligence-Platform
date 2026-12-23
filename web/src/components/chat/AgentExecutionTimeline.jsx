/**
 * CertiNexus AI — Collapsible Transparent Agent Execution Timeline
 * Displays concise step statuses (running, completed, awaiting_approval, failed, cancelled)
 * with Framer Motion transitions. Never exposes raw private chain-of-thought.
 */

import { useState } from 'react'
import { motion, AnimatePresence } from 'framer-motion'
import { CheckCircle2, Loader2, ShieldAlert, AlertTriangle, ChevronDown, ChevronRight, Cpu } from 'lucide-react'

const STEP_LABELS = {
  route_workflow: 'Routing Workflow',
  execute_tools: 'Executing Workspace Tools',
  hybrid_rag_retrieve: 'Retrieving Verified Sources',
  build_generative_ui: 'Preparing Interactive Cards',
  synthesize_and_cite: 'Grounded Synthesis & Citations',
}

export default function AgentExecutionTimeline({ steps = [], tools = [], defaultExpanded = false }) {
  const [open, setOpen] = useState(defaultExpanded)
  if (!steps.length && !tools.length) return null

  const activeRunning = steps.some((s) => s.status === 'running') || tools.some((t) => t.status === 'running')
  const awaitingApproval = steps.some((s) => s.status === 'awaiting_approval') || tools.some((t) => t.status === 'awaiting_approval')

  return (
    <div
      style={{
        borderRadius: '12px',
        border: '1px solid var(--border)',
        background: 'var(--surface-soft)',
        padding: '7px 11px',
        marginBottom: '10px',
      }}
    >
      <button
        type="button"
        onClick={() => setOpen((p) => !p)}
        style={{
          width: '100%',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: '8px',
          background: 'none',
          border: 'none',
          padding: 0,
          cursor: 'pointer',
          color: 'var(--text-1)',
          fontSize: '0.74rem',
          fontWeight: 700,
        }}
      >
        <span style={{ display: 'inline-flex', alignItems: 'center', gap: '6px' }}>
          {activeRunning ? (
            <Loader2 size={13} className="animate-spin" style={{ color: 'var(--primary)' }} />
          ) : awaitingApproval ? (
            <ShieldAlert size={13} style={{ color: 'var(--warn)' }} />
          ) : (
            <Cpu size={13} style={{ color: 'var(--primary)' }} />
          )}
          <span>
            {activeRunning
              ? 'Agent running verified workspace steps...'
              : awaitingApproval
                ? 'Awaiting your approval to proceed'
                : `Completed ${steps.length || 1} agent step(s) • ${tools.length} tool call(s)`}
          </span>
        </span>
        {open ? <ChevronDown size={13} /> : <ChevronRight size={13} />}
      </button>

      <AnimatePresence>
        {open && (
          <motion.div
            initial={{ height: 0, opacity: 0 }}
            animate={{ height: 'auto', opacity: 1 }}
            exit={{ height: 0, opacity: 0 }}
            transition={{ duration: 0.16 }}
            style={{ overflow: 'hidden' }}
          >
            <div style={{ display: 'flex', flexDirection: 'column', gap: '6px', paddingTop: '8px', borderTop: '1px solid var(--border-subtle)', marginTop: '7px' }}>
              {steps.map((s) => (
                <div
                  key={`${s.step_index}-${s.node_name}`}
                  style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '8px', fontSize: '0.73rem' }}
                >
                  <div style={{ display: 'flex', alignItems: 'center', gap: '7px', color: 'var(--text-2)' }}>
                    {s.status === 'running' ? (
                      <Loader2 size={12} className="animate-spin" style={{ color: 'var(--primary)' }} />
                    ) : s.status === 'awaiting_approval' ? (
                      <ShieldAlert size={12} style={{ color: 'var(--warn)' }} />
                    ) : s.status === 'failed' ? (
                      <AlertTriangle size={12} style={{ color: 'var(--danger)' }} />
                    ) : (
                      <CheckCircle2 size={12} style={{ color: 'var(--success)' }} />
                    )}
                    <span style={{ fontWeight: 600, color: 'var(--text-1)' }}>
                      {STEP_LABELS[s.node_name] || s.node_name}
                    </span>
                    <span style={{ color: 'var(--text-2)' }}>— {s.summary}</span>
                  </div>
                  {s.duration_ms > 0 && (
                    <span style={{ fontSize: '0.68rem', color: 'var(--text-3)', fontFamily: 'var(--font-code)' }}>
                      {Math.round(s.duration_ms)}ms
                    </span>
                  )}
                </div>
              ))}

              {tools.length > 0 && (
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: '5px', marginTop: '3px' }}>
                  {tools.map((t, idx) => (
                    <span
                      key={`${t.tool_name}-${idx}`}
                      style={{
                        fontSize: '0.68rem',
                        fontFamily: 'var(--font-code)',
                        padding: '2px 8px',
                        borderRadius: '999px',
                        background: 'var(--surface-2)',
                        border: '1px solid var(--border)',
                        color: 'var(--text-2)',
                      }}
                    >
                      {t.tool_name} ({t.status})
                    </span>
                  ))}
                </div>
              )}
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  )
}
