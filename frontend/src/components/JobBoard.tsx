'use client';
import { useState, useCallback } from 'react';
import styles from './JobBoard.module.css';
import JobCard from './JobCard';
import { ViewType } from './Dashboard';
import { api } from '../lib/api';

interface Props {
  view:          ViewType;
  setView:       (v: ViewType) => void;
  jobs:          any[];
  jobsLoading:   boolean;
  userId?:       string;
  scanning:      boolean;
  onScan:        () => void;
  onToast:       (msg: string) => void;
  onMutateJobs:  () => void;
}

const TABS: { id: ViewType; label: string }[] = [
  { id: 'jobs',      label: 'All Jobs'   },
  { id: 'new',       label: 'New Today'  },
  { id: 'saved',     label: 'Saved'      },
  { id: 'analytics', label: 'Analytics'  },
];

export default function JobBoard({
  view, setView, jobs, jobsLoading, userId, scanning, onScan, onToast, onMutateJobs,
}: Props) {
  const [savedIds,   setSavedIds]   = useState<Set<string>>(new Set());
  const [appliedIds, setAppliedIds] = useState<Set<string>>(new Set());

  const handleSave = useCallback(async (jobId: string) => {
    if (!userId) return;
    const isSaved = savedIds.has(jobId);
    setSavedIds((prev) => {
      const next = new Set(prev);
      isSaved ? next.delete(jobId) : next.add(jobId);
      return next;
    });
    await api.jobs.setStatus(jobId, userId, isSaved ? 'applied' : 'saved');
    onToast(isSaved ? 'Removed from saved' : 'Job saved ★');
  }, [userId, savedIds, onToast]);

  const handleApply = useCallback(async (jobId: string) => {
    if (!userId) return;
    setAppliedIds((prev) => new Set(prev).add(jobId));
    await api.jobs.setStatus(jobId, userId, 'applied');
    onToast('Marked as applied ✓');
  }, [userId, onToast]);

  const visibleJobs = view === 'saved'
    ? jobs.filter((j) => savedIds.has(j.id))
    : jobs;

  const high = visibleJobs.filter((j) => (j.match_score ?? 0) >= 70);
  const med  = visibleJobs.filter((j) => (j.match_score ?? 0) >= 45 && (j.match_score ?? 0) < 70);
  const low  = visibleJobs.filter((j) => (j.match_score ?? 0) < 45);

  return (
    <>
      {/* Top bar */}
      <div className={styles.topbar}>
        <div>
          <span className={styles.title}>Job Board</span>
          <span className={styles.sub}>
            {jobsLoading ? '· loading…' : `· ${jobs.length} matched`}
          </span>
        </div>
        <div className={styles.tbRight}>
          <div className={styles.liveBadge}>
            <span className={styles.liveDot} />
            Live Feed
          </div>
          <button
            className={styles.scanBtn}
            onClick={onScan}
            disabled={scanning}
          >
            {scanning ? (
              <><span className={styles.spin} /> Scanning…</>
            ) : (
              <>↺ Scan Now</>
            )}
          </button>
        </div>
      </div>

      {/* Tabs */}
      <div className={styles.tabs}>
        {TABS.map((t) => (
          <button
            key={t.id}
            className={`${styles.tab} ${view === t.id ? styles.active : ''}`}
            onClick={() => setView(t.id)}
          >
            {t.label}
            {t.id === 'jobs'  && <span className={styles.badge}>{jobs.length}</span>}
            {t.id === 'new'   && <span className={`${styles.badge} ${styles.badgeGreen}`}>{jobs.filter((j) => {
              if (!j.fetched_at) return false;
              return Date.now() - new Date(j.fetched_at).getTime() < 86_400_000;
            }).length}</span>}
            {t.id === 'saved' && <span className={`${styles.badge} ${styles.badgeViolet}`}>{savedIds.size}</span>}
          </button>
        ))}
      </div>

      {/* Jobs list */}
      <div className={styles.list}>
        {jobsLoading ? (
          <div className={styles.loading}>
            <div className={styles.loadSpin} />
            <div className={styles.loadText}>Fetching matched jobs…</div>
          </div>
        ) : visibleJobs.length === 0 ? (
          <div className={styles.empty}>
            <div className={styles.emptyIcon}>⌀</div>
            <div className={styles.emptyTitle}>No jobs here yet</div>
            <div className={styles.emptySub}>Hit Scan Now to fetch fresh listings</div>
          </div>
        ) : (
          <>
            {high.length > 0 && (
              <Section label="Strong Match">
                {high.map((j) => (
                  <JobCard key={j.id} job={j} userId={userId}
                    saved={savedIds.has(j.id)} applied={appliedIds.has(j.id)}
                    onSave={handleSave} onApply={handleApply} onToast={onToast} />
                ))}
              </Section>
            )}
            {med.length > 0 && (
              <Section label="Good Match">
                {med.map((j) => (
                  <JobCard key={j.id} job={j} userId={userId}
                    saved={savedIds.has(j.id)} applied={appliedIds.has(j.id)}
                    onSave={handleSave} onApply={handleApply} onToast={onToast} />
                ))}
              </Section>
            )}
            {low.length > 0 && view === 'jobs' && (
              <Section label="Partial Match">
                {low.map((j) => (
                  <JobCard key={j.id} job={j} userId={userId}
                    saved={savedIds.has(j.id)} applied={appliedIds.has(j.id)}
                    onSave={handleSave} onApply={handleApply} onToast={onToast} />
                ))}
              </Section>
            )}
          </>
        )}
      </div>
    </>
  );
}

function Section({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div>
      <div style={{ fontSize: 10, fontWeight: 700, letterSpacing: '1px', color: 'var(--t4)',
        textTransform: 'uppercase', padding: '4px 0 10px', display: 'flex', alignItems: 'center', gap: 8 }}>
        {label}
        <span style={{ flex: 1, height: 1, background: 'var(--b1)', display: 'block' }} />
      </div>
      {children}
    </div>
  );
}
