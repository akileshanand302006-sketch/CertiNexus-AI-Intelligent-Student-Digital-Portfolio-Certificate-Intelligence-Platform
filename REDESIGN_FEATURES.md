# CertiNexus AI — UI Redesign Feature & Regression Contract (`REDESIGN_FEATURES.md`)

This document tracks every existing feature, route, control, modal, export, and API call across CertiNexus AI so that **zero features are lost** during the Emerald Intelligence UI transformation.

---

## Global & Layout Contracts
- [x] **Floating Capsule Navbar (`FloatingNavbar.jsx`, `GooeyNav.jsx`, `GooeyNav.css`, `Landing.jsx` `<header>`)**: Preserved **100% pixel-identical** — untouched DOM, styles, animations, routes, theme toggle, user capsule dropdown, and mobile bottom dock (`MobileDock.jsx`).
- [x] **Atmosphere Background (`EmeraldBackground.jsx`, `AeroShards.jsx`, `GlowCursor.jsx`)**: Preserved **100% untouched**.
- [x] **Floating AI Assistant Launcher (`AIChatbot.jsx`)**: Preserves open/close chat drawer, `api.getChatSuggestions()`, `api.sendChatMessage()`, certificate citations link (`/certificates/:id`), reset history, suppressed on `/assistant`, never covers bottom-right page controls (`padding-bottom: 96px`).
- [x] **Light / Dark Theme Toggle (`ThemeContext.jsx`)**: Scoped `.app-content` & `[data-theme="light"] .app-content` tokens + theme-synced `SonnerToaster` across redesigned pages.
- [x] **Single Source of Truth (`useSkillStats.js`, `categoryMeta.js`)**: Unified `uniqueSkills`, `totalDetections`, `byCategory`, `byDocument` numbers across Dashboard, Portfolio, Skills, Analytics, and AI Assistant.

---

## 1. Dashboard (`/dashboard`)
- [x] Hero section: Personalized greeting, context summary, rotating AI status line, Portfolio Completeness RadialGauge, real next-best actions derived from missing categories, `Scan Certificate` primary CTA (`StarBorder`), `Digital Portfolio` secondary CTA, `Resume Studio` CTA.
- [x] KPI Row (4 StatCards): `Accredited Records`, `Unique Skills Normalized`, `Achievement Domains`, `Portfolio Completeness` using real backend counts (`api.getAnalytics()`, `api.getPortfolio()`, `api.getPortfolioSkillGraph()`).
- [x] Category Distribution card: Interactive Donut chart (`total` in center) + legend with hover slice highlight, category icons/colours from `categoryMeta`, explicit count + percentage (all categories including Voter ID / Internship handled uniformly).
- [x] AI Pipeline Overview card: Real counts across OpenCV Prep -> Layout & Deep OCR -> ML Classification -> Skill Normalization, link to `/research`.
- [x] Recent Intelligence Captures feed: Latest 5 documents (`cleanDocumentTitle`, `CategoryBadge`, `ConfidenceMeter`), clickable to `DocumentViewerSheet` -> `/certificates/:id`.
- [x] Top Extracted Competencies card: Top 14 skills (`SkillChip` with SimpleIcons / category icon + source tooltip) linking cleanly to `/skills?q=...`.
- [x] Quick Navigation: Module tiles (`Scan Document`, `Portfolio`, `Skills Graph`, `Analytics`) + `Ask AI Career Advisor` card linking to `/assistant?prompt=...`.
- [x] Loading skeleton, empty state, and error retry state.

---

## 2. Upload (`/upload`)
- [x] `PageHeader` with eyebrow `"NEURAL DOCUMENT & CARD SCANNER"` (clean icon chip, zero overlap) & upright `BlurText` H1.
- [x] Two-column layout: Dropzone (`ElectricBorder`, left) + Supported Schema Classifiers & Recent Scans (right).
- [x] Dropzone (`react-dropzone`): Accepts `.pdf`, `.png`, `.jpg`, `.jpeg`, `.webp`, `.tiff`, `.bmp`, `.docx`, `.doc`, `.xlsx`, `.xls`, `.pptx`, `.ppt`, `.txt`, `.csv` up to 15 MB.
- [x] Drag-over visual state & error/retry trigger.
- [x] Live SSE Processing `PipelineStepper` (`api.uploadCertificate(file, true)`, `EventSource(api.getCertificateEventsUrl(id))`, polling fallback `api.getProcessingStatus(id)`).
- [x] Extraction Result View: `DecryptedText` values, Predicted `CategoryBadge` + `ConfidenceMeter` (only if present), extracted fields, masked Aadhaar/ID Smart Card, Marksheet showcase & subject table, detected skills (`SkillChip`), actions (`Open Detailed Inspector`, `View in Portfolio`, `Scan Another Document`).
- [x] Document-type filter `SegmentedTabs` (`All Types`, `Gov & ID Cards`, `Academic & Career`) filtering Supported Types cards cleanly.
- [x] Recent Scans preview under the right column opening `DocumentViewerSheet`.

---

