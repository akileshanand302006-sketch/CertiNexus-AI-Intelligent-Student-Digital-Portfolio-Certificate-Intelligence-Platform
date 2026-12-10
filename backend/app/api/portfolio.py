"""
CertiNexus AI — Portfolio API
"""

from collections import Counter
from typing import Any, Dict

from fastapi import APIRouter, Depends, HTTPException, Query
from fastapi.responses import Response
from sqlalchemy.orm import Session

from app.api.auth import get_current_user_dep
from app.database.connection import get_db
from app.models.certificate import Certificate, StudentSkill
from app.models.user import User
from app.schemas.schemas import CertificateResponse, PortfolioResponse, SkillResponse, UserProfile
from app.services.academic_reconciliation_service import build_academic_trajectory
from app.services.report_service import generate_portfolio_report_pdf
from app.services.skill_graph_service import build_skill_graph

router = APIRouter()


@router.get("", response_model=PortfolioResponse)
async def get_portfolio(
    user: User = Depends(get_current_user_dep),
    db: Session = Depends(get_db),
):
    """Get current user's portfolio data."""
    return _build_portfolio(user, db)


@router.patch("")
async def update_portfolio(
    settings: Dict[str, Any],
    user: User = Depends(get_current_user_dep),
    db: Session = Depends(get_db),
):
    """Update portfolio settings."""
    allowed = {"portfolio_public", "portfolio_theme"}
    for key, value in settings.items():
        if key in allowed:
            setattr(user, key, value)
    db.commit()
    return {"status": "updated"}


@router.get("/public/{username}", response_model=PortfolioResponse)
async def get_public_portfolio(username: str, db: Session = Depends(get_db)):
    """Get a user's public portfolio by username."""
    user = db.query(User).filter(User.username == username).first()
    if not user:
        raise HTTPException(404, "Portfolio not found")
    if not user.portfolio_public:
        raise HTTPException(403, "This portfolio is private")
    return _build_portfolio(user, db, public_only=True)


