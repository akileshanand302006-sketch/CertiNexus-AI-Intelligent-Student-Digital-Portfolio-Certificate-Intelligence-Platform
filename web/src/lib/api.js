/**
 * CertiNexus AI — API Client
 */

const API_BASE = import.meta.env.VITE_API_URL || '/api'

class ApiClient {
  constructor() {
    this.baseUrl = API_BASE
  }

  getToken() {
    return localStorage.getItem('certinexus_token')
  }

  setToken(token) {
    localStorage.setItem('certinexus_token', token)
  }

  setRefreshToken(token) {
    localStorage.setItem('certinexus_refresh_token', token)
  }

  clearTokens() {
    localStorage.removeItem('certinexus_token')
    localStorage.removeItem('certinexus_refresh_token')
  }

  async request(path, options = {}) {
    const url = `${this.baseUrl}${path}`
    const headers = { ...options.headers }

    const token = this.getToken()
    if (token) {
      headers['Authorization'] = `Bearer ${token}`
    }

    if (!(options.body instanceof FormData)) {
      headers['Content-Type'] = 'application/json'
    }

    const response = await fetch(url, { ...options, headers })

    if (response.status === 401 && !path.startsWith('/auth/')) {
      this.clearTokens()
      const publicPaths = ['/', '/login', '/register']
      const isPublic = publicPaths.includes(window.location.pathname) || window.location.pathname.startsWith('/portfolio/')
      if (!isPublic) {
        window.location.href = '/login'
      }
      throw new Error('Unauthorized')
    }

    if (!response.ok) {
      const error = await response.json().catch(() => ({ detail: 'Request failed' }))
      throw new Error(error.detail || 'Request failed')
    }

    return response.json()
  }

  // Auth
  async register(data) {
    const result = await this.request('/auth/register', {
      method: 'POST', body: JSON.stringify(data)
    })
    this.setToken(result.access_token)
    this.setRefreshToken(result.refresh_token)
    return result
  }

  async login(data) {
    const result = await this.request('/auth/login', {
      method: 'POST', body: JSON.stringify(data)
    })
    this.setToken(result.access_token)
    this.setRefreshToken(result.refresh_token)
    return result
  }

  logout() { this.clearTokens() }

  // Users
  getMe() { return this.request('/users/me') }
  updateMe(data) {
    return this.request('/users/me', { method: 'PATCH', body: JSON.stringify(data) })
  }

  // Certificates
  async uploadCertificate(file, asyncMode = false) {
    const formData = new FormData()
    formData.append('file', file)
    return this.request(`/certificates/upload?async_mode=${asyncMode ? 'true' : 'false'}`, { method: 'POST', body: formData })
  }
  getCertificateEventsUrl(id) {
    const token = this.getToken()
    return `${this.baseUrl}/certificates/${id}/events${token ? `?token=${encodeURIComponent(token)}` : ''}`
  }
  getCertificates() { return this.request('/certificates') }
  getCertificate(id) { return this.request(`/certificates/${id}`) }
  updateCertificate(id, data) {
    return this.request(`/certificates/${id}`, { method: 'PATCH', body: JSON.stringify(data) })
  }
  reviewCertificateField(id, payload) {
    return this.request(`/certificates/${id}/fields`, { method: 'PATCH', body: JSON.stringify(payload) })
  }
  getCertificateCorrections(id) { return this.request(`/certificates/${id}/corrections`) }
  verifyCertificateUrl(id) {
    return this.request(`/certificates/${id}/verify-url`, { method: 'POST' })
  }
  getCertificateReportUrl(id, format = 'pdf', disposition = 'attachment') {
    return `${this.baseUrl}/certificates/${id}/report?format=${format}&disposition=${disposition}`
  }
  deleteCertificate(id) {
    return this.request(`/certificates/${id}`, { method: 'DELETE' })
  }
  getProcessingStatus(id) { return this.request(`/certificates/${id}/processing-status`) }
  confirmCertificate(id) {
    return this.request(`/certificates/${id}/confirm`, { method: 'POST' })
  }
  reprocessCertificate(id, asyncMode = false) {
    return this.request(`/certificates/${id}/reprocess?async_mode=${asyncMode ? 'true' : 'false'}`, { method: 'POST' })
  }
  getCertificateExtraction(id) {
    return this.request(`/certificates/${id}/extraction`)
  }
  getCertificateExplanation(id) {
    return this.request(`/certificates/${id}/explanation`)
  }
  getCertificateOcr(id) {
    return this.request(`/certificates/${id}/ocr`)
  }
  correctCertificateField(id, data) {
    return this.request(`/certificates/${id}/correct`, { method: 'POST', body: JSON.stringify(data) })
  }
  getCertificateFileUrl(id) {
    const token = this.getToken()
    return `${this.baseUrl}/certificates/${id}/file${token ? `?token=${encodeURIComponent(token)}` : ''}`
  }

