/**
 * CertiNexus AI — Shared Midnight Emerald Auth Template Showcase Panel
 * Mirrors the split-card floating GlassSurface widget layout for Login & Register.
 */

import { X, ShieldCheck, Cpu, Sparkles, CheckCircle2, FileCheck2, Layers } from 'lucide-react'
import { useTheme } from '../../context/ThemeContext.jsx'
import GlassSurface from '../common/GlassSurface.jsx'
import SpecularButton from '../common/SpecularButton.jsx'
import AnimatedContent from '../common/AnimatedContent.jsx'
import FadeContent from '../common/FadeContent.jsx'

const PIPELINE_STEPS = [
  { day: 'OCR', num: '01' },
  { day: 'LAY', num: '02' },
  { day: 'TBL', num: '03' },
  { day: 'CLS', num: '04', active: true },
  { day: 'SCH', num: '05' },
  { day: 'VRF', num: '06' },
  { day: 'SYN', num: '07' },
]

export default function AuthShowcasePanel({ mode = 'login', onClose }) {
  const { isDark } = useTheme()
  const isRegister = mode === 'register'

  return (
    <div
      className="auth-showcase-panel"
      style={{
        position: 'relative',
        borderRadius: '24px',
        overflow: 'hidden',
        minHeight: '540px',
        height: '100%',
        display: 'flex',
        flexDirection: 'column',
        justifyContent: 'space-between',
        padding: '22px',
        background: isDark
          ? 'linear-gradient(145deg, #0E3B2E 0%, #071D16 55%, #174D38 100%)'
          : 'linear-gradient(145deg, #174D38 0%, #0E3B2E 58%, #2E7D5B 100%)',
        border: isDark ? '1px solid rgba(94, 190, 151, 0.28)' : '1px solid rgba(214, 247, 232, 0.35)',
        boxShadow: 'inset 0 1px 0 rgba(214, 247, 232, 0.22), 0 24px 48px -20px rgba(7, 29, 22, 0.7)',
      }}
    >
      {/* Ambient Emerald Lighting & Architectural Blueprint Mesh */}
      <div
        aria-hidden="true"
        style={{
          position: 'absolute',
          inset: 0,
          pointerEvents: 'none',
          background: `
            radial-gradient(circle 280px at 82% 24%, rgba(94, 190, 151, 0.36), transparent 70%),
            radial-gradient(circle 320px at 18% 82%, rgba(46, 125, 91, 0.42), transparent 72%),
            radial-gradient(circle 220px at 50% 48%, rgba(214, 247, 232, 0.12), transparent 75%)
          `,
        }}
      />
      <div
        aria-hidden="true"
        style={{
          position: 'absolute',
          inset: 0,
          pointerEvents: 'none',
          opacity: 0.22,
          backgroundImage:
            'linear-gradient(to right, rgba(214, 247, 232, 0.18) 1px, transparent 1px), linear-gradient(to bottom, rgba(214, 247, 232, 0.18) 1px, transparent 1px)',
          backgroundSize: '42px 42px',
          maskImage: 'radial-gradient(circle at 60% 45%, black 25%, transparent 80%)',
          WebkitMaskImage: 'radial-gradient(circle at 60% 45%, black 25%, transparent 80%)',
        }}
      />

      {/* Top Row: Stacked Event/Status Cards + Circular Close Action */}
      <div style={{ position: 'relative', zIndex: 2, display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: '12px' }}>
        <AnimatedContent trigger="mount" distance={18} duration={0.55} style={{ position: 'relative', maxWidth: '250px' }}>
          {/* Offset Secondary Shadow Pill Underneath */}
          <div
            style={{
              position: 'absolute',
              top: '44px',
              left: '16px',
              right: '-14px',
              padding: '10px 14px',
              borderRadius: '14px',
              background: 'rgba(7, 29, 22, 0.84)',
              border: '1px solid rgba(94, 190, 151, 0.22)',
              backdropFilter: 'blur(14px)',
              color: '#D6F7E8',
              fontSize: '0.72rem',
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center',
            }}
          >
            <span style={{ opacity: 0.85 }}>Schema-Verified Sync</span>
            <span style={{ color: '#5EBE97', fontWeight: 700 }}>Active</span>
          </div>

          {/* Primary Accent Pill */}
          <div
            style={{
              position: 'relative',
              zIndex: 2,
              padding: '12px 16px',
              borderRadius: '16px',
              background: 'linear-gradient(135deg, #5EBE97 0%, #D6F7E8 100%)',
              color: '#071D16',
              boxShadow: '0 14px 30px -10px rgba(7, 29, 22, 0.65)',
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '10px' }}>
              <span style={{ fontWeight: 700, fontSize: '0.78rem' }}>
                {isRegister ? 'Smart Portfolio Setup' : 'Document AI Pipeline'}
              </span>
              <span style={{ width: 6, height: 6, borderRadius: '50%', background: '#071D16' }} />
            </div>
            <div style={{ fontSize: '0.68rem', opacity: 0.78, marginTop: '2px', fontWeight: 500 }}>
              {isRegister ? '24 Categories • Auto Skill Graph' : 'LayoutLM + RapidOCR Ready'}
            </div>
          </div>
        </AnimatedContent>

        <SpecularButton
          variant="icon"
          onClick={onClose}
          tint="#D6F7E8"
          tintOpacity={0.92}
          textColor="#071D16"
          lineColor="#5EBE97"
          baseColor="#174D38"
          style={{ width: 34, height: 34 }}
          title="Return to Landing"
          aria-label="Close and return home"
        >
          <X size={16} />
        </SpecularButton>
      </div>

      {/* Center Feature Visual: Floating GlassSurface Bar + Overlapping Monogram Nodes */}
      <div style={{ position: 'relative', zIndex: 2, marginTop: '34px', display: 'flex', flexDirection: 'column', gap: '16px' }}>
        {/* Clustered Circular Credential Badges (Right Aligned) */}
        <FadeContent trigger="mount" effect="focus" duration={0.7} delay={0.1}>
          <div style={{ display: 'flex', justifyContent: 'flex-end', alignItems: 'center', paddingRight: '10px' }}>
            <div style={{ display: 'flex', alignItems: 'center' }}>
              {[
                { label: 'OCR', bg: 'linear-gradient(135deg, #5EBE97, #2E7D5B)', color: '#071D16' },
                { label: 'ML', bg: 'linear-gradient(135deg, #D6F7E8, #5EBE97)', color: '#071D16' },
                { label: 'ATS', bg: 'linear-gradient(135deg, #2E7D5B, #174D38)', color: '#D6F7E8' },
                { label: '98%', bg: 'linear-gradient(135deg, #174D38, #071D16)', color: '#5EBE97' },
              ].map((badge, i) => (
                <div
                  key={badge.label}
                  style={{
                    width: 42,
                    height: 42,
                    borderRadius: '50%',
                    background: badge.bg,
                    color: badge.color,
                    border: '2px solid rgba(214, 247, 232, 0.65)',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    fontSize: '0.68rem',
                    fontWeight: 800,
                    marginLeft: i === 0 ? 0 : '-10px',
                    boxShadow: '0 8px 18px rgba(7, 29, 22, 0.45)',
                  }}
                >
                  {badge.label}
                </div>
              ))}
            </div>
          </div>
        </FadeContent>

        {/* Signature Frosted GlassSurface 7-Stage Strip */}
        <AnimatedContent trigger="mount" distance={20} duration={0.6} delay={0.12}>
          <GlassSurface
            width="100%"
            height="auto"
            borderRadius={18}
            borderWidth={0.07}
            brightness={55}
            opacity={0.92}
            blur={14}
            displace={0.4}
            backgroundOpacity={0.22}
            saturation={1.25}
            distortionScale={-160}
            refraction
            renderer="auto"
            style={{ width: '100%' }}
          >
            <div
              style={{
                width: '100%',
                padding: '12px 14px',
                display: 'grid',
                gridTemplateColumns: 'repeat(7, 1fr)',
                gap: '4px',
                textAlign: 'center',
                color: '#D6F7E8',
              }}
            >
              {PIPELINE_STEPS.map((step) => (
                <div
                  key={step.day}
                  style={{
                    padding: '6px 2px',
                    borderRadius: '10px',
                    background: step.active ? 'rgba(94, 190, 151, 0.28)' : 'transparent',
                    border: step.active ? '1px solid rgba(214, 247, 232, 0.42)' : '1px solid transparent',
                  }}
                >
                  <div style={{ fontSize: '0.62rem', opacity: step.active ? 1 : 0.72, letterSpacing: '0.04em', fontWeight: 600 }}>
                    {step.day}
                  </div>
                  <div style={{ fontSize: '0.9rem', fontWeight: 800, marginTop: '2px', color: step.active ? '#D6F7E8' : 'rgba(214, 247, 232, 0.92)' }}>
                    {step.num}
                  </div>
                </div>
              ))}
            </div>
          </GlassSurface>
        </AnimatedContent>
      </div>

      {/* Bottom Floating Glass Intelligence Card */}
      <AnimatedContent trigger="mount" distance={20} duration={0.6} delay={0.2} style={{ position: 'relative', zIndex: 2, marginTop: '16px', maxWidth: '300px' }}>
        <GlassSurface
          width="100%"
          height="auto"
          borderRadius={20}
          borderWidth={0.07}
          brightness={55}
          opacity={0.94}
          blur={14}
          displace={0.4}
          backgroundOpacity={0.28}
          saturation={1.25}
          distortionScale={-160}
          refraction
          renderer="auto"
          style={{ width: '100%' }}
        >
          <div style={{ width: '100%', padding: '14px 16px', color: '#D6F7E8' }}>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '4px' }}>
              <span style={{ fontSize: '0.84rem', fontWeight: 700 }}>
                {isRegister ? 'Student Portfolio Vault' : 'Verified Academic Graph'}
              </span>
              <ShieldCheck size={15} style={{ color: '#5EBE97' }} />
            </div>
            <div style={{ fontSize: '0.7rem', color: 'rgba(214, 247, 232, 0.76)', marginBottom: '10px' }}>
              Marksheets • Certificates • Resumes • Attested Export
            </div>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                <span style={{ width: 24, height: 24, borderRadius: '50%', background: '#5EBE97', color: '#071D16', display: 'inline-flex', alignItems: 'center', justifyContent: 'center' }}>
                  <Cpu size={12} />
                </span>
                <span style={{ width: 24, height: 24, borderRadius: '50%', background: '#2E7D5B', color: '#D6F7E8', display: 'inline-flex', alignItems: 'center', justifyContent: 'center' }}>
                  <Layers size={12} />
                </span>
                <span style={{ width: 24, height: 24, borderRadius: '50%', background: '#D6F7E8', color: '#071D16', display: 'inline-flex', alignItems: 'center', justifyContent: 'center' }}>
                  <FileCheck2 size={12} />
                </span>
                <span style={{ width: 24, height: 24, borderRadius: '50%', background: '#174D38', color: '#5EBE97', display: 'inline-flex', alignItems: 'center', justifyContent: 'center' }}>
                  <Sparkles size={12} />
                </span>
              </div>
              <span style={{ display: 'inline-flex', alignItems: 'center', gap: '4px', fontSize: '0.68rem', color: '#5EBE97', fontWeight: 700 }}>
                <CheckCircle2 size={12} /> Cryptographic Ready
              </span>
            </div>
          </div>
        </GlassSurface>
      </AnimatedContent>
    </div>
  )
}
