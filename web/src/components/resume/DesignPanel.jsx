/**
 * CertiNexus AI — FlowCV-Inspired 14-Section Customization Studio
 * Left vertical rail:
 *  1. Document   2. Templates  3. Layout    4. Font Size   5. Spacing
 *  6. Entries    7. Headings   8. Font      9. Colors     10. Header
 * 11. Photo     12. Links     13. Footer   14. Sections
 * Every setting updates both the Live Paper Preview and PDF Export engine 1:1.
 */

import { useState } from 'react'
import {
  FileText, LayoutTemplate, Columns, Type, MoveVertical, ListOrdered, Heading,
  Sparkles, Palette, PanelTop, Image as ImageIcon, Link2, PanelBottom, Layers,
  RotateCcw, Undo2, Redo2, Eye, EyeOff, ArrowUp, ArrowDown, Upload, Trash2, BookmarkPlus
} from 'lucide-react'
import { COLOR_PALETTE_PRESETS, FONT_OPTIONS, FONT_PAIRING_PRESETS } from './resumeConstants.js'
import ResumeDocumentPreview from './ResumeDocumentPreview.jsx'
import toast from 'react-hot-toast'

const NAV_ITEMS = [
  { id: 'document', label: 'Document', icon: FileText },
  { id: 'templates', label: 'Templates', icon: LayoutTemplate },
  { id: 'layout', label: 'Layout', icon: Columns },
  { id: 'font_size', label: 'Font Size', icon: Type },
  { id: 'spacing', label: 'Spacing', icon: MoveVertical },
  { id: 'entries', label: 'Entries', icon: ListOrdered },
  { id: 'headings', label: 'Headings', icon: Heading },
  { id: 'font', label: 'Font', icon: Sparkles },
  { id: 'colors', label: 'Colors', icon: Palette },
  { id: 'header', label: 'Header', icon: PanelTop },
  { id: 'photo', label: 'Photo', icon: ImageIcon },
  { id: 'links', label: 'Links', icon: Link2 },
  { id: 'footer', label: 'Footer', icon: PanelBottom },
  { id: 'sections', label: 'Sections', icon: Layers },
]

function StepperSlider({ label, value, min, max, step = 1, unit = '', onChange }) {
  const num = Number(value ?? min)
  const dec = () => onChange(Math.max(min, Number((num - step).toFixed(2))))
  const inc = () => onChange(Math.min(max, Number((num + step).toFixed(2))))
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '5px' }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.78rem' }}>
        <span style={{ color: 'var(--text-2)', fontWeight: 600 }}>{label}</span>
        <span style={{ color: 'var(--primary-hi)', fontWeight: 700, fontFamily: 'var(--font-code)' }}>{num}{unit}</span>
      </div>
      <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
        <button
          type="button"
          onClick={dec}
          style={{ width: '26px', height: '26px', borderRadius: '7px', background: 'var(--bg)', border: '1px solid var(--border)', color: 'var(--text-1)', cursor: 'pointer', fontWeight: 700 }}
        >
          −
        </button>
        <input
          type="range"
          min={min}
          max={max}
          step={step}
          value={num}
          onChange={(e) => onChange(Number(e.target.value))}
          style={{ flex: 1, accentColor: '#2E7D5B', cursor: 'pointer' }}
        />
        <button
          type="button"
          onClick={inc}
          style={{ width: '26px', height: '26px', borderRadius: '7px', background: 'var(--bg)', border: '1px solid var(--border)', color: 'var(--text-1)', cursor: 'pointer', fontWeight: 700 }}
        >
          +
        </button>
      </div>
    </div>
  )
}

function SegmentedChoice({ label, value, options, onChange }) {
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
      {label && <div style={{ fontSize: '0.76rem', color: 'var(--text-2)', fontWeight: 600 }}>{label}</div>}
      <div style={{ display: 'flex', gap: '6px', flexWrap: 'wrap' }}>
        {options.map((opt) => {
          const val = typeof opt === 'string' ? opt : opt.value
          const text = typeof opt === 'string' ? opt : opt.label
          const active = value === val
          return (
            <button
              key={val}
              type="button"
              onClick={() => onChange(val)}
              style={{
                flex: '1 1 auto',
                padding: '7px 10px',
                borderRadius: '9px',
                border: active ? '1.5px solid var(--primary)' : '1px solid var(--border)',
                background: active ? 'rgba(94, 190, 151, 0.16)' : 'var(--bg)',
                color: active ? 'var(--primary-hi)' : 'var(--text-2)',
                fontSize: '0.77rem',
                fontWeight: active ? 700 : 600,
                cursor: 'pointer',
              }}
            >
              {text}
            </button>
          )
        })}
      </div>
    </div>
  )
}

const fieldStyle = {
  width: '100%',
  padding: '8px 10px',
  borderRadius: '9px',
  background: 'var(--bg)',
  border: '1px solid var(--border)',
  color: 'var(--text-1)',
  fontSize: '0.82rem',
}

