import { useMemo } from 'react'
import { useQuery } from '@tanstack/react-query'
import api from '../lib/api.js'
import { useAuth } from '../lib/auth.jsx'
import { categorizeSkillName, SKILL_CATEGORIES, getCategoryMeta } from '../lib/categoryMeta.js'

function parseExtractedSkills(cert) {
  if (!cert) return []
  if (Array.isArray(cert.extracted_skills)) return cert.extracted_skills
  if (typeof cert.extracted_skills === 'string') {
    try {
      const parsed = JSON.parse(cert.extracted_skills)
      return Array.isArray(parsed) ? parsed : []
    } catch {
      return []
    }
  }
  return []
}

export function cleanDocumentTitle(cert) {
  if (!cert) return 'Document'
  const raw = (cert.title || cert.original_filename || 'Document')
    .replace(/Student Portfolio & Skill Profile — /g, '')
    .replace(/FlowCV Resume — /g, '')
    .trim()
  return raw || cert.category || 'Document'
}

/**
 * Single source of truth selector for documents, categories, and skills across all pages.
 * Guarantees consistent unique skill counts and detection counts everywhere.
 */
const ACTIVE_PROCESSING_STATUSES = new Set([
  'uploaded',
  'queued',
  'processing',
  'pending',
  'ocr_processing',
  'extracting',
  'classifying',
  'analyzing',
])

