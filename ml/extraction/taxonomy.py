"""
CertiNexus AI — Unified 24-Category Document Taxonomy
Covers Academic, Career, Credential, Financial, and Indian Government/Administrative documents.
"""

from dataclasses import dataclass, field
from typing import Dict, List, Optional


DOCUMENT_CATEGORIES_24: List[str] = [
    "resume",
    "academic_marksheet",
    "semester_result",
    "transcript",
    "degree_certificate",
    "diploma_certificate",
    "course_certificate",
    "internship_certificate",
    "experience_certificate",
    "workshop_certificate",
    "seminar_conference_certificate",
    "hackathon_certificate",
    "achievement_participation_certificate",
    "timetable",
    "fee_receipt",
    "aadhaar",
    "pan",
    "driving_licence",
    "vehicle_registration_certificate",
    "property_patta_document",
    "income_certificate",
    "bank_passbook_document",
    "other_administrative_document",
    "unknown",
]


@dataclass
class DocumentTaxonomyNode:
    """Node in the 24-category document taxonomy hierarchy."""
    code: str
    domain: str  # academic_educational, professional_career, certificate, identity_government, financial, unknown
    display_name: str
    description: str
    schema_family: str  # schema routing target
    aliases: List[str] = field(default_factory=list)
    privacy_sensitive: bool = False
    requires_masking: bool = False
    default_route: str = "schema_extractor"


