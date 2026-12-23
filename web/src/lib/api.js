/**
 * CertiNexus AI — API Client
 */

const API_BASE = import.meta.env.VITE_API_URL || '/api'

class ApiClient {
  constructor() {
    this.baseUrl = API_BASE
    this._memoryToken = null
    this._refreshPromise = null
  }

  getToken() {
    return this._memoryToken
  }

  setToken(token) {
    this._memoryToken = token || null
  }

  setRefreshToken() {
    // Refresh tokens remain exclusively in HttpOnly cookies set by the server
  }

  getCsrfToken() {
    if (typeof document === 'undefined') return ''
    const match = document.cookie
      .split('; ')
      .find((row) => row.startsWith('certinexus_csrf='))
    return match ? decodeURIComponent(match.split('=').slice(1).join('=')) : ''
  }

  clearTokens() {
    this._memoryToken = null
    try {
      localStorage.removeItem('certinexus_token')
      localStorage.removeItem('certinexus_refresh_token')
    } catch {
      // ignore storage errors
    }
  }

  async refreshSession() {
    if (this._refreshPromise) return this._refreshPromise
    this._refreshPromise = (async () => {
      try {
        const csrf = this.getCsrfToken()
        const resp = await fetch(`${this.baseUrl}/auth/refresh`, {
          method: 'POST',
          credentials: 'include',
          headers: csrf ? { 'X-CSRF-Token': csrf } : {},
        })
        if (!resp.ok) return false
        const data = await resp.json().catch(() => null)
        if (data?.access_token) this.setToken(data.access_token)
        return true
      } catch {
        return false
      } finally {
        this._refreshPromise = null
      }
    })()
    return this._refreshPromise
  }

