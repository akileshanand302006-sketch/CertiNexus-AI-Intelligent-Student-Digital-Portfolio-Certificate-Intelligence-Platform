"""
CertiNexus AI — Synthetic Resume & Curriculum Vitae Dataset Generator

Generates high-fidelity synthetic technical resumes with known ground-truth fields:
- Candidate Name (Title Case, All-caps, with Initials)
- Email Address
- Phone Number (Indian mobile format, masked)
- Profile Links (GitHub, LinkedIn, LeetCode)
- Academic Institution & Degrees (B.Tech, M.Sc, MCA, etc.)
- Academic Performance (CGPA / GPA / Percentage)
- Technical Skills (Languages, Frameworks, Developer Tools, Databases)
- Domains: Full Stack, AI/ML, Cloud/DevOps, Data Science, Mobile, Cybersecurity, Embedded IoT

Saves to:
- dataset/raw/synthetic_resumes.json
- dataset/raw/synthetic_resumes.csv

Includes automated benchmark evaluation against IndianDocumentExtractor._extract_resume.
"""

import csv
import json
import os
import random
import re
import sys
import uuid
from typing import Any, Dict, List, Optional

if hasattr(sys.stdout, 'reconfigure'):
    sys.stdout.reconfigure(encoding='utf-8', errors='replace')
if hasattr(sys.stderr, 'reconfigure'):
    sys.stderr.reconfigure(encoding='utf-8', errors='replace')

PROJECT_ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
if PROJECT_ROOT not in sys.path:
    sys.path.insert(0, PROJECT_ROOT)

OUTPUT_DIR = os.path.join(PROJECT_ROOT, "dataset", "raw")
JSON_OUTPUT = os.path.join(OUTPUT_DIR, "synthetic_resumes.json")
CSV_OUTPUT = os.path.join(OUTPUT_DIR, "synthetic_resumes.csv")

random.seed(42)

# =========================================================================
# Vocabulary & Entities
# =========================================================================

CANDIDATE_FIRST_NAMES = [
    "Akilesh", "Priya", "Rahul", "Sneha", "Vikram", "Ananya", "Karthik", "Divya",
    "Arjun", "Meera", "Sanjay", "Kavitha", "Rohan", "Nithya", "Arun", "Lakshmi",
    "Deepak", "Swathi", "Naveen", "Pooja", "Suresh", "Harini", "Manoj", "Riya",
    "Ganesh", "Anjali", "Prasad", "Tanvi", "Venkat", "Shreya", "Ramesh", "Varsha",
    "Hari", "Madhavi", "Ashwin", "Shalini", "Rajesh", "Bhavana", "Mohan", "Keerthana",
    "Saravanan", "Vijay", "Aravind", "Kavya", "Siddharth", "Dhanush", "Surya", "Monisha"
]

CANDIDATE_LAST_NAMES = [
    "Kumar", "Sharma", "Reddy", "Patel", "Nair", "Iyer", "Gupta", "Singh",
    "Rao", "Das", "Menon", "Verma", "Joshi", "Pillai", "Bhat", "Srinivasan",
    "Chatterjee", "Mukherjee", "Banerjee", "Agarwal", "Murugan", "Sundaram"
]

CANDIDATE_INITIALS = ["A", "K", "S", "M", "R", "P", "V", "N", "D", "T", "G", "B"]

INSTITUTIONS = [
    "Coimbatore Institute of Technology",
    "Anna University, Chennai",
    "PSG College of Technology",
    "Indian Institute of Technology Madras",
    "National Institute of Technology Trichy",
    "Vellore Institute of Technology",
    "SRM Institute of Science and Technology",
    "BITS Pilani",
    "IIIT Hyderabad",
    "Government College of Technology",
    "SSN College of Engineering",
    "Thiagarajar College of Engineering",
    "Kumaraguru College of Technology"
]

DEGREES = [
    ("B.Tech in Computer Science and Engineering", "B.Tech"),
    ("B.Tech in Information Technology", "B.Tech"),
    ("B.Tech in Artificial Intelligence and Data Science", "B.Tech"),
    ("B.E. in Electronics and Communication Engineering", "B.E."),
    ("M.Sc. Software Systems (5-Year Integrated)", "M.Sc"),
    ("M.Tech in Computer Science", "M.Tech"),
    ("Master of Computer Applications (MCA)", "MCA"),
    ("Bachelor of Computer Applications (BCA)", "BCA")
]

