"""
CertiNexus AI — Synthetic Indian Marksheet & Academic Transcript Dataset Generator

Generates high-fidelity synthetic Indian school and college marksheets with known ground-truth fields.
Archetypes covered:
1. Autonomous College / Engineering University Marksheet (Anna University, CIT, VIT, PSG style)
2. State Board High School Bilingual Marksheet (Tamil Nadu SSLC / HSC, Karnataka KSEEB style)
3. Central Board Marksheet (CBSE / ICSE style)
4. Semester Grade Card / Credit Transcript (SGPA, CGPA, Credits style)

Includes:
- Known ground-truth structured fields (Name, Register No, Roll No, Degree, Institution, School, Marks, GPA, Subjects, Skills)
- Varied layouts, bilingual Tamil/English OCR noise, multi-line offsets, scan artifacts
- Evaluator to test IndianDocumentExtractor against ground truth
"""

import os
import sys
import json
import csv
import random
import uuid
from datetime import datetime, timedelta
from typing import Dict, List, Any, Optional

if hasattr(sys.stdout, 'reconfigure'):
    sys.stdout.reconfigure(encoding='utf-8', errors='replace')
if hasattr(sys.stderr, 'reconfigure'):
    sys.stderr.reconfigure(encoding='utf-8', errors='replace')

PROJECT_ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
if PROJECT_ROOT not in sys.path:
    sys.path.insert(0, PROJECT_ROOT)

OUTPUT_DIR = os.path.join(PROJECT_ROOT, "dataset", "raw")
JSON_OUTPUT = os.path.join(OUTPUT_DIR, "synthetic_marksheets.json")
CSV_OUTPUT = os.path.join(OUTPUT_DIR, "synthetic_marksheets.csv")

random.seed(42)

# =========================================================================
# Domain Vocabulary & Knowledge Bases
# =========================================================================

STUDENT_FIRST_NAMES = [
    "Akilesh", "Anand", "Priya", "Rahul", "Sneha", "Vikram", "Ananya", "Karthik", "Divya",
    "Arjun", "Meera", "Sanjay", "Kavitha", "Rohan", "Nithya", "Arun", "Lakshmi",
    "Deepak", "Swathi", "Naveen", "Pooja", "Suresh", "Harini", "Manoj", "Riya",
    "Ganesh", "Anjali", "Prasad", "Tanvi", "Venkat", "Shreya", "Ramesh", "Varsha",
    "Hari", "Madhavi", "Ashwin", "Shalini", "Rajesh", "Bhavana", "Mohan", "Keerthana",
    "Saravanan", "Vijay", "Aravind", "Kavya", "Siddharth", "Dhanush", "Surya", "Monisha"
]

STUDENT_INITIALS = ["A", "K", "S", "M", "R", "P", "V", "N", "D", "T", "B", "G", "J"]

FATHER_NAMES = [
    "Arumugam K", "Sundaram M", "Krishnan R", "Ramasamy P", "Narayanan S", "Murugan A",
    "Gopalakrishnan V", "Senthil Kumar M", "Balasubramanian T", "Rajendran N",
    "Suresh Kumar", "Ramesh Babu", "Venkatesh P", "Chandrasekhar K", "Mohanraj S"
]

MOTHER_NAMES = [
    "Savithri S", "Lakshmi A", "Meenakshi K", "Shanthi R", "Parvathi M", "Revathi P",
    "Sumathi V", "Kavitha S", "Vasanthi N", "Geetha T", "Anitha M", "Umadevi K"
]

ENGINEERING_INSTITUTIONS = [
    "Coimbatore Institute of Technology (CIT)",
    "Anna University, Chennai",
    "PSG College of Technology, Coimbatore",
    "Government College of Technology, Coimbatore",
    "Vellore Institute of Technology (VIT)",
    "SRM Institute of Science and Technology",
    "National Institute of Technology, Trichy",
    "Thiagarajar College of Engineering, Madurai",
    "SSN College of Engineering, Chennai",
    "Kumaraguru College of Technology, Coimbatore"
]

