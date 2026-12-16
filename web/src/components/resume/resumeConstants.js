/**
 * CertiNexus AI — Resume Studio Constants, Curated Fonts, 10 Palettes,
 * 16 Section Types, Writing Tips & Searchable Action Words Library
 */

export const FONT_OPTIONS = [
  { id: 'Inter', label: 'Inter', css: "'Inter', -apple-system, sans-serif", role: 'UI & Modern Sans', serif: false },
  { id: 'Lato', label: 'Lato', css: "'Lato', sans-serif", role: 'Corporate Sans', serif: false },
  { id: 'Roboto', label: 'Roboto', css: "'Roboto', sans-serif", role: 'Compact Neutral', serif: false },
  { id: 'Open Sans', label: 'Open Sans', css: "'Open Sans', sans-serif", role: 'Readable Web Sans', serif: false },
  { id: 'Source Sans 3', label: 'Source Sans 3', css: "'Source Sans 3', sans-serif", role: 'Editorial Humanist', serif: false },
  { id: 'IBM Plex Sans', label: 'IBM Plex Sans', css: "'IBM Plex Sans', sans-serif", role: 'Engineering & Data Sans', serif: false },
  { id: 'Plus Jakarta Sans', label: 'Plus Jakarta Sans', css: "'Plus Jakarta Sans', sans-serif", role: 'Contemporary Geometric', serif: false },
  { id: 'Manrope', label: 'Manrope', css: "'Manrope', sans-serif", role: 'Crisp Modern', serif: false },
  { id: 'Merriweather', label: 'Merriweather', css: "'Merriweather', Georgia, serif", role: 'Executive Serif', serif: true },
  { id: 'Lora', label: 'Lora', css: "'Lora', Georgia, serif", role: 'Contemporary Serif', serif: true },
  { id: 'Libre Baskerville', label: 'Libre Baskerville', css: "'Libre Baskerville', Georgia, serif", role: 'Authoritative Serif', serif: true },
  { id: 'Source Serif 4', label: 'Source Serif 4', css: "'Source Serif 4', Georgia, serif", role: 'Academic Serif', serif: true },
  { id: 'Georgia', label: 'Georgia', css: 'Georgia, serif', role: 'Classic Serif', serif: true },
  { id: 'JetBrains Mono', label: 'JetBrains Mono', css: "'JetBrains Mono', monospace", role: 'Technical Mono', serif: false },
]

export const FONT_PAIRING_PRESETS = [
  { id: 'modern_sans', name: 'Plus Jakarta + Inter', heading: 'Plus Jakarta Sans', body: 'Inter', nameFont: 'Plus Jakarta Sans' },
  { id: 'ibm_precision', name: 'IBM Plex + Inter', heading: 'IBM Plex Sans', body: 'Inter', nameFont: 'IBM Plex Sans' },
  { id: 'classic_editorial', name: 'Merriweather + Source Sans 3', heading: 'Merriweather', body: 'Source Sans 3', nameFont: 'Merriweather' },
  { id: 'academic_lora', name: 'Lora + Source Serif 4', heading: 'Lora', body: 'Source Serif 4', nameFont: 'Lora' },
  { id: 'executive_baskerville', name: 'Libre Baskerville + Lato', heading: 'Libre Baskerville', body: 'Lato', nameFont: 'Libre Baskerville' },
  { id: 'ats_clean', name: 'Inter Clean', heading: 'Inter', body: 'Inter', nameFont: 'Inter' },
]