DOMAINS_SKILLS = {
    "Full Stack Development": {
        "title": "Full Stack Software Developer",
        "skills": ["JavaScript", "TypeScript", "React", "Node.js", "Python", "FastAPI", "PostgreSQL", "MongoDB", "Docker", "Git", "REST API", "Tailwind CSS"],
        "projects": [
            ("CertiNexus Intelligence Platform", "Architected an AI-powered portfolio and certificate verification engine with automated OCR and rule-based NER."),
            ("Real-time Collaborative Whiteboard", "Built a WebSocket-driven canvas application with multi-user cursors, room persistence, and Redis pub/sub."),
            ("Distributed E-Commerce Microservices", "Designed order processing and inventory services with async message queues, PostgreSQL, and Docker containerization.")
        ]
    },
    "Machine Learning & AI": {
        "title": "Machine Learning Engineer",
        "skills": ["Python", "PyTorch", "TensorFlow", "Scikit-Learn", "Deep Learning", "NLP", "Computer Vision", "Pandas", "Docker", "Git", "Machine Learning"],
        "projects": [
            ("Multimodal Document Classification & Extraction", "Trained CNN-BiLSTM and TF-IDF pipelines for Indian government and academic document routing with 99% accuracy."),
            ("Biomedical Named Entity Recognition", "Fine-tuned transformer models for clinical record entity extraction and diagnostic classification."),
            ("Automated Visual Quality Inspection", "Deployed a real-time YOLOv8 defect detection pipeline on edge devices with 45 FPS inference.")
        ]
    },
    "Cloud & DevOps": {
        "title": "Cloud & DevOps Engineer",
        "skills": ["AWS", "Docker", "Kubernetes", "Terraform", "CI/CD", "Linux", "Python", "Git", "Microservices", "REST API"],
        "projects": [
            ("Automated Multi-Region Infrastructure", "Provisioned highly available AWS ECS clusters with Terraform, Route53 failover, and GitHub Actions CI/CD."),
            ("Zero-Downtime Deployment Orchestration", "Implemented progressive canary deployments with Kubernetes ingress controllers, Prometheus, and Grafana monitoring."),
            ("Enterprise Container Security Audit", "Automated container vulnerability scanning and policy enforcement with Trivy and OPA Gatekeeper.")
        ]
    },
    "Data Science & Analytics": {
        "title": "Data Scientist & Analytics Engineer",
        "skills": ["Python", "SQL", "Pandas", "Scikit-Learn", "Machine Learning", "FastAPI", "Git", "Database Management"],
        "projects": [
            ("Student Academic Progression Predictor", "Built gradient boosted decision trees to predict course retention and identify at-risk learners early."),
            ("Customer Churn Analytics Dashboard", "Constructed feature engineering pipelines in SQL and Python to model subscription renewal probabilities."),
            ("Financial Fraud Anomaly Detection", "Engineered isolation forests and autoencoders for streaming transaction monitoring and anomaly scoring.")
        ]
    },
    "Mobile Application Development": {
        "title": "Mobile Application Developer",
        "skills": ["Flutter", "React Native", "JavaScript", "TypeScript", "Python", "REST API", "Git", "HTML", "CSS"],
        "projects": [
            ("Campus Digital Identity & Attendance App", "Built cross-platform Flutter app with offline caching, QR verification, and biometric auth for 10,000+ students."),
            ("Fitness Tracker & Health Companion", "Engineered reactive React Native application with background geolocation, SQLite local sync, and health dashboard."),
            ("On-Demand Delivery Mobile Client", "Integrated real-time socket tracking, push notifications, and payment gateways into high-performance mobile UI.")
        ]
    },
    "Cybersecurity & Systems": {
        "title": "Cybersecurity Analyst & Systems Engineer",
        "skills": ["C++", "Python", "Linux", "Docker", "Git", "Computer Vision", "Software Engineering"],
        "projects": [
            ("Network Packet Inspection & Intrusion Detection", "Implemented raw socket capture tool in C++ with custom signature matching and automated threat alerting."),
            ("Automated Vulnerability Scanner", "Developed Python scanner assessing web applications against OWASP Top 10 vulnerabilities with report generation."),
            ("Secure Role-Based Access Control Middleware", "Designed cryptographically signed JWT authentication with rotating keys and brute-force rate limiters.")
        ]
    }
}