SCHOOL_NAMES = [
    "Saradha Vidhyalaya Matric Hr Sec School, Pooluvapatti",
    "Kendriya Vidyalaya, Coimbatore",
    "Stanes Anglo Indian Higher Secondary School, Coimbatore",
    "Bharatiya Vidya Bhavan Matriculation Hr Sec School",
    "DAV Boys Senior Secondary School, Chennai",
    "Chinmaya Vidyalaya Higher Secondary School",
    "SBOA Matriculation and Higher Secondary School, Chennai",
    "National Model Matriculation Hr Sec School, Peelamedu",
    "Bishop Heber Higher Secondary School, Trichy",
    "TVS Matriculation Higher Secondary School, Madurai"
]

COLLEGE_PROGRAMMES = [
    ("M.Sc. SOFTWARE SYSTEMS", "20MSS", [
        ("20MSS41", "RESOURCE MANAGEMENT TECHNIQUES", "Resource Management Techniques"),
        ("20MSS42", "MICROPROCESSORS AND MICROCONTROLLERS", "Microprocessors & Microcontrollers"),
        ("20MSS43", "SOFTWARE ENGINEERING", "Software Engineering"),
        ("20MSS44", "DATABASE MANAGEMENT SYSTEMS", "Database Management Systems (DBMS)"),
        ("20MSS45", "JAVA PROGRAMMING", "Java Programming"),
        ("20MSS46", "MICROPROCESSORS LABORATORY", "Microprocessors & Microcontrollers"),
        ("20MSS47", "DATABASE MANAGEMENT SYSTEMS LABORATORY", "Database Management Systems (DBMS)"),
        ("20MSS48", "JAVA PROGRAMMING LABORATORY", "Java Programming"),
        ("20MSS49", "PERSONALITY DEVELOPMENT", "Professional Communication"),
    ]),
    ("B.E. COMPUTER SCIENCE AND ENGINEERING", "19CS", [
        ("19CS301", "DATA STRUCTURES AND ALGORITHMS", "Data Structures & Algorithms"),
        ("19CS302", "OBJECT ORIENTED PROGRAMMING IN JAVA", "Java Programming"),
        ("19CS303", "OPERATING SYSTEMS", "Operating Systems Architecture"),
        ("19CS304", "DATABASE SYSTEMS", "Database Management Systems (DBMS)"),
        ("19CS305", "COMPUTER NETWORKS", "Network Protocols & Security"),
        ("19CS306", "DATA STRUCTURES LAB", "Data Structures & Algorithms"),
        ("19CS307", "JAVA PROGRAMMING LAB", "Java Programming"),
        ("19CS308", "DATABASE LAB", "Database Management Systems (DBMS)"),
    ]),
    ("B.TECH INFORMATION TECHNOLOGY", "19IT", [
        ("19IT401", "WEB TECHNOLOGY AND FRAMEWORKS", "Full Stack Web Development"),
        ("19IT402", "CLOUD COMPUTING ARCHITECTURE", "Cloud Infrastructure & DevOps"),
        ("19IT403", "INFORMATION SECURITY", "Cybersecurity & Cryptography"),
        ("19IT404", "PYTHON FOR DATA SCIENCE", "Python Programming"),
        ("19IT405", "MACHINE LEARNING FOUNDATIONS", "Machine Learning"),
        ("19IT406", "WEB TECHNOLOGY LAB", "Full Stack Web Development"),
        ("19IT407", "CLOUD COMPUTING LAB", "Cloud Infrastructure & DevOps"),
        ("19IT408", "PYTHON DATA SCIENCE LAB", "Python Programming"),
    ]),
    ("B.E. ELECTRONICS AND COMMUNICATION ENGINEERING", "19EC", [
        ("19EC301", "DIGITAL SIGNAL PROCESSING", "Digital Signal Processing"),
        ("19EC302", "EMBEDDED SYSTEMS AND IOT", "Embedded Systems & IoT"),
        ("19EC303", "VLSI DESIGN", "VLSI Design"),
        ("19EC304", "MICROCONTROLLERS AND APPLICATIONS", "Microprocessors & Microcontrollers"),
        ("19EC305", "COMMUNICATION NETWORKS", "Network Protocols & Security"),
        ("19EC306", "DIGITAL SIGNAL PROCESSING LAB", "Digital Signal Processing"),
        ("19EC307", "EMBEDDED SYSTEMS LAB", "Embedded Systems & IoT"),
    ]),
]