export const COLOR_PALETTE_PRESETS = [
  {
    id: 'classic_black',
    name: 'Classic Black',
    colors: { primary: '#111827', secondary: '#F3F4F6', heading: '#111827', body: '#1F2937', muted: '#4B5563', divider: '#111827', sidebar_bg: '#F9FAFB', sidebar_text: '#111827', link: '#111827' },
  },
  {
    id: 'slate_professional',
    name: 'Slate Professional',
    colors: { primary: '#334155', secondary: '#E2E8F0', heading: '#0F172A', body: '#1E293B', muted: '#64748B', divider: '#CBD5E1', sidebar_bg: '#F1F5F9', sidebar_text: '#0F172A', link: '#334155' },
  },
  {
    id: 'emerald_executive',
    name: 'Emerald Executive',
    colors: { primary: '#174D38', secondary: '#D6F7E8', heading: '#0E3B2E', body: '#1F2937', muted: '#6B7280', divider: '#D1D5DB', sidebar_bg: '#EEF6F2', sidebar_text: '#0E3B2E', link: '#174D38' },
  },
  {
    id: 'forest_minimal',
    name: 'Forest Minimal',
    colors: { primary: '#1E5643', secondary: '#E5F3EC', heading: '#111827', body: '#1F2937', muted: '#4B5563', divider: '#CBD5E1', sidebar_bg: '#F4F8F6', sidebar_text: '#111827', link: '#1E5643' },
  },
  {
    id: 'burgundy_editorial',
    name: 'Burgundy Editorial',
    colors: { primary: '#6B1D2F', secondary: '#F9ECEF', heading: '#4A121F', body: '#1F2937', muted: '#6B7280', divider: '#E5E7EB', sidebar_bg: '#FAF5F6', sidebar_text: '#3F1420', link: '#6B1D2F' },
  },
  {
    id: 'navy_professional',
    name: 'Navy Professional',
    colors: { primary: '#163853', secondary: '#E2EDF5', heading: '#0F2744', body: '#1F2937', muted: '#64748B', divider: '#CBD5E1', sidebar_bg: '#F3F6FA', sidebar_text: '#0F2744', link: '#163853' },
  },
  {
    id: 'warm_neutral',
    name: 'Warm Neutral',
    colors: { primary: '#78350F', secondary: '#FEF3C7', heading: '#451A03', body: '#292524', muted: '#78716C', divider: '#D6D3D1', sidebar_bg: '#FAF8F5', sidebar_text: '#292524', link: '#78350F' },
  },
  {
    id: 'graphite_modern',
    name: 'Graphite Modern',
    colors: { primary: '#3F3F46', secondary: '#E4E4E7', heading: '#18181B', body: '#27272A', muted: '#71717A', divider: '#D4D4D8', sidebar_bg: '#F4F4F5', sidebar_text: '#18181B', link: '#3F3F46' },
  },
  {
    id: 'monochrome',
    name: 'Monochrome',
    colors: { primary: '#000000', secondary: '#E5E5E5', heading: '#000000', body: '#171717', muted: '#525252', divider: '#A3A3A3', sidebar_bg: '#FFFFFF', sidebar_text: '#000000', link: '#000000' },
  },
  {
    id: 'custom_teal',
    name: 'Ocean Teal',
    colors: { primary: '#0F766E', secondary: '#CCFBF1', heading: '#134E4A', body: '#1F2937', muted: '#64748B', divider: '#CBD5E1', sidebar_bg: '#F0FDFA', sidebar_text: '#134E4A', link: '#0F766E' },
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
  'Internship Resume',
  'General Student Resume',
]

export const ADDITIONAL_SECTION_TYPES = [
  { type: 'summary', label: 'Professional Summary', defaultHeading: 'Professional Summary', slot: 'main' },
  { type: 'experience', label: 'Work Experience', defaultHeading: 'Work Experience', slot: 'main' },
  { type: 'education', label: 'Education', defaultHeading: 'Education', slot: 'main' },
  { type: 'skills', label: 'Technical Skills', defaultHeading: 'Technical Skills', slot: 'sidebar' },
  { type: 'projects', label: 'Projects', defaultHeading: 'Projects', slot: 'main' },
  { type: 'certifications', label: 'Certifications', defaultHeading: 'Certifications', slot: 'sidebar' },
  { type: 'internships', label: 'Internships', defaultHeading: 'Internships', slot: 'main' },
  { type: 'achievements', label: 'Achievements', defaultHeading: 'Achievements', slot: 'main' },
  { type: 'languages', label: 'Languages', defaultHeading: 'Languages', slot: 'sidebar' },
  { type: 'publications', label: 'Publications', defaultHeading: 'Publications', slot: 'main' },
  { type: 'volunteer', label: 'Volunteer Experience', defaultHeading: 'Volunteer Experience', slot: 'main' },
  { type: 'awards', label: 'Awards & Scholarships', defaultHeading: 'Awards', slot: 'main' },
  { type: 'research', label: 'Research Experience', defaultHeading: 'Research Experience', slot: 'main' },
  { type: 'relevant_coursework', label: 'Relevant Coursework', defaultHeading: 'Relevant Coursework', slot: 'sidebar' },
  { type: 'custom', label: 'Custom Section', defaultHeading: 'Custom Section', slot: 'main' },
]

export const CONTEXTUAL_WRITING_TIPS = {
  personal: [
    'Keep contact links clean (remove tracking parameters from LinkedIn/GitHub URLs).',
    'Match your Professional Title closely to the target job role.',
    'Only enable a profile photo if applying to regions or roles where photos are standard.',
  ],
  summary: [
    'Keep it concise (2–4 sentences / 40–75 words) tailored to your target role.',
    'Highlight core technical strengths backed by projects, internships, or coursework.',
    'Avoid generic buzzwords ("hardworking team player") without evidence.',
  ],
  experience: [
    'Start every bullet with a strong past-tense action verb (present tense for current roles).',
    'Focus on what you built, improved, or delivered rather than passive job duties.',
    'Include genuine metrics only when directly verifiable from your real work.',
  ],
  internships: [
    'Clarify your team context, tech stack, and concrete deliverable shipped.',
    'Connect internship outcomes cleanly to your CertiNexus verified credential record.',
  ],
  projects: [
    'Lead with the core architecture problem, key stack, and observable outcome.',
    'Include direct GitHub or live demo URLs when public and working.',
    'Distinguish individual contributions in team or hackathon builds.',
  ],
  education: [
    'Include degree, university, graduation window, and verified CGPA/percentage.',
    'List 3–6 directly relevant upper-division courses for technical applications.',
  ],
  skills: [
    'Group skills cleanly (Languages, Frameworks, Databases, Cloud, Tools) for fast scanning.',
    'Prioritize skills corroborated by coursework, projects, or certificates.',
  ],
  certifications: [
    'Specify exact issuer, completion date, and credential ID or verification URL.',
  ],
  default: [
    'Keep descriptions crisp, parallel in tense, and easy to scan in 6 seconds.',
  ],
}

export const ACTION_WORDS_LIBRARY = [
  {
    category: 'Achievement',
    words: [
      { verb: 'Achieved', meaning: 'Reached a defined target or milestone.', example: 'Achieved 94% test classification accuracy across holdout student documents.', synonyms: ['Attained', 'Reached', 'Secured'] },
      { verb: 'Delivered', meaning: 'Completed and shipped a working system on schedule.', example: 'Delivered a full-stack portal serving student certificate uploads and reports.', synonyms: ['Shipped', 'Completed', 'Produced'] },
      { verb: 'Improved', meaning: 'Made an existing process or system measurably better.', example: 'Improved table extraction consistency across multi-column university marksheets.', synonyms: ['Enhanced', 'Refined', 'Elevated'] },
      { verb: 'Increased', meaning: 'Raised throughput, coverage, or quality metric.', example: 'Increased automated entity extraction coverage across Indian identity documents.', synonyms: ['Boosted', 'Expanded', 'Raised'] },
      { verb: 'Implemented', meaning: 'Put a design, API, or algorithm into production code.', example: 'Implemented Verhoeff checksum validation and field grounding checks in FastAPI.', synonyms: ['Executed', 'Integrated', 'Built'] },
      { verb: 'Optimized', meaning: 'Reduced latency, resource footprint, or failure rates.', example: 'Optimized OCR preprocessing deskew pipeline for faster image ingestion.', synonyms: ['Streamlined', 'Tuned', 'Refined'] },
      { verb: 'Reduced', meaning: 'Decreased errors, turnaround time, or manual effort.', example: 'Reduced manual review overhead via confidence-threshold routing.', synonyms: ['Minimized', 'Cut', 'Lowered'] },
      { verb: 'Accelerated', meaning: 'Sped up delivery, indexing, or user workflow.', example: 'Accelerated batch credential processing using async background job queues.', synonyms: ['Expedited', 'Sped up'] },
    ],
  },
  {
    category: 'Development',
    words: [
      { verb: 'Architected', meaning: 'Designed high-level system structure and contracts.', example: 'Architected a PostgreSQL-backed REST API and normalized schema in Supabase.', synonyms: ['Designed', 'Structured'] },
      { verb: 'Built', meaning: 'Created complete end-to-end software functionality.', example: 'Built interactive split-screen resume preview and vector PDF export engine.', synonyms: ['Constructed', 'Developed', 'Engineered'] },
      { verb: 'Engineered', meaning: 'Applied rigorous software engineering to solve tough constraints.', example: 'Engineered deterministic schema validators with provenance bounding boxes.', synonyms: ['Built', 'Crafted'] },
      { verb: 'Automated', meaning: 'Replaced repetitive manual steps with reliable scripts/pipelines.', example: 'Automated CI build verification and pytest regression runs via GitHub Actions.', synonyms: ['Scheduled', 'Orchestrated'] },
      { verb: 'Integrated', meaning: 'Connected APIs, databases, or ML models seamlessly.', example: 'Integrated Supabase Storage signed URLs with private FastAPI file streaming.', synonyms: ['Unified', 'Connected'] },
      { verb: 'Deployed', meaning: 'Packaged and launched software into target environments.', example: 'Deployed containerized FastAPI and Nginx services via Docker Compose.', synonyms: ['Launched', 'Published'] },
      { verb: 'Refactored', meaning: 'Cleaned and modularized code without altering external behavior.', example: 'Refactored monolithic parser into modular layout and extraction stages.', synonyms: ['Modularized', 'Restructured'] },
    ],
  },
  {
    category: 'Analysis',
    words: [
      { verb: 'Analyzed', meaning: 'Examined data systematically to uncover patterns or bugs.', example: 'Analyzed per-class confusion matrices to isolate misclassified certificate types.', synonyms: ['Examined', 'Audited'] },
      { verb: 'Evaluated', meaning: 'Benchmarked accuracy, latency, or architectural options.', example: 'Evaluated TF-IDF, LinearSVC, and Logistic Regression classifiers on holdout splits.', synonyms: ['Benchmarked', 'Assessed'] },
      { verb: 'Investigated', meaning: 'Tracked down root causes behind edge-case failures.', example: 'Investigated reading-order inversions on skewed multi-column PDFs.', synonyms: ['Probed', 'Diagnosed'] },
      { verb: 'Identified', meaning: 'Pinpointed specific defects, gaps, or key signals.', example: 'Identified duplicate document uploads via perceptual hashing and SHA-256.', synonyms: ['Detected', 'Pinpointed'] },
      { verb: 'Measured', meaning: 'Quantified system performance using reproducible criteria.', example: 'Measured field extraction precision across real university transcripts.', synonyms: ['Quantified', 'Tracked'] },
    ],
  },
  {
    category: 'Leadership',
    words: [
      { verb: 'Led', meaning: 'Guided project direction, architecture, or team execution.', example: 'Led a 3-student team designing an AI credential intelligence platform.', synonyms: ['Directed', 'Spearheaded'] },
      { verb: 'Coordinated', meaning: 'Synchronized tasks and deliverables across contributors.', example: 'Coordinated frontend React milestones alongside FastAPI database migrations.', synonyms: ['Aligned', 'Orchestrated'] },
      { verb: 'Managed', meaning: 'Owned scope, timelines, and operational delivery.', example: 'Managed dataset storage budgets strictly within workspace constraints.', synonyms: ['Oversaw', 'Administered'] },
      { verb: 'Mentored', meaning: 'Guided junior peers on technical tooling and code reviews.', example: 'Mentored peers on Git workflows, REST conventions, and unit testing.', synonyms: ['Coached', 'Guided'] },
    ],
  },
  {
    category: 'Collaboration',
    words: [
      { verb: 'Collaborated', meaning: 'Worked jointly across roles to ship a shared deliverable.', example: 'Collaborated with backend contributors to unify API response contracts.', synonyms: ['Partnered', 'Teamed'] },
      { verb: 'Contributed', meaning: 'Provided meaningful commits, docs, or fixes to a codebase.', example: 'Contributed reusable validation helpers and integration test fixtures.', synonyms: ['Supplied', 'Added'] },
      { verb: 'Partnered', meaning: 'Co-owned initiatives across functional boundaries.', example: 'Partnered across UI design and ML teams to surface model explanations.', synonyms: ['Collaborated', 'Allied'] },
    ],
  },
  {
    category: 'Research',
    words: [
      { verb: 'Researched', meaning: 'Studied literature, datasets, or open-source methods.', example: 'Researched layout-aware OCR table reconstruction benchmarks (PubTabNet, FUNSD).', synonyms: ['Explored', 'Studied'] },
      { verb: 'Experimented', meaning: 'Ran controlled trials comparing hyperparameters or pipelines.', example: 'Experimented with CLAHE contrast normalization and deskew thresholds.', synonyms: ['Tested', 'Prototyped'] },
      { verb: 'Validated', meaning: 'Verified correctness against ground truth or business rules.', example: 'Validated cross-document SGPA progression rules against student transcripts.', synonyms: ['Verified', 'Confirmed'] },
    ],
  },
  {
    category: 'Problem Solving',
    words: [
      { verb: 'Resolved', meaning: 'Fixed blocking bugs or complex integration defects.', example: 'Resolved state desync between live HTML preview and PDF export layout.', synonyms: ['Fixed', 'Corrected'] },
      { verb: 'Debugged', meaning: 'Traced and eliminated subtle runtime errors.', example: 'Debugged async SSE race conditions during concurrent file ingestion.', synonyms: ['Troubleshot', 'Diagnosed'] },
      { verb: 'Simplified', meaning: 'Made complex interfaces or workflows intuitive and fast.', example: 'Simplified multi-section editing using expandable drag-and-drop cards.', synonyms: ['Streamlined', 'Clarified'] },
    ],
  },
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
      content: { degree: '', field_of_study: '', institution: '', location: '', start_date: '', end_date: '', gpa: '', coursework: '', description: '', achievements: '' },
    }
  }
  if (sectionType === 'projects') {
    return {
      id,
      entry_type: 'projects',
      is_visible: true,
      display_order: 0,
      content: { name: '', subtitle: '', project_type: 'Full Stack', technologies: [], github_url: '', live_url: '', start_date: '', end_date: '', description: '', bullets: [''] },
    }
  }
  if (sectionType === 'certifications') {
    return {
      id,
      entry_type: 'certifications',
      is_visible: true,
      display_order: 0,
      content: { title: '', issuer: '', issue_date: '', expiry_date: '', credential_id: '', credential_url: '', description: '', evidence_document_id: '' },
    }
  }
  return {
    id,
    entry_type: sectionType,
    is_visible: true,
    display_order: 0,
    content: { job_title: '', organization: '', company: '', employment_type: '', location: '', start_date: '', end_date: '', currently_working: false, technologies: [], link: '', description: '', bullets: [''] },
  }
}