COMPANIES = ["Zoho", "Amazon", "Freshworks", "Infosys", "TCS", "HCL", "Cognizant", "Microsoft", "Google", "PayPal"]


# =========================================================================
# Resume Generator
# =========================================================================

def generate_single_resume(index: int) -> Dict[str, Any]:
    """Generate a single realistic resume with full ground-truth metadata."""
    # Name variation (Title Case, All-caps, with initial)
    first = random.choice(CANDIDATE_FIRST_NAMES)
    last = random.choice(CANDIDATE_LAST_NAMES)
    init = random.choice(CANDIDATE_INITIALS)

    name_style = random.choice(["first_last", "first_initial", "initial_first", "first_last_caps"])
    if name_style == "first_last":
        clean_name = f"{first} {last}"
        raw_name = clean_name
    elif name_style == "first_initial":
        clean_name = f"{first} {init}"
        raw_name = f"{first} {init}" if random.random() < 0.5 else f"{first}.{init}"
    elif name_style == "initial_first":
        clean_name = f"{init} {first}"
        raw_name = f"{init}. {first}"
    else:
        clean_name = f"{first} {last}"
        raw_name = f"{first.upper()} {last.upper()}"

    # Contact Info
    clean_handle = re.sub(r'[^a-z0-9]', '', clean_name.lower())[:10]
    email = f"{clean_handle}{random.randint(10, 99)}@gmail.com"
    phone_raw = f"+91 {random.choice(['9', '8', '7', '6'])}{random.randint(1000, 9999)} {random.randint(10000, 99999)}"
    phone_clean = re.sub(r'[\s-]', '', phone_raw)
    github_url = f"github.com/{clean_handle}"
    linkedin_url = f"linkedin.com/in/{clean_handle}"

    # Education
    inst = random.choice(INSTITUTIONS)
    degree_label, degree_code = random.choice(DEGREES)
    grad_year = random.choice([2024, 2025, 2026, 2027])
    start_year = grad_year - 4
    cgpa_val = round(random.uniform(7.8, 9.8), 2)
    cgpa_str = f"CGPA: {cgpa_val}/10.0"

    # Domain & Skills
    domain_name = random.choice(list(DOMAINS_SKILLS.keys()))
    domain_info = DOMAINS_SKILLS[domain_name]
    role_title = domain_info["title"]
    selected_skills = random.sample(domain_info["skills"], k=min(len(domain_info["skills"]), random.randint(6, 10)))

    # Experience
    comp = random.choice(COMPANIES)
    exp_role = f"{role_title} Intern"
    exp_duration = f"June {grad_year - 1} – August {grad_year - 1}"

    # Projects
    projs = random.sample(domain_info["projects"], k=2)

    # Resume Layout Archetypes
    layout = random.choice(["standard_modern", "compact_ats", "section_divided"])

    if layout == "standard_modern":
        resume_text = f"""{raw_name}
{email} | {phone_raw} | {github_url} | {linkedin_url}

PROFESSIONAL SUMMARY
Dynamic and results-driven {role_title} with proven proficiency in {', '.join(selected_skills[:4])}. Adept at building scalable software solutions, collaborating in agile teams, and solving complex computational challenges.

EDUCATION
{inst}
{degree_label} | {start_year} – {grad_year}
Academic Performance: {cgpa_str}

TECHNICAL SKILLS
Languages & Frameworks: {', '.join(selected_skills)}
Developer Tools & Environments: Git, GitHub, VS Code, Linux, Docker, REST APIs
Core Concepts: Data Structures and Algorithms, System Design, Object-Oriented Programming

PROFESSIONAL EXPERIENCE
{comp} — {exp_role}
{exp_duration}
• Engineered performant modules utilizing {selected_skills[0]} and {selected_skills[1]}, enhancing system throughput by 35%.
• Participated in sprint planning, automated testing, and continuous deployment pipelines.
• Collaborated with senior engineers to diagnose and resolve production anomalies.

ACADEMIC & PERSONAL PROJECTS
1. {projs[0][0]}
• {projs[0][1]}
• Implemented with {selected_skills[0]}, {selected_skills[2]}, and RESTful services.

2. {projs[1][0]}
• {projs[1][1]}
• Deployed with Docker containerization and continuous integration.

HONORS & CERTIFICATIONS
• Winner / Top Performer at National Level Technical Hackathon.
• Solved 300+ problems on LeetCode covering Data Structures and Dynamic Programming.
"""
    elif layout == "compact_ats":
        resume_text = f"""CURRICULUM VITAE
Candidate Name: {raw_name}
Contact: {email} • {phone_raw}
Profiles: {github_url} • {linkedin_url}

CAREER OBJECTIVE
Passionate software technologist seeking an engineering position to leverage expertise in {', '.join(selected_skills[:3])} to solve high-impact industrial problems.

EDUCATION
Institution: {inst}
Degree: {degree_label}
Graduation: {grad_year}
{cgpa_str}

CORE COMPETENCIES & TECHNICAL SKILLS
{', '.join(selected_skills)}

WORK EXPERIENCE
Organization: {comp}
Position: {exp_role} ({exp_duration})
- Developed backend and frontend components using modern tech stack.
- Automated API unit tests with high test coverage.

KEY PROJECTS
Project: {projs[0][0]}
Description: {projs[0][1]}
Stack: {', '.join(selected_skills[:3])}

Project: {projs[1][0]}
Description: {projs[1][1]}
"""
    else:
        resume_text = f"""RESUME — {raw_name}
Email: {email}
Phone: {phone_raw}
GitHub: https://{github_url}
LinkedIn: https://{linkedin_url}

==================================================
1. EDUCATION PROFILE
==================================================
{inst}
Course: {degree_label}
Tenure: {start_year} - {grad_year}
Result: {cgpa_str}

==================================================
2. TECHNICAL SKILLS INVENTORY
==================================================
Primary Skills: {', '.join(selected_skills)}

==================================================
3. INDUSTRY EXPERIENCE
==================================================
Company: {comp}
Designation: {exp_role}
Timeline: {exp_duration}
Contribution: Designed, optimized, and deployed feature services with {selected_skills[0]}.

==================================================
4. FEATURED PROJECTS
==================================================
Title: {projs[0][0]}
Summary: {projs[0][1]}

Title: {projs[1][0]}
Summary: {projs[1][1]}
"""

    return {
        "document_id": str(uuid.uuid4())[:12],
        "raw_text": resume_text.strip(),
        "ground_truth": {
            "candidate_name": clean_name.strip().title(),
            "email": email.lower(),
            "phone": phone_clean,
            "github_url": github_url,
            "linkedin_url": linkedin_url,
            "education_degree": degree_code,
            "institution": inst,
            "cgpa": f"{cgpa_val}",
            "technical_skills": selected_skills,
            "domain": domain_name
        }
    }