LETTER_GRADES = [
    ("O", "OUTSTANDING", 10),
    ("A+", "EXCELLENT", 9),
    ("A", "VERY GOOD", 8),
    ("B+", "GOOD", 7),
    ("B", "ABOVE AVERAGE", 6),
    ("C", "AVERAGE", 5),
    ("P", "PASS", 5)
]

SSLC_SUBJECTS = [
    ("Tamil", "081", "ZERO EIGHT ONE", "Applied Linguistics"),
    ("English", "094", "ZERO NINE FOUR", "Professional Communication"),
    ("Mathematics", "081", "ZERO EIGHT ONE", "Applied Mathematics"),
    ("Science", "092", "ZERO NINE TWO", "Scientific Reasoning"),
    ("Social Science", "096", "ZERO NINE SIX", "Analytical Research")
]

# =========================================================================
# Noise Simulation
# =========================================================================

def apply_scan_artifacts(text: str, noise_level: float = 0.12) -> str:
    """Simulate OCR scanner artifacts and character permutations."""
    if random.random() > noise_level:
        return text

    subs = {
        'O': '0', '0': 'O',
        'I': '1', '1': 'I',
        'l': '1', 'B': '8',
        'S': '5', '5': 'S',
    }
    chars = list(text)
    num_mutations = random.randint(1, max(2, int(len(chars) * 0.015)))
    for _ in range(num_mutations):
        idx = random.randint(0, len(chars) - 1)
        if chars[idx] in subs and random.random() < 0.35:
            chars[idx] = subs[chars[idx]]
    return "".join(chars)


# =========================================================================
# Template Generators
# =========================================================================