  async downloadAuthenticatedFile(url, filename, options = {}) {
    const headers = { ...options.headers }
    const token = this.getToken()
    if (token) headers['Authorization'] = `Bearer ${token}`
    const resp = await fetch(url, { ...options, headers })
    if (!resp.ok) {
      const err = await resp.json().catch(() => ({ detail: 'Download failed' }))
      throw new Error(err.detail || 'Download failed')
    }
    const blob = await resp.blob()
    const blobUrl = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = blobUrl
    a.download = filename
    document.body.appendChild(a)
    a.click()
    a.remove()
    setTimeout(() => URL.revokeObjectURL(blobUrl), 5000)
  }

  // Analytics
  getAnalytics() { return this.request('/analytics') }

  // Portfolio
  getPortfolio() { return this.request('/portfolio') }
  updatePortfolio(data) {
    return this.request('/portfolio', { method: 'PATCH', body: JSON.stringify(data) })
  }
  getPublicPortfolio(username) { return this.request(`/portfolio/public/${username}`) }
  getPortfolioSkillGraph() { return this.request('/portfolio/skill-graph') }
  getAcademicTrajectory() { return this.request('/portfolio/academic-trajectory') }
  getPortfolioReportUrl() { return `${this.baseUrl}/portfolio/report?disposition=attachment` }

  // Search
  searchCertificates(query, category) {
    const params = new URLSearchParams()
    if (query) params.set('q', query)
    if (category) params.set('category', category)
    return this.request(`/search?${params}`)
  }