def generate_and_save_dataset(count: int = 1000):
    """Generate 1,000 synthetic resumes and save to JSON and CSV."""
    os.makedirs(OUTPUT_DIR, exist_ok=True)
    records = []

    print("=" * 70)
    print(f"CertiNexus AI — Generating {count} Synthetic Resumes")
    print("=" * 70)

    for i in range(count):
        records.append(generate_single_resume(i))

    # Save to JSON
    with open(JSON_OUTPUT, "w", encoding="utf-8") as f:
        json.dump(records, f, indent=2, ensure_ascii=False)
    print(f"✓ Saved {len(records)} JSON resume records to: {JSON_OUTPUT}")

    # Save to CSV
    csv_rows = []
    for r in records:
        gt = r["ground_truth"]
        csv_rows.append({
            "document_id": r["document_id"],
            "raw_text": r["raw_text"],
            "candidate_name": gt["candidate_name"],
            "email": gt["email"],
            "phone": gt["phone"],
            "github_url": gt["github_url"],
            "linkedin_url": gt["linkedin_url"],
            "education_degree": gt["education_degree"],
            "institution": gt["institution"],
            "cgpa": gt["cgpa"],
            "technical_skills": "; ".join(gt["technical_skills"]),
            "domain": gt["domain"],
            "source": "synthetic_resumes_v1"
        })

    fieldnames = [
        "document_id", "raw_text", "candidate_name", "email", "phone",
        "github_url", "linkedin_url", "education_degree", "institution",
        "cgpa", "technical_skills", "domain", "source"
    ]
    with open(CSV_OUTPUT, "w", newline="", encoding="utf-8") as f:
        writer = csv.DictWriter(f, fieldnames=fieldnames)
        writer.writeheader()
        writer.writerows(csv_rows)
    print(f"✓ Saved {len(csv_rows)} CSV resume records to: {CSV_OUTPUT}")

    return records


