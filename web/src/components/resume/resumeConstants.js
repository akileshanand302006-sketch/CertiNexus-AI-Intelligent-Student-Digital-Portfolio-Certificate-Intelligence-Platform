/**
 * CertiNexus AI — Resume Studio Constants, Fonts, Palettes, Section Catalog & Validators
 */

export const FONT_OPTIONS = [
  { id: 'Inter', label: 'Inter', css: "'Inter', -apple-system, sans-serif", role: 'UI & Modern Sans' },
  { id: 'Manrope', label: 'Manrope', css: "'Manrope', sans-serif", role: 'Crisp Geometric' },
  { id: 'Plus Jakarta Sans', label: 'Plus Jakarta Sans', css: "'Plus Jakarta Sans', sans-serif", role: 'Contemporary Sans' },
  { id: 'Source Sans 3', label: 'Source Sans 3', css: "'Source Sans 3', sans-serif", role: 'Editorial Humanist' },
  { id: 'Lato', label: 'Lato', css: "'Lato', sans-serif", role: 'Corporate Sans' },
  { id: 'Roboto', label: 'Roboto', css: "'Roboto', sans-serif", role: 'Compact Neutral' },
  { id: 'Open Sans', label: 'Open Sans', css: "'Open Sans', sans-serif", role: 'Readable Web Sans' },
  { id: 'Merriweather', label: 'Merriweather', css: "'Merriweather', Georgia, serif", role: 'Executive Serif' },
  { id: 'Georgia', label: 'Georgia', css: 'Georgia, serif', role: 'Classic Academic Serif' },
  { id: 'JetBrains Mono', label: 'JetBrains Mono', css: "'JetBrains Mono', monospace", role: 'Technical Mono' },
]

export const FONT_PAIRING_PRESETS = [
  { id: 'modern_sans', name: 'Plus Jakarta + Inter', heading: 'Plus Jakarta Sans', body: 'Inter', nameFont: 'Plus Jakarta Sans' },
  { id: 'classic_editorial', name: 'Merriweather + Source Sans', heading: 'Merriweather', body: 'Source Sans 3', nameFont: 'Merriweather' },
  { id: 'executive_serif', name: 'Georgia + Lato', heading: 'Georgia', body: 'Lato', nameFont: 'Merriweather' },
  { id: 'tech_precision', name: 'Manrope + Inter', heading: 'Manrope', body: 'Inter', nameFont: 'Manrope' },
  { id: 'ats_clean', name: 'Inter Clean', heading: 'Inter', body: 'Inter', nameFont: 'Inter' },
]

export const COLOR_PALETTE_PRESETS = [
  {
    id: 'midnight_emerald',
    name: 'Midnight Emerald',
    colors: {
      primary: '#174D38', secondary: '#D6F7E8', heading: '#0E3B2E', body: '#1F2937',
      muted: '#6B7280', divider: '#D1D5DB', sidebar_bg: '#EEF6F2', sidebar_text: '#0E3B2E', link: '#174D38',
    },
  },
  {
    id: 'forest_charcoal',
    name: 'Forest Slate',
    colors: {
      primary: '#0E3B2E', secondary: '#E5F3EC', heading: '#111827', body: '#1F2937',
      muted: '#4B5563', divider: '#CBD5E1', sidebar_bg: '#F4F8F6', sidebar_text: '#111827', link: '#0E3B2E',
    },
  },
  {
    id: 'navy_editorial',
    name: 'Editorial Navy',
    colors: {
      primary: '#1E3A5F', secondary: '#EBF2FA', heading: '#0F2744', body: '#1F2937',
      muted: '#64748B', divider: '#CBD5E1', sidebar_bg: '#F3F6FA', sidebar_text: '#0F2744', link: '#1E3A5F',
    },
  },
  {
    id: 'monochrome_ats',
    name: 'ATS Monochrome',
    colors: {
      primary: '#111827', secondary: '#F3F4F6', heading: '#111827', body: '#111827',
      muted: '#4B5563', divider: '#111827', sidebar_bg: '#FFFFFF', sidebar_text: '#111827', link: '#111827',
    },
  },
  {
    id: 'warm_burgundy',
    name: 'Academic Burgundy',
    colors: {
      primary: '#6B1D2F', secondary: '#F9ECEF', heading: '#4A121F', body: '#1F2937',
      muted: '#6B7280', divider: '#E5E7EB', sidebar_bg: '#FAF5F6', sidebar_text: '#3F1420', link: '#6B1D2F',
    },
  },
]

export const ROLE_SUGGESTIONS = [
  'Software Developer',
  'Full Stack Developer',
  'Data Analyst',
  'Machine Learning Engineer',
  'Backend Engineer',
  'Frontend Developer',
  'Research / Graduate Applicant',
  'General Student Resume',
]