  async request(path, options = {}, _retried = false) {
    const url = `${this.baseUrl}${path}`
    const headers = { ...options.headers }
    const method = (options.method || 'GET').toUpperCase()

    const token = this.getToken()
    if (token) {
      headers['Authorization'] = `Bearer ${token}`
    }

    if (['POST', 'PUT', 'PATCH', 'DELETE'].includes(method)) {
      const csrf = this.getCsrfToken()
      if (csrf) headers['X-CSRF-Token'] = csrf
    }

    if (!(options.body instanceof FormData)) {
      headers['Content-Type'] = 'application/json'
    }

    const response = await fetch(url, {
      ...options,
      credentials: 'include',
      headers,
    })

    if (response.status === 401 && !path.startsWith('/auth/')) {
      if (!_retried && (await this.refreshSession())) {
        return this.request(path, options, true)
      }
      this.clearTokens()
      const publicPaths = ['/', '/login', '/register']
      const isPublic =
        publicPaths.includes(window.location.pathname) ||
        window.location.pathname.startsWith('/portfolio/') ||
        window.location.pathname.startsWith('/verify/')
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
    return result
  }

  async login(data) {
    const result = await this.request('/auth/login', {
      method: 'POST', body: JSON.stringify(data)
    })
    this.setToken(result.access_token)
    return result
  }

  async oauthExchange(supabaseAccessToken) {
    const result = await this.request('/auth/oauth/exchange', {
      method: 'POST',
      body: JSON.stringify({ supabase_access_token: supabaseAccessToken }),
    })
    this.setToken(result.access_token)
    return result
  }

  forgotPassword(email, redirectTo = `${window.location.origin}/login`) {
    return this.request('/auth/forgot-password', {
      method: 'POST',
      body: JSON.stringify({ email, redirect_to: redirectTo }),
    })
  }

  async resetPassword(payload) {
    const result = await this.request('/auth/reset-password', {
      method: 'POST',
      body: JSON.stringify(payload),
    })
    this.setToken(result.access_token)
    return result
  }

  async logout() {
    try {
      await this.request('/auth/logout', { method: 'POST' })
    } catch {
      // ignore network failure during cookie clear
    } finally {
      this.clearTokens()
    }
  }

  async logoutAllSessions() {
    try {
      await this.request('/auth/logout-all', { method: 'POST' })
    } finally {
      this.clearTokens()
    }
  }

  listAuthSessions() { return this.request('/auth/sessions') }
  revokeAuthSession(sessionId) {
    return this.request(`/auth/sessions/${encodeURIComponent(sessionId)}`, { method: 'DELETE' })
  }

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
    return `${this.baseUrl}/certificates/${id}/events`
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
  deleteCertificate(id, cascadeData = true) {
    return this.request(`/certificates/${id}?cascade_data=${cascadeData ? 'true' : 'false'}`, { method: 'DELETE' })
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
    return `${this.baseUrl}/certificates/${id}/file`
  }
  getCertificateQualityPreviewUrl(id, mode = 'corrected') {
    const params = new URLSearchParams({ mode })
    return `${this.baseUrl}/certificates/${id}/quality-preview?${params.toString()}`
  }
  async uploadBulkCertificates(files, asyncMode = true) {
    const formData = new FormData()
    for (const f of files) {
      formData.append('files', f)
    }
    return this.request(`/certificates/upload-bulk?async_mode=${asyncMode ? 'true' : 'false'}`, {
      method: 'POST',
      body: formData,
    })
  }
  getProcessingJobs() { return this.request('/certificates/jobs') }
  cancelProcessingJob(jobId) { return this.request(`/certificates/jobs/${jobId}/cancel`, { method: 'POST' }) }
  retryProcessingJob(jobId, asyncMode = true) {
    return this.request(`/certificates/jobs/${jobId}/retry?async_mode=${asyncMode ? 'true' : 'false'}`, { method: 'POST' })
  }
  getReviewQueue() { return this.request('/certificates/review-queue') }
  resolveReviewItem(certId, payload) {
    return this.request(`/certificates/review-queue/${certId}/resolve`, {
      method: 'POST',
      body: JSON.stringify(payload),
    })
  }

  async downloadAuthenticatedFile(url, filename, options = {}, _retried = false) {
    const headers = { ...options.headers }
    const method = (options.method || 'GET').toUpperCase()
    const token = this.getToken()
    if (token) headers['Authorization'] = `Bearer ${token}`
    if (['POST', 'PUT', 'PATCH', 'DELETE'].includes(method)) {
      const csrf = this.getCsrfToken()
      if (csrf) headers['X-CSRF-Token'] = csrf
    }
    const resp = await fetch(url, { ...options, credentials: 'include', headers })
    if (resp.status === 401 && !_retried && (await this.refreshSession())) {
      return this.downloadAuthenticatedFile(url, filename, options, true)
    }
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
  getPublicPortfolio(username) { return this.request(`/portfolio/public/${encodeURIComponent(username || '')}`) }
  getPortfolioSkillGraph() { return this.request('/portfolio/skill-graph') }
  getAcademicTrajectory() { return this.request('/portfolio/academic-trajectory') }
  getPortfolioReportUrl() { return `${this.baseUrl}/portfolio/report?disposition=attachment` }
  deleteSkill(skillName) {
    return this.request(`/portfolio/skills/${encodeURIComponent(skillName)}`, { method: 'DELETE' })
  }
  cleanupEmptyData(options = {}) {
    return this.request('/portfolio/cleanup-empty', { method: 'POST', body: JSON.stringify(options) })
  }
  getProvenanceGraph() { return this.request('/portfolio/provenance-graph') }
  getCrossDocConsistency() { return this.request('/portfolio/consistency') }
  getDuplicateClusters() { return this.request('/portfolio/duplicates') }
  getDocumentRelationships() { return this.request('/portfolio/relationships') }
  matchCareerJd(jdText) {
    return this.request('/portfolio/career/jd-match', {
      method: 'POST',
      body: JSON.stringify({ jd_text: jdText }),
    })
  }
  generateInterviewPrep(role = 'Software Development Engineer') {
    return this.request('/portfolio/career/interview-prep', {
      method: 'POST',
      body: JSON.stringify({ role }),
    })
  }
  listShareLinks() { return this.request('/portfolio/share-links') }
  createShareLink(payload) {
    return this.request('/portfolio/share-links', {
      method: 'POST',
      body: JSON.stringify(payload),
    })
  }
  revokeShareLink(linkId) {
    return this.request(`/portfolio/share-links/${linkId}`, { method: 'DELETE' })
  }
  getSharedPortfolio(token) { return this.request(`/portfolio/shared/${encodeURIComponent(token)}`) }
  listReports() { return this.request('/portfolio/reports') }
  verifyReport(reportId) { return this.request(`/portfolio/reports/verify/${encodeURIComponent(reportId)}`) }

  // User Privacy / DPDP / Audit / RBAC / Security Center
  exportMyData() { return this.request('/users/me/export') }
  exportMyAccountData() { return this.exportMyData() }
  getAuditLog() { return this.request('/users/me/audit-log') }
  deleteMyAccount() { return this.request('/users/me', { method: 'DELETE' }) }

  getRbacProfile() { return this.request('/security/rbac/me') }
  listAdminUsers(q = '') {
    const qs = q ? `?q=${encodeURIComponent(q)}` : ''
    return this.request(`/security/admin/users${qs}`)
  }
  updateAdminUserRole(targetUserId, role) {
    return this.request(`/security/admin/users/${encodeURIComponent(targetUserId)}/role`, {
      method: 'PATCH',
      body: JSON.stringify({ role }),
    })
  }
  listFacultyGrants() { return this.request('/security/grants/faculty') }
  createFacultyGrant(payload) {
    return this.request('/security/grants/faculty', { method: 'POST', body: JSON.stringify(payload) })
  }
  revokeFacultyGrant(grantId) {
    return this.request(`/security/grants/faculty/${encodeURIComponent(grantId)}`, { method: 'DELETE' })
  }
  listNotifications(unreadOnly = false) {
    return this.request(`/security/notifications${unreadOnly ? '?unread_only=true' : ''}`)
  }
  markNotificationRead(notifId) {
    return this.request(`/security/notifications/${encodeURIComponent(notifId)}/read`, { method: 'POST' })
  }
  markAllNotificationsRead() {
    return this.request('/security/notifications/read-all', { method: 'POST' })
  }
  listCollabSessions() { return this.request('/security/collab/sessions') }
  createCollabSession(payload) {
    return this.request('/security/collab/sessions', { method: 'POST', body: JSON.stringify(payload) })
  }
  getCollabSession(sessionId) {
    return this.request(`/security/collab/sessions/${encodeURIComponent(sessionId)}`)
  }
  syncCollabSession(sessionId, payload) {
    return this.request(`/security/collab/sessions/${encodeURIComponent(sessionId)}/sync`, {
      method: 'POST',
      body: JSON.stringify(payload),
    })
  }
  inviteCollabParticipant(sessionId, payload) {
    return this.request(`/security/collab/sessions/${encodeURIComponent(sessionId)}/invite`, {
      method: 'POST',
      body: JSON.stringify(payload),
    })
  }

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
  renameResumeVersion(id, versionId, label) {
    return this.request(`/resume/resumes/${id}/versions/${versionId}/rename`, { method: 'POST', body: JSON.stringify({ label }) })
  }
  compareResumeVersions(id, v1, v2 = '') {
    const params = new URLSearchParams({ v1 })
    if (v2) params.set('v2', v2)
    return this.request(`/resume/resumes/${id}/versions/compare?${params.toString()}`)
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

  // AI Assistant Workspace (Streaming, Multi-LLM, RAG, Tools, Memory, Settings, Export)
  getAiModels() { return this.request('/chat/models') }
  getAiSettings() { return this.request('/chat/settings') }
  updateAiSettings(data) {
    return this.request('/chat/settings', { method: 'PUT', body: JSON.stringify(data) })
  }
  listAiConversations({ q = '', folderId = '', archived = false } = {}) {
    const params = new URLSearchParams()
    if (q) params.set('q', q)
    if (folderId) params.set('folder_id', folderId)
    if (archived) params.set('archived', 'true')
    const qs = params.toString()
    return this.request(`/chat/conversations${qs ? `?${qs}` : ''}`)
  }
  createAiConversation(data = {}) {
    return this.request('/chat/conversations', { method: 'POST', body: JSON.stringify(data) })
  }
  getAiConversation(convId) {
    return this.request(`/chat/conversations/${convId}`)
  }
  patchAiConversation(convId, data) {
    return this.request(`/chat/conversations/${convId}`, { method: 'PATCH', body: JSON.stringify(data) })
  }
  deleteAiConversation(convId) {
    return this.request(`/chat/conversations/${convId}`, { method: 'DELETE' })
  }
  duplicateAiConversation(convId) {
    return this.request(`/chat/conversations/${convId}/duplicate`, { method: 'POST' })
  }
  async exportAiConversation(convId, title = 'chat', format = 'md') {
    const safeName = (title || 'chat').replace(/[^a-z0-9-_]/gi, '_')
    return this.downloadAuthenticatedFile(
      `${this.baseUrl}/chat/conversations/${convId}/export?format=${format}`,
      `${safeName}.${format}`,
      { method: 'GET' }
    )
  }
  uploadAiAttachment(convId, file) {
    const fd = new FormData()
    fd.append('file', file)
    return this.request(`/chat/conversations/${convId}/attachments`, { method: 'POST', body: fd })
  }
  setAiMessageFeedback(messageId, feedback) {
    return this.request(`/chat/messages/${messageId}/feedback`, { method: 'POST', body: JSON.stringify({ feedback }) })
  }
  deleteAiMessage(messageId) {
    return this.request(`/chat/messages/${messageId}`, { method: 'DELETE' })
  }
  listAiMemories() { return this.request('/chat/memory') }
  addAiMemory(memoryContent, memoryType = 'career') {
    return this.request('/chat/memory', {
      method: 'POST',
      body: JSON.stringify({ memory_content: memoryContent, memory_type: memoryType }),
    })
  }
  deleteAiMemory(memId) { return this.request(`/chat/memory/${memId}`, { method: 'DELETE' }) }
  reindexAiRag() { return this.request('/chat/rag/reindex', { method: 'POST' }) }
  getAiObservability() { return this.request('/chat/observability') }
  getAiWorkspaceOverview() { return this.request('/chat/workspace-overview') }
  listAiApprovals(status = '') {
    return this.request(`/chat/approvals${status ? `?status=${encodeURIComponent(status)}` : ''}`)
  }
  resolveAiApproval(approvalId, decision, approvalToken) {
    return this.request(`/chat/approvals/${approvalId}/resolve`, {
      method: 'POST',
      body: JSON.stringify({ decision, approval_token: approvalToken }),
    })
  }
  listAiSavedPrompts() { return this.request('/chat/saved-prompts') }
  saveAiPrompt(data) {
    return this.request('/chat/saved-prompts', { method: 'POST', body: JSON.stringify(data) })
  }
  deleteAiPrompt(id) { return this.request(`/chat/saved-prompts/${id}`, { method: 'DELETE' }) }
  listAiSavedResponses() { return this.request('/chat/saved-responses') }
  saveAiResponse(data) {
    return this.request('/chat/saved-responses', { method: 'POST', body: JSON.stringify(data) })
  }
  deleteAiResponse(id) { return this.request(`/chat/saved-responses/${id}`, { method: 'DELETE' }) }
  shareAiConversation(convId, enabled) {
    return this.request(`/chat/conversations/${convId}/share`, { method: 'POST', body: JSON.stringify({ enabled }) })
  }
  getSharedAiConversation(token) { return this.request(`/chat/shared/${encodeURIComponent(token)}`) }
  evaluateAiRag() { return this.request('/chat/evaluate-rag', { method: 'POST' }) }
  getAiSdkStreamUrl(convId) { return `${this.baseUrl}/chat/conversations/${convId}/ui-stream` }

  async streamAiMessage(convId, payload, { signal, onEvent } = {}, _retried = false) {
    const headers = { 'Content-Type': 'application/json' }
    const token = this.getToken()
    if (token) headers['Authorization'] = `Bearer ${token}`
    const csrf = this.getCsrfToken()
    if (csrf) headers['X-CSRF-Token'] = csrf
    const resp = await fetch(`${this.baseUrl}/chat/conversations/${convId}/stream`, {
      method: 'POST',
      credentials: 'include',
      headers,
      body: JSON.stringify(payload),
      signal,
    })
    if (resp.status === 401) {
      if (!_retried && (await this.refreshSession())) {
        return this.streamAiMessage(convId, payload, { signal, onEvent }, true)
      }
      this.clearTokens()
      window.location.href = '/login'
      throw new Error('Authentication expired')
    }
    if (!resp.ok) {
      const errJson = await resp.json().catch(() => ({}))
      throw new Error(errJson.detail || `Streaming failed (HTTP ${resp.status})`)
    }
    const reader = resp.body?.getReader()
    if (!reader) throw new Error('ReadableStream not available in this browser')
    const decoder = new TextDecoder()
    let buffer = ''
    while (true) {
      const { done, value } = await reader.read()
      if (done) break
      buffer += decoder.decode(value, { stream: true })
      const blocks = buffer.split('\n\n')
      buffer = blocks.pop() || ''
      for (const blk of blocks) {
        if (!blk.trim()) continue
        let evName = 'message'
        let dataStr = ''
        for (const ln of blk.split('\n')) {
          if (ln.startsWith('event:')) evName = ln.slice(6).trim()
          else if (ln.startsWith('data:')) dataStr += ln.slice(5).trim()
        }
        if (dataStr) {
          try {
            onEvent?.(evName, JSON.parse(dataStr))
          } catch {
            // ignore partial malformed line
          }
        }
      }
    }
  }

  // Admin / ML Research / AI Ops
  getDatasetStats() { return this.request('/admin/dataset-statistics') }
  getAdminAiOperations() { return this.request('/admin/ai-operations') }
  getModelPerformance() { return this.request('/admin/model-performance') }
  getModels() { return this.request('/admin/models') }
  getExperiments() { return this.request('/admin/experiments') }
  getModelComparison() { return this.request('/admin/model-comparison') }
  getConfusionMatrix() { return this.request('/admin/confusion-matrix') }
  getErrorAnalysis() { return this.request('/admin/error-analysis') }
  getEvaluationOverview() { return this.request('/ml/evaluation-overview') }
  explainMlText(text, filename = 'sample.txt') {
    return this.request('/ml/explain-text', {
      method: 'POST',
      body: JSON.stringify({ text, filename }),
    })
  }
  getAblationSummary() { return this.request('/ml/ablation-summary') }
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