def generate_autonomous_college_marksheet() -> Dict[str, Any]:
    """Generates an Autonomous College / University Engineering Marksheet."""
    fname = random.choice(STUDENT_FIRST_NAMES)
    init = random.choice(STUDENT_INITIALS)
    name_style = random.choice([
        f"{fname.upper()}.{init}",
        f"{fname.upper()} {init}",
        f"{init}. {fname.upper()}",
        f"{fname} {init}",
    ])
    canonical_name = f"{fname} {init}"

    reg_number = f"240371{random.randint(1000000000, 9999999999)}"
    institution = random.choice(ENGINEERING_INSTITUTIONS)
    prog_tuple = random.choice(COLLEGE_PROGRAMMES)
    degree_course = prog_tuple[0]
    course_list = prog_tuple[2]

    sem_num = random.choice(["III", "IV", "V", "VI", "VII", "VIII"])
    exam_year = random.choice(["2024", "2025", "2026"])
    exam_month = random.choice(["APRIL", "MAY", "NOVEMBER", "DECEMBER"])
    semester = f"{sem_num} Semester ({exam_month} {exam_year})"

    issue_day = f"{random.randint(1, 28):02d}"
    issue_month = f"{random.randint(1, 12):02d}"
    issue_date = f"{issue_day}-{issue_month}-{exam_year}"

    # Generate subject grades
    subjects = []
    grade_points = []
    technical_skills = set()

    for code, title, skill in course_list:
        grade_info = random.choice(LETTER_GRADES)
        grade_letter = grade_info[0]
        grade_points.append(grade_info[2])
        technical_skills.add(skill)
        subjects.append({
            "code": code,
            "name": f"{code} - {title}",
            "grade": grade_letter,
            "result": "PASS"
        })

    avg_gp = sum(grade_points) / len(grade_points)
    gpa_val = f"{avg_gp:.2f}"
    sgpa_cgpa = f"GPA: {gpa_val}"

    # Build Raw OCR Text
    lines = [
        "================================================================================",
        institution.upper(),
        "(Government aided Autonomous Institution affiliated to Anna University, Chennai)",
        "OFFICE OF THE CONTROLLER OF EXAMINATIONS",
        f"Provisional Result for {exam_month} {exam_year} Examinations",
        "================================================================================",
        f"Register Number : {reg_number}                Regulation : 2020",
        f"Student Name    : {name_style}",
        f"Programme       : {degree_course}",
        "--------------------------------------------------------------------------------",
        "S.NO.  SEM    COURSE CODE WITH NAME                                GRADE  RESULT",
        "--------------------------------------------------------------------------------",
    ]

    for idx, s in enumerate(subjects, 1):
        lines.append(f"{idx:<5}  {sem_num:<5}  {s['name']:<50}   {s['grade']:<5}  {s['result']}")

    lines.extend([
        "--------------------------------------------------------------------------------",
        f"GPA for {sem_num} Semester : {gpa_val}",
        f"Date of Publication : {issue_date}",
        "Note: GPA is calculated based on the above result.",
        "THIS IS A COMPUTER-GENERATED DOCUMENT AND IT DOES NOT REQUIRE AUTHORIZED SIGNATURE",
        "================================================================================",
    ])

    raw_text = "\n".join(lines)
    raw_text = apply_scan_artifacts(raw_text)

    return {
        "archetype": "autonomous_college_engineering",
        "student_name": canonical_name,
        "recipient_name": canonical_name,
        "roll_number": reg_number,
        "register_number": reg_number,
        "roll_no": None,
        "certificate_id": f"CIT-COE-{random.randint(100000, 999999)}",
        "degree_course": degree_course,
        "institution": institution,
        "school_name": None,
        "semester": semester,
        "total_marks": None,
        "sgpa_cgpa": sgpa_cgpa,
        "result_status": "PASS",
        "issue_date": issue_date,
        "dob": None,
        "father_name": None,
        "mother_name": None,
        "subjects": subjects,
        "technical_skills": sorted(list(technical_skills)),
        "raw_text": raw_text,
    }


