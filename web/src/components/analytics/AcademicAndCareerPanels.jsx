import React, { useEffect, useState } from 'react';
import {
  AlertTriangle,
  Award,
  BookOpen,
  Briefcase,
  CheckCircle2,
  Compass,
  GraduationCap,
  HelpCircle,
  Sparkles,
} from 'lucide-react';
import toast from 'react-hot-toast';
import { api } from '../../lib/api.js';
import SectionCard from '../ui-kit/SectionCard.jsx';
import StatCard from '../ui-kit/StatCard.jsx';

export function AcademicJourneyPanel() {
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let active = true;
    api.getAcademicTrajectory()
      .then((res) => { if (active) setData(res); })
      .catch(() => {})
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, []);

  if (loading) {
    return (
      <SectionCard title="Academic Journey & Marksheet Reconciliation" icon={GraduationCap}>
        <div style={{ fontSize: '0.82rem', color: 'var(--text-2)' }}>Reconciling semester marksheets, SGPA progression, and arrear clearances...</div>
      </SectionCard>
    );
  }

  const semesters = data?.semesters || [];
  const arrears = data?.arrear_reconciliation || {};
  const gradeDist = data?.grade_distribution || {};
  const gradeEntries = Object.entries(gradeDist);

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 20 }}>
      <section className="ei-stat-grid">
        <StatCard
          label="Marksheets Uploaded"
          value={data?.total_marksheets || 0}
          helper="Parsed university records"
          icon={GraduationCap}
          iconColor="var(--primary-hi)"
        />
        <StatCard
          label="Latest Printed CGPA"
          value={data?.latest_printed_cgpa != null ? data.latest_printed_cgpa : '—'}
          helper="Original printed transcript figure"
          icon={Award}
          iconColor="var(--gold)"
        />
        <StatCard
          label="Subjects Tracked"
          value={arrears.total_subjects_tracked || 0}
          helper={`${arrears.cleared_arrears || 0} cleared · ${arrears.pending_arrears || 0} pending arrear(s)`}
          icon={BookOpen}
          iconColor="var(--info)"
        />
      </section>

      {data?.missing_semester_notice && (
        <div style={{ padding: '12px 16px', borderRadius: 12, border: '1px solid rgba(217,119,6,0.35)', background: 'rgba(217,119,6,0.08)', display: 'flex', alignItems: 'center', gap: 10, fontSize: '0.82rem', color: 'var(--text-1)' }}>
          <AlertTriangle size={16} style={{ color: '#d97706', flexShrink: 0 }} />
          <span>{data.missing_semester_notice}</span>
        </div>
      )}

      <div className="ei-bento-grid">
        <SectionCard
          className="ei-col-8"
          title="Semester-by-Semester Timeline"
          subtitle="Printed SGPA/CGPA figures and attempt history preserved verbatim"
          icon={GraduationCap}
        >
          {semesters.length === 0 ? (
            <div style={{ fontSize: '0.82rem', color: 'var(--text-2)' }}>
              No university marksheets uploaded yet. Upload your semester marksheets to populate your academic journey.
            </div>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
              {semesters.map((sem, idx) => (
                <div key={sem.document_id || idx} style={{ padding: '12px 14px', borderRadius: 12, border: '1px solid var(--border)', background: 'var(--surface-2)', display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 12, flexWrap: 'wrap' }}>
                  <div>
                    <div style={{ fontSize: '0.88rem', fontWeight: 700, color: 'var(--text-1)' }}>
                      {sem.semester_original || `Semester ${sem.semester_normalized || idx + 1}`} · {sem.document_title}
                    </div>
                    <div style={{ fontSize: '0.75rem', color: 'var(--text-2)', marginTop: 2 }}>
                      Attempt #{sem.attempt_number || 1} · {sem.subject_count || 0} subject(s)
                      {sem.declaration_date ? ` · Declared ${sem.declaration_date}` : ''}
                    </div>
                  </div>
                  <div style={{ display: 'flex', gap: 10, alignItems: 'center' }}>
                    {sem.sgpa_printed != null && (
                      <span style={{ fontFamily: 'var(--font-code)', fontSize: '0.82rem', fontWeight: 700, padding: '4px 10px', borderRadius: 8, background: 'var(--surface-1)', border: '1px solid var(--border)', color: 'var(--primary-hi)' }}>
                        SGPA {sem.sgpa_printed}
                      </span>
                    )}
                    {sem.cgpa_printed != null && (
                      <span style={{ fontFamily: 'var(--font-code)', fontSize: '0.82rem', fontWeight: 700, padding: '4px 10px', borderRadius: 8, background: 'var(--surface-1)', border: '1px solid var(--border)', color: 'var(--gold)' }}>
                        CGPA {sem.cgpa_printed}
                      </span>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </SectionCard>

        <SectionCard
          className="ei-col-4"
          title="Grade Distribution"
          subtitle="Recorded letter grades across latest attempts"
          icon={Sparkles}
        >
          {gradeEntries.length === 0 ? (
            <div style={{ fontSize: '0.8rem', color: 'var(--text-2)' }}>No grade symbols extracted yet.</div>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
              {gradeEntries.map(([grade, count]) => (
                <div key={grade} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '8px 10px', borderRadius: 9, background: 'var(--surface-2)', border: '1px solid var(--border)', fontSize: '0.82rem' }}>
                  <strong style={{ fontFamily: 'var(--font-code)', color: 'var(--primary-hi)' }}>{grade}</strong>
                  <span style={{ color: 'var(--text-1)', fontWeight: 600 }}>{count} subject(s)</span>
                </div>
              ))}
            </div>
          )}
          {data?.methodology_note && (
            <div style={{ marginTop: 12, fontSize: '0.72rem', color: 'var(--text-3)' }}>
              {data.methodology_note}
            </div>
          )}
        </SectionCard>
      </div>
    </div>
  );
}

export function CareerPrepPanel() {
  const [jdText, setJdText] = useState('');
  const [matching, setMatching] = useState(false);
  const [jdResult, setJdResult] = useState(null);

  const [role, setRole] = useState('Software Development Engineer');
  const [prepping, setPrepping] = useState(false);
  const [prepResult, setPrepResult] = useState(null);

  const runJdMatch = async (e) => {
    e.preventDefault();
    if (!jdText.trim()) {
      toast.error('Paste a job description first');
      return;
    }
    setMatching(true);
    try {
      const res = await api.matchCareerJd(jdText);
      setJdResult(res);
    } catch (err) {
      toast.error(err?.message || 'JD matching failed');
    } finally {
      setMatching(false);
    }
  };

  const runInterviewPrep = async (e) => {
    e.preventDefault();
    setPrepping(true);
    try {
      const res = await api.generateInterviewPrep(role);
      setPrepResult(res);
    } catch (err) {
      toast.error(err?.message || 'Interview prep failed');
    } finally {
      setPrepping(false);
    }
  };

  return (
    <div className="ei-bento-grid">
      <SectionCard
        className="ei-col-6"
        title="Transparent JD Matcher & Gap Roadmap"
        subtitle="Deterministic weighted skill-evidence score with explicit formula explanation"
        icon={Briefcase}
      >
        <form onSubmit={runJdMatch} style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
          <textarea
            rows={5}
            value={jdText}
            onChange={(e) => setJdText(e.target.value)}
            placeholder="Paste a real Job Description (e.g., Looking for Python, FastAPI, React, PostgreSQL, Docker, Machine Learning...)"
            style={{ width: '100%', padding: '10px 12px', borderRadius: 10, border: '1px solid var(--border)', background: 'var(--surface-2)', color: 'var(--text-1)', fontSize: '0.82rem', resize: 'vertical' }}
          />
          <button type="submit" disabled={matching} className="ei-btn-soft" style={{ alignSelf: 'flex-start', height: 34, padding: '0 14px', fontSize: '0.8rem' }}>
            <Compass size={14} /> {matching ? 'Analyzing JD...' : 'Evaluate Skill Match'}
          </button>
        </form>

        {jdResult && (
          <div style={{ marginTop: 14, display: 'flex', flexDirection: 'column', gap: 10 }}>
            <div style={{ padding: '12px 14px', borderRadius: 10, background: 'var(--surface-2)', border: '1px solid var(--border)' }}>
              <div style={{ fontSize: '1.1rem', fontWeight: 700, color: 'var(--primary-hi)' }}>
                Coverage Score: {jdResult.match_score_pct != null ? `${jdResult.match_score_pct}%` : 'N/A'}
              </div>
              <div style={{ fontSize: '0.75rem', fontFamily: 'var(--font-code)', color: 'var(--text-2)', marginTop: 4 }}>
                {jdResult.formula_explanation}
              </div>
              <div style={{ fontSize: '0.7rem', color: 'var(--text-3)', marginTop: 4 }}>
                {jdResult.disclaimer}
              </div>
            </div>

            {jdResult.matched_skills?.length > 0 && (
              <div>
                <div style={{ fontSize: '0.74rem', fontWeight: 700, textTransform: 'uppercase', color: '#10b981', marginBottom: 6 }}>
                  Matched Skills ({jdResult.matched_skills.length})
                </div>
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
                  {jdResult.matched_skills.map((m, idx) => (
                    <span key={idx} style={{ fontSize: '0.75rem', padding: '4px 9px', borderRadius: 999, background: 'rgba(16,185,129,0.12)', border: '1px solid rgba(16,185,129,0.3)', color: 'var(--text-1)' }}>
                      <CheckCircle2 size={11} style={{ display: 'inline', marginRight: 4, color: '#10b981' }} />
                      {m.skill} ({m.evidence_tier})
                    </span>
                  ))}
                </div>
              </div>
            )}

            {jdResult.missing_skills?.length > 0 && (
              <div>
                <div style={{ fontSize: '0.74rem', fontWeight: 700, textTransform: 'uppercase', color: '#d97706', marginBottom: 6 }}>
                  Missing Skills ({jdResult.missing_skills.length})
                </div>
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
                  {jdResult.missing_skills.map((sk, idx) => (
                    <span key={idx} style={{ fontSize: '0.75rem', padding: '4px 9px', borderRadius: 999, background: 'rgba(217,119,6,0.12)', color: '#d97706' }}>
                      {sk}
                    </span>
                  ))}
                </div>
              </div>
            )}

            {jdResult.learning_roadmap?.length > 0 && (
              <div style={{ fontSize: '0.76rem', color: 'var(--text-2)' }}>
                <strong>Learning Roadmap:</strong>
                <ul style={{ margin: '4px 0 0 18px', padding: 0 }}>
                  {jdResult.learning_roadmap.map((step, i) => <li key={i}>{step}</li>)}
                </ul>
              </div>
            )}
          </div>
        )}
      </SectionCard>

      <SectionCard
        className="ei-col-6"
        title="Evidence-Grounded Interview Prep"
        subtitle="Questions strictly citing your stored certificates, marksheets, and skills"
        icon={HelpCircle}
      >
        <form onSubmit={runInterviewPrep} style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginBottom: 14 }}>
          <input
            value={role}
            onChange={(e) => setRole(e.target.value)}
            placeholder="Target role (e.g., Backend / ML Engineer)"
            style={{ flex: '1 1 220px', padding: '8px 10px', borderRadius: 8, border: '1px solid var(--border)', background: 'var(--surface-2)', color: 'var(--text-1)', fontSize: '0.8rem' }}
          />
          <button type="submit" disabled={prepping} className="ei-btn-soft" style={{ height: 34, padding: '0 14px', fontSize: '0.8rem' }}>
            {prepping ? 'Generating...' : 'Generate Grounded Q&A'}
          </button>
        </form>

        {prepResult && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
            <div style={{ fontSize: '0.72rem', color: 'var(--text-3)' }}>{prepResult.grounding_note}</div>
            {(prepResult.questions || []).map((q, i) => (
              <div key={i} style={{ padding: '10px 12px', borderRadius: 10, border: '1px solid var(--border)', background: 'var(--surface-2)' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.7rem', color: 'var(--primary-hi)', fontWeight: 700, marginBottom: 4 }}>
                  <span>{q.category} · {q.topic}</span>
                  <span>Source: {q.grounding_source}</span>
                </div>
                <div style={{ fontSize: '0.82rem', fontWeight: 600, color: 'var(--text-1)' }}>{q.question}</div>
                <div style={{ fontSize: '0.74rem', color: 'var(--text-2)', marginTop: 4 }}>{q.guidance}</div>
              </div>
            ))}
          </div>
        )}
      </SectionCard>
    </div>
  );
}
