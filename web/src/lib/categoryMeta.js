import {
  FileUser, Award, GraduationCap, Fingerprint, Vote,
  CreditCard, IdCard, Car, FileQuestion, Braces,
  BrainCircuit, Database, Cpu, Handshake
} from 'lucide-react'
import {
  SiPython, SiReact, SiTypescript, SiJavascript, SiFastapi,
  SiPostgresql, SiMongodb, SiMysql, SiDocker, SiGit, SiNodedotjs,
  SiPandas, SiNumpy, SiScikitlearn, SiTensorflow, SiPytorch,
  SiHtml5, SiCss, SiAngular, SiExpress, SiCplusplus, SiSqlite, SiOpenjdk
} from 'react-icons/si'

/**
 * Single Source of Truth for Document Categories (color + lucide icon + short label)
 * Used identically across Dashboard, Upload, Portfolio, Skills, and Analytics.
 */
export const CATEGORY_META_LIST = [
  {
    key: 'resume',
    label: 'Resume / CV',
    match: ['resume', 'cv', 'curriculum vitae'],
    color: '#10B981',
    tintBg: 'rgba(16, 185, 129, 0.13)',
    icon: FileUser,
  },
  {
    key: 'certificate',
    label: 'Internship & Course Certificates',
    match: ['internship', 'course', 'certificate', 'certification', 'workshop', 'conference', 'hackathon', 'seminar', 'cultural', 'sports', 'volunteer', 'technical competition', 'achievement', 'experience'],
    color: '#A78BFA',
    tintBg: 'rgba(167, 139, 250, 0.13)',
    icon: Award,
  },
  {
    key: 'marksheet',
    label: 'Academic Marksheet / Transcript',
    match: ['marksheet', 'transcript', 'academic', 'semester', 'degree', 'diploma', 'fee receipt', 'timetable'],
    color: '#818CF8',
    tintBg: 'rgba(129, 140, 248, 0.13)',
    icon: GraduationCap,
  },
  {
    key: 'aadhaar',
    label: 'Aadhaar Card',
    match: ['aadhaar', 'uidai'],
    color: '#F5B942',
    tintBg: 'rgba(245, 185, 66, 0.13)',
    icon: Fingerprint,
  },
  {
    key: 'voter_id',
    label: 'Voter ID (EPIC)',
    match: ['voter', 'epic'],
    color: '#F87171',
    tintBg: 'rgba(248, 113, 113, 0.13)',
    icon: Vote,
  },
  {
    key: 'pan',
    label: 'PAN Card',
    match: ['pan'],
    color: '#38BDF8',
    tintBg: 'rgba(56, 189, 248, 0.13)',
    icon: CreditCard,
  },
  {
    key: 'student_id',
    label: 'College & Student ID',
    match: ['student id', 'college id', 'student_id', 'college_id'],
    color: '#22D3EE',
    tintBg: 'rgba(34, 211, 238, 0.13)',
    icon: IdCard,
  },
  {
    key: 'driving_licence',
    label: 'Driving Licence',
    match: ['driving', 'licence', 'license', 'vehicle', 'rc'],
    color: '#FB923C',
    tintBg: 'rgba(251, 146, 60, 0.13)',
    icon: Car,
  },
]

export const DEFAULT_CATEGORY_META = {
  key: 'other',
  label: 'Other Document',
  color: '#94A3B8',
  tintBg: 'rgba(148, 163, 184, 0.13)',
  icon: FileQuestion,
}

export function getCategoryMeta(rawCategory = '', rawDocType = '') {
  const hay = `${rawCategory} ${rawDocType}`.toLowerCase().trim()
  if (!hay) return DEFAULT_CATEGORY_META

  // Priority check: specific IDs / Academic before generic certificate words
  const ordered = [
    'aadhaar',
    'voter_id',
    'pan',
    'student_id',
    'driving_licence',
    'marksheet',
    'resume',
    'certificate',
  ]
  for (const k of ordered) {
    const entry = CATEGORY_META_LIST.find((m) => m.key === k)
    if (entry && entry.match.some((token) => hay.includes(token))) {
      return {
        ...entry,
        displayName: rawCategory || entry.label,
      }
    }
  }
  return {
    ...DEFAULT_CATEGORY_META,
    displayName: rawCategory || 'Other Document',
  }
}

