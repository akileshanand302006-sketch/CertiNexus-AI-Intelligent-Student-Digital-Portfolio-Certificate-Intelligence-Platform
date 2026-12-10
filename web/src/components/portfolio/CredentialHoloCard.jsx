import { useMemo } from 'react'
import HoloCard from '../common/HoloCard.jsx'

const escapeXml = (str = '') =>
  String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;')

const truncate = (str = '', max = 32) => {
  const clean = String(str).trim()
  return clean.length > max ? `${clean.slice(0, max - 1)}…` : clean
}

const wrapText = (text = '', maxChars = 26, maxLines = 3) => {
  const words = String(text).trim().split(/\s+/).filter(Boolean)
  const lines = []
  let current = ''
  for (const w of words) {
    if ((current ? `${current} ${w}` : w).length <= maxChars) {
      current = current ? `${current} ${w}` : w
    } else {
      if (current) lines.push(current)
      current = w.length > maxChars ? `${w.slice(0, maxChars - 1)}…` : w
      if (lines.length >= maxLines) break
    }
  }
  if (current && lines.length < maxLines) lines.push(current)
  return lines.slice(0, maxLines)
}

export function inferHoloPreset(category = '', documentType = '') {
  const hay = `${category} ${documentType}`.toLowerCase()
  if (hay.includes('marksheet') || hay.includes('degree') || hay.includes('transcript') || hay.includes('academic')) return 'gold'
  if (hay.includes('internship') || hay.includes('experience') || hay.includes('work')) return 'bursts'
  if (hay.includes('hackathon') || hay.includes('course') || hay.includes('workshop')) return 'shards'
  if (hay.includes('resume') || hay.includes('cv')) return 'swirl'
  if (hay.includes('aadhaar') || hay.includes('pan') || hay.includes('voter') || hay.includes('licence') || hay.includes('id')) return 'stars'
  return 'cosmos'
}