  // Resume Studio
  getResumeData() { return this.request('/resume/data') }
  generateResume(data) {
    return this.request('/resume/generate', { method: 'POST', body: JSON.stringify(data) })
  }
  compileAtsResume(data) {
    return this.request('/resume/ats-compile', { method: 'POST', body: JSON.stringify(data) })
  }
  async exportAtsResume(data, format = 'pdf') {
    const url = `${this.baseUrl}/resume/ats-export?format=${format}`
    const ext = format === 'docx' ? 'docx' : 'pdf'
    return this.downloadAuthenticatedFile(url, `certinexus-ats-${data?.focus || 'sde'}.${ext}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(data || {}),
    })
  }
  saveResumeToPortfolio(data) {
    return this.request('/resume/save-to-portfolio', { method: 'POST', body: JSON.stringify(data) })
  }

  // Resume Studio — Full Workspace APIs
  getResumeTemplates() { return this.request('/resume/templates') }
  getResumePortfolioSources() { return this.request('/resume/portfolio-sources') }
  listResumes() { return this.request('/resume/resumes') }
  createResume(data) {
    return this.request('/resume/resumes', { method: 'POST', body: JSON.stringify(data) })
  }
  getResume(id) { return this.request(`/resume/resumes/${id}`) }
  updateResume(id, data) {
    return this.request(`/resume/resumes/${id}`, { method: 'PUT', body: JSON.stringify(data) })
  }
  duplicateResume(id, data = {}) {
    return this.request(`/resume/resumes/${id}/duplicate`, { method: 'POST', body: JSON.stringify(data) })
  }
  deleteResume(id) {
    return this.request(`/resume/resumes/${id}`, { method: 'DELETE' })
  }
  createResumeVersion(id, data = {}) {
    return this.request(`/resume/resumes/${id}/versions`, { method: 'POST', body: JSON.stringify(data) })
  }
  restoreResumeVersion(id, versionId) {
    return this.request(`/resume/resumes/${id}/versions/${versionId}/restore`, { method: 'POST' })
  }
  async importResumeFile({ file, pastedText }) {
    const formData = new FormData()
    if (file) formData.append('file', file)
    if (pastedText) formData.append('pasted_text', pastedText)
    return this.request('/resume/import', { method: 'POST', body: formData })
  }
  listResumeImports() { return this.request('/resume/imports') }
  deleteResumeImport(importId) {
    return this.request(`/resume/imports/${importId}`, { method: 'DELETE' })
  }
  async exportStudioResume(id, title = 'Resume', format = 'pdf', pageSize = 'A4') {
    const safeName = (title || 'Resume').replace(/[^a-z0-9-_]/gi, '_')
    const url = `${this.baseUrl}/resume/resumes/${id}/export?format=${format}&page_size=${pageSize}`
    return this.downloadAuthenticatedFile(url, `${safeName}.${format}`, { method: 'POST' })
  }
  aiAssistResumeText(data) {
    return this.request('/resume/ai/assist', { method: 'POST', body: JSON.stringify(data) })
  }
  aiMatchJobDescription(data) {
    return this.request('/resume/ai/jd-match', { method: 'POST', body: JSON.stringify(data) })
  }
  aiAuditResumeAts(resumePayload) {
    return this.request('/resume/ai/ats-audit', { method: 'POST', body: JSON.stringify(resumePayload) })
  }

  // Cover Letter Studio
  listCoverLetters() { return this.request('/resume/cover-letters') }
  createCoverLetter(data) {
    return this.request('/resume/cover-letters', { method: 'POST', body: JSON.stringify(data) })
  }
  updateCoverLetter(id, data) {
    return this.request(`/resume/cover-letters/${id}`, { method: 'PUT', body: JSON.stringify(data) })
  }
  deleteCoverLetter(id) {
    return this.request(`/resume/cover-letters/${id}`, { method: 'DELETE' })
  }
  aiDraftCoverLetter(data) {
    return this.request('/resume/cover-letters/ai-draft', { method: 'POST', body: JSON.stringify(data) })
  }
  async exportCoverLetterPdf(id, title = 'Cover_Letter') {
    const safeName = (title || 'Cover_Letter').replace(/[^a-z0-9-_]/gi, '_')
    return this.downloadAuthenticatedFile(`${this.baseUrl}/resume/cover-letters/${id}/export`, `${safeName}.pdf`, { method: 'POST' })
  }

  // AI Chatbot
  sendChatMessage(message, history = []) {
    return this.request('/chat/message', {
      method: 'POST',
      body: JSON.stringify({ message, history }),
    })
  }

  getChatSuggestions() {
    return this.request('/chat/suggestions')
  }

  // Admin / ML Research
  getDatasetStats() { return this.request('/admin/dataset-statistics') }
  getModelPerformance() { return this.request('/admin/model-performance') }
  getModels() { return this.request('/admin/models') }
  getExperiments() { return this.request('/admin/experiments') }
  getModelComparison() { return this.request('/admin/model-comparison') }
  getConfusionMatrix() { return this.request('/admin/confusion-matrix') }
  getErrorAnalysis() { return this.request('/admin/error-analysis') }
  getEvaluationOverview() { return this.request('/ml/evaluation-overview') }
  getDatasetStorage() { return this.request('/ml/dataset-storage') }
  getTaskEvaluations() { return this.request('/ml/task-evaluations') }
  getRvlCdipOverview() { return this.request('/ml/rvl-cdip/overview') }
  getRvlCdipChartUrl(scope, name) {
    return `${API_BASE}/ml/rvl-cdip/chart?scope=${encodeURIComponent(scope)}&name=${encodeURIComponent(name)}`
  }
  cleanupDatasetTemp(includeRebuildableCache = false) {
    return this.request(`/ml/cleanup?include_rebuildable_cache=${includeRebuildableCache}`, { method: 'POST' })
  }
}


export const api = new ApiClient()
export default api