class IndianDocumentTaxonomy:
    """Master 24-category taxonomy registry with backward-compatible aliases."""

    NODES: Dict[str, DocumentTaxonomyNode] = {
        "resume": DocumentTaxonomyNode(
            code="resume",
            domain="professional_career",
            display_name="Resume / CV",
            description="Curriculum vitae profiling education, projects, experience, and technical skills.",
            schema_family="resume",
            aliases=["cv", "curriculum_vitae", "candidate_profile"],
            privacy_sensitive=True,
            requires_masking=False,
        ),
        "academic_marksheet": DocumentTaxonomyNode(
            code="academic_marksheet",
            domain="academic_educational",
            display_name="Academic Marksheet",
            description="University or board marksheet / grade card with subject-level marks and grades.",
            schema_family="marksheet",
            aliases=["marksheet", "grade_sheet", "mark_sheet", "score_card"],
        ),
        "semester_result": DocumentTaxonomyNode(
            code="semester_result",
            domain="academic_educational",
            display_name="Semester Result",
            description="Provisional or published semester examination result sheet.",
            schema_family="marksheet",
            aliases=["sem_result", "provisional_result"],
        ),
        "transcript": DocumentTaxonomyNode(
            code="transcript",
            domain="academic_educational",
            display_name="Academic Transcript",
            description="Consolidated multi-semester academic transcript.",
            schema_family="marksheet",
            aliases=["academic_transcript", "consolidated_marksheet"],
        ),
        "degree_certificate": DocumentTaxonomyNode(
            code="degree_certificate",
            domain="certificate",
            display_name="Degree Certificate",
            description="University convocation or provisional degree certificate.",
            schema_family="certificate",
            aliases=["convocation_certificate", "provisional_degree"],
        ),
        "diploma_certificate": DocumentTaxonomyNode(
            code="diploma_certificate",
            domain="certificate",
            display_name="Diploma Certificate",
            description="Technical or postgraduate diploma credential.",
            schema_family="certificate",
            aliases=["diploma"],
        ),
        "course_certificate": DocumentTaxonomyNode(
            code="course_certificate",
            domain="certificate",
            display_name="Course Certificate",
            description="Online or institutional course completion certification.",
            schema_family="certificate",
            aliases=["certification", "course_completion"],
        ),
        "internship_certificate": DocumentTaxonomyNode(
            code="internship_certificate",
            domain="certificate",
            display_name="Internship Certificate",
            description="Industry or research internship completion credential.",
            schema_family="internship",
            aliases=["internship"],
        ),
        "experience_certificate": DocumentTaxonomyNode(
            code="experience_certificate",
            domain="professional_career",
            display_name="Experience Certificate",
            description="Employment experience or relieving certificate.",
            schema_family="internship",
            aliases=["experience", "employment_certificate", "relieving_letter"],
        ),
        "workshop_certificate": DocumentTaxonomyNode(
            code="workshop_certificate",
            domain="certificate",
            display_name="Workshop Certificate",
            description="Hands-on technical workshop participation/completion certificate.",
            schema_family="certificate",
            aliases=["workshop"],
        ),
        "seminar_conference_certificate": DocumentTaxonomyNode(
            code="seminar_conference_certificate",
            domain="certificate",
            display_name="Seminar / Conference Certificate",
            description="Seminar, symposium, paper presentation, or conference certificate.",
            schema_family="certificate",
            aliases=["seminar", "conference", "symposium"],
        ),
        "hackathon_certificate": DocumentTaxonomyNode(
            code="hackathon_certificate",
            domain="certificate",
            display_name="Hackathon Certificate",
            description="Coding hackathon participation or winning certificate.",
            schema_family="certificate",
            aliases=["hackathon"],
        ),
        "achievement_participation_certificate": DocumentTaxonomyNode(
            code="achievement_participation_certificate",
            domain="certificate",
            display_name="Achievement / Participation Certificate",
            description="Academic achievement, sports, cultural, technical competition, or volunteer certificate.",
            schema_family="certificate",
            aliases=[
                "academic_achievement", "cultural_activity", "sports",
                "technical_competition", "volunteer_activity", "certificate",
            ],
        ),
        "timetable": DocumentTaxonomyNode(
            code="timetable",
            domain="academic_educational",
            display_name="Timetable",
            description="Exam or class timetable with dates, times, subjects, and rooms.",
            schema_family="timetable",
            aliases=["time_table", "exam_timetable", "class_schedule"],
        ),
        "fee_receipt": DocumentTaxonomyNode(
            code="fee_receipt",
            domain="academic_educational",
            display_name="Fee Receipt",
            description="Tuition or examination fee payment receipt / challan.",
            schema_family="fee_receipt",
            aliases=["tuition_receipt", "payment_receipt", "challan"],
            privacy_sensitive=True,
            requires_masking=True,
        ),
        "aadhaar": DocumentTaxonomyNode(
            code="aadhaar",
            domain="identity_government",
            display_name="Aadhaar",
            description="UIDAI 12-digit biometric identity card (strictly PII-masked).",
            schema_family="aadhaar",
            aliases=["aadhar", "uidai", "aadhaar_card", "e_aadhaar"],
            privacy_sensitive=True,
            requires_masking=True,
        ),
        "pan": DocumentTaxonomyNode(
            code="pan",
            domain="identity_government",
            display_name="PAN",
            description="Income Tax Department Permanent Account Number card (PII-masked).",
            schema_family="pan",
            aliases=["pan_card", "pancard", "permanent_account_number"],
            privacy_sensitive=True,
            requires_masking=True,
        ),
        "driving_licence": DocumentTaxonomyNode(
            code="driving_licence",
            domain="identity_government",
            display_name="Driving Licence",
            description="RTO motor vehicle driving licence (PII-masked).",
            schema_family="driving_licence",
            aliases=["dl", "driving_license"],
            privacy_sensitive=True,
            requires_masking=True,
        ),
        "vehicle_registration_certificate": DocumentTaxonomyNode(
            code="vehicle_registration_certificate",
            domain="identity_government",
            display_name="Vehicle Registration Certificate",
            description="Motor vehicle registration certificate (Form 23 / RC).",
            schema_family="vehicle_rc",
            aliases=["vehicle_rc", "rc", "registration_certificate", "rc_book"],
            privacy_sensitive=True,
        ),
        "property_patta_document": DocumentTaxonomyNode(
            code="property_patta_document",
            domain="identity_government",
            display_name="Property / Patta Document",
            description="Revenue land record / Patta / Chitta / Khatauni extract.",
            schema_family="patta",
            aliases=["patta", "land_record", "patta_chitta", "khatauni"],
        ),
        "income_certificate": DocumentTaxonomyNode(
            code="income_certificate",
            domain="identity_government",
            display_name="Income Certificate",
            description="State revenue department annual income certificate.",
            schema_family="administrative",
            aliases=["income_cert", "revenue_income_certificate"],
            privacy_sensitive=True,
            requires_masking=True,
        ),
        "bank_passbook_document": DocumentTaxonomyNode(
            code="bank_passbook_document",
            domain="financial",
            display_name="Bank / Passbook Document",
            description="Bank passbook or account statement (account number masked).",
            schema_family="passbook",
            aliases=["passbook", "bank_passbook", "bank_statement"],
            privacy_sensitive=True,
            requires_masking=True,
        ),
        "other_administrative_document": DocumentTaxonomyNode(
            code="other_administrative_document",
            domain="identity_government",
            display_name="Other Supported Administrative Document",
            description="Supported administrative records (Voter ID / EPIC, Residence/Domicile, Bonafide).",
            schema_family="administrative",
            aliases=["voter_id", "voter", "epic", "residence_certificate", "bonafide"],
            privacy_sensitive=True,
            requires_masking=True,
        ),
        "unknown": DocumentTaxonomyNode(
            code="unknown",
            domain="unknown",
            display_name="Unknown or Unsupported Document",
            description="Insufficient evidence or unsupported document type; routed to manual review.",
            schema_family="unknown",
            aliases=["general_document", "unclassified"],
        ),
    }

    @classmethod
    def get_node(cls, code: str) -> Optional[DocumentTaxonomyNode]:
        code_clean = (code or "").lower().strip()
        if code_clean in cls.NODES:
            return cls.NODES[code_clean]
        for node in cls.NODES.values():
            if code_clean in [a.lower() for a in node.aliases]:
                return node
        return None

    @classmethod
    def list_all_nodes(cls) -> List[DocumentTaxonomyNode]:
        return list(cls.NODES.values())

    @classmethod
    def list_category_codes(cls) -> List[str]:
        return list(cls.NODES.keys())