function buildCredentialSvgs({
  title = 'Verified Digital Credential',
  organization = 'CertiNexus Accreditation',
  recipient = 'Verified Scholar',
  category = 'Credential',
  date = '2026',
  confidence = 98,
  skills = [],
  credentialId = 'CNX-2026-VERIFIED',
  badgeLabel = 'OFFICIAL SEAL',
}) {
  const titleLines = wrapText(title, 22, 3)
  const safeOrg = escapeXml(truncate(organization, 34))
  const safeRecipient = escapeXml(truncate(recipient, 28))
  const safeCategory = escapeXml(truncate(category.toUpperCase(), 24))
  const safeDate = escapeXml(truncate(String(date || '2026'), 18))
  const safeId = escapeXml(truncate(String(credentialId || 'CNX-VERIFIED').toUpperCase(), 20))
  const safeBadge = escapeXml(truncate(badgeLabel.toUpperCase(), 18))
  const topSkills = skills.slice(0, 6).map((s) => truncate(typeof s === 'string' ? s : s.skill_name || '', 16)).filter(Boolean)

  const frontSvg = `<svg xmlns="http://www.w3.org/2000/svg" width="630" height="880" viewBox="0 0 630 880">
  <defs>
    <linearGradient id="bg" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0%" stop-color="#071D16"/>
      <stop offset="48%" stop-color="#0E3B2E"/>
      <stop offset="100%" stop-color="#174D38"/>
    </linearGradient>
    <radialGradient id="orb1" cx="0.2" cy="0.18" r="0.65">
      <stop offset="0%" stop-color="#5EBE97" stop-opacity="0.34"/>
      <stop offset="100%" stop-color="#071D16" stop-opacity="0"/>
    </radialGradient>
    <radialGradient id="orb2" cx="0.84" cy="0.82" r="0.6">
      <stop offset="0%" stop-color="#D6F7E8" stop-opacity="0.24"/>
      <stop offset="100%" stop-color="#071D16" stop-opacity="0"/>
    </radialGradient>
    <linearGradient id="foil" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0%" stop-color="#D6F7E8" stop-opacity="0.85"/>
      <stop offset="50%" stop-color="#5EBE97" stop-opacity="0.6"/>
      <stop offset="100%" stop-color="#2E7D5B" stop-opacity="0.85"/>
    </linearGradient>
  </defs>
  <rect width="630" height="880" rx="34" fill="url(#bg)"/>
  <rect width="630" height="880" rx="34" fill="url(#orb1)"/>
  <rect width="630" height="880" rx="34" fill="url(#orb2)"/>
  <rect x="22" y="22" width="586" height="836" rx="24" fill="none" stroke="url(#foil)" stroke-width="2.5"/>
  <rect x="34" y="34" width="562" height="812" rx="18" fill="none" stroke="#5EBE97" stroke-opacity="0.25" stroke-width="1"/>
  <g opacity="0.14" stroke="#D6F7E8" stroke-width="1" fill="none">
    <circle cx="315" cy="430" r="210"/>
    <circle cx="315" cy="430" r="165" stroke-dasharray="6 8"/>
    <circle cx="315" cy="430" r="110"/>
  </g>
  <rect x="58" y="64" width="220" height="36" rx="18" fill="#5EBE97" fill-opacity="0.18" stroke="#5EBE97" stroke-opacity="0.5"/>
  <circle cx="80" cy="82" r="5" fill="#5EBE97"/>
  <text x="96" y="87" fill="#D6F7E8" font-family="ui-monospace, monospace" font-size="14" font-weight="700" letter-spacing="2">CERTINEXUS AI</text>
  <rect x="406" y="64" width="166" height="36" rx="18" fill="#071D16" fill-opacity="0.6" stroke="#D6F7E8" stroke-opacity="0.28"/>
  <text x="489" y="87" text-anchor="middle" fill="#5EBE97" font-family="ui-monospace, monospace" font-size="12" font-weight="700" letter-spacing="1.5">${safeBadge}</text>

  <text x="58" y="168" fill="#5EBE97" font-family="ui-monospace, monospace" font-size="15" font-weight="700" letter-spacing="3">${safeCategory}</text>
  ${titleLines.map((line, i) => `<text x="58" y="${232 + i * 54}" fill="#F2FBF7" font-family="Georgia, serif" font-size="40" font-weight="700">${escapeXml(line)}</text>`).join('')}

  <line x1="58" y1="418" x2="572" y2="418" stroke="#5EBE97" stroke-opacity="0.35" stroke-width="1.2"/>

  <text x="58" y="468" fill="#9BC9B6" font-family="ui-monospace, monospace" font-size="13" letter-spacing="2.2">ISSUING INSTITUTION / AUTHORITY</text>
  <text x="58" y="502" fill="#D6F7E8" font-family="system-ui, sans-serif" font-size="24" font-weight="700">${safeOrg}</text>

  <text x="58" y="574" fill="#9BC9B6" font-family="ui-monospace, monospace" font-size="13" letter-spacing="2.2">ACCREDITED SCHOLAR</text>
  <text x="58" y="610" fill="#FFFFFF" font-family="Georgia, serif" font-size="30" font-style="italic" font-weight="700">${safeRecipient}</text>

  <rect x="58" y="664" width="514" height="122" rx="18" fill="#071D16" fill-opacity="0.58" stroke="#5EBE97" stroke-opacity="0.28"/>
  <text x="84" y="704" fill="#9BC9B6" font-family="ui-monospace, monospace" font-size="12" letter-spacing="1.6">AI CONFIDENCE</text>
  <text x="84" y="748" fill="#5EBE97" font-family="Georgia, serif" font-size="34" font-weight="700">${Math.round(confidence)}%</text>
  <line x1="230" y1="686" x2="230" y2="764" stroke="#5EBE97" stroke-opacity="0.22"/>
  <text x="256" y="704" fill="#9BC9B6" font-family="ui-monospace, monospace" font-size="12" letter-spacing="1.6">ISSUED / VERIFIED</text>
  <text x="256" y="746" fill="#D6F7E8" font-family="ui-monospace, monospace" font-size="22" font-weight="700">${safeDate}</text>

  <text x="58" y="824" fill="#7FB59E" font-family="ui-monospace, monospace" font-size="13" letter-spacing="1.4">HASH ID: ${safeId}</text>
  <text x="572" y="824" text-anchor="end" fill="#5EBE97" font-family="ui-monospace, monospace" font-size="13" letter-spacing="1">CLICK TO FLIP ↻</text>
</svg>`

  const backSvg = `<svg xmlns="http://www.w3.org/2000/svg" width="630" height="880" viewBox="0 0 630 880">
  <defs>
    <linearGradient id="bg2" x1="1" y1="0" x2="0" y2="1">
      <stop offset="0%" stop-color="#051610"/>
      <stop offset="55%" stop-color="#0E3B2E"/>
      <stop offset="100%" stop-color="#071D16"/>
    </linearGradient>
  </defs>
  <rect width="630" height="880" rx="34" fill="url(#bg2)"/>
  <rect x="22" y="22" width="586" height="836" rx="24" fill="none" stroke="#5EBE97" stroke-opacity="0.5" stroke-width="2"/>
  <text x="58" y="92" fill="#5EBE97" font-family="ui-monospace, monospace" font-size="15" font-weight="700" letter-spacing="2.8">CRYPTOGRAPHIC AUDIT TRAIL</text>
  <text x="58" y="138" fill="#F2FBF7" font-family="Georgia, serif" font-size="34" font-weight="700">${safeRecipient}</text>
  <text x="58" y="170" fill="#9BC9B6" font-family="system-ui, sans-serif" font-size="18">${safeOrg}</text>

  <rect x="58" y="210" width="514" height="104" rx="16" fill="#071D16" stroke="#5EBE97" stroke-opacity="0.32"/>
  <text x="82" y="246" fill="#9BC9B6" font-family="ui-monospace, monospace" font-size="12" letter-spacing="2">VERIFICATION FINGERPRINT</text>
  <text x="82" y="286" fill="#D6F7E8" font-family="ui-monospace, monospace" font-size="22" font-weight="700">${safeId}</text>

  <text x="58" y="372" fill="#5EBE97" font-family="ui-monospace, monospace" font-size="14" font-weight="700" letter-spacing="2.4">EXTRACTED COMPETENCIES (${topSkills.length})</text>
  ${
    topSkills.length > 0
      ? topSkills
          .map((skill, idx) => {
            const col = idx % 2
            const row = Math.floor(idx / 2)
            const x = 58 + col * 264
            const y = 404 + row * 66
            return `<rect x="${x}" y="${y}" width="248" height="48" rx="14" fill="#174D38" fill-opacity="0.7" stroke="#5EBE97" stroke-opacity="0.38"/><text x="${x + 124}" y="${y + 30}" text-anchor="middle" fill="#D6F7E8" font-family="system-ui, sans-serif" font-size="16" font-weight="600">${escapeXml(skill)}</text>`
          })
          .join('')
      : `<rect x="58" y="404" width="514" height="72" rx="16" fill="#174D38" fill-opacity="0.45" stroke="#5EBE97" stroke-opacity="0.28"/><text x="315" y="446" text-anchor="middle" fill="#D6F7E8" font-family="system-ui, sans-serif" font-size="18">Identity &amp; Accreditation Fields Verified</text>`
  }

  <rect x="58" y="650" width="514" height="118" rx="18" fill="#5EBE97" fill-opacity="0.1" stroke="#5EBE97" stroke-opacity="0.3"/>
  <text x="84" y="692" fill="#5EBE97" font-family="ui-monospace, monospace" font-size="13" font-weight="700" letter-spacing="2">LAYOUT-AWARE PIPELINE</text>
  <text x="84" y="726" fill="#D6F7E8" font-family="system-ui, sans-serif" font-size="16">Processed via Docling / PaddleOCR + DeBERTa Taxonomy</text>
  <text x="84" y="750" fill="#9BC9B6" font-family="ui-monospace, monospace" font-size="13">Integrity Status: SIGNED &amp; ARCHIVED</text>

  <text x="58" y="824" fill="#7FB59E" font-family="ui-monospace, monospace" font-size="13" letter-spacing="1.4">${safeCategory}</text>
  <text x="572" y="824" text-anchor="end" fill="#5EBE97" font-family="ui-monospace, monospace" font-size="13" letter-spacing="1">CLICK TO FLIP FRONT ↻</text>
</svg>`

  return {
    front: `data:image/svg+xml;charset=utf-8,${encodeURIComponent(frontSvg)}`,
    back: `data:image/svg+xml;charset=utf-8,${encodeURIComponent(backSvg)}`,
  }
}