export function validateResumeLayout(resume) {
  const issues = []
  if (!resume) return issues
  const p = resume.personal || {}
  if (!p.full_name?.trim()) issues.push({ id: 'no_name', severity: 'warn', msg: 'Add your Full Name in Personal Information.' })
  if (!p.email?.trim() && !p.phone?.trim()) issues.push({ id: 'no_contact', severity: 'warn', msg: 'Add at least Email or Phone so recruiters can contact you.' })

  const visibleSections = (resume.sections || []).filter((s) => s.is_visible)
  const populated = visibleSections.filter((s) => (s.section_type === 'summary' ? resume.summary_text?.trim() : (s.entries || []).some((e) => e.is_visible)))
  if (populated.length === 0) issues.push({ id: 'empty_body', severity: 'warn', msg: 'Populate at least one visible resume section.' })

  const totalBullets = (resume.sections || []).reduce((acc, s) => acc + (s.entries || []).reduce((bAcc, e) => bAcc + (e.content?.bullets?.filter(Boolean).length || 0), 0), 0)
  if (totalBullets === 0 && (resume.sections || []).some((s) => ['experience', 'projects', 'internships'].includes(s.section_type) && (s.entries || []).length > 0)) {
    issues.push({ id: 'no_bullets', severity: 'info', msg: 'Add concise action-oriented bullet points to highlight project and experience impact.' })
  }

  return issues
}
