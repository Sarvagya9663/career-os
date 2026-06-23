'use client';
import { useState, useCallback } from 'react';
import styles from './JobCard.module.css';
import { api } from '../lib/api';
import ResumeJobMatch from './ResumeJobMatch';
interface Props {
  job:     any;
  userId?: string;
  saved:   boolean;
  applied: boolean;
  onSave:  (id: string) => void;
  onApply: (id: string) => void;
  onToast: (msg: string) => void;
}

type TabId = 'analysis' | 'projects' | 'connections' | 'callback' | 'resume';

const TABS: { id: TabId; label: string }[] = [
  { id: 'analysis',    label: 'AI Analysis'      },
  { id: 'projects',    label: 'Projects to Build' },
  { id: 'connections', label: 'LinkedIn Connects' },
  { id: 'callback',    label: 'Callback Factors'  },
   { id: 'resume',      label: '📄 Resume Match'   },
];

export default function JobCard({ job, userId, saved, applied, onSave, onApply, onToast }: Props) {
  const [open,    setOpen]    = useState(false);
  const [tab,     setTab]     = useState<TabId>('analysis');
  const [jobData, setJobData] = useState<any>(job);
  const [loading, setLoading] = useState<TabId | null>(null);
  const [sentConn, setSentConn] = useState<Set<string>>(new Set());

  const fetchAnalysis = useCallback(async (t: TabId, force = false) => {
    if (!userId) return;
    const typeMap: Record<TabId, string> = {
      analysis: 'analysis', projects: 'projects', connections: 'connections', callback: 'analysis', resume: 'resume Match',
    };
    const needField: Record<TabId, string> = {
      analysis: 'ai_analysis', projects: 'ai_projects', connections: 'ai_connections', callback: 'callback_factors', resume: 'ai_resume',
    };
    if (!force && jobData[needField[t]]) return;
    setLoading(t);
    try {
      const updated = await api.jobs.analyse(job.id, userId, typeMap[t] as any, force);
      setJobData((prev: any) => ({ ...prev, ...updated }));
    } catch {
      onToast('Analysis failed — check API key');
    } finally {
      setLoading(null);
    }
  }, [job.id, userId, jobData, onToast]);

  const handleOpen = useCallback(() => {
    const next = !open;
    setOpen(next);
    if (next) fetchAnalysis('analysis');
  }, [open, fetchAnalysis]);

 const handleTab = useCallback((t: TabId) => {
  setTab(t);
  // Resume tab handles its own data fetching — skip AI analysis fetch
  if (t !== 'resume') {
    fetchAnalysis(t);
  }
}, [fetchAnalysis]);

  const cbColor = jobData.callback_prob >= 65 ? 'var(--green)'
    : jobData.callback_prob >= 40 ? 'var(--amber)' : 'var(--rose)';
  const matchColor = jobData.match_score >= 70 ? 'var(--green)'
    : jobData.match_score >= 45 ? 'var(--amber)' : 'var(--t3)';

  const circ   = 2 * Math.PI * 22;
  const cbOff  = circ * (1 - (jobData.callback_prob ?? 0) / 100);

  return (
    <div className={`${styles.card} ${open ? styles.open : ''}`}>
      {/* Main row */}
      <div className={styles.main} onClick={handleOpen} role="button" tabIndex={0}
        onKeyDown={(e) => e.key === 'Enter' && handleOpen()}>
        <div className={styles.logo}>{job.company?.slice(0, 2).toUpperCase()}</div>

        <div className={styles.info}>
          <div className={styles.title}>{job.title}</div>
          <div className={styles.company}>
            {job.company}
            <span className={styles.dot}>·</span>
            <span>{job.source}</span>
            <span className={styles.dot}>·</span>
            <span className={styles.muted}>{relativeTime(job.fetched_at)}</span>
          </div>
          <div className={styles.pills}>
            <span className={styles.pill}>{job.job_type ?? 'Full-time'}</span>
            <span className={styles.pill}>📍 {job.location}</span>
            {formatSalary(job) && <span className={styles.pill}>💰 {formatSalary(job)}</span>}
            {applied && <span className={`${styles.pill} ${styles.pillGreen}`}>✓ Applied</span>}
          </div>
        </div>

        {/* Callback ring */}
        <div className={styles.cbMeter}>
          <svg width="56" height="56" viewBox="0 0 56 56" style={{ transform: 'rotate(-90deg)' }}>
            <circle cx="28" cy="28" r="22" fill="none" stroke="var(--b1)" strokeWidth="4" />
            <circle cx="28" cy="28" r="22" fill="none" stroke={cbColor} strokeWidth="4"
              strokeDasharray={circ.toFixed(1)} strokeDashoffset={cbOff.toFixed(1)}
              strokeLinecap="round" />
          </svg>
          <div className={styles.cbNum} style={{ color: cbColor }}>
            {jobData.callback_prob ?? '—'}%
          </div>
          <div className={styles.cbLabel}>Callback</div>
        </div>

        {/* Match score */}
        <div className={styles.matchBlock}>
          <div className={styles.matchNum} style={{ color: matchColor }}>
            {jobData.match_score ?? '—'}%
          </div>
          <div className={styles.matchLabel}>Match</div>
        </div>
      </div>

      {/* Expanded */}
      {open && (
        <div className={styles.expanded}>
          <div className={styles.expTabs}>
            {TABS.map((t) => (
              <button key={t.id}
                className={`${styles.expTab} ${tab === t.id ? styles.expTabActive : ''}`}
                onClick={() => handleTab(t.id)}>
                {t.label}
              </button>
            ))}
          </div>

          <div className={styles.expBody}>
            {tab === 'analysis'    && <AnalysisTab job={jobData} loading={loading === 'analysis'} />}
            {tab === 'projects'    && <ProjectsTab job={jobData} loading={loading === 'projects'} />}
            {tab === 'connections' && <ConnectionsTab job={jobData} loading={loading === 'connections'}
              sentConn={sentConn} onSend={(n) => { setSentConn(new Set(sentConn).add(n)); onToast(`Request sent to ${n}`); }} />}
            {tab === 'callback'    && <CallbackTab job={jobData} loading={loading === 'callback'} />}
            {tab === 'resume' && userId && (
             <ResumeJobMatch
             jobId={job.id}
             userId={userId}
             company={job.company}
            title={job.title}
               />
          )}
          </div>

          <div className={styles.actions}>
            <button className={styles.btnApply}
              onClick={() => { onApply(job.id); if (job.apply_url) window.open(job.apply_url, '_blank'); }}>
              Apply Now ↗
            </button>
            <button className={`${styles.btnSave} ${saved ? styles.btnSaved : ''}`}
              onClick={() => onSave(job.id)}>
              {saved ? '★ Saved' : '☆ Save'}
            </button>
            <button className={styles.btnGhost}
              onClick={() => fetchAnalysis(tab, true)}>
              ✦ Regenerate
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

/* ─── Sub-panels ────────────────────────────────────────────────────────────── */
function AnalysisTab({ job, loading }: { job: any; loading: boolean }) {
  const matched  = (job.skills_required ?? []).filter((s: string) =>
    (job.user_skills ?? []).some((m: string) => m.toLowerCase().includes(s.toLowerCase())));
  const missing  = (job.skills_required ?? []).filter((s: string) =>
    !(job.user_skills ?? []).some((m: string) => m.toLowerCase().includes(s.toLowerCase())));

  return (
    <div className={styles.tab}>
      {loading || !job.ai_analysis ? (
        <div className={styles.aiLoading}><span className={styles.spin2} /> Claude is analysing…</div>
      ) : (
        <>
          <div className={styles.aiLabel}>CLAUDE ANALYSIS</div>
          <div className={styles.aiBox}>{job.ai_analysis}</div>
          {job.skills_required?.length > 0 && (
            <>
              <div className={styles.aiLabel} style={{ marginTop: 12 }}>SKILL MATRIX</div>
              <div className={styles.skillMatrix}>
                {(job.skills_required ?? []).map((s: string) => {
                  const has = matched.includes(s);
                  return <span key={s} className={`${styles.smTag} ${has ? styles.smYes : styles.smNo}`}>{has ? '✓' : '✗'} {s}</span>;
                })}
              </div>
            </>
          )}
        </>
      )}
    </div>
  );
}

function ProjectsTab({ job, loading }: { job: any; loading: boolean }) {
  const projects = job.ai_projects as any[] | undefined;
  return (
    <div className={styles.tab}>
      {loading || !projects ? (
        <div className={styles.aiLoading}><span className={styles.spin2} /> Generating project ideas…</div>
      ) : (
        <>
          <div className={styles.aiLabel}>PERSONALISED PROJECTS FOR {job.company?.toUpperCase()}</div>
          {projects.map((p: any, i: number) => (
            <div key={i} className={styles.projCard}>
              <div className={styles.projName}>{p.name}</div>
              <div className={styles.projDesc}>{p.desc}</div>
              <div className={styles.projStack}>{p.stack?.map((t: string) => (
                <span key={t} className={styles.projChip}>{t}</span>
              ))}</div>
              <div className={styles.projImpact}>⚡ {p.impact}</div>
            </div>
          ))}
        </>
      )}
    </div>
  );
}

function ConnectionsTab({ job, loading, sentConn, onSend }:
  { job: any; loading: boolean; sentConn: Set<string>; onSend: (n: string) => void }) {
  const conns = job.ai_connections as any[] | undefined;
  return (
    <div className={styles.tab}>
      {loading || !conns ? (
        <div className={styles.aiLoading}><span className={styles.spin2} /> Finding connections at {job.company}…</div>
      ) : (
        <>
          <div className={styles.aiLabel}>CONNECT WITH AT {job.company?.toUpperCase()}</div>
          {conns.map((c: any, i: number) => (
            <div key={i} className={styles.liCard}>
              <div className={styles.liAvatar}>{c.initials}</div>
              <div className={styles.liInfo}>
                <div className={styles.liName}>{c.name}</div>
                <div className={styles.liRole}>{c.role}</div>
                <div className={styles.liMutual}>🔗 {c.mutual} mutual · {c.why}</div>
              </div>
              <button
                className={`${styles.liBtn} ${sentConn.has(c.name) ? styles.liBtnSent : ''}`}
                onClick={() => !sentConn.has(c.name) && onSend(c.name)}
                disabled={sentConn.has(c.name)}>
                {sentConn.has(c.name) ? '✓ Sent' : 'Connect'}
              </button>
            </div>
          ))}
        </>
      )}
    </div>
  );
}

function CallbackTab({ job, loading }: { job: any; loading: boolean }) {
  const f = job.callback_factors;
  const factors = f ? [
    { label: 'Skill overlap',    v: f.skill_overlap,    c: 'var(--blue2)' },
    { label: 'Experience fit',   v: f.experience_fit,   c: 'var(--cyan)'  },
    { label: 'Location match',   v: f.location_match,   c: 'var(--green)' },
    { label: 'Company activity', v: f.company_activity, c: 'var(--amber)' },
    { label: 'Seniority fit',    v: f.seniority_fit,    c: 'var(--violet)'},
  ] : [];

  return (
    <div className={styles.tab}>
      {loading ? (
        <div className={styles.aiLoading}><span className={styles.spin2} /> Computing…</div>
      ) : (
        <>
          <div className={styles.aiLabel}>CALLBACK PROBABILITY — {job.callback_prob}%</div>
          <div className={styles.cbFactors}>
            {factors.map((fct) => (
              <div key={fct.label} className={styles.cbfRow}>
                <span className={styles.cbfLabel}>{fct.label}</span>
                <div className={styles.cbfBarWrap}>
                  <div className={styles.cbfBar} style={{ width: `${fct.v}%`, background: fct.c }} />
                </div>
                <span className={styles.cbfVal}>{fct.v}%</span>
              </div>
            ))}
          </div>
          {f?.tips && <div className={styles.aiBox} style={{ marginTop: 12, fontSize: 11 }}>💡 {f.tips}</div>}
        </>
      )}
    </div>
  );
}

/* ─── Helpers ───────────────────────────────────────────────────────────────── */
function relativeTime(iso?: string): string {
  if (!iso) return '';
  const d = Math.floor((Date.now() - new Date(iso).getTime()) / 86_400_000);
  return d === 0 ? 'today' : `${d}d ago`;
}

function formatSalary(job: any): string {
  if (!job.salary_min && !job.salary_max) return '';
  const curr = job.salary_currency === 'INR' ? '₹' : '$';
  const fmt  = (n: number) => job.salary_currency === 'INR' ? `${Math.round(n / 100_000)}L` : `${Math.round(n / 1000)}K`;
  if (job.salary_min && job.salary_max) return `${curr}${fmt(job.salary_min)}–${fmt(job.salary_max)}`;
  return `${curr}${fmt(job.salary_max ?? job.salary_min)}`;
}