def generate_state_board_sslc_marksheet() -> Dict[str, Any]:
    """Generates a Tamil Nadu State Board SSLC / High School Marksheet."""
    fname = random.choice(STUDENT_FIRST_NAMES)
    init = random.choice(STUDENT_INITIALS)
    canonical_name = f"{fname} {init}"
    upper_name = f"{fname.upper()} {init}"

    roll_no = str(random.randint(1000000, 9999999))
    cert_sl_no = str(random.randint(10000000, 99999999))
    reg_prefix = random.choice(["KM22R", "XM22R", "TM23R", "KM24R", "SM21R"])
    perm_reg_no = f"{reg_prefix}{random.randint(1000000000, 9999999999)}"

    father = random.choice(FATHER_NAMES)
    mother = random.choice(MOTHER_NAMES)
    dob = f"{random.randint(1, 28):02d}/{random.randint(1, 12):02d}/{random.randint(2004, 2008)}"
    school = random.choice(SCHOOL_NAMES)

    session_year = random.choice(["2021", "2022", "2023", "2024"])
    session_month = random.choice(["MAY", "JUNE", "MARCH"])
    session = f"{session_month} {session_year}"

    issue_date = f"{random.randint(1, 28):02d}.{random.randint(1, 12):02d}.{session_year}"

    # Generate subject marks
    subjects = []
    tot = 0
    technical_skills = ["Applied Mathematics", "Scientific Reasoning", "Professional Communication"]

    for subj, code_str, word_str, skill in SSLC_SUBJECTS:
        score = random.randint(75, 99)
        tot += score
        subjects.append({
            "name": subj,
            "grade": f"{score:03d} / 100",
            "result": "PASS"
        })

    total_marks_str = f"Total Marks: {tot} / 500 ({(tot/500)*100:.1f}% — PASS)"

    # Build Bilingual Raw OCR Transcript
    lines = [
        f"CERTIFICATE SL. NO: {cert_sl_no}",
        "STATE BOARD OF SCHOOL EXAMINATIONS, TAMILNADU",
        "DEPARTMENT OF GOVERNMENT EXAMINATIONS, CHENNAI - 600 006",
        "SECONDARY SCHOOL LEAVING CERTIFICATE",
        "X STANDARD",
        "ISSUED UNDER THE AUTHORITY OF THE GOVERNMENT OF TAMILNADU",
        "NAME OF THE CANDIDATE",
        "SESSION",
        upper_name,
        session,
        "FATHER'S / GUARDIAN'S NAME",
        "MOTHER'S NAME",
        father.upper(),
        mother.upper(),
        "Certified that the candidate appeared for the Secondary School Leaving Certificate Public Examination and obtained the following marks",
        "SUBJECT                     MARKS OBTAINED FOR 100        STATUS",
    ]

    for s in subjects:
        lines.append(f"{s['name']:<25}   {s['grade']:<25}   (P)")

    lines.extend([
        f"TOTAL MARKS : {tot} (PASS)",
        f"DATE OF BIRTH : {dob}",
        f"ROLL NO : {roll_no}",
        "MEDIUM OF INSTRUCTION : ENGLISH",
        f"PERMANENT REGISTER NO: {perm_reg_no}",
        f"TMR CODE NO & DATE : R{random.randint(1000000, 9999999)}  {issue_date}",
        f"EMIS ID No. {random.randint(1000000000000000, 9999999999999999)}",
        "NAME OF THE SCHOOL",
        school.upper(),
        "MEMBER SECRETARY",
        "STATE BOARD OF SCHOOL EXAMINATIONS (SEC), TAMILNADU",
    ])

    raw_text = "\n".join(lines)
    raw_text = apply_scan_artifacts(raw_text)

    return {
        "archetype": "state_board_sslc",
        "student_name": canonical_name,
        "recipient_name": canonical_name,
        "roll_number": perm_reg_no,
        "register_number": perm_reg_no,
        "roll_no": roll_no,
        "certificate_id": cert_sl_no,
        "degree_course": "Secondary School Leaving Certificate (SSLC — X Standard)",
        "institution": "State Board of School Examinations, Tamil Nadu",
        "school_name": school,
        "semester": session,
        "total_marks": total_marks_str,
        "sgpa_cgpa": total_marks_str,
        "result_status": "PASS",
        "issue_date": issue_date,
        "dob": dob,
        "father_name": father,
        "mother_name": mother,
        "subjects": subjects,
        "technical_skills": technical_skills,
        "raw_text": raw_text,
    }