export function useSkillStats() {
  const { user } = useAuth()
  const uid = user?.id || 'anon'

  const portfolioQuery = useQuery({
    queryKey: ['portfolio', uid],
    queryFn: () => api.getPortfolio(),
    enabled: !!user?.id,
    placeholderData: (prev) => prev,
    refetchInterval: (query) => {
      const certs = query.state.data?.certificates || []
      const anyActive = certs.some((c) => ACTIVE_PROCESSING_STATUSES.has(String(c?.status || '').toLowerCase()))
      return anyActive ? 2500 : false
    },
  })

  const hasActiveCerts = (portfolioQuery.data?.certificates || []).some((c) =>
    ACTIVE_PROCESSING_STATUSES.has(String(c?.status || '').toLowerCase())
  )

  const analyticsQuery = useQuery({
    queryKey: ['analytics', uid],
    queryFn: () => api.getAnalytics(),
    enabled: !!user?.id,
    placeholderData: (prev) => prev,
    refetchInterval: hasActiveCerts ? 2500 : false,
  })

  const skillGraphQuery = useQuery({
    queryKey: ['portfolio-skill-graph', uid],
    queryFn: () => api.getPortfolioSkillGraph(),
    enabled: !!user?.id,
    placeholderData: (prev) => prev,
    refetchInterval: hasActiveCerts ? 3500 : false,
  })

  const analytics = analyticsQuery.data
  const portfolio = portfolioQuery.data
  const skillGraph = skillGraphQuery.data

  const stats = useMemo(() => {
    const certificates = portfolio?.certificates || []
    const backendSkills = portfolio?.skills || []

    // Build evidence graph map keyed by lowercase skill name
    const evidenceMap = {}
    ;(skillGraph?.skills || []).forEach((s) => {
      if (s?.skill) evidenceMap[s.skill.toLowerCase()] = s
    })

    // Map unique canonical skill -> { name, category, color, icon, rawOccurrences, docMap }
    const skillMap = new Map()

    const upsertSkill = (rawName, occCount = 1) => {
      const clean = String(rawName || '').trim()
      if (!clean) return null
      const key = clean.toLowerCase()
      if (!skillMap.has(key)) {
        const meta = categorizeSkillName(clean)
        skillMap.set(key, {
          key,
          name: clean,
          category: meta.category,
          color: meta.color,
          tintBg: meta.tintBg,
          icon: meta.icon,
          occurrenceCount: Number(occCount || 0),
          docCounts: new Map(), // docId -> { id, title, organization, category, docType, count }
        })
      }
      return skillMap.get(key)
    }

    // Seed from backend normalized StudentSkill records + analytics
    backendSkills.forEach((s) => {
      const entry = upsertSkill(s.skill_name, s.occurrence_count || 1)
      if (entry && s.occurrence_count) {
        entry.occurrenceCount = Math.max(entry.occurrenceCount, Number(s.occurrence_count || 1))
      }
    })
    Object.entries(analytics?.skills_distribution || {}).forEach(([name, count]) => {
      const entry = upsertSkill(name, count)
      if (entry) entry.occurrenceCount = Math.max(entry.occurrenceCount, Number(count || 1))
    })

    // Attribute per-document evidence cleanly (deduplicated per document with xCount)
    const byDocument = {}
    certificates.forEach((cert) => {
      const certSkills = parseExtractedSkills(cert)
      const docTitle = cleanDocumentTitle(cert)
      const uniqueInDoc = new Set()

      certSkills.forEach((rawSkill) => {
        const entry = upsertSkill(rawSkill, 1)
        if (!entry) return
        uniqueInDoc.add(entry.name)
        const existingDoc = entry.docCounts.get(cert.id)
        if (existingDoc) {
          existingDoc.count += 1
        } else {
          entry.docCounts.set(cert.id, {
            id: cert.id,
            title: docTitle,
            organization: cert.organization || 'Issuing Authority',
            category: cert.category || cert.document_type || 'Document',
            docType: cert.document_type || 'certificate',
            issueDate: cert.issue_date || cert.created_at || null,
            count: 1,
          })
        }
      })

      byDocument[cert.id] = {
        cert,
        title: docTitle,
        skills: Array.from(uniqueInDoc),
        count: uniqueInDoc.size,
      }
    })

    // Finalize normalized skill list
    const skillsList = Array.from(skillMap.values())
      .map((item) => {
        const sources = Array.from(item.docCounts.values())
        const ev = evidenceMap[item.key]
        const docOccurrences = sources.reduce((acc, s) => acc + s.count, 0)
        const detections = Math.max(item.occurrenceCount, docOccurrences, 1)
        const sourceCount = sources.length
        const hasCredentialSource = sources.some((src) => String(src.docType || '').toLowerCase() !== 'resume')
        const isVerified = Boolean(ev?.independently_verified) || hasCredentialSource || sourceCount >= 2

        return {
          name: item.name,
          category: item.category,
          color: item.color,
          tintBg: item.tintBg,
          icon: item.icon,
          detections,
          totalDetections: detections,
          sourceCount,
          sources,
          isVerified,
          verified: isVerified,
          evidenceTier: ev?.evidence_tier || (isVerified ? 'Evidence-Supported' : 'Mentioned Only'),
        }
      })
      .sort((a, b) => b.detections - a.detections || a.name.localeCompare(b.name))

    // Aggregate per skill category
    const byCategory = {}
    SKILL_CATEGORIES.forEach((cat) => {
      byCategory[cat] = {
        category: cat,
        skills: [],
        uniqueCount: 0,
        verifiedCount: 0,
        mentionedCount: 0,
        totalDetections: 0,
      }
    })

    let totalDetections = 0
    let verifiedSkillsCount = 0
    let mentionedOnlyCount = 0

    skillsList.forEach((s) => {
      totalDetections += s.detections
      if (s.isVerified) verifiedSkillsCount += 1
      else mentionedOnlyCount += 1

      const bucket = byCategory[s.category] || byCategory['Professional Competencies']
      bucket.skills.push(s)
      bucket.uniqueCount += 1
      bucket.totalDetections += s.detections
      if (s.isVerified) bucket.verifiedCount += 1
      else bucket.mentionedCount += 1
    })

    // Aggregate document category distribution with unified categoryMeta
    const rawCatDist = analytics?.category_distribution || portfolio?.category_distribution || {}
    const totalDocs = certificates.length || Number(analytics?.total_certificates || 0)
    const documentCategories = Object.entries(rawCatDist).map(([name, count]) => {
      const meta = getCategoryMeta(name)
      const val = Number(count || 0)
      const pct = totalDocs > 0 ? Math.round((val / totalDocs) * 100) : 0
      return {
        name,
        value: val,
        pct,
        color: meta.color,
        tintBg: meta.tintBg,
        icon: meta.icon,
      }
    })

    const byDocumentList = Object.entries(byDocument).map(([docId, item]) => ({
      id: item.cert?.id ?? docId,
      title: item.title,
      category: item.cert?.category || item.cert?.document_type || 'Document',
      docType: item.cert?.document_type || 'certificate',
      skillCount: item.count,
      skills: item.skills,
      cert: item.cert,
    }))

    return {
      uniqueSkills: skillsList.length,
      totalDetections,
      verifiedSkillsCount,
      mentionedOnlyCount,
      skillsList,
      byCategory,
      byDocument,
      byDocumentList,
      certificates,
      documentCount: totalDocs,
      documentCategories,
      domainCount: documentCategories.filter((c) => c.value > 0).length,
      completeness: Math.round(analytics?.portfolio_completeness ?? portfolio?.portfolio_completeness ?? 0),
    }
  }, [analytics, portfolio, skillGraph])

  return {
    ...stats,
    analytics,
    portfolio,
    skillGraph,
    isLoading: analyticsQuery.isLoading && portfolioQuery.isLoading,
    isError: analyticsQuery.isError && portfolioQuery.isError,
    error: analyticsQuery.error || portfolioQuery.error,
    refetchAll: () => {
      analyticsQuery.refetch()
      portfolioQuery.refetch()
      skillGraphQuery.refetch()
    },
  }
}
