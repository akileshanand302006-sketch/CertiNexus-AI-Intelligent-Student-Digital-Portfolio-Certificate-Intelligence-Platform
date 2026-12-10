"""
CertiNexus AI — Strict Pydantic v2 Document Extraction Schemas & Evidence Envelopes

Every extracted field carries full source provenance and review status.
Missing fields are explicitly `None` (`null` in JSON) — never fabricated.
"""

from __future__ import annotations

from typing import Any, Dict, List, Literal, Optional
from pydantic import BaseModel, Field

ReviewStatus = Literal[
    "extracted",
    "confirmed",
    "corrected",
    "uncertain",
    "missing",
    "not_applicable",
]


class EvidenceField(BaseModel):
    """Evidence-grounded representation for any extracted document field."""
    value: Any = None
    normalized_value: Any = None
    confidence: float = Field(default=0.0, ge=0.0, le=1.0)
    source_page: Optional[int] = None
    source_bbox: Optional[List[float]] = None  # Normalized [x0, y0, x1, y1] in [0, 1]
    source_text: Optional[str] = None
    extraction_method: str = "layout_aware_extraction"
    review_status: ReviewStatus = "missing"
    is_pii: bool = False
    is_calculated: bool = False


class EducationEntry(BaseModel):
    institution: Optional[str] = None
    degree: Optional[str] = None
    department: Optional[str] = None
    dates: Optional[str] = None
    cgpa_percentage: Optional[str] = None
    source_page: Optional[int] = None
    source_bbox: Optional[List[float]] = None


class ProjectEntry(BaseModel):
    title: Optional[str] = None
    description: Optional[str] = None
    technologies: List[str] = Field(default_factory=list)
    dates: Optional[str] = None
    source_page: Optional[int] = None
    source_bbox: Optional[List[float]] = None


class ExperienceEntry(BaseModel):
    organization: Optional[str] = None
    job_title: Optional[str] = None
    employment_type: Optional[str] = None  # internship, full_time, etc.
    dates: Optional[str] = None
    responsibilities: List[str] = Field(default_factory=list)
    source_page: Optional[int] = None
    source_bbox: Optional[List[float]] = None


class ResumeExtractionSchema(BaseModel):
    full_name: Optional[str] = None
    email: Optional[str] = None
    phone: Optional[str] = None
    address_location: Optional[str] = None
    professional_summary: Optional[str] = None
    education: List[EducationEntry] = Field(default_factory=list)
    technical_skills: List[str] = Field(default_factory=list)
    programming_languages: List[str] = Field(default_factory=list)
    frameworks: List[str] = Field(default_factory=list)
    databases: List[str] = Field(default_factory=list)
    developer_tools: List[str] = Field(default_factory=list)
    projects: List[ProjectEntry] = Field(default_factory=list)
    experience: List[ExperienceEntry] = Field(default_factory=list)
    internships: List[ExperienceEntry] = Field(default_factory=list)
    achievements: List[str] = Field(default_factory=list)
    certifications: List[str] = Field(default_factory=list)
    publications: List[str] = Field(default_factory=list)
    awards: List[str] = Field(default_factory=list)
    languages: List[str] = Field(default_factory=list)
    github: Optional[str] = None
    linkedin: Optional[str] = None
    portfolio_url: Optional[str] = None
    other_links: List[str] = Field(default_factory=list)


class MarksheetSubjectRow(BaseModel):
    subject_code: Optional[str] = None
    subject_name: Optional[str] = None
    credits: Optional[float] = None
    internal_marks: Optional[float] = None
    external_marks: Optional[float] = None
    total_marks: Optional[float] = None
    maximum_marks: Optional[float] = None
    grade: Optional[str] = None
    grade_points: Optional[float] = None
    result: Optional[str] = None
    pass_fail_status: Optional[str] = None
    printed_raw: Optional[str] = None
    arithmetic_valid: Optional[bool] = None
    source_page: Optional[int] = None
    source_bbox: Optional[List[float]] = None
    confidence: float = 0.0


class MarksheetExtractionSchema(BaseModel):
    student_name: Optional[str] = None
    register_number: Optional[str] = None
    roll_number: Optional[str] = None
    university_board: Optional[str] = None
    institution: Optional[str] = None
    degree_program: Optional[str] = None
    department: Optional[str] = None
    semester: Optional[str] = None
    academic_year: Optional[str] = None
    examination_name: Optional[str] = None
    examination_date: Optional[str] = None
    subjects: List[MarksheetSubjectRow] = Field(default_factory=list)
    sgpa: Optional[float] = None
    cgpa: Optional[float] = None
    percentage: Optional[float] = None
    total_credits: Optional[float] = None
    total_marks: Optional[float] = None
    maximum_marks: Optional[float] = None
    result_status: Optional[str] = None
    declaration_date: Optional[str] = None
    remarks: Optional[str] = None


class InternshipExperienceSchema(BaseModel):
    candidate_name: Optional[str] = None
    organization: Optional[str] = None
    department: Optional[str] = None
    role_designation: Optional[str] = None
    engagement_type: Optional[str] = None  # internship / employment
    start_date: Optional[str] = None
    end_date: Optional[str] = None
    duration: Optional[str] = None
    responsibilities: List[str] = Field(default_factory=list)
    projects: List[str] = Field(default_factory=list)
    skills: List[str] = Field(default_factory=list)
    supervisor: Optional[str] = None
    signatory: Optional[str] = None
    certificate_id: Optional[str] = None
    issue_date: Optional[str] = None
    stipend: Optional[str] = None


class CourseAchievementSchema(BaseModel):
    recipient: Optional[str] = None
    course_or_event: Optional[str] = None
    issuer: Optional[str] = None
    completion_date: Optional[str] = None
    issue_date: Optional[str] = None
    certificate_id: Optional[str] = None
    achievement: Optional[str] = None
    duration: Optional[str] = None
    verification_url: Optional[str] = None


class TimetableSlot(BaseModel):
    date: Optional[str] = None
    time: Optional[str] = None
    subject: Optional[str] = None
    subject_code: Optional[str] = None
    venue_room: Optional[str] = None
    source_page: Optional[int] = None
    source_bbox: Optional[List[float]] = None


class TimetableExtractionSchema(BaseModel):
    institution: Optional[str] = None
    course: Optional[str] = None
    semester: Optional[str] = None
    examination_type: Optional[str] = None
    slots: List[TimetableSlot] = Field(default_factory=list)


class FeeDocumentSchema(BaseModel):
    student_payer: Optional[str] = None
    institution: Optional[str] = None
    receipt_number: Optional[str] = None
    fee_type: Optional[str] = None
    amount: Optional[str] = None
    payment_date: Optional[str] = None
    payment_method: Optional[str] = None
    transaction_reference: Optional[str] = None