## 3. Portfolio (`/portfolio`) & Public Portfolio (`/portfolio/:username`)
- [x] Profile Hero: Avatar with `CircularText` ring, `GradientText` name, headline/handle, real stats (`Credentials`, `Unique Skills`, `Completeness`, `Academic Subjects` hidden cleanly when 0).
- [x] Action controls: Private/Public Radix `Switch`, Copy Public Portfolio URL button (with tooltip), Open Public Page link (with tooltip), authenticated PDF Report download (`api.downloadAuthenticatedFile`), Upload CTA.
- [x] `Accredited Certificates`: `FilterBar` with search, `SegmentedTabs` category filters with icons & counts, sort selector, Grid (`GlareHover`) / List view toggle, Holo Vault mode (`CredentialHoloCard` presets), duplicate hint when titles repeat.
- [x] Certificate cards: Click opens `DocumentViewerSheet` (preserving original PDF/image/FlowCV preview, Holo Foil Card mode, raw OCR toggle, metadata matrix, marksheet table, delete action, and link to `/certificates/:id`).
- [x] `Verified Competencies` sidebar: Grouped by skill category (no trapped inner scroll box), expandable `Show all`, quick link to `/skills`.
- [x] `Ask AI Assistant` card with 3 clickable prompt starters routing to `/assistant?prompt=...`.
- [x] Preserved `/certificates/:id` (`CertificateDetails.jsx`) and `/portfolio/:username` (`PublicPortfolio.jsx`).

---

## 4. Skills (`/skills`)
- [x] `PageHeader` with `useSkillStats()` unified count (`"N of M unique skills (K total detections)"`), search with `Ctrl+K`, and `Upload Document` CTA.
- [x] Summary Strip: 5 clickable category filter cards (`Languages`, `Concepts`, `Frameworks & ML`, `Tools & Databases`, `Professional`) + evidence ratio bar.
- [x] Document Filter `DocumentCombobox` (`Popover` + `cmdk` multi-select grouped by category with per-doc skill counts + removable active filter chips) preserving `"All Documents"` mode.
- [x] Category `SegmentedTabs` with icons & counts.
- [x] Responsive `SkillCard` grid (zero horizontal scroll) + Table View toggle (`DataTable`): Tech logo (`react-icons/si`) / category icon, `Verified` vs `Mentioned` badge, deduplicated `EvidenceStack` (`×count` + `+N more` popover linking directly to `DocumentViewerSheet`).
- [x] Identity-only document empty state (e.g. Aadhaar/PAN/Voter selected).

---

## 5. Analytics (`/analytics`)
- [x] KPI row reusing `StatCard` with contextual metrics.
- [x] `Competency Radar` chart across all 5 skill categories.
- [x] `Top Skill Frequency` horizontal bar chart (top 10 sorted descending, wide `142px` readable Y-axis labels, bar-end value badges, tooltip with source doc summary).
- [x] `Document Category Distribution` using shared interactive `DonutChart`.
- [x] `Verification Evidence by Category` stacked bar chart (`Verified` vs `Resume-only`).
- [x] `Upload Activity Timeline` area chart rendered conditionally when stored `monthly_activity` data exists.
- [x] `Readiness Assessment` with `RadialGauge`, Software Development (SDE) & Data Science/ML role-fit cards computed from real detected skills, AI roadmap link, and `Export Report` (`downloadAuthenticatedFile` with `window.print()` fallback).

---

## 6. Resume (`/resume`)
- [x] Preserved PDF export (`jspdf`/`html2canvas`), single-column ATS PDF & ATS DOCX (`api.exportAtsResume`), `api.saveResumeToPortfolio()`, templates, accent palettes, typography, density, header alignment, avatar shape, project controls, and headline presets.
- [x] 4-Group Toolbar: Focus (`SegmentedTabs`), Zoom (`ZoomIn` + `85%`/`100%`/`115%` `SegmentedTabs`), `Add to Portfolio`, split `Download PDF` + Radix `DropdownMenu` (`Export ATS PDF`, `Export ATS DOCX`).
- [x] Left Panel: `SegmentedTabs` (`AI Suggestions` vs `Studio Design`), `RadialGauge` ATS score + checklist, Target Role Fit cards, `1-Click Headlines`, `Tailored Summaries`, `Action Bullets`, `High-Demand Additions`.
- [x] Paper Canvas: Dotted studio mat, `overflow-wrap: anywhere` fixing email/URL overflow, empty phone/location rows hidden automatically, hardcoded placeholder fallbacks removed.

---

## 7. AI Assistant (`/assistant`) & ML Lab (`/research`)
- [x] **AI Assistant (`/assistant`)**: Context rail showing indexed credentials & unique skills count, starter prompt chips + URL `?prompt=` prefill support, user/AI message bubbles, copy-to-clipboard, clickable source document citations (`/certificates/:id`), typing indicator, reset chat, error retry.
- [x] **ML Lab (`/research`)**: Unified `PageHeader`, `SegmentedTabs` (`Classifier Benchmarks`, `OCR & Extraction`, `Dataset Governance`, `RVL-CDIP Experiments`), authentic evaluation metrics only (`"Not evaluated"` where unmeasured), dataset cleanup action (`api.cleanupDatasetTemp`), and RVL-CDIP charts.