export const SKILL_CATEGORIES = [
  'Languages',
  'Frameworks & ML',
  'Tools & Databases',
  'Engineering Concepts',
  'Professional Competencies',
]

export const SKILL_CATEGORY_META = {
  Languages: {
    shortLabel: 'Languages',
    color: '#22D3EE',
    tintBg: 'rgba(34, 211, 238, 0.13)',
    icon: Braces,
    tokens: ['python', 'typescript', 'javascript', 'java', 'sql', 'c', 'c++', 'html', 'css', 'go', 'rust', 'php', 'r'],
  },
  'Frameworks & ML': {
    shortLabel: 'Frameworks & ML',
    color: '#A78BFA',
    tintBg: 'rgba(167, 139, 250, 0.13)',
    icon: BrainCircuit,
    tokens: ['fastapi', 'react', 'scikit-learn', 'pandas', 'numpy', 'next.js', 'tailwind css', 'django', 'flask', 'tensorflow', 'pytorch', 'angular', 'express', 'node.js'],
  },
  'Tools & Databases': {
    shortLabel: 'Tools & DBs',
    color: '#10B981',
    tintBg: 'rgba(16, 185, 129, 0.13)',
    icon: Database,
    tokens: ['sqlite', 'git', 'docker', 'postgresql', 'redis', 'aws', 'linux', 'github', 'mongodb', 'mysql', 'oracle'],
  },
  'Engineering Concepts': {
    shortLabel: 'Concepts',
    color: '#818CF8',
    tintBg: 'rgba(129, 140, 248, 0.13)',
    icon: Cpu,
    tokens: ['software development', 'frontend development', 'backend development', 'ai', 'machine learning', 'deep learning', 'system architecture', 'data structures', 'algorithms', 'nlp', 'ocr'],
  },
  'Professional Competencies': {
    shortLabel: 'Professional',
    color: '#F5B942',
    tintBg: 'rgba(245, 185, 66, 0.13)',
    icon: Handshake,
    tokens: [],
  },
}

export function categorizeSkillName(skillName = '') {
  const lower = String(skillName).trim().toLowerCase()
  for (const cat of SKILL_CATEGORIES) {
    if (cat === 'Professional Competencies') continue
    if (SKILL_CATEGORY_META[cat].tokens.includes(lower)) {
      return { category: cat, ...SKILL_CATEGORY_META[cat] }
    }
  }
  return { category: 'Professional Competencies', ...SKILL_CATEGORY_META['Professional Competencies'] }
}

const TECH_LOGOS = {
  python: SiPython,
  react: SiReact,
  typescript: SiTypescript,
  javascript: SiJavascript,
  fastapi: SiFastapi,
  postgresql: SiPostgresql,
  mongodb: SiMongodb,
  mysql: SiMysql,
  docker: SiDocker,
  git: SiGit,
  'node.js': SiNodedotjs,
  nodejs: SiNodedotjs,
  pandas: SiPandas,
  numpy: SiNumpy,
  'scikit-learn': SiScikitlearn,
  tensorflow: SiTensorflow,
  pytorch: SiPytorch,
  html: SiHtml5,
  html5: SiHtml5,
  css: SiCss,
  css3: SiCss,
  angular: SiAngular,
  express: SiExpress,
  'c++': SiCplusplus,
  sqlite: SiSqlite,
  java: SiOpenjdk,
}

export function getSkillIconComponent(skillName = '') {
  const key = String(skillName).trim().toLowerCase()
  if (TECH_LOGOS[key]) return { Component: TECH_LOGOS[key], isBrand: true }
  const meta = categorizeSkillName(skillName)
  return { Component: meta.icon, isBrand: false }
}