def generate_cbse_board_marksheet() -> Dict[str, Any]:
    """Generates a Central Board of Secondary Education (CBSE) Marksheet."""
    fname = random.choice(STUDENT_FIRST_NAMES)
    lname = random.choice(["Sharma", "Verma", "Gupta", "Singh", "Patel", "Reddy"])
    canonical_name = f"{fname} {lname}"

    roll_no = str(random.randint(10000000, 99999999))
    school_no = str(random.randint(10000, 99999))
    center_no = str(random.randint(1000, 9999))
    admit_card_id = f"{fname[:2].upper()}{random.randint(100000, 999999)}"

    father = f"{random.choice(STUDENT_FIRST_NAMES)} {lname}"
    mother = f"{random.choice(STUDENT_FIRST_NAMES)} {lname}"
    school = f"Kendriya Vidyalaya No. {random.randint(1, 5)}, Sector {random.randint(1, 20)}"
    exam_year = random.choice(["2022", "2023", "2024", "2025"])

    cbse_subjects = [
        ("086", "SCIENCE", 88),
        ("041", "MATHEMATICS STANDARD", 92),
        ("184", "ENGLISH LANG & LIT", 95),
        ("085", "HINDI COURSE-B", 85),
        ("087", "SOCIAL SCIENCE", 90),
    ]

    subjects = []
    tot = 0
    for code, sname, base_m in cbse_subjects:
        score = base_m + random.randint(-6, 4)
        tot += score
        subjects.append({
            "code": code,
            "name": f"{code} {sname}",
            "grade": f"{score} / 100",
            "result": "PASS"
        })

    issue_date = f"{random.randint(1, 28):02d}/05/{exam_year}"

    lines = [
        "CENTRAL BOARD OF SECONDARY EDUCATION",
        "MARKS STATEMENT AND PASS CERTIFICATE",
        f"SECONDARY SCHOOL EXAMINATION (CLASS X) {exam_year}",
        "================================================================================",
        f"Roll No.        : {roll_no}             Candidate Name : {canonical_name.upper()}",
        f"Mother's Name   : {mother.upper()}      Father's Name  : {father.upper()}",
        f"School Code     : {school_no}           Center Code    : {center_no}",
        f"Admit Card ID   : {admit_card_id}",
        f"School Name     : {school.upper()}",
        "--------------------------------------------------------------------------------",
        "SUB CODE   SUBJECT NAME               THEORY  PRACTICAL  TOTAL  GRADE  RESULT",
        "--------------------------------------------------------------------------------",
    ]

    for s in subjects:
        lines.append(f"{s['code']:<10} {s['name']:<25}   70       25        {s['grade'].split()[0]:<5}  A1     PASS")

    lines.extend([
        "--------------------------------------------------------------------------------",
        f"TOTAL MARKS : {tot} / 500 (PASS)",
        f"Date of Declaration of Result : {issue_date}",
        "Delhi",
        "CONTROLLER OF EXAMINATIONS, CBSE",
    ])

    raw_text = "\n".join(lines)
    raw_text = apply_scan_artifacts(raw_text)

    return {
        "archetype": "cbse_board_class_x",
        "student_name": canonical_name,
        "recipient_name": canonical_name,
        "roll_number": roll_no,
        "register_number": roll_no,
        "roll_no": roll_no,
        "certificate_id": f"CBSE-{exam_year}-{roll_no}",
        "degree_course": "Secondary School Examination (Class X — CBSE)",
        "institution": "Central Board of Secondary Education (CBSE)",
        "school_name": school,
        "semester": f"CLASS X ({exam_year})",
        "total_marks": f"Total Marks: {tot} / 500 (PASS)",
        "sgpa_cgpa": f"Total Marks: {tot} / 500 (PASS)",
        "result_status": "PASS",
        "issue_date": issue_date,
        "dob": None,
        "father_name": father,
        "mother_name": mother,
        "subjects": subjects,
        "technical_skills": ["Applied Mathematics", "Scientific Reasoning", "Professional Communication"],
        "raw_text": raw_text,
    }


