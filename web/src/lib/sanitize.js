/**
 * CertiNexus AI — DOMPurify Sanitization & Safe URL Validation Utilities
 * Prevents XSS, javascript:/vbscript:/data:text/html URL execution, and unsafe HTML rendering.
 */

import DOMPurify from 'dompurify'

export function sanitizeHtml(dirtyHtml) {
  if (!dirtyHtml || typeof dirtyHtml !== 'string') return ''
  return DOMPurify.sanitize(dirtyHtml, {
    USE_PROFILES: { html: true },
    FORBID_TAGS: ['script', 'style', 'iframe', 'object', 'embed', 'form'],
    FORBID_ATTR: ['onerror', 'onload', 'onclick', 'onmouseover', 'onfocus'],
  })
}

export function sanitizePlainText(value) {
  if (value == null) return ''
  return DOMPurify.sanitize(String(value), { ALLOWED_TAGS: [], ALLOWED_ATTR: [] })
}

export function isSafeUrl(rawUrl, { allowRelative = true } = {}) {
  if (!rawUrl || typeof rawUrl !== 'string') return false
  const trimmed = rawUrl.trim()
  if (!trimmed) return false
  if (allowRelative && trimmed.startsWith('/') && !trimmed.startsWith('//')) {
    return true
  }
  try {
    const parsed = new URL(trimmed)
    return ['http:', 'https:', 'mailto:'].includes(parsed.protocol)
  } catch {
    return false
  }
}

export function sanitizeHref(rawUrl, fallback = null) {
  return isSafeUrl(rawUrl) ? rawUrl.trim() : fallback
}