export const ADDITIONAL_SECTION_TYPES = [
  { type: 'internships', label: 'Internships', defaultHeading: 'Internships', slot: 'main' },
  { type: 'awards', label: 'Awards & Scholarships', defaultHeading: 'Awards & Honors', slot: 'main' },
  { type: 'achievements', label: 'Achievements', defaultHeading: 'Key Achievements', slot: 'main' },
  { type: 'publications', label: 'Publications', defaultHeading: 'Publications', slot: 'main' },
  { type: 'research', label: 'Research Experience', defaultHeading: 'Research Experience', slot: 'main' },
  { type: 'workshops', label: 'Workshops', defaultHeading: 'Workshops & Bootcamps', slot: 'sidebar' },
  { type: 'conferences', label: 'Conferences', defaultHeading: 'Conferences', slot: 'main' },
  { type: 'hackathons', label: 'Hackathons', defaultHeading: 'Hackathons', slot: 'main' },
  { type: 'volunteer', label: 'Volunteer Experience', defaultHeading: 'Volunteer Experience', slot: 'main' },
  { type: 'leadership', label: 'Leadership', defaultHeading: 'Leadership', slot: 'main' },
  { type: 'extracurricular', label: 'Extracurricular Activities', defaultHeading: 'Extracurricular Activities', slot: 'sidebar' },
  { type: 'languages', label: 'Languages', defaultHeading: 'Languages', slot: 'sidebar' },
  { type: 'interests', label: 'Interests', defaultHeading: 'Interests', slot: 'sidebar' },
  { type: 'references', label: 'References', defaultHeading: 'References', slot: 'sidebar' },
  { type: 'relevant_coursework', label: 'Relevant Coursework', defaultHeading: 'Relevant Coursework', slot: 'sidebar' },
  { type: 'custom', label: 'Custom Section', defaultHeading: 'Custom Section', slot: 'main' },
]

export function getFontCss(fontId) {
  return FONT_OPTIONS.find((f) => f.id === fontId)?.css || "'Inter', sans-serif"
}

export function makeClientUuid() {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID()
  }
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => {
    const r = (Math.random() * 16) | 0
    return (c === 'x' ? r : (r & 0x3) | 0x8).toString(16)
  })
}

export function createEmptyEntry(sectionType) {
  const id = makeClientUuid()
  if (sectionType === 'skills') {
    return { id, entry_type: 'skills', is_visible: true, display_order: 0, content: { category: 'Core Skills', items: [], level: '' } }
  }
  if (sectionType === 'languages') {
    return { id, entry_type: 'languages', is_visible: true, display_order: 0, content: { language: '', proficiency: 'Fluent' } }
  }
  if (sectionType === 'education') {
    return {
      id,
      entry_type: 'education',
      is_visible: true,
      display_order: 0,
      content: { degree: '', institution: '', department: '', location: '', start_date: '', end_date: '', cgpa: '', grade_type: 'CGPA', coursework: '', achievements: '' },
    }
  }
  if (sectionType === 'projects') {
    return {
      id,
      entry_type: 'projects',
      is_visible: true,
      display_order: 0,
      content: { name: '', role: '', description: '', technologies: [], url: '', github_url: '', start_date: '', end_date: '', bullets: [] },
    }
  }
  if (sectionType === 'certifications') {
    return {
      id,
      entry_type: 'certifications',
      is_visible: true,
      display_order: 0,
      content: { name: '', issuer: '', issue_date: '', expiry_date: '', credential_id: '', credential_url: '', related_skills: [] },
    }
  }
  if (['experience', 'internships', 'volunteer', 'leadership', 'research'].includes(sectionType)) {
    return {
      id,
      entry_type: sectionType,
      is_visible: true,
      display_order: 0,
      content: {
        job_title: '', company: '', employment_type: sectionType === 'internships' ? 'Internship' : 'Full-time',
        location: '', start_date: '', end_date: '', currently_working: false, description: '', bullets: [], technologies: [],
      },
    }
  }
  return {
    id,
    entry_type: sectionType,
    is_visible: true,
    display_order: 0,
    content: { title: '', issuer: '', date: '', description: '', url: '', bullets: [] },
  }
}

export function validateResumeLayout(resume) {
  const warnings = []
  if (!resume) return warnings
  const personal = resume.personal || {}
  const design = resume.design || {}
  const typo = design.typography || {}
  const spacing = design.spacing || {}

  if (!personal.full_name?.trim()) warnings.push({ severity: 'warn', text: 'Full name missing in Personal Details header.' })
  if (!personal.email?.trim()) warnings.push({ severity: 'warn', text: 'Contact email is empty.' })
  if ((typo.body_size || 9.5) < 8.5) warnings.push({ severity: 'error', text: `Body font (${typo.body_size}pt) is below readable print minimum (8.5pt).` })
  if ((spacing.top_margin || 14) < 8 || (spacing.left_margin || 14) < 8) {
    warnings.push({ severity: 'warn', text: 'Page margins under 8mm risk printer clipping.' })
  }
  const hasVisibleContent =
    Boolean(resume.summary_text?.trim()) ||
    (resume.sections || []).some((s) => s.is_visible && (s.entries || []).some((e) => e.is_visible))
  if (!hasVisibleContent) {
    warnings.push({ severity: 'info', text: 'Document currently has no populated visible sections (would render blank).' })
  }
  return warnings
}