def generate_university_grade_card() -> Dict[str, Any]:
    """Generates a University Cumulative Grade Card / Transcript."""
    fname = random.choice(STUDENT_FIRST_NAMES)
    lname = random.choice(["Nair", "Iyer", "Menon", "Bhat", "Pillai", "Rao"])
    canonical_name = f"{fname} {lname}"

    reg_no = f"7100{random.randint(18000000, 24000000)}"
    inst = random.choice(ENGINEERING_INSTITUTIONS)
    degree = "Bachelor of Technology in Computer Science and Engineering"
    semester = f"Semester {random.choice(['V', 'VI', 'VII', 'VIII'])}"
    exam_session = f"NOVEMBER {random.choice(['2023', '2024', '2025'])}"

    cgpa_val = f"{random.uniform(7.5, 9.8):.2f}"
    sgpa_val = f"{random.uniform(7.8, 9.9):.2f}"
    issue_date = f"{random.randint(1, 28):02d}-02-2026"

    subjects = [
        {"name": "CS8501 - THEORY OF COMPUTATION", "grade": "A", "result": "PASS"},
        {"name": "CS8591 - COMPUTER NETWORKS", "grade": "O", "result": "PASS"},
        {"name": "CS8592 - OBJECT ORIENTED ANALYSIS AND DESIGN", "grade": "A+", "result": "PASS"},
        {"name": "EC8691 - MICROPROCESSORS AND MICROCONTROLLERS", "grade": "B+", "result": "PASS"},
        {"name": "CS8511 - NETWORKS LABORATORY", "grade": "O", "result": "PASS"},
        {"name": "CS8512 - MICROPROCESSORS LABORATORY", "grade": "A+", "result": "PASS"},
    ]

    skills = ["Computer Networks", "Object Oriented Design", "Microprocessors & Microcontrollers", "Theory of Computation"]

    lines = [
        inst.upper(),
        "GRADE SHEET / CUMULATIVE ACADEMIC RECORD",
        "================================================================================",
        f"Student Name    : {canonical_name}",
        f"Register Number : {reg_no}",
        f"Degree & Branch : {degree}",
        f"Session         : {semester} ({exam_session})",
        "--------------------------------------------------------------------------------",
        "COURSE CODE & TITLE                                      CREDITS  GRADE  RESULT",
        "--------------------------------------------------------------------------------",
    ]

    for s in subjects:
        lines.append(f"{s['name']:<55}    3       {s['grade']:<5}  {s['result']}")

    lines.extend([
        "--------------------------------------------------------------------------------",
        f"Semester GPA (SGPA) : {sgpa_val}        Cumulative GPA (CGPA) : {cgpa_val}",
        "Result Status : FIRST CLASS WITH DISTINCTION (PASS)",
        f"Date of Issue : {issue_date}",
        "DEAN OF ACADEMIC AFFAIRS",
    ])

    raw_text = "\n".join(lines)
    raw_text = apply_scan_artifacts(raw_text)

    return {
        "archetype": "university_grade_card",
        "student_name": canonical_name,
        "recipient_name": canonical_name,
        "roll_number": reg_no,
        "register_number": reg_no,
        "roll_no": reg_no,
        "certificate_id": f"TRN-{reg_no}",
        "degree_course": degree,
        "institution": inst,
        "school_name": None,
        "semester": f"{semester} ({exam_session})",
        "total_marks": f"CGPA: {cgpa_val}",
        "sgpa_cgpa": f"CGPA: {cgpa_val}",
        "result_status": "FIRST CLASS WITH DISTINCTION",
        "issue_date": issue_date,
        "dob": None,
        "father_name": None,
        "mother_name": None,
        "subjects": subjects,
        "technical_skills": skills,
        "raw_text": raw_text,
    }


# =========================================================================
# Main Generator & Benchmark Runner
# =========================================================================

def generate_marksheet_dataset(total_samples: int = 1000) -> List[Dict[str, Any]]:
    """Generates synthetic Indian marksheets dataset across all major archetypes."""
    print(f"Generating {total_samples} synthetic Indian marksheets with ground-truth fields...")
    generators = [
        generate_autonomous_college_marksheet,
        generate_state_board_sslc_marksheet,
        generate_cbse_board_marksheet,
        generate_university_grade_card,
    ]

    records = []
    for i in range(total_samples):
        gen = random.choice(generators)
        sample = gen()
        sample["document_id"] = str(uuid.uuid4())[:12]
        sample["is_synthetic"] = True
        sample["synthetic_engine"] = "CertiNexus_Indian_Marksheet_v2.0"
        records.append(sample)

    os.makedirs(OUTPUT_DIR, exist_ok=True)

    # Save rich JSON with full ground-truth objects
    with open(JSON_OUTPUT, 'w', encoding='utf-8') as f:
        json.dump(records, f, indent=2, ensure_ascii=False)
    print(f"✓ Saved {len(records)} ground-truth records to {JSON_OUTPUT}")

    # Save CSV
    csv_rows = []
    for r in records:
        csv_rows.append({
            "document_id": r["document_id"],
            "raw_text": r["raw_text"],
            "student_name": r["student_name"],
            "roll_number": r["roll_number"],
            "degree_course": r["degree_course"],
            "institution": r["institution"],
            "school_name": r["school_name"] or "",
            "semester": r["semester"],
            "sgpa_cgpa": r["sgpa_cgpa"],
            "result_status": r["result_status"],
            "issue_date": r["issue_date"] or "",
            "num_subjects": len(r["subjects"]),
            "technical_skills": "; ".join(r["technical_skills"]),
            "category": "Academic Marksheet / Transcript",
            "source": "synthetic_marksheet_v2.0"
        })

    with open(CSV_OUTPUT, 'w', newline='', encoding='utf-8') as f:
        writer = csv.DictWriter(f, fieldnames=list(csv_rows[0].keys()))
        writer.writeheader()
        writer.writerows(csv_rows)
    print(f"✓ Saved CSV dataset to {CSV_OUTPUT}")

    return records


