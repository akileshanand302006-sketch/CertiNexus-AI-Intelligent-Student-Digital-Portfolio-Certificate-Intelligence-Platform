/**
 * CertiNexus AI — FlowCV-Inspired Advanced Design Customization Panel
 * Controls Colors, Typography, Spacing & Margins (sliders + steppers), Layout & Page,
 * Heading & Entry styles, Skills/Languages formatting, and Custom Presets.
 */

import { useState } from 'react'
import { RotateCcw, ShieldCheck, BookmarkPlus } from 'lucide-react'
import { COLOR_PALETTE_PRESETS, FONT_OPTIONS, FONT_PAIRING_PRESETS } from './resumeConstants.js'
import toast from 'react-hot-toast'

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

export default function DesignPanel({
  resume,
  onUpdateDesign,
  onUpdatePageSize,
  onResetDesign,
}) {
  const [subTab, setSubTab] = useState('colors') // 'colors' | 'typography' | 'layout' | 'styles'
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

  const patchDesign = (patch) => onUpdateDesign({ ...design, ...patch })
  const patchNested = (key, patch) => onUpdateDesign({ ...design, [key]: { ...(design[key] || {}), ...patch } })

  const applyAtsSafePreset = () => {
    onUpdateDesign({
      ...design,
      layout_mode: 'one_column',
      header_layout: 'centered',
      heading_style: 'divider',
      heading_caps: 'uppercase',
      show_icons: false,
      show_dividers: true,
      colors: COLOR_PALETTE_PRESETS.find((p) => p.id === 'monochrome_ats')?.colors || colors,
    })
    toast.success('Applied ATS-Safe Single-Column Monochrome Preset')
  }

  const saveCustomPreset = () => {
    const name = `Preset ${customPresets.length + 1} (${resume?.title?.slice(0, 12) || 'Custom'})`
    const next = [...customPresets, { id: `pre-${Date.now()}`, name, design }]
    setCustomPresets(next)
    localStorage.setItem('certinexus_custom_design_presets', JSON.stringify(next))
    toast.success(`Saved "${name}"`)
  }

  return (
    <div style={{ background: 'var(--surface-glass)', border: '1px solid var(--border)', borderRadius: '16px', padding: '16px', display: 'flex', flexDirection: 'column', gap: '14px' }}>
      {/* Quick Preset Controls */}
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '8px' }}>
        <div style={{ display: 'flex', gap: '6px', flexWrap: 'wrap' }}>
          {[
            ['colors', 'Colors'],
            ['typography', 'Type & Spacing'],
            ['layout', 'Layout & Page'],
            ['styles', 'Headings & Format'],
          ].map(([k, lbl]) => {
            const active = subTab === k
            return (
              <button
                key={k}
                type="button"
                onClick={() => setSubTab(k)}
                style={{
                  padding: '6px 11px', borderRadius: '9px', fontSize: '0.78rem', fontWeight: 600, cursor: 'pointer',
                  background: active ? 'var(--primary)' : 'var(--bg)',
                  border: `1px solid ${active ? 'var(--primary-hi)' : 'var(--border)'}`,
                  color: active ? '#fff' : 'var(--text-2)',
                }}
              >
                {lbl}
              </button>
            )
          })}
        </div>

        <div style={{ display: 'flex', gap: '6px' }}>
          <button type="button" onClick={applyAtsSafePreset} title="ATS-Safe Preset" style={{ padding: '6px 10px', borderRadius: '8px', background: 'rgba(94,190,151,0.14)', border: '1px solid var(--border-strong)', color: 'var(--primary-hi)', fontSize: '0.75rem', fontWeight: 600, cursor: 'pointer', display: 'inline-flex', alignItems: 'center', gap: '4px' }}>
            <ShieldCheck size={13} /> ATS Mode
          </button>
          <button type="button" onClick={saveCustomPreset} title="Save Custom Design Preset" style={{ padding: '6px 10px', borderRadius: '8px', background: 'var(--glass-pill)', border: '1px solid var(--border)', color: 'var(--text-1)', fontSize: '0.75rem', cursor: 'pointer', display: 'inline-flex', alignItems: 'center', gap: '4px' }}>
            <BookmarkPlus size={13} /> Save Preset
          </button>
          <button type="button" onClick={onResetDesign} title="Reset to template defaults" style={{ padding: '6px 10px', borderRadius: '8px', background: 'transparent', border: '1px solid var(--border)', color: 'var(--text-2)', fontSize: '0.75rem', cursor: 'pointer', display: 'inline-flex', alignItems: 'center', gap: '4px' }}>
            <RotateCcw size={13} /> Reset
          </button>
        </div>
      </div>

      {subTab === 'colors' && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
          <div>
            <div style={{ fontSize: '0.78rem', color: 'var(--text-2)', marginBottom: '6px', fontWeight: 600 }}>Color Palette Presets</div>
            <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
              {COLOR_PALETTE_PRESETS.map((p) => (
                <button
                  key={p.id}
                  type="button"
                  onClick={() => patchDesign({ colors: p.colors })}
                  style={{
                    display: 'inline-flex', alignItems: 'center', gap: '7px', padding: '6px 10px', borderRadius: '999px',
                    background: 'var(--bg)', border: '1px solid var(--border)', color: 'var(--text-1)', fontSize: '0.76rem', cursor: 'pointer',
                  }}
                >
                  <span style={{ width: '13px', height: '13px', borderRadius: '50%', background: p.colors.primary, border: '1px solid #fff' }} />
                  {p.name}
                </button>
              ))}
            </div>
          </div>

          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(175px, 1fr))', gap: '10px' }}>
            {[
              ['primary', 'Primary Accent'],
              ['secondary', 'Secondary Tint'],
              ['heading', 'Heading Ink'],
              ['body', 'Body Text'],
              ['muted', 'Muted Metadata'],
              ['divider', 'Divider Line'],
              ['sidebar_bg', 'Sidebar Background'],
              ['sidebar_text', 'Sidebar Text'],
              ['link', 'Hyperlink Color'],
            ].map(([ck, clbl]) => (
              <div key={ck} style={{ display: 'flex', flexDirection: 'column', gap: '4px', background: 'var(--bg)', padding: '8px', borderRadius: '10px', border: '1px solid var(--border)' }}>
                <span style={{ fontSize: '0.73rem', color: 'var(--text-2)' }}>{clbl}</span>
                <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                  <input
                    type="color"
                    value={colors[ck] || '#174D38'}
                    onChange={(e) => patchNested('colors', { [ck]: e.target.value })}
                    style={{ width: '28px', height: '24px', border: 'none', background: 'transparent', cursor: 'pointer' }}
                  />
                  <input
                    value={colors[ck] || ''}
                    onChange={(e) => patchNested('colors', { [ck]: e.target.value })}
                    style={{ flex: 1, minWidth: 0, background: 'transparent', border: '1px solid var(--border)', borderRadius: '6px', padding: '3px 6px', fontSize: '0.74rem', color: 'var(--text-1)', fontFamily: 'var(--font-code)' }}
                  />
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {subTab === 'typography' && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}>
          <div>
            <div style={{ fontSize: '0.78rem', color: 'var(--text-2)', marginBottom: '6px', fontWeight: 600 }}>Font Pairing Presets</div>
            <div style={{ display: 'flex', gap: '6px', flexWrap: 'wrap' }}>
              {FONT_PAIRING_PRESETS.map((fp) => (
                <button
                  key={fp.id}
                  type="button"
                  onClick={() => patchNested('fonts', { heading: fp.heading, body: fp.body, name: fp.nameFont })}
                  style={{ padding: '6px 10px', borderRadius: '9px', background: 'var(--bg)', border: '1px solid var(--border)', color: 'var(--text-1)', fontSize: '0.76rem', cursor: 'pointer' }}
                >
                  {fp.name}
                </button>
              ))}
            </div>
          </div>

          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: '8px' }}>
            {[['name', 'Name Font'], ['heading', 'Heading Font'], ['body', 'Body Font']].map(([fk, flbl]) => (
              <div key={fk}>
                <label style={{ display: 'block', fontSize: '0.74rem', color: 'var(--text-2)', marginBottom: '3px' }}>{flbl}</label>
                <select
                  value={fonts[fk] || 'Inter'}
                  onChange={(e) => patchNested('fonts', { [fk]: e.target.value })}
                  style={{ width: '100%', padding: '7px 9px', borderRadius: '9px', background: 'var(--bg)', border: '1px solid var(--border)', color: 'var(--text-1)', fontSize: '0.8rem' }}
                >
                  {FONT_OPTIONS.map((fo) => <option key={fo.id} value={fo.id}>{fo.label}</option>)}
                </select>
              </div>
            ))}
          </div>

          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '12px' }}>
            <StepperSlider label="Name Font Size" value={typo.name_size ?? 21} min={15} max={28} step={0.5} unit="pt" onChange={(v) => patchNested('typography', { name_size: v })} />
            <StepperSlider label="Heading Size" value={typo.heading_size ?? 10.5} min={8.5} max={14} step={0.5} unit="pt" onChange={(v) => patchNested('typography', { heading_size: v })} />
            <StepperSlider label="Body Font Size" value={typo.body_size ?? 9.5} min={8.5} max={12} step={0.25} unit="pt" onChange={(v) => patchNested('typography', { body_size: v })} />
            <StepperSlider label="Line Height" value={typo.line_height ?? 1.38} min={1.15} max={1.75} step={0.05} onChange={(v) => patchNested('typography', { line_height: v })} />
            <StepperSlider label="Top / Bottom Margin" value={spacing.top_margin ?? 14} min={8} max={25} step={1} unit="mm" onChange={(v) => patchNested('spacing', { top_margin: v, bottom_margin: v })} />
            <StepperSlider label="Left / Right Margin" value={spacing.left_margin ?? 15} min={8} max={25} step={1} unit="mm" onChange={(v) => patchNested('spacing', { left_margin: v, right_margin: v })} />
            <StepperSlider label="Section Spacing" value={spacing.section_gap ?? 11} min={5} max={22} step={1} unit="pt" onChange={(v) => patchNested('spacing', { section_gap: v })} />
            <StepperSlider label="Entry Spacing" value={spacing.entry_gap ?? 7} min={3} max={16} step={1} unit="pt" onChange={(v) => patchNested('spacing', { entry_gap: v })} />
          </div>
        </div>
      )}

      {subTab === 'layout' && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}>
          <div>
            <div style={{ fontSize: '0.78rem', color: 'var(--text-2)', marginBottom: '6px', fontWeight: 600 }}>Columns & Arrangement</div>
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '8px' }}>
              {[
                ['one_column', 'Single Column'],
                ['two_column', 'Two Columns (Sidebar)'],
              ].map(([lm, lbl]) => {
                const active = (design.layout_mode || 'one_column') === lm
                return (
                  <button
                    key={lm}
                    type="button"
                    onClick={() => patchDesign({ layout_mode: lm })}
                    style={{
                      padding: '10px', borderRadius: '10px', cursor: 'pointer', fontWeight: 600, fontSize: '0.82rem',
                      background: active ? 'rgba(94, 190, 151, 0.2)' : 'var(--bg)',
                      border: `1px solid ${active ? 'var(--primary-hi)' : 'var(--border)'}`,
                      color: 'var(--text-1)',
                    }}
                  >
                    {lbl}
                  </button>
                )
              })}
            </div>
          </div>

          {design.layout_mode === 'two_column' && (
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1.3fr', gap: '12px', alignItems: 'center' }}>
              <div>
                <div style={{ fontSize: '0.76rem', color: 'var(--text-2)', marginBottom: '4px' }}>Sidebar Side</div>
                <div style={{ display: 'flex', gap: '6px' }}>
                  {['left', 'right'].map((side) => (
                    <button
                      key={side}
                      type="button"
                      onClick={() => patchDesign({ sidebar_side: side })}
                      style={{
                        flex: 1, padding: '7px', borderRadius: '8px', cursor: 'pointer', textTransform: 'capitalize', fontWeight: 600, fontSize: '0.8rem',
                        background: (design.sidebar_side || 'left') === side ? 'var(--primary)' : 'var(--bg)',
                        border: '1px solid var(--border)', color: '#fff',
                      }}
                    >
                      {side}
                    </button>
                  ))}
                </div>
              </div>
              <StepperSlider label="Sidebar Width" value={design.sidebar_width ?? 33} min={25} max={44} step={1} unit="%" onChange={(v) => patchDesign({ sidebar_width: v })} />
            </div>
          )}

          <div>
            <div style={{ fontSize: '0.78rem', color: 'var(--text-2)', marginBottom: '6px', fontWeight: 600 }}>Header Layout Style</div>
            <div style={{ display: 'flex', gap: '6px', flexWrap: 'wrap' }}>
              {[
                ['split', 'Split Left'],
                ['centered', 'Centered Classic'],
                ['minimal', 'Minimal Top'],
                ['banner', 'Forest Banner'],
              ].map(([hl, lbl]) => (
                <button
                  key={hl}
                  type="button"
                  onClick={() => patchDesign({ header_layout: hl })}
                  style={{
                    padding: '7px 11px', borderRadius: '8px', fontSize: '0.78rem', fontWeight: 600, cursor: 'pointer',
                    background: (design.header_layout || 'split') === hl ? 'var(--primary)' : 'var(--bg)',
                    border: '1px solid var(--border)', color: (design.header_layout || 'split') === hl ? '#fff' : 'var(--text-2)',
                  }}
                >
                  {lbl}
                </button>
              ))}
            </div>
          </div>

          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '10px' }}>
            <div>
              <label style={{ display: 'block', fontSize: '0.76rem', color: 'var(--text-2)', marginBottom: '4px' }}>Page Size</label>
              <select value={resume?.page_size || 'A4'} onChange={(e) => onUpdatePageSize(e.target.value)} style={{ width: '100%', padding: '8px 10px', borderRadius: '9px', background: 'var(--bg)', border: '1px solid var(--border)', color: 'var(--text-1)' }}>
                <option value="A4">A4 (210 × 297 mm)</option>
                <option value="Letter">US Letter (8.5 × 11 in)</option>
              </select>
            </div>
            <div>
              <label style={{ display: 'block', fontSize: '0.76rem', color: 'var(--text-2)', marginBottom: '4px' }}>Photo Shape</label>
              <select value={design.photo_shape || 'squircle'} onChange={(e) => patchDesign({ photo_shape: e.target.value })} style={{ width: '100%', padding: '8px 10px', borderRadius: '9px', background: 'var(--bg)', border: '1px solid var(--border)', color: 'var(--text-1)' }}>
                <option value="squircle">Squircle</option>
                <option value="circle">Circle</option>
              </select>
            </div>
          </div>
        </div>
      )}

      {subTab === 'styles' && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
          <div>
            <div style={{ fontSize: '0.78rem', color: 'var(--text-2)', marginBottom: '6px', fontWeight: 600 }}>Heading Style</div>
            <div style={{ display: 'flex', gap: '6px', flexWrap: 'wrap' }}>
              {['simple', 'underlined', 'divider', 'accent', 'boxed', 'minimal'].map((hs) => (
                <button
                  key={hs}
                  type="button"
                  onClick={() => patchDesign({ heading_style: hs })}
                  style={{
                    padding: '6px 10px', borderRadius: '8px', textTransform: 'capitalize', fontSize: '0.78rem', fontWeight: 600, cursor: 'pointer',
                    background: (design.heading_style || 'underlined') === hs ? 'var(--primary)' : 'var(--bg)',
                    border: '1px solid var(--border)', color: (design.heading_style || 'underlined') === hs ? '#fff' : 'var(--text-2)',
                  }}
                >
                  {hs}
                </button>
              ))}
            </div>
          </div>

          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '10px' }}>
            <div>
              <label style={{ display: 'block', fontSize: '0.74rem', color: 'var(--text-2)', marginBottom: '3px' }}>Heading Capitalization</label>
              <select value={design.heading_caps || 'uppercase'} onChange={(e) => patchDesign({ heading_caps: e.target.value })} style={{ width: '100%', padding: '7px 9px', borderRadius: '9px', background: 'var(--bg)', border: '1px solid var(--border)', color: 'var(--text-1)' }}>
                <option value="uppercase">UPPERCASE</option>
                <option value="capitalize">Title Case</option>
                <option value="normal">As Typed</option>
              </select>
            </div>
            <div>
              <label style={{ display: 'block', fontSize: '0.74rem', color: 'var(--text-2)', marginBottom: '3px' }}>Entry Dates Placement</label>
              <select value={design.entry_layout || 'dates_right'} onChange={(e) => patchDesign({ entry_layout: e.target.value })} style={{ width: '100%', padding: '7px 9px', borderRadius: '9px', background: 'var(--bg)', border: '1px solid var(--border)', color: 'var(--text-1)' }}>
                <option value="dates_right">Dates Right-Aligned</option>
                <option value="dates_left">Dates Inline Left</option>
                <option value="dates_above">Dates Above Title</option>
                <option value="dates_below">Dates Below Title</option>
              </select>
            </div>
            <div>
              <label style={{ display: 'block', fontSize: '0.74rem', color: 'var(--text-2)', marginBottom: '3px' }}>Skills Display</label>
              <select value={design.skills_display || 'grouped'} onChange={(e) => patchDesign({ skills_display: e.target.value })} style={{ width: '100%', padding: '7px 9px', borderRadius: '9px', background: 'var(--bg)', border: '1px solid var(--border)', color: 'var(--text-1)' }}>
                <option value="grouped">Grouped Categories</option>
                <option value="comma">Comma-Separated List</option>
                <option value="compact_list">Compact Bulleted List</option>
                <option value="levels">With Verified Level Label</option>
              </select>
            </div>
            <div>
              <label style={{ display: 'block', fontSize: '0.74rem', color: 'var(--text-2)', marginBottom: '3px' }}>Languages Display</label>
              <select value={design.languages_display || 'with_level'} onChange={(e) => patchDesign({ languages_display: e.target.value })} style={{ width: '100%', padding: '7px 9px', borderRadius: '9px', background: 'var(--bg)', border: '1px solid var(--border)', color: 'var(--text-1)' }}>
                <option value="with_level">With Proficiency</option>
                <option value="inline">Inline Compact List</option>
              </select>
            </div>
          </div>

          <div style={{ display: 'flex', gap: '14px', flexWrap: 'wrap', fontSize: '0.8rem', color: 'var(--text-2)' }}>
            <label style={{ display: 'inline-flex', alignItems: 'center', gap: '6px', cursor: 'pointer' }}>
              <input type="checkbox" checked={Boolean(design.show_icons)} onChange={(e) => patchDesign({ show_icons: e.target.checked })} />
              Contact / Link Icons
            </label>
            <label style={{ display: 'inline-flex', alignItems: 'center', gap: '6px', cursor: 'pointer' }}>
              <input type="checkbox" checked={design.show_dividers !== false} onChange={(e) => patchDesign({ show_dividers: e.target.checked })} />
              Section Dividers
            </label>
            <label style={{ display: 'inline-flex', alignItems: 'center', gap: '6px', cursor: 'pointer' }}>
              <input type="checkbox" checked={design.show_links !== false} onChange={(e) => patchDesign({ show_links: e.target.checked })} />
              Hyperlink URLs
            </label>
          </div>

          {customPresets.length > 0 && (
            <div style={{ borderTop: '1px solid var(--border)', paddingTop: '8px' }}>
              <div style={{ fontSize: '0.74rem', color: 'var(--text-3)', marginBottom: '5px' }}>Saved Custom Presets</div>
              <div style={{ display: 'flex', gap: '6px', flexWrap: 'wrap' }}>
                {customPresets.map((cp) => (
                  <button key={cp.id} type="button" onClick={() => onUpdateDesign(cp.design)} style={{ padding: '5px 10px', borderRadius: '8px', background: 'var(--bg)', border: '1px solid var(--border-strong)', color: 'var(--primary-hi)', fontSize: '0.75rem', cursor: 'pointer' }}>
                    Apply: {cp.name}
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  )
}