# =========================================================================
# Evaluation Benchmark against IndianDocumentExtractor._extract_resume
# =========================================================================

def evaluate_extractor_on_resumes(records: List[Dict[str, Any]], sample_size: int = 200):
    """Benchmark IndianDocumentExtractor._extract_resume against ground truth."""
    from ml.extraction.indian_doc_extractor import IndianDocumentExtractor

    print("\n" + "=" * 70)
    print(f"CertiNexus AI — Evaluating Resume Field Extraction ({sample_size} Samples)")
    print("=" * 70)

    extractor = IndianDocumentExtractor()
    test_samples = records[:sample_size]

    correct_name = 0
    correct_email = 0
    correct_phone = 0
    correct_github = 0
    correct_linkedin = 0
    correct_degree = 0
    correct_inst = 0
    correct_cgpa = 0
    skill_recall_sum = 0.0

    for sample in test_samples:
        raw_text = sample["raw_text"]
        gt = sample["ground_truth"]

        res = extractor.extract(raw_text, "resume")
        fields = res["fields"]

        # 1. Candidate Name check
        pred_name = (fields.get("candidate_name") or "").lower().replace(".", "").strip()
        gt_name = gt["candidate_name"].lower().replace(".", "").strip()
        if pred_name and (pred_name in gt_name or gt_name in pred_name or pred_name.split()[0] == gt_name.split()[0]):
            correct_name += 1

        # 2. Email check
        if fields.get("email") and fields["email"] == gt["email"]:
            correct_email += 1

        # 3. Phone check (masked check)
        if fields.get("phone") and "XXXX" in fields["phone"]:
            correct_phone += 1

        # 4. GitHub check
        if fields.get("github_url") and gt["github_url"] in fields["github_url"]:
            correct_github += 1

        # 5. LinkedIn check
        if fields.get("linkedin_url") and gt["linkedin_url"] in fields["linkedin_url"]:
            correct_linkedin += 1

        # 6. Education degree check
        ext_degrees = [d.lower().replace(".", "") for d in (fields.get("education_degrees") or [])]
        gt_deg = gt["education_degree"].lower().replace(".", "")
        if any(gt_deg in d or d in gt_deg for d in ext_degrees):
            correct_degree += 1

        # 7. Institution check
        ext_inst = (fields.get("institution") or "").lower()
        if ext_inst and any(tok in ext_inst for tok in gt["institution"].lower().split()[:2]):
            correct_inst += 1

        # 8. CGPA check
        ext_cgpa = fields.get("cgpa") or ""
        if gt["cgpa"] in ext_cgpa:
            correct_cgpa += 1

        # 9. Technical Skills Recall
        ext_skills = [s.lower() for s in (fields.get("skills") or [])]
        gt_skills = [s.lower() for s in gt["technical_skills"]]
        matched_skills = sum(1 for s in gt_skills if any(s == es or s in es for es in ext_skills))
        recall = matched_skills / max(len(gt_skills), 1)
        skill_recall_sum += recall

    n = len(test_samples)
    print(f"Results across {n} test resumes:")
    print(f"  Candidate Name Extraction:      {correct_name}/{n} ({correct_name / n:.1%})")
    print(f"  Email Address Extraction:       {correct_email}/{n} ({correct_email / n:.1%})")
    print(f"  Phone Number (Masked) Detect:   {correct_phone}/{n} ({correct_phone / n:.1%})")
    print(f"  GitHub Profile URL:             {correct_github}/{n} ({correct_github / n:.1%})")
    print(f"  LinkedIn Profile URL:           {correct_linkedin}/{n} ({correct_linkedin / n:.1%})")
    print(f"  Education Degree Classification: {correct_degree}/{n} ({correct_degree / n:.1%})")
    print(f"  Academic Institution Extraction: {correct_inst}/{n} ({correct_inst / n:.1%})")
    print(f"  CGPA / Performance Extraction:  {correct_cgpa}/{n} ({correct_cgpa / n:.1%})")
    print(f"  Mean Technical Skills Recall:   {skill_recall_sum / n:.1%}")
    print("=" * 70)


if __name__ == "__main__":
    records = generate_and_save_dataset(1000)
    evaluate_extractor_on_resumes(records, sample_size=200)