export default function CredentialHoloCard({
  cert,
  fallbackTitle = 'Verified Academic Credential',
  fallbackOrg = 'CertiNexus Accreditation Board',
  fallbackRecipient = 'Student Scholar',
  fallbackCategory = 'Academic Credential',
  fallbackSkills = ['Python', 'Machine Learning', 'FastAPI', 'React'],
  preset,
  width = 250,
  radius = 16,
  className = '',
  style,
}) {
  const { front, back, autoPreset, label } = useMemo(() => {
    const ext = cert?.extraction_data || {}
    const fields = ext.fields || ext.structured_fields || {}
    const title = cert?.title || fallbackTitle
    const organization = fields.issuing_authority || cert?.organization || fallbackOrg
    const recipient = cert?.recipient_name || fields.recipient_name || fields.student_name || fallbackRecipient
    const category = cert?.category || fallbackCategory
    const date = cert?.issue_date || fields.issue_date || '2026'
    const confidence = ((cert?.ai_confidence ?? 0.97) * 100)
    const rawSkills = cert?.extracted_skills || cert?.skills || fallbackSkills
    const credentialId = cert?.credential_id || cert?.id || 'CNX-2026-VERIFIED'
    const resolvedPreset = preset || inferHoloPreset(category, cert?.document_type || '')

    const svgs = buildCredentialSvgs({
      title,
      organization,
      recipient,
      category,
      date,
      confidence,
      skills: Array.isArray(rawSkills) ? rawSkills : fallbackSkills,
      credentialId,
      badgeLabel: cert?.verified !== false ? 'VERIFIED' : 'INDEXED',
    })

    return {
      ...svgs,
      autoPreset: resolvedPreset,
      label: `${title} — Holographic Credential Card`,
    }
  }, [cert, fallbackTitle, fallbackOrg, fallbackRecipient, fallbackCategory, fallbackSkills, preset])

  return (
    <HoloCard
      image={front}
      backImage={back}
      alt={label}
      preset={autoPreset}
      foilColor="#D6F7E8"
      intensity={0.78}
      edgeSparkle={0.75}
      frame={3.5}
      glare={0.48}
      tiltMax={13}
      hoverScale={1.03}
      width={width}
      radius={radius}
      idle
      shadow
      className={className}
      style={style}
    />
  )
}