export default function DesignPanel({
  resume,
  templates = [],
  onUpdateDesign,
  onUpdatePageSize,
  onUpdateMeta,
  onUpdatePersonal,
  onUpdateSections,
  onSelectTemplate,
  onOpenTemplates,
  onResetDesign,
  onUndo,
  onRedo,
  canUndo = false,
  canRedo = false,
}) {
  const [section, setSection] = useState('document')
  const [customPresets, setCustomPresets] = useState(() => {
    try {
      return JSON.parse(localStorage.getItem('certinexus_custom_design_presets') || '[]')
    } catch {
      return []
    }
  })

  const design = resume?.design || {}
  const colors = design.colors || {}
  const typo = design.typography || {}
  const spacing = design.spacing || {}
  const fonts = design.fonts || {}
  const settings = resume?.settings || {}
  const personal = resume?.personal || {}
  const sections = [...(resume?.sections || [])].sort((a, b) => (a.display_order || 0) - (b.display_order || 0))

  const patchDesign = (patch) => onUpdateDesign({ ...design, ...patch })
  const patchNested = (key, patch) => onUpdateDesign({ ...design, [key]: { ...(design[key] || {}), ...patch } })
  const patchSettings = (patch) => onUpdateMeta?.({ settings: { ...settings, ...patch } })

  const activeTplDef = templates.find((t) => t.id === resume?.template_id)?.template_definition || null
  const handleResetCurrentSection = () => {
    if (!activeTplDef) {
      onResetDesign?.()
      return
    }
    if (section === 'layout') {
      patchDesign({
        layout_mode: activeTplDef.layout_mode,
        sidebar_side: activeTplDef.sidebar_side,
        sidebar_width: activeTplDef.sidebar_width,
        column_gap: activeTplDef.column_gap,
        spacing: {
          ...spacing,
          top_margin: activeTplDef.spacing?.top_margin ?? 14,
          bottom_margin: activeTplDef.spacing?.bottom_margin ?? 14,
          left_margin: activeTplDef.spacing?.left_margin ?? 15,
          right_margin: activeTplDef.spacing?.right_margin ?? 15,
        },
      })
    } else if (section === 'font_size' || section === 'spacing') {
      patchDesign({ typography: { ...(activeTplDef.typography || {}) }, spacing: { ...(activeTplDef.spacing || {}) } })
    } else if (section === 'font') {
      patchDesign({ fonts: { ...(activeTplDef.fonts || {}) } })
    } else if (section === 'colors') {
      patchDesign({ colors: { ...(activeTplDef.colors || {}) } })
    } else if (section === 'headings') {
      patchDesign({
        heading_style: activeTplDef.heading_style,
        heading_caps: activeTplDef.heading_caps,
        heading_weight: activeTplDef.heading_weight,
        show_dividers: activeTplDef.show_dividers,
        show_heading_icons: false,
      })
    } else if (section === 'entries') {
      patchDesign({
        entry_layout: activeTplDef.entry_layout,
        entry_subtitle_style: activeTplDef.entry_subtitle_style,
        bullet_style: activeTplDef.bullet_style,
        skills_display: activeTplDef.skills_display,
        entry_divider: activeTplDef.entry_divider,
      })
    } else if (section === 'header') {
      patchDesign({ header_layout: activeTplDef.header_layout })
    } else if (section === 'photo') {
      patchDesign({
        photo_shape: activeTplDef.photo_shape,
        photo_position: activeTplDef.photo_position,
        photo_size: activeTplDef.photo_size,
        photo_border: activeTplDef.photo_border,
      })
    } else {
      onResetDesign?.()
      return
    }
    toast.success(`Reset ${NAV_ITEMS.find((n) => n.id === section)?.label} settings to template default`)
  }

  const handlePhotoUpload = (e) => {
    const file = e.target.files?.[0]
    if (!file) return
    if (file.size > 2 * 1024 * 1024) {
      toast.error('Choose an image under 2 MB')
      return
    }
    const reader = new FileReader()
    reader.onload = () => {
      onUpdatePersonal?.({ ...personal, photo_url: reader.result, show_photo: true })
      toast.success('Profile photo updated')
    }
    reader.readAsDataURL(file)
  }

  const saveCustomPreset = () => {
    const name = `Preset ${customPresets.length + 1}`
    const next = [...customPresets, { id: `pre-${Date.now()}`, name, design }]
    setCustomPresets(next)
    localStorage.setItem('certinexus_custom_design_presets', JSON.stringify(next))
    toast.success(`Saved "${name}"`)
  }

  return (
    <div style={{ display: 'grid', gridTemplateColumns: '126px minmax(0, 1fr)', gap: '12px', alignItems: 'start' }}>
      {/* Left 14-item Customization Rail (docked inside non-overlapping left pane) */}
      <nav
        aria-label="Customization sections"
        style={{
          display: 'flex',
          flexDirection: 'column',
          gap: '2px',
          padding: '6px',
          borderRadius: '14px',
          background: 'var(--bg)',
          border: '1px solid var(--border)',
        }}
      >
        {NAV_ITEMS.map((item) => {
          const Icon = item.icon
          const active = section === item.id
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => setSection(item.id)}
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: '7px',
                padding: '7px 8px',
                borderRadius: '8px',
                border: 'none',
                borderLeft: active ? '2.5px solid var(--primary-hi)' : '2.5px solid transparent',
                background: active ? 'rgba(94, 190, 151, 0.14)' : 'transparent',
                color: active ? 'var(--primary-hi)' : 'var(--text-2)',
                fontSize: '0.76rem',
                fontWeight: active ? 700 : 500,
                cursor: 'pointer',
                textAlign: 'left',
              }}
            >
              <Icon size={13} />
              <span>{item.label}</span>
            </button>
          )
        })}
      </nav>

      {/* Right Active Settings Card + Template Switcher Card */}
      <div style={{ display: 'flex', flexDirection: 'column', gap: '12px', minWidth: 0 }}>
        {/* Active Settings Group */}
        <div style={{ background: 'var(--bg)', border: '1px solid var(--border)', borderRadius: '14px', padding: '14px', display: 'flex', flexDirection: 'column', gap: '12px' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <h3 style={{ margin: 0, fontSize: '0.96rem', fontWeight: 800, color: 'var(--text-1)' }}>
              {NAV_ITEMS.find((n) => n.id === section)?.label} Settings
            </h3>
            <div style={{ display: 'flex', gap: '5px' }}>
              {onUndo && (
                <button type="button" onClick={onUndo} disabled={!canUndo} title="Undo" style={{ padding: '4px 7px', borderRadius: '7px', border: '1px solid var(--border)', background: 'transparent', color: 'var(--text-2)', opacity: canUndo ? 1 : 0.4, cursor: 'pointer' }}>
                  <Undo2 size={13} />
                </button>
              )}
              {onRedo && (
                <button type="button" onClick={onRedo} disabled={!canRedo} title="Redo" style={{ padding: '4px 7px', borderRadius: '7px', border: '1px solid var(--border)', background: 'transparent', color: 'var(--text-2)', opacity: canRedo ? 1 : 0.4, cursor: 'pointer' }}>
                  <Redo2 size={13} />
                </button>
              )}
              <button type="button" onClick={handleResetCurrentSection} title="Reset current customization tab" style={{ padding: '4px 8px', borderRadius: '7px', border: '1px solid var(--border)', background: 'transparent', color: 'var(--text-2)', fontSize: '0.72rem', fontWeight: 700, cursor: 'pointer' }}>
                Reset Tab
              </button>
              <button type="button" onClick={onResetDesign} title="Restore all template defaults" style={{ padding: '4px 8px', borderRadius: '7px', border: '1px solid var(--border)', background: 'transparent', color: 'var(--danger)', fontSize: '0.72rem', fontWeight: 700, cursor: 'pointer', display: 'inline-flex', alignItems: 'center', gap: '4px' }}>
                <RotateCcw size={12} /> Reset All
              </button>
            </div>
          </div>

          {/* 1. DOCUMENT */}
          {section === 'document' && (
            <>
              <div>
                <label style={{ fontSize: '0.75rem', fontWeight: 600, color: 'var(--text-2)', display: 'block', marginBottom: '4px' }}>Language</label>
                <select value={settings.language || 'English (US)'} onChange={(e) => patchSettings({ language: e.target.value })} style={fieldStyle}>
                  <option value="English (US)">English (US)</option>
                  <option value="English (UK)">English (UK)</option>
                  <option value="English (India)">English (India)</option>
                </select>
              </div>
              <div>
                <label style={{ fontSize: '0.75rem', fontWeight: 600, color: 'var(--text-2)', display: 'block', marginBottom: '4px' }}>Date Format</label>
                <select value={settings.date_format || 'MM/YYYY'} onChange={(e) => patchSettings({ date_format: e.target.value })} style={fieldStyle}>
                  <option value="MM/YYYY">MM/YYYY (11/2026)</option>
                  <option value="DD/MM/YYYY">DD/MM/YYYY</option>
                  <option value="MMM YYYY">MMM YYYY (Nov 2026)</option>
                  <option value="YYYY">Year Only (2026)</option>
                </select>
              </div>
              <SegmentedChoice
                label="Page Format"
                value={resume?.page_size || 'A4'}
                options={[{ value: 'A4', label: 'A4' }, { value: 'Letter', label: 'US Letter' }, { value: 'Legal', label: 'Legal' }]}
                onChange={(v) => onUpdatePageSize?.(v)}
              />
              <SegmentedChoice
                label="Measurement Units"
                value={settings.units || 'mm'}
                options={[{ value: 'mm', label: 'mm' }, { value: 'in', label: 'inches' }]}
                onChange={(v) => patchSettings({ units: v })}
              />
              <SegmentedChoice
                label="Default Export Format"
                value={settings.default_export || 'pdf'}
                options={[{ value: 'pdf', label: 'PDF' }, { value: 'docx', label: 'DOCX' }, { value: 'txt', label: 'Plain Text' }]}
                onChange={(v) => patchSettings({ default_export: v })}
              />
            </>
          )}

          {/* 2. TEMPLATES */}
          {section === 'templates' && (
            <>
              <div style={{ fontSize: '0.78rem', color: 'var(--text-2)' }}>
                Switch layouts without touching your resume content ({templates.length} distinct templates).
              </div>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, minmax(0, 1fr))', gap: '8px' }}>
                {templates.slice(0, 6).map((tpl) => {
                  const active = resume?.template_id === tpl.id
                  return (
                    <button
                      key={tpl.id}
                      type="button"
                      onClick={() => onSelectTemplate?.(tpl)}
                      style={{
                        padding: '6px',
                        borderRadius: '10px',
                        border: active ? '2px solid var(--primary)' : '1px solid var(--border)',
                        background: 'var(--surface-glass)',
                        cursor: 'pointer',
                        display: 'flex',
                        flexDirection: 'column',
                        gap: '4px',
                        alignItems: 'center',
                      }}
                    >
                      <div style={{ width: '100%', height: '94px', overflow: 'hidden', borderRadius: '4px', pointerEvents: 'none', background: '#fff' }}>
                        <ResumeDocumentPreview resume={{ ...resume, template_id: tpl.id, design: tpl.template_definition }} zoom={0.12} compactThumbnail />
                      </div>
                      <span style={{ fontSize: '0.68rem', fontWeight: 700, color: active ? 'var(--primary-hi)' : 'var(--text-1)', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis', maxWidth: '100%' }}>
                        {tpl.name}
                      </span>
                    </button>
                  )
                })}
              </div>
              <button
                type="button"
                onClick={onOpenTemplates}
                style={{ width: '100%', padding: '9px 12px', borderRadius: '10px', border: '1px solid var(--primary)', background: 'linear-gradient(135deg, #2E7D5B, #174D38)', color: '#fff', fontWeight: 700, fontSize: '0.82rem', cursor: 'pointer' }}
              >
                Browse All {templates.length} Templates
              </button>
            </>
          )}

          {/* 3. LAYOUT */}
          {section === 'layout' && (
            <>
              <SegmentedChoice
                label="Columns"
                value={design.layout_mode || 'one_column'}
                options={[
                  { value: 'one_column', label: 'One' },
                  { value: 'two_column', label: 'Two' },
                  { value: 'mix', label: 'Mix (Summary + 2 Col)' },
                ]}
                onChange={(v) => patchDesign({ layout_mode: v })}
              />
              {design.layout_mode !== 'one_column' && (
                <>
                  <SegmentedChoice
                    label="Sidebar Position"
                    value={design.sidebar_side || 'left'}
                    options={[{ value: 'left', label: 'Left Column' }, { value: 'right', label: 'Right Column' }]}
                    onChange={(v) => patchDesign({ sidebar_side: v })}
                  />
                  <StepperSlider label="Sidebar Width" value={design.sidebar_width ?? 33} min={25} max={44} step={1} unit="%" onChange={(v) => patchDesign({ sidebar_width: v })} />
                  <StepperSlider label="Column Gap" value={design.column_gap ?? 18} min={8} max={32} step={2} unit="px" onChange={(v) => patchDesign({ column_gap: v })} />
                </>
              )}
              <StepperSlider label="Margin Top" value={spacing.top_margin ?? 14} min={6} max={28} step={1} unit="mm" onChange={(v) => patchNested('spacing', { top_margin: v })} />
              <StepperSlider label="Margin Bottom" value={spacing.bottom_margin ?? 14} min={6} max={28} step={1} unit="mm" onChange={(v) => patchNested('spacing', { bottom_margin: v })} />
              <StepperSlider label="Margin Left" value={spacing.left_margin ?? 15} min={6} max={28} step={1} unit="mm" onChange={(v) => patchNested('spacing', { left_margin: v })} />
              <StepperSlider label="Margin Right" value={spacing.right_margin ?? 15} min={6} max={28} step={1} unit="mm" onChange={(v) => patchNested('spacing', { right_margin: v })} />
            </>
          )}

          {/* 4. FONT SIZE */}
          {section === 'font_size' && (
            <>
              <StepperSlider label="Name Size" value={typo.name_size ?? 21} min={15} max={32} step={1} unit="pt" onChange={(v) => patchNested('typography', { name_size: v })} />
              <StepperSlider label="Job Title Size" value={typo.title_size ?? 11} min={8.5} max={16} step={0.5} unit="pt" onChange={(v) => patchNested('typography', { title_size: v })} />
              <StepperSlider label="Section Headings" value={typo.heading_size ?? 10.5} min={8.5} max={15} step={0.5} unit="pt" onChange={(v) => patchNested('typography', { heading_size: v })} />
              <StepperSlider label="Entry Subheadings" value={typo.subheading_size ?? 9.8} min={8} max={13} step={0.5} unit="pt" onChange={(v) => patchNested('typography', { subheading_size: v })} />
              <StepperSlider label="Body & Bullets" value={typo.body_size ?? 9.5} min={7.5} max={12} step={0.5} unit="pt" onChange={(v) => patchNested('typography', { body_size: v })} />
              <StepperSlider label="Dates & Contact" value={typo.small_size ?? 8.5} min={7} max={11} step={0.5} unit="pt" onChange={(v) => patchNested('typography', { small_size: v })} />
            </>
          )}

          {/* 5. SPACING */}
          {section === 'spacing' && (
            <>
              <StepperSlider label="Line Height" value={typo.line_height ?? 1.4} min={1.1} max={1.85} step={0.05} onChange={(v) => patchNested('typography', { line_height: v })} />
              <StepperSlider label="Header Spacing" value={spacing.header_gap ?? 12} min={4} max={26} step={1} unit="px" onChange={(v) => patchNested('spacing', { header_gap: v })} />
              <StepperSlider label="Section Spacing" value={spacing.section_gap ?? 12} min={4} max={26} step={1} unit="px" onChange={(v) => patchNested('spacing', { section_gap: v })} />
              <StepperSlider label="Heading Spacing" value={spacing.heading_gap ?? 6} min={2} max={16} step={1} unit="px" onChange={(v) => patchNested('spacing', { heading_gap: v })} />
              <StepperSlider label="Entry Spacing" value={spacing.entry_gap ?? 8} min={3} max={20} step={1} unit="px" onChange={(v) => patchNested('spacing', { entry_gap: v })} />
              <StepperSlider label="Paragraph Spacing" value={spacing.paragraph_gap ?? 3} min={0} max={12} step={1} unit="px" onChange={(v) => patchNested('spacing', { paragraph_gap: v })} />
              <StepperSlider label="Bullet Spacing" value={spacing.bullet_gap ?? 2.5} min={0} max={10} step={0.5} unit="px" onChange={(v) => patchNested('spacing', { bullet_gap: v })} />
            </>
          )}

          {/* 6. ENTRIES */}
          {section === 'entries' && (
            <>
              <SegmentedChoice
                label="Subtitle Style"
                value={design.entry_subtitle_style || 'normal'}
                options={[{ value: 'normal', label: 'Normal' }, { value: 'bold', label: 'Bold' }, { value: 'italic', label: 'Italic' }]}
                onChange={(v) => patchDesign({ entry_subtitle_style: v })}
              />
              <SegmentedChoice
                label="Date Position"
                value={design.entry_layout || 'dates_right'}
                options={[
                  { value: 'dates_right', label: 'Right' },
                  { value: 'dates_left', label: 'Inline Left' },
                  { value: 'dates_above', label: 'Above' },
                  { value: 'dates_below', label: 'Below' },
                ]}
                onChange={(v) => patchDesign({ entry_layout: v })}
              />
              <SegmentedChoice
                label="Bullet Marker"
                value={design.bullet_style || 'disc'}
                options={[{ value: 'disc', label: '• Disc' }, { value: 'square', label: '▪ Square' }, { value: 'dash', label: '– Dash' }, { value: 'chevron', label: '› Chevron' }]}
                onChange={(v) => patchDesign({ bullet_style: v })}
              />
              <SegmentedChoice
                label="Skills Format"
                value={design.skills_display || 'grouped'}
                options={[
                  { value: 'grouped', label: 'Grouped' },
                  { value: 'chips', label: 'Pills' },
                  { value: 'columns', label: 'Columns' },
                  { value: 'bullets', label: 'Bullets' },
                  { value: 'comma', label: 'Inline' },
                ]}
                onChange={(v) => patchDesign({ skills_display: v })}
              />
              <label style={{ display: 'flex', alignItems: 'center', gap: '8px', fontSize: '0.8rem', color: 'var(--text-1)', cursor: 'pointer' }}>
                <input type="checkbox" checked={Boolean(design.entry_divider)} onChange={(e) => patchDesign({ entry_divider: e.target.checked })} />
                Show subtle dashed divider between entries
              </label>
            </>
          )}

          {/* 7. HEADINGS */}
          {section === 'headings' && (
            <>
              <SegmentedChoice
                label="Heading Style"
                value={design.heading_style || 'underlined'}
                options={[
                  { value: 'underlined', label: 'Line' },
                  { value: 'boxed', label: 'Box' },
                  { value: 'pill', label: 'Pill' },
                  { value: 'accent', label: 'Accent' },
                  { value: 'double_rule', label: 'Double' },
                  { value: 'minimal', label: 'Simple' },
                ]}
                onChange={(v) => patchDesign({ heading_style: v })}
              />
              <SegmentedChoice
                label="Capitalization"
                value={design.heading_caps || 'uppercase'}
                options={[{ value: 'capitalize', label: 'Capitalize' }, { value: 'uppercase', label: 'Uppercase' }, { value: 'normal', label: 'Normal' }]}
                onChange={(v) => patchDesign({ heading_caps: v })}
              />
              <StepperSlider label="Letter Spacing" value={typo.letter_spacing ?? 0.25} min={0} max={2.5} step={0.1} onChange={(v) => patchNested('typography', { letter_spacing: v })} />
              <label style={{ display: 'flex', alignItems: 'center', gap: '8px', fontSize: '0.8rem', color: 'var(--text-1)', cursor: 'pointer' }}>
                <input type="checkbox" checked={design.show_dividers !== false} onChange={(e) => patchDesign({ show_dividers: e.target.checked })} />
                Show section dividers
              </label>
              <label style={{ display: 'flex', alignItems: 'center', gap: '8px', fontSize: '0.8rem', color: 'var(--text-1)', cursor: 'pointer' }}>
                <input type="checkbox" checked={Boolean(design.show_heading_icons)} onChange={(e) => patchDesign({ show_heading_icons: e.target.checked })} />
                Show section heading icons
              </label>
            </>
          )}

          {/* 8. FONT */}
          {section === 'font' && (
            <>
              <div style={{ fontSize: '0.75rem', fontWeight: 600, color: 'var(--text-2)' }}>Font Pairings</div>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: '6px' }}>
                {FONT_PAIRING_PRESETS.map((fp) => (
                  <button
                    key={fp.id}
                    type="button"
                    onClick={() => patchNested('fonts', { heading: fp.heading, body: fp.body, name: fp.nameFont })}
                    style={{ padding: '6px 9px', borderRadius: '8px', border: '1px solid var(--border)', background: 'var(--surface-glass)', color: 'var(--text-1)', fontSize: '0.74rem', fontWeight: 600, cursor: 'pointer' }}
                  >
                    {fp.name}
                  </button>
                ))}
              </div>
              {['name', 'heading', 'body'].map((roleKey) => (
                <div key={roleKey}>
                  <label style={{ fontSize: '0.74rem', fontWeight: 600, color: 'var(--text-2)', textTransform: 'capitalize', display: 'block', marginBottom: '4px' }}>
                    {roleKey} Font
                  </label>
                  <select value={fonts[roleKey] || 'Inter'} onChange={(e) => patchNested('fonts', { [roleKey]: e.target.value })} style={fieldStyle}>
                    {FONT_OPTIONS.map((f) => <option key={f.id} value={f.id}>{f.label} — {f.role}</option>)}
                  </select>
                </div>
              ))}
            </>
          )}

          {/* 9. COLORS */}
          {section === 'colors' && (
            <>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <span style={{ fontSize: '0.75rem', fontWeight: 600, color: 'var(--text-2)' }}>Curated Palettes</span>
                <button type="button" onClick={saveCustomPreset} style={{ display: 'inline-flex', alignItems: 'center', gap: '4px', padding: '4px 8px', borderRadius: '7px', border: '1px solid var(--border)', background: 'transparent', color: 'var(--primary-hi)', fontSize: '0.72rem', fontWeight: 700, cursor: 'pointer' }}>
                  <BookmarkPlus size={12} /> Save Preset
                </button>
              </div>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: '8px' }}>
                {COLOR_PALETTE_PRESETS.map((pal) => (
                  <button
                    key={pal.id}
                    type="button"
                    title={pal.name}
                    onClick={() => patchNested('colors', pal.colors)}
                    style={{
                      width: '28px',
                      height: '28px',
                      borderRadius: '50%',
                      border: colors.primary === pal.colors.primary ? '2.5px solid var(--text-1)' : '1.5px solid var(--border)',
                      background: `linear-gradient(135deg, ${pal.colors.primary} 55%, ${pal.colors.secondary} 45%)`,
                      cursor: 'pointer',
                    }}
                  />
                ))}
              </div>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, minmax(0, 1fr))', gap: '8px' }}>
                {[
                  ['primary', 'Primary'],
                  ['secondary', 'Secondary'],
                  ['heading', 'Headings'],
                  ['body', 'Body Ink'],
                  ['sidebar_bg', 'Sidebar Fill'],
                  ['sidebar_text', 'Sidebar Ink'],
                  ['divider', 'Divider'],
                  ['link', 'Hyperlinks'],
                ].map(([k, lbl]) => (
                  <label key={k} style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '6px', padding: '6px 8px', borderRadius: '8px', border: '1px solid var(--border)', background: 'var(--surface-glass)', fontSize: '0.72rem' }}>
                    <span style={{ color: 'var(--text-2)', fontWeight: 600 }}>{lbl}</span>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '5px' }}>
                      <input
                        type="text"
                        value={colors[k] || '#174D38'}
                        onChange={(e) => patchNested('colors', { [k]: e.target.value })}
                        style={{ width: '64px', padding: '2px 5px', borderRadius: '5px', border: '1px solid var(--border)', background: 'var(--bg)', color: 'var(--text-1)', fontSize: '0.7rem', fontFamily: 'var(--font-code)' }}
                      />
                      <input type="color" value={/^#[0-9A-Fa-f]{6}$/.test(colors[k] || '') ? colors[k] : '#174D38'} onChange={(e) => patchNested('colors', { [k]: e.target.value })} style={{ width: '22px', height: '20px', border: 'none', background: 'transparent', cursor: 'pointer' }} />
                    </div>
                  </label>
                ))}
              </div>
              {customPresets.length > 0 && (
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: '6px' }}>
                  {customPresets.map((cp) => (
                    <button key={cp.id} type="button" onClick={() => onUpdateDesign(cp.design)} style={{ padding: '4px 8px', borderRadius: '7px', border: '1px solid var(--border)', background: 'var(--surface-glass)', color: 'var(--text-2)', fontSize: '0.72rem', cursor: 'pointer' }}>
                      {cp.name}
                    </button>
                  ))}
                </div>
              )}
            </>
          )}

          {/* 10. HEADER */}
          {section === 'header' && (
            <>
              <SegmentedChoice
                label="Header Arrangement"
                value={design.header_layout || 'split'}
                options={[
                  { value: 'centered', label: 'Centered' },
                  { value: 'left', label: 'Left' },
                  { value: 'split', label: 'Split' },
                  { value: 'banner_tinted', label: 'Tinted Banner' },
                  { value: 'banner_dark', label: 'Solid Banner' },
                  { value: 'minimal_bar', label: 'Top Bar' },
                ]}
                onChange={(v) => patchDesign({ header_layout: v })}
              />
              <SegmentedChoice
                label="Contact Grid Layout"
                value={personal.contact_layout || 'inline'}
                options={[{ value: 'inline', label: 'Inline Wrap' }, { value: 'two_col', label: '2 Columns' }, { value: 'stacked', label: 'Stacked' }]}
                onChange={(v) => onUpdatePersonal?.({ ...personal, contact_layout: v })}
              />
            </>
          )}

          {/* 11. PHOTO */}
          {section === 'photo' && (
            <>
              <label style={{ display: 'flex', alignItems: 'center', gap: '8px', fontSize: '0.82rem', fontWeight: 600, color: 'var(--text-1)', cursor: 'pointer' }}>
                <input type="checkbox" checked={Boolean(personal.show_photo)} onChange={(e) => onUpdatePersonal?.({ ...personal, show_photo: e.target.checked })} />
                Display Profile Photograph
              </label>
              <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
                <label style={{ display: 'inline-flex', alignItems: 'center', gap: '6px', padding: '7px 12px', borderRadius: '9px', border: '1px solid var(--primary)', color: 'var(--primary-hi)', fontSize: '0.78rem', fontWeight: 700, cursor: 'pointer' }}>
                  <Upload size={13} /> {personal.photo_url ? 'Replace Photo' : 'Upload Photo'}
                  <input type="file" accept="image/png,image/jpeg,image/webp" onChange={handlePhotoUpload} style={{ display: 'none' }} />
                </label>
                {personal.photo_url && (
                  <button type="button" onClick={() => onUpdatePersonal?.({ ...personal, photo_url: '', show_photo: false })} style={{ display: 'inline-flex', alignItems: 'center', gap: '5px', padding: '7px 10px', borderRadius: '9px', border: '1px solid var(--border)', background: 'transparent', color: 'var(--danger)', fontSize: '0.76rem', cursor: 'pointer' }}>
                    <Trash2 size={13} /> Remove
                  </button>
                )}
              </div>
              <SegmentedChoice
                label="Crop Shape"
                value={design.photo_shape || 'circle'}
                options={[{ value: 'circle', label: 'Circle' }, { value: 'rounded', label: 'Rounded' }, { value: 'square', label: 'Square' }]}
                onChange={(v) => patchDesign({ photo_shape: v })}
              />
              <SegmentedChoice
                label="Position"
                value={design.photo_position || 'right'}
                options={[{ value: 'left', label: 'Left' }, { value: 'right', label: 'Right' }]}
                onChange={(v) => patchDesign({ photo_position: v })}
              />
              <StepperSlider label="Photo Size" value={design.photo_size ?? 68} min={44} max={104} step={2} unit="px" onChange={(v) => patchDesign({ photo_size: v })} />
              <label style={{ display: 'flex', alignItems: 'center', gap: '8px', fontSize: '0.78rem', color: 'var(--text-1)', cursor: 'pointer' }}>
                <input type="checkbox" checked={design.photo_border !== false} onChange={(e) => patchDesign({ photo_border: e.target.checked })} />
                Show accent frame border
              </label>
            </>
          )}

          {/* 12. LINKS */}
          {section === 'links' && (
            <>
              <label style={{ display: 'flex', alignItems: 'center', gap: '8px', fontSize: '0.8rem', color: 'var(--text-1)', cursor: 'pointer' }}>
                <input type="checkbox" checked={design.show_icons !== false} onChange={(e) => patchDesign({ show_icons: e.target.checked })} />
                Show contact &amp; link icons
              </label>
              <label style={{ display: 'flex', alignItems: 'center', gap: '8px', fontSize: '0.8rem', color: 'var(--text-1)', cursor: 'pointer' }}>
                <input type="checkbox" checked={Boolean(settings.underline_links)} onChange={(e) => patchSettings({ underline_links: e.target.checked })} />
                Underline clickable links
              </label>
              <label style={{ display: 'flex', alignItems: 'center', gap: '8px', fontSize: '0.8rem', color: 'var(--text-1)', cursor: 'pointer' }}>
                <input type="checkbox" checked={Boolean(settings.show_full_urls)} onChange={(e) => patchSettings({ show_full_urls: e.target.checked })} />
                Display full https:// URLs
              </label>
              <label style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '7px 10px', borderRadius: '9px', border: '1px solid var(--border)', fontSize: '0.78rem' }}>
                <span style={{ color: 'var(--text-2)' }}>Link Accent Color</span>
                <input type="color" value={colors.link || colors.primary || '#174D38'} onChange={(e) => patchNested('colors', { link: e.target.value })} />
              </label>
              <div style={{ display: 'flex', flexDirection: 'column', gap: '5px', paddingTop: '4px' }}>
                <div style={{ fontSize: '0.74rem', fontWeight: 700, color: 'var(--text-2)' }}>Header Link Order</div>
                {(settings.link_order || ['linkedin', 'github', 'website', 'portfolio_url']).map((lk, idx, arr) => {
                  const labels = { linkedin: 'LinkedIn', github: 'GitHub', website: 'Website', portfolio_url: 'CertiNexus Portfolio' }
                  return (
                    <div key={lk} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '5px 8px', borderRadius: '8px', border: '1px solid var(--border)', background: 'var(--surface-glass)', fontSize: '0.76rem' }}>
                      <span style={{ color: 'var(--text-1)', fontWeight: 600 }}>{labels[lk] || lk}</span>
                      <div style={{ display: 'flex', gap: '4px' }}>
                        <button
                          type="button"
                          disabled={idx === 0}
                          onClick={() => {
                            const next = [...arr]
                            const [m] = next.splice(idx, 1)
                            next.splice(idx - 1, 0, m)
                            patchSettings({ link_order: next })
                          }}
                          style={{ padding: '2px', border: 'none', background: 'none', color: 'var(--text-2)', opacity: idx === 0 ? 0.3 : 1, cursor: 'pointer' }}
                        >
                          <ArrowUp size={12} />
                        </button>
                        <button
                          type="button"
                          disabled={idx === arr.length - 1}
                          onClick={() => {
                            const next = [...arr]
                            const [m] = next.splice(idx, 1)
                            next.splice(idx + 1, 0, m)
                            patchSettings({ link_order: next })
                          }}
                          style={{ padding: '2px', border: 'none', background: 'none', color: 'var(--text-2)', opacity: idx === arr.length - 1 ? 0.3 : 1, cursor: 'pointer' }}
                        >
                          <ArrowDown size={12} />
                        </button>
                      </div>
                    </div>
                  )
                })}
              </div>
            </>
          )}

          {/* 13. FOOTER */}
          {section === 'footer' && (
            <>
              <label style={{ display: 'flex', alignItems: 'center', gap: '8px', fontSize: '0.8rem', color: 'var(--text-1)', cursor: 'pointer' }}>
                <input type="checkbox" checked={settings.show_footer !== false} onChange={(e) => patchSettings({ show_footer: e.target.checked })} />
                Enable page footer
              </label>
              <label style={{ display: 'flex', alignItems: 'center', gap: '8px', fontSize: '0.8rem', color: 'var(--text-1)', cursor: 'pointer' }}>
                <input type="checkbox" checked={settings.show_page_numbers !== false} onChange={(e) => patchSettings({ show_page_numbers: e.target.checked })} />
                Show page numbers (Page X / Y)
              </label>
              <label style={{ display: 'flex', alignItems: 'center', gap: '8px', fontSize: '0.8rem', color: 'var(--text-1)', cursor: 'pointer' }}>
                <input type="checkbox" checked={Boolean(settings.show_name_in_footer)} onChange={(e) => patchSettings({ show_name_in_footer: e.target.checked })} />
                Include full name in footer
              </label>
              <label style={{ display: 'flex', alignItems: 'center', gap: '8px', fontSize: '0.8rem', color: 'var(--text-1)', cursor: 'pointer' }}>
                <input type="checkbox" checked={Boolean(settings.footer_divider)} onChange={(e) => patchSettings({ footer_divider: e.target.checked })} />
                Show thin divider above footer
              </label>
              <div>
                <label style={{ fontSize: '0.75rem', fontWeight: 600, color: 'var(--text-2)', display: 'block', marginBottom: '4px' }}>Custom Footer Note</label>
                <input value={settings.footer_text || ''} onChange={(e) => patchSettings({ footer_text: e.target.value })} placeholder="e.g., Portfolio Verified by CertiNexus" style={fieldStyle} />
              </div>
            </>
          )}

          {/* 14. SECTIONS */}
          {section === 'sections' && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
              {sections.map((sec, idx) => (
                <div key={sec.id} style={{ padding: '8px 10px', borderRadius: '10px', border: '1px solid var(--border)', background: 'var(--surface-glass)', display: 'flex', flexDirection: 'column', gap: '6px' }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                    <input
                      value={sec.heading || ''}
                      onChange={(e) => onUpdateSections?.(sections.map((s) => s.id === sec.id ? { ...s, heading: e.target.value } : s))}
                      style={{ flex: 1, minWidth: 0, padding: '4px 7px', borderRadius: '6px', border: '1px solid var(--border)', background: 'var(--bg)', color: 'var(--text-1)', fontSize: '0.78rem', fontWeight: 700 }}
                    />
                    {design.layout_mode !== 'one_column' && (
                      <button
                        type="button"
                        onClick={() => onUpdateSections?.(sections.map((s) => s.id === sec.id ? { ...s, column_slot: s.column_slot === 'sidebar' ? 'main' : 'sidebar' } : s))}
                        style={{ padding: '3px 7px', borderRadius: '6px', border: '1px solid var(--border)', background: 'var(--bg)', color: 'var(--primary-hi)', fontSize: '0.68rem', fontWeight: 700, cursor: 'pointer' }}
                      >
                        {sec.column_slot === 'sidebar' ? 'Side' : 'Main'}
                      </button>
                    )}
                    <button
                      type="button"
                      disabled={idx === 0}
                      onClick={() => {
                        const next = [...sections]
                        const [m] = next.splice(idx, 1)
                        next.splice(idx - 1, 0, m)
                        onUpdateSections?.(next.map((s, i) => ({ ...s, display_order: i })))
                      }}
                      style={{ padding: '3px', border: 'none', background: 'transparent', color: 'var(--text-2)', cursor: idx === 0 ? 'default' : 'pointer', opacity: idx === 0 ? 0.3 : 1 }}
                    >
                      <ArrowUp size={13} />
                    </button>
                    <button
                      type="button"
                      disabled={idx === sections.length - 1}
                      onClick={() => {
                        const next = [...sections]
                        const [m] = next.splice(idx, 1)
                        next.splice(idx + 1, 0, m)
                        onUpdateSections?.(next.map((s, i) => ({ ...s, display_order: i })))
                      }}
                      style={{ padding: '3px', border: 'none', background: 'transparent', color: 'var(--text-2)', cursor: idx === sections.length - 1 ? 'default' : 'pointer', opacity: idx === sections.length - 1 ? 0.3 : 1 }}
                    >
                      <ArrowDown size={13} />
                    </button>
                    <button
                      type="button"
                      onClick={() => onUpdateSections?.(sections.map((s) => s.id === sec.id ? { ...s, is_visible: !s.is_visible } : s))}
                      style={{ padding: '3px', border: 'none', background: 'transparent', color: sec.is_visible ? 'var(--primary-hi)' : 'var(--text-3)', cursor: 'pointer' }}
                    >
                      {sec.is_visible ? <Eye size={13} /> : <EyeOff size={13} />}
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  )
}