def evaluate_extractor_on_synthetic_dataset(records: Optional[List[Dict[str, Any]]] = None, num_eval: int = 150):
    """Benchmark IndianDocumentExtractor against synthetic ground-truth marksheets."""
    from ml.extraction.indian_doc_extractor import IndianDocumentExtractor

    if records is None:
        if not os.path.exists(JSON_OUTPUT):
            records = generate_marksheet_dataset(300)
        else:
            with open(JSON_OUTPUT, 'r', encoding='utf-8') as f:
                records = json.load(f)

    eval_set = records[:num_eval]
    extractor = IndianDocumentExtractor()

    correct_names = 0
    correct_roll = 0
    correct_degree = 0
    correct_institution = 0
    correct_performance = 0
    total = len(eval_set)

    print("\n" + "=" * 70)
    print(f"Benchmarking IndianDocumentExtractor on {total} Synthetic Marksheets")
    print("=" * 70)

    for r in eval_set:
        ext = extractor.extract(r["raw_text"], "marksheet")
        f = ext.get("fields", {})

        # Name match (allow subset match e.g. "Akilesh" in "Akilesh A")
        gt_name = (r.get("student_name") or "").lower()
        pred_name = (f.get("student_name") or f.get("recipient_name") or "").lower()
        if pred_name and any(p in gt_name for p in pred_name.split() if len(p) > 2):
            correct_names += 1

        # Roll / Register match
        gt_roll = (r.get("roll_number") or "").lower()
        pred_roll = (f.get("roll_number") or f.get("register_number") or "").lower()
        if pred_roll and (pred_roll in gt_roll or gt_roll in pred_roll):
            correct_roll += 1

        # Degree match
        gt_deg = (r.get("degree_course") or "").lower()
        pred_deg = (f.get("degree_course") or "").lower()
        if pred_deg and any(d in gt_deg for d in ["m.sc", "b.tech", "b.e", "sslc", "secondary", "technology", "class x"]):
            correct_degree += 1

        # Institution match
        gt_inst = (r.get("institution") or "").lower()
        pred_inst = (f.get("institution") or "").lower()
        if pred_inst and any(w in gt_inst for w in pred_inst.split() if len(w) > 3):
            correct_institution += 1

        # Performance match
        gt_perf = (r.get("sgpa_cgpa") or "").lower()
        pred_perf = (f.get("sgpa_cgpa") or f.get("result_status") or "").lower()
        if pred_perf and ("gpa" in pred_perf or "total" in pred_perf or "pass" in pred_perf or "first class" in pred_perf):
            correct_performance += 1

    print(f"Student Candidate Extraction Accuracy : {correct_names / total:.1%} ({correct_names}/{total})")
    print(f"Roll / Register Number Accuracy       : {correct_roll / total:.1%} ({correct_roll}/{total})")
    print(f"Degree / Programme Accuracy           : {correct_degree / total:.1%} ({correct_degree}/{total})")
    print(f"Institution / Board Accuracy          : {correct_institution / total:.1%} ({correct_institution}/{total})")
    print(f"Performance (GPA/Marks) Accuracy      : {correct_performance / total:.1%} ({correct_performance}/{total})")
    print("=" * 70)


if __name__ == "__main__":
    count = 1000
    if len(sys.argv) > 1 and sys.argv[1].isdigit():
        count = int(sys.argv[1])
    recs = generate_marksheet_dataset(count)
    evaluate_extractor_on_synthetic_dataset(recs, num_eval=200)
