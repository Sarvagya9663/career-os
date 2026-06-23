'use client';
import { useState } from 'react';
import styles from './ResumeAnalysisPanel.module.css';

interface Props {
  strengths:      string[];
  weaknesses:     string[];
  missing_skills: string[];
  improvements:   string[];
  ai_summary?:    string;
  ai_generated?:  boolean;
  experience_years: number;
  job_titles:     string[];
  education:      string[];
  projects:       string[];
  certifications: string[];
}

type PanelTab = 'overview' | 'gaps' | 'improvements' | 'details';

export default function ResumeAnalysisPanel({
  strengths,
  weaknesses,
  missing_skills,
  improvements,
  ai_summary,
  ai_generated,
  experience_years,
  job_titles,
  education,
  projects,
  certifications,
}: Props) {
  const [tab, setTab] = useState<PanelTab>('overview');

  const TABS: { id: PanelTab; label: string; count?: number }[] = [
    { id: 'overview',     label: 'Overview'     },
    { id: 'gaps',         label: 'Skill Gaps',  count: missing_skills.length },
    { id: 'improvements', label: 'Improve',     count: improvements.length   },
    { id: 'details',      label: 'Parsed Data'  },
  ];

  return (
    <div className={styles.panel}>

      {/* ── AI Summary ───────────────────────────────────────── */}
      {ai_summary && (
        <div className={styles.aiBox}>
          <div className={styles.aiLabel}>
            {ai_generated ? '🤖 AI Career Summary · Phi-3' : '📊 Career Summary'}
          </div>
          <div className={styles.aiText}>{ai_summary}</div>
        </div>
      )}

      {/* ── Tabs ─────────────────────────────────────────────── */}
      <div className={styles.tabs}>
        {TABS.map((t) => (
          <button
            key={t.id}
            className={`${styles.tab} ${tab === t.id ? styles.tabActive : ''}`}
            onClick={() => setTab(t.id)}
          >
            {t.label}
            {t.count !== undefined && t.count > 0 && (
              <span className={styles.tabBadge}>{t.count}</span>
            )}
          </button>
        ))}
      </div>

      {/* ── Tab content ──────────────────────────────────────── */}
      <div className={styles.body}>

        {/* OVERVIEW */}
        {tab === 'overview' && (
          <div className={styles.overviewGrid}>
            <Section
              title="✓ Strengths"
              items={strengths}
              emptyMsg="Upload a more complete resume to see strengths"
              itemStyle="green"
            />
            <Section
              title="⚠ Weaknesses"
              items={weaknesses}
              emptyMsg="No major weaknesses detected"
              itemStyle="amber"
            />
          </div>
        )}

        {/* SKILL GAPS */}
        {tab === 'gaps' && (
          <div className={styles.gapsSection}>
            <div className={styles.gapIntro}>
              These are high-demand skills found in active job postings that are
              not detected in your resume. Adding even 1–2 of these significantly
              improves your match score.
            </div>
            {missing_skills.length === 0 ? (
              <div className={styles.emptyState}>
                <div className={styles.emptyIcon}>🎯</div>
                <div className={styles.emptyTitle}>No major gaps detected</div>
                <div className={styles.emptySub}>Your skills cover the top demanded technologies well</div>
              </div>
            ) : (
              <div className={styles.gapsList}>
                {missing_skills.map((skill, i) => (
                  <div key={skill} className={styles.gapItem}>
                    <div className={styles.gapRank}>#{i + 1}</div>
                    <div className={styles.gapSkill}>{skill}</div>
                    <div className={styles.gapAction}>
                      <a
                        href={`https://www.google.com/search?q=learn+${encodeURIComponent(skill)}+free+tutorial`}
                        target="_blank"
                        rel="noreferrer"
                        className={styles.learnLink}
                      >
                        Learn →
                      </a>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {/* IMPROVEMENTS */}
        {tab === 'improvements' && (
          <div className={styles.improvList}>
            {improvements.length === 0 ? (
              <div className={styles.emptyState}>
                <div className={styles.emptyIcon}>✨</div>
                <div className={styles.emptyTitle}>Looking great</div>
                <div className={styles.emptySub}>No critical improvements identified</div>
              </div>
            ) : (
              improvements.map((tip, i) => (
                <div key={i} className={styles.improvItem}>
                  <div className={styles.improvNum}>{i + 1}</div>
                  <div className={styles.improvText}>{tip}</div>
                </div>
              ))
            )}
          </div>
        )}

        {/* PARSED DATA */}
        {tab === 'details' && (
          <div className={styles.detailsGrid}>
            <DetailSection
              icon="💼"
              label="Job Titles Detected"
              items={job_titles}
              empty="No job titles detected"
              chipStyle="blue"
            />
            <DetailSection
              icon="🎓"
              label="Education"
              items={education}
              empty="No education detected"
              chipStyle="violet"
            />
            <DetailSection
              icon="🚀"
              label="Projects"
              items={projects}
              empty="No projects detected"
              chipStyle="cyan"
            />
            <DetailSection
              icon="🏆"
              label="Certifications"
              items={certifications}
              empty="No certifications detected"
              chipStyle="amber"
            />
            <div className={styles.detailCard}>
              <div className={styles.detailIcon}>⏱</div>
              <div className={styles.detailLabel}>Experience Detected</div>
              <div className={styles.detailValue}>
                {experience_years > 0
                  ? `${experience_years} year${experience_years !== 1 ? 's' : ''}`
                  : 'Not detected — add date ranges to work history'}
              </div>
            </div>
          </div>
        )}

      </div>
    </div>
  );
}

// ─── Sub-components ─────────────────────────────────────────────

function Section({
  title, items, emptyMsg, itemStyle,
}: {
  title:     string;
  items:     string[];
  emptyMsg:  string;
  itemStyle: 'green' | 'amber';
}) {
  const color = itemStyle === 'green' ? 'var(--green)' : 'var(--amber)';
  const bg    = itemStyle === 'green' ? 'var(--green-g)' : 'var(--amber-g)';
  const border= itemStyle === 'green'
    ? 'rgba(41,232,154,.2)'
    : 'rgba(255,181,71,.2)';

  return (
    <div>
      <div style={{
        fontSize: 12, fontWeight: 700, color,
        fontFamily: 'var(--font-display)',
        marginBottom: 10,
      }}>
        {title}
      </div>
      {items.length === 0 ? (
        <div style={{ fontSize: 12, color: 'var(--t4)' }}>{emptyMsg}</div>
      ) : (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 7 }}>
          {items.map((item, i) => (
            <div key={i} style={{
              display: 'flex', alignItems: 'flex-start', gap: 8,
              background: bg,
              border: `1px solid ${border}`,
              borderRadius: 8,
              padding: '8px 10px',
              fontSize: 12,
              color: 'var(--t2)',
              lineHeight: 1.5,
            }}>
              <span style={{ color, flexShrink: 0, marginTop: 1 }}>
                {itemStyle === 'green' ? '✓' : '⚠'}
              </span>
              {item}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

function DetailSection({
  icon, label, items, empty, chipStyle,
}: {
  icon:      string;
  label:     string;
  items:     string[];
  empty:     string;
  chipStyle: 'blue' | 'violet' | 'cyan' | 'amber';
}) {
  const colorMap = {
    blue:   { bg: 'var(--blue-g)',   color: 'var(--blue2)',  border: 'rgba(61,126,255,.2)'  },
    violet: { bg: 'var(--violet-g)', color: 'var(--violet)', border: 'rgba(155,109,255,.2)' },
    cyan:   { bg: 'var(--cyan-g)',   color: 'var(--cyan)',   border: 'rgba(0,212,200,.2)'   },
    amber:  { bg: 'var(--amber-g)',  color: 'var(--amber)',  border: 'rgba(255,181,71,.2)'  },
  };
  const c = colorMap[chipStyle];

  return (
    <div style={{
      background: 'var(--s2)',
      border: '1px solid var(--b1)',
      borderRadius: 'var(--r)',
      padding: 12,
    }}>
      <div style={{
        display: 'flex', alignItems: 'center', gap: 6,
        marginBottom: 8,
      }}>
        <span>{icon}</span>
        <span style={{
          fontSize: 11, fontWeight: 700,
          color: 'var(--t3)',
          textTransform: 'uppercase',
          letterSpacing: '.8px',
          fontFamily: 'var(--font-mono)',
        }}>
          {label}
        </span>
      </div>
      {items.length === 0 ? (
        <div style={{ fontSize: 11, color: 'var(--t4)', fontStyle: 'italic' }}>{empty}</div>
      ) : (
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 5 }}>
          {items.slice(0, 6).map((item, i) => (
            <span key={i} style={{
              fontSize: 10,
              padding: '3px 8px',
              borderRadius: 20,
              background: c.bg,
              color: c.color,
              border: `1px solid ${c.border}`,
              fontFamily: 'var(--font-mono)',
              fontWeight: 600,
            }}>
              {item.length > 40 ? item.slice(0, 40) + '…' : item}
            </span>
          ))}
        </div>
      )}
    </div>
  );
}