'use client';
import { useEffect, useState } from 'react';
import styles from './Sidebar.module.css';
import { useScanStatus } from '../hooks/useData';

interface Props {
  user:         any;
  userLoading:  boolean;
  jobs:         any[];
  scanning:     boolean;
  onScan:       () => void;
  onEditProfile:() => void;
}

const SOURCES = [
  { key: 'jsearch',    label: 'LinkedIn / Indeed', color: '#0077b5' },
  { key: 'naukri',     label: 'Naukri',            color: '#ff7555' },
  { key: 'wellfound',  label: 'Wellfound',          color: '#9b72ff' },
  { key: 'linkedin',   label: 'LinkedIn Direct',    color: '#2ecc8e' },
  { key: 'greenhouse', label: 'Greenhouse',         color: '#ffb547' },
  { key: 'lever',      label: 'Lever',              color: '#ff5470' },
];

const CHIP_COLORS = ['chip-blue','chip-cyan','chip-violet','chip-amber','chip-green','chip-rose'];

export default function Sidebar({ user, userLoading, jobs, scanning, onScan, onEditProfile }: Props) {
  const [countdown, setCountdown] = useState(23 * 3600 + 47 * 60);
  const { scanStatus } = useScanStatus();

  // Countdown timer
  useEffect(() => {
    const id = setInterval(() => setCountdown((c) => (c <= 0 ? 86400 : c - 1)), 1000);
    return () => clearInterval(id);
  }, []);

  const hh = String(Math.floor(countdown / 3600)).padStart(2, '0');
  const mm = String(Math.floor((countdown % 3600) / 60)).padStart(2, '0');
  const ss = String(countdown % 60).padStart(2, '0');

  // Count jobs per source
  const sourceCounts: Record<string, number> = {};
  jobs.forEach((j) => { sourceCounts[j.source] = (sourceCounts[j.source] ?? 0) + 1; });
  const maxCount = Math.max(...Object.values(sourceCounts), 1);

  const high    = jobs.filter((j) => (j.match_score ?? 0) >= 70).length;
  const newJobs = jobs.filter((j) => {
    if (!j.fetched_at) return false;
    return Date.now() - new Date(j.fetched_at).getTime() < 86_400_000;
  }).length;

  // Profile score arc
  const score = user?.profile_score ?? 70;
  const circ  = 2 * Math.PI * 20;
  const off   = circ * (1 - score / 100);

  return (
    <aside className={styles.sidebar}>

      {/* ── Profile ──────────────────────────────────────────── */}
      <div className={styles.section}>
        <div className={styles.sectionLabel}>Career OS</div>
        <div className={styles.profileCard}>
          {userLoading ? (
            <>
              <div className={`${styles.skRow} skeleton`} style={{ height: 44, width: 44, borderRadius: '50%' }} />
              <div className={`${styles.skRow} skeleton`} style={{ height: 14, width: '70%', marginTop: 10 }} />
              <div className={`${styles.skRow} skeleton`} style={{ height: 11, width: '50%', marginTop: 6 }} />
            </>
          ) : (
            <>
              <div className={styles.pbTop}>
                <div className={styles.avatar}>
                  {user?.name?.split(' ').map((w: string) => w[0]).join('').slice(0, 2).toUpperCase() ?? 'AK'}
                </div>
                <div>
                  <div className={styles.pbName}>{user?.name ?? 'Loading…'}</div>
                  <div className={styles.pbRole}>{user?.role ?? ''} · {user?.experience ?? 0} yrs</div>
                </div>
              </div>

              <div className={styles.scoreRow}>
                <div className={styles.scoreRing}>
                  <svg width="48" height="48" viewBox="0 0 48 48" style={{ transform: 'rotate(-90deg)' }}>
                    <circle cx="24" cy="24" r="20" fill="none" stroke="var(--b1)" strokeWidth="4" />
                    <circle cx="24" cy="24" r="20" fill="none" stroke="var(--blue)" strokeWidth="4"
                      strokeDasharray={circ.toFixed(1)} strokeDashoffset={off.toFixed(1)}
                      strokeLinecap="round" />
                  </svg>
                  <span className={styles.scoreNum}>{score}</span>
                </div>
                <div>
                  <div className={styles.scoreLabel}>Profile strength</div>
                  <div className={styles.scoreDesc}>
                    {score >= 85 ? 'Excellent — top tier' :
                     score >= 70 ? 'Good — add projects' :
                     score >= 55 ? 'Fair — add GitHub' : 'Needs work'}
                  </div>
                </div>
              </div>

              <div className={styles.skillCloud}>
                {(user?.skills ?? []).map((s: string, i: number) => (
                  <span key={s} className={`chip ${CHIP_COLORS[i % CHIP_COLORS.length]}`}>{s}</span>
                ))}
                {user?.location && (
                  <span className="chip chip-green">📍 {user.location}</span>
                )}
              </div>

              <button className={styles.editBtn} onClick={onEditProfile}>
                ✏ Edit Profile & Skills
              </button>
            </>
          )}
        </div>
      </div>

      {/* ── Sources ──────────────────────────────────────────── */}
      <div className={styles.section}>
        <div className={styles.sectionLabel}>Job Sources</div>
        {SOURCES.map((src) => {
          const count = sourceCounts[src.key] ?? 0;
          const w     = Math.round((count / maxCount) * 100);
          const log   = scanStatus?.find((l: any) => l.source === src.key);
          return (
            <div key={src.key} className={styles.srcRow}>
              <div className={styles.srcDot} style={{ background: src.color }} />
              <span className={styles.srcName}>{src.label}</span>
              <div className={styles.srcBarWrap}>
                <div className={styles.srcBar} style={{ width: `${w}%`, background: src.color }} />
              </div>
              <span className={styles.srcCount}>{count}</span>
              {log && (
                <div className={`${styles.srcStatus} ${log.status === 'success' ? styles.statusOk : styles.statusErr}`}
                  title={log.status === 'error' ? log.error_msg : `${log.jobs_new} new`}>
                  {log.status === 'success' ? '●' : '○'}
                </div>
              )}
            </div>
          );
        })}
      </div>

      {/* ── Scan button ───────────────────────────────────────── */}
      <div style={{ padding: '0 16px 14px' }}>
        <button className={styles.scanBtn} onClick={onScan} disabled={scanning}>
          {scanning ? (
            <><span className={styles.spin} /> Scanning all sources…</>
          ) : (
            <>↺ Scan All Sources</>
          )}
        </button>
      </div>

      {/* ── Stats ────────────────────────────────────────────── */}
      <div className={styles.section}>
        <div className={styles.sectionLabel}>Today</div>
        <div className={styles.statsGrid}>
          <div className={styles.statCard}>
            <div className={styles.statNum} style={{ color: 'var(--blue2)' }}>{jobs.length}</div>
            <div className={styles.statLabel}>Matched</div>
          </div>
          <div className={styles.statCard}>
            <div className={styles.statNum} style={{ color: 'var(--green)' }}>{high}</div>
            <div className={styles.statLabel}>High match</div>
          </div>
          <div className={styles.statCard}>
            <div className={styles.statNum} style={{ color: 'var(--cyan)' }}>{newJobs}</div>
            <div className={styles.statLabel}>New today</div>
          </div>
          <div className={styles.statCard}>
            <div className={styles.statNum} style={{ color: 'var(--violet)' }}>{user?.profile_score ?? 0}</div>
            <div className={styles.statLabel}>Score</div>
          </div>
        </div>
      </div>

      {/* ── Countdown ────────────────────────────────────────── */}
      <div className={styles.section}>
        <div className={styles.sectionLabel}>Next Auto-Scan</div>
        <div className={styles.countdown}>
          <div className={styles.cdUnit}>
            <div className={styles.cdNum}>{hh}</div>
            <div className={styles.cdLabel}>hrs</div>
          </div>
          <div className={styles.cdSep}>:</div>
          <div className={styles.cdUnit}>
            <div className={styles.cdNum}>{mm}</div>
            <div className={styles.cdLabel}>min</div>
          </div>
          <div className={styles.cdSep}>:</div>
          <div className={styles.cdUnit}>
            <div className={styles.cdNum}>{ss}</div>
            <div className={styles.cdLabel}>sec</div>
          </div>
        </div>
        <div className={styles.cdSub}>Runs daily at 06:00 AM</div>
      </div>

    </aside>
  );
}