def _build_portfolio(user: User, db: Session, public_only: bool = False) -> PortfolioResponse:
    """Build portfolio data for a user with real-time MongoDB Atlas synchronization."""
    query = db.query(Certificate).filter(Certificate.user_id == user.id)
    if public_only:
        query = query.filter(Certificate.is_public == True)
    certs = list(query.order_by(Certificate.created_at.desc()).all())

    # Reconcile MongoDB Atlas records with SQLite so external or real-time Atlas uploads always show
    try:
        from app.repositories.certificate_repository import CertificateRepository
        cert_repo = CertificateRepository()
        mongo_certs = cert_repo.find_by_user(user.id, public_only=public_only)
        existing_ids = {c.id for c in certs}
        for m in mongo_certs:
            m_id = m.get("id") or str(m.get("_id"))
            if m_id and m_id not in existing_ids:
                new_c = Certificate(
                    id=m_id,
                    user_id=user.id,
                    title=m.get("title", ""),
                    original_filename=m.get("original_filename", ""),
                    file_path=m.get("file_path", ""),
                    file_type=m.get("file_type", ""),
                    file_size=m.get("file_size", 0),
                    category=m.get("category", ""),
                    document_type=m.get("document_type", "certificate"),
                    recipient_name=m.get("recipient_name", ""),
                    organization=m.get("organization", ""),
                    institution=m.get("institution", ""),
                    event=m.get("event", ""),
                    issue_date=m.get("issue_date", ""),
                    duration=m.get("duration", ""),
                    certificate_id_extracted=m.get("certificate_id_extracted", ""),
                    achievement_level=m.get("achievement_level", ""),
                    ai_category=m.get("ai_category", ""),
                    ai_confidence=m.get("ai_confidence", 0.0),
                    ai_confidence_level=m.get("ai_confidence_level", "medium"),
                    ai_important_terms=m.get("ai_important_terms", []),
                    status=m.get("status", "completed"),
                    is_reviewed=m.get("is_reviewed", False),
                    is_public=m.get("is_public", False),
                    raw_ocr_text=m.get("raw_ocr_text", ""),
                    clean_text=m.get("clean_text", ""),
                    ocr_regions=m.get("ocr_regions", []),
                    extracted_skills=m.get("extracted_skills") or m.get("skills", []),
                    extraction_data=m.get("extraction_data", {}),
                    explanation_data=m.get("explanation_data", {}),
                    duplicate_hash=m.get("duplicate_hash", ""),
                    quality_score=m.get("quality_score", {}),
                    processing_time_ms=m.get("processing_time_ms", 0.0),
                    model_version=m.get("model_version", "1.0.0"),
                )
                db.add(new_c)
                db.commit()
                db.refresh(new_c)
                certs.append(new_c)
                existing_ids.add(m_id)
    except Exception as e:
        print(f"Notice: MongoDB certs sync in _build_portfolio: {e}")

    skills = list(db.query(StudentSkill).filter(
        StudentSkill.user_id == user.id
    ).all())

    # Reconcile MongoDB Atlas skills
    try:
        from app.repositories.user_repository import SkillRepository
        skill_repo = SkillRepository()
        mongo_skills = skill_repo.get_user_skills(user.id)
        existing_skills = {s.skill_name.lower() for s in skills}
        for ms in mongo_skills:
            s_name = ms.get("skill_name")
            if s_name and s_name.lower() not in existing_skills:
                new_s = StudentSkill(
                    user_id=user.id,
                    skill_name=s_name,
                    proficiency=ms.get("proficiency", "intermediate"),
                    verified=ms.get("verified", False),
                    occurrence_count=ms.get("occurrence_count", 1),
                )
                db.add(new_s)
                db.commit()
                db.refresh(new_s)
                skills.append(new_s)
                existing_skills.add(s_name.lower())
    except Exception as e:
        print(f"Notice: MongoDB skills sync: {e}")

    # Category distribution
    cat_dist = Counter(c.category for c in certs if c.category)

    # Timeline
    timeline = []
    for c in certs:
        if c.issue_date or c.created_at:
            timeline.append({
                "date": c.issue_date or (c.created_at.isoformat() if c.created_at else ""),
                "title": c.title or "Untitled Certificate",
                "category": c.category or "Other",
                "organization": c.organization or "",
            })

    # Completeness
    completeness_score = 0
    total = 7
    if user.full_name: completeness_score += 1
    if user.bio: completeness_score += 1
    if user.institution: completeness_score += 1
    if user.department: completeness_score += 1
    if len(certs) >= 1: completeness_score += 1
    if len(certs) >= 5: completeness_score += 1
    if len(skills) >= 3: completeness_score += 1

    return PortfolioResponse(
        user=UserProfile.model_validate(user),
        certificates=[CertificateResponse.model_validate(c) for c in certs],
        skills=[SkillResponse.model_validate(s) for s in skills],
        category_distribution=dict(cat_dist),
        timeline=timeline,
        portfolio_completeness=round(completeness_score / total * 100, 1),
    )


@router.get("/skill-graph")
async def get_portfolio_skill_graph(
    user: User = Depends(get_current_user_dep),
    db: Session = Depends(get_db),
):
    """Return proof-linked evidence-backed skill graph for the current user."""
    certs = db.query(Certificate).filter(Certificate.user_id == user.id).all()
    return build_skill_graph(user.id, user.full_name or user.username, certs)


@router.get("/academic-trajectory")
async def get_academic_trajectory(
    user: User = Depends(get_current_user_dep),
    db: Session = Depends(get_db),
):
    """Return longitudinal semester trajectory and arrear reconciliation across marksheets."""
    certs = db.query(Certificate).filter(Certificate.user_id == user.id).all()
    return build_academic_trajectory(certs)


@router.get("/report")
async def download_portfolio_report(
    disposition: str = Query("attachment", pattern="^(attachment|inline)$"),
    user: User = Depends(get_current_user_dep),
    db: Session = Depends(get_db),
):
    """Generate and download a PDF portfolio & academic verification report from stored records."""
    certs = db.query(Certificate).filter(Certificate.user_id == user.id).order_by(Certificate.created_at.desc()).all()
    skill_graph = build_skill_graph(user.id, user.full_name or user.username, certs)
    academic = build_academic_trajectory(certs)
    pdf_bytes = generate_portfolio_report_pdf(user, certs, skill_graph, academic)
    safe_user = (user.username or "student").replace(" ", "_")
    return Response(
        content=pdf_bytes,
        media_type="application/pdf",
        headers={"Content-Disposition": f'{disposition}; filename="certinexus-portfolio-{safe_user}.pdf"'},
    )
