'use client';
import { useEffect, useRef, useState } from 'react';
import {
  Chart,
  LineController,
  BarController,
  DoughnutController,
  LineElement,
  BarElement,
  ArcElement,
  CategoryScale,
  LinearScale,
  PointElement,
  Tooltip,
  Legend,
  Filler,
} from 'chart.js';
import styles from './AnalyticsView.module.css';
import {
  useMarketStats,
  useMarketToday,
  useSkillDemand,
  useScanStatus,
  useFeed,
} from '../hooks/useData';

Chart.register(
  LineController,
  BarController,
  DoughnutController,
  LineElement,
  BarElement,
  ArcElement,
  CategoryScale,
  LinearScale,
  PointElement,
  Tooltip,
  Legend,
  Filler
);

interface Props {
  userId?:   string;
  jobTotal?: number;
}

const CHART_OPTS = {
  responsive: true,
  maintainAspectRatio: false,
  plugins: {
    legend: { display: false },
    tooltip: {
      backgroundColor: '#1e2435',
      titleColor:      '#eef0f8',
      bodyColor:       '#9aa3be',
      borderColor:     '#2e3650',
      borderWidth:     1,
    },
  },
  scales: {
    x: {
      grid:  { color: '#1a1e28' },
      ticks: { color: '#363d52', font: { size: 10, family: 'JetBrains Mono' } },
    },
    y: {
      grid:  { color: '#1a1e28' },
      ticks: { color: '#363d52', font: { size: 10, family: 'JetBrains Mono' } },
    },
  },
};

export default function AnalyticsView({ jobTotal = 0 }: Props) {
  const { stats, isLoading: statsLoading } = useMarketStats(30);
  const { today }                          = useMarketToday();
  const { skillDemand }                    = useSkillDemand();
  const { scanStatus }                     = useScanStatus();
  const { jobs: bestMatches }              = useFeed(
    'best_matches',
    '410b535f-a79b-4064-843f-8b6ad1817b71'
  );

  const [insight, setInsight] = useState<any>(null);

  useEffect(() => {
    fetch('http://localhost:4000/api/market/insights')
      .then((res) => res.json())
      .then(setInsight)
      .catch(console.error);
  }, []);

  const trendRef = useRef<HTMLCanvasElement>(null);
  const newRef   = useRef<HTMLCanvasElement>(null);
  const skillRef = useRef<HTMLCanvasElement>(null);
  const salRef   = useRef<HTMLCanvasElement>(null);

  const charts = useRef<Record<string, Chart>>({});

  useEffect(() => {
    if (!stats.length) return;

    destroyAll();

    // Trend chart
    if (trendRef.current) {
      charts.current.trend = new Chart(trendRef.current, {
        type: 'line',
        data: {
          labels: stats.map((s: any, i: number) =>
            i === stats.length - 1 ? 'Today' : i === stats.length - 2 ? 'Yday' : `-${stats.length - 1 - i}d`
          ),
          datasets: [
            {
              data:            stats.map((s: any) => s.total_jobs),
              borderColor:     '#3d7eff',
              backgroundColor: 'rgba(61,126,255,.08)',
              fill:            true,
              tension:         0.4,
              pointRadius:     2,
              pointHoverRadius:4,
              borderWidth:     2,
            },
            {
              data:            stats.map((s: any) => s.remote_jobs),
              borderColor:     '#29e89a',
              backgroundColor: 'rgba(41,232,154,.06)',
              fill:            true,
              tension:         0.4,
              pointRadius:     2,
              pointHoverRadius:4,
              borderWidth:     1.5,
            },
          ],
        },
        options: CHART_OPTS as any,
      });
    }

    // New postings bar
    const last14 = stats.slice(-14);
    if (newRef.current) {
      charts.current.new = new Chart(newRef.current, {
        type: 'bar',
        data: {
          labels: last14.map((_: any, i: number) =>
            i === last14.length - 1 ? 'Today' : i === last14.length - 2 ? 'Yday' : `-${last14.length - 1 - i}d`
          ),
          datasets: [
            {
              data: last14.map((s: any) => s.new_jobs),
              backgroundColor: last14.map((_: any, i: number) =>
                i >= last14.length - 2 ? '#3d7eff' : 'rgba(61,126,255,.35)'
              ),
              borderRadius:  4,
              borderSkipped: false,
            },
          ],
        },
        options: CHART_OPTS as any,
      });
    }

    // Skill demand horizontal bar
    const skillEntries = Object.entries(skillDemand || {}).slice(0, 10);
    if (skillRef.current && skillEntries.length > 0) {
      if (charts.current.skill) charts.current.skill.destroy();
      charts.current.skill = new Chart(skillRef.current, {
        type: 'bar',
        data: {
          labels:   skillEntries.map(([k]) => k),
          datasets: [
            {
              data:            skillEntries.map(([, v]) => v),
              backgroundColor: '#3d7eff',
            },
          ],
        },
        options: {
          ...CHART_OPTS,
          scales: {
            x: { ...CHART_OPTS.scales.x, beginAtZero: true },
            y: { ...CHART_OPTS.scales.y, beginAtZero: true },
          },
        } as any,
      });
    }

    // Salary doughnut
    const salDist = today?.stat?.salary_dist ?? {
      '<15L':   8,
      '15-22L': 22,
      '22-30L': 38,
      '30-40L': 24,
      '>40L':   8,
    };
    if (salRef.current) {
      charts.current.sal = new Chart(salRef.current, {
        type: 'doughnut',
        data: {
          labels:   Object.keys(salDist),
          datasets: [
            {
              data:            Object.values(salDist),
              backgroundColor: ['#2e3650', '#3d7eff', '#29e89a', '#ffb547', '#ff5470'],
              borderWidth:     0,
              hoverOffset:     4,
            },
          ],
        },
        options: {
          responsive:          true,
          maintainAspectRatio: false,
          plugins: {
            legend: {
              display:  true,
              position: 'right',
              labels: {
                color:    '#9aa3be',
                font:     { size: 10 },
                boxWidth: 10,
                padding:  8,
              },
            },
            tooltip: CHART_OPTS.plugins.tooltip,
          },
          cutout: '65%',
        } as any,
      });
    }

    return destroyAll;
  }, [stats, skillDemand, today]);

  function destroyAll() {
    Object.values(charts.current).forEach((c) => c.destroy());
    charts.current = {};
  }

  const todayStat  = today?.stat;
  const yesterday  = stats[stats.length - 2];
  const todayStats = stats[stats.length - 1];
  const delta      = todayStats && yesterday ? todayStats.total_jobs  - yesterday.total_jobs  : 0;
  const rDelta     = todayStats && yesterday ? todayStats.remote_jobs - yesterday.remote_jobs : 0;

  const lastScanTime = scanStatus?.[0]?.scanned_at
    ? new Date(scanStatus[0].scanned_at).toLocaleString()
    : 'Never';

  return (
    <div className={styles.wrap}>

      {/* ── Topbar ─────────────────────────────────────────────── */}
      <div className={styles.topbar}>
        <div>
          <span className={styles.title}>Market Analytics</span>
          <span className={styles.sub}>· 30-day job market data</span>
        </div>
        <div className={styles.lastScan}>Last scan: {lastScanTime}</div>
      </div>

      <div className={styles.scroll}>

        {/* ── Stat cards ─────────────────────────────────────────── */}
        <div className={styles.statRow}>
          <StatCard
            label="Total Active Jobs"
            value={todayStat?.total_jobs?.toLocaleString() ?? '—'}
            delta={delta}
            suffix="vs yesterday"
            accent="var(--blue)"
          />
          <StatCard
            label="New Postings Today"
            value={todayStat?.new_jobs ?? '—'}
            delta={Math.round((todayStat?.new_jobs ?? 0) * 0.12)}
            suffix="since morning"
            accent="var(--cyan)"
          />
          <StatCard
            label="Remote Roles"
            value={todayStat?.remote_jobs ?? '—'}
            delta={rDelta}
            suffix={`${todayStat ? Math.round((todayStat.remote_jobs / todayStat.total_jobs) * 100) : 0}% of total`}
            accent="var(--green)"
          />
          <StatCard
            label="Your Match Rate"
            value={todayStat ? `${((jobTotal / todayStat.total_jobs) * 100).toFixed(2)}%` : '—'}
            delta={0}
            suffix={`${jobTotal} of ${todayStat?.total_jobs?.toLocaleString() ?? '?'} match you`}
            accent="var(--amber)"
            noDelta
          />
        </div>

        {/* ── Charts row 1 ───────────────────────────────────────── */}
        <div className={styles.chartRow}>
          <div className={styles.chartCard}>
            <div className={styles.chartHead}>
              <div>
                <div className={styles.chartTitle}>Job Market Trend</div>
                <div className={styles.chartSub}>30-day posting volume</div>
              </div>
              <div className={styles.legend}>
                <span className={styles.legItem}>
                  <span className={styles.legDot} style={{ background: 'var(--blue)' }} />
                  Total
                </span>
                <span className={styles.legItem}>
                  <span className={styles.legDot} style={{ background: 'var(--green)' }} />
                  Remote
                </span>
              </div>
            </div>
            <div className={styles.canvasWrap}>
              {statsLoading
                ? <div className={`skeleton ${styles.chartSkeleton}`} />
                : <canvas ref={trendRef} />}
            </div>
          </div>

          <div className={styles.chartCard}>
            <div className={styles.chartHead}>
              <div>
                <div className={styles.chartTitle}>New Postings Daily</div>
                <div className={styles.chartSub}>Fresh listings added per day (14d)</div>
              </div>
            </div>
            <div className={styles.canvasWrap}>
              {statsLoading
                ? <div className={`skeleton ${styles.chartSkeleton}`} />
                : <canvas ref={newRef} />}
            </div>
          </div>
        </div>

        {/* ── Charts row 2 ───────────────────────────────────────── */}
        <div className={styles.chartRow}>
          <div className={styles.chartCard}>
            <div className={styles.chartHead}>
              <div>
                <div className={styles.chartTitle}>Your Skill Demand</div>
                <div className={styles.chartSub}>% of active jobs requiring each skill</div>
              </div>
            </div>
            <div className={styles.canvasWrap}>
              {statsLoading
                ? <div className={`skeleton ${styles.chartSkeleton}`} />
                : <canvas ref={skillRef} />}
            </div>
          </div>

          <div className={styles.chartCard}>
            <div className={styles.chartHead}>
              <div>
                <div className={styles.chartTitle}>Salary Distribution</div>
                <div className={styles.chartSub}>Across all matched roles</div>
              </div>
            </div>
            <div className={styles.canvasWrap}>
              {statsLoading
                ? <div className={`skeleton ${styles.chartSkeleton}`} />
                : <canvas ref={salRef} />}
            </div>
          </div>
        </div>

        {/* ── Market Alignment ───────────────────────────────────── */}
        {insight && (
          <div className={styles.chartCard} style={{ marginBottom: 14 }}>
            <div className={styles.chartHead}>
              <div className={styles.chartTitle}>Market Alignment</div>
            </div>
            <div style={{
              padding:        20,
              display:        'flex',
              alignItems:     'center',
              justifyContent: 'space-between',
              flexWrap:       'wrap',
              gap:            20,
            }}>
              <div>
                <div style={{
                  fontSize:   42,
                  fontWeight: 700,
                  color:
                    insight.profile_score >= 75 ? '#29e89a'
                    : insight.profile_score >= 50 ? '#ffb547'
                    : '#ff5470',
                }}>
                  {insight.profile_score ?? 50}%
                </div>
                <div style={{ color: '#7f8aa3', fontSize: 14 }}>
                  Profile Match Score
                </div>
              </div>
              <div style={{ flex: 1 }}>
                <div style={{ color: '#cbd5f5', marginBottom: 10, fontWeight: 600 }}>
                  Strong Matches
                </div>
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
                  {(insight.opportunities ?? []).map((skill: string) => (
                    <span key={skill} style={{
                      background:   'rgba(41,232,154,.12)',
                      color:        '#29e89a',
                      padding:      '6px 10px',
                      borderRadius: 8,
                      fontSize:     12,
                      border:       '1px solid rgba(41,232,154,.2)',
                    }}>
                      {skill}
                    </span>
                  ))}
                </div>
              </div>
            </div>
          </div>
        )}

        {/* ── AI Market Insight ──────────────────────────────────── */}
        {insight && insight.summary && (
          <div className={styles.chartCard} style={{ marginBottom: 14 }}>
            <div className={styles.chartHead}>
              <div className={styles.chartTitle}>AI Market Insight</div>
            </div>
            <div style={{ padding: 16 }}>
              <p style={{ color: '#cbd5f5', lineHeight: 1.6 }}>
                {insight.summary}
              </p>
              <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginTop: 10 }}>
                {insight.gaps?.map((g: string) => (
                  <span key={g} style={{
                    background:   '#3f1d1d',
                    color:        '#ff6b6b',
                    padding:      '4px 8px',
                    borderRadius: 6,
                    fontSize:     12,
                  }}>
                    Gap: {g}
                  </span>
                ))}
                {insight.opportunities?.map((o: string) => (
                  <span key={o} style={{
                    background:   '#0f2a1d',
                    color:        '#4ade80',
                    padding:      '4px 8px',
                    borderRadius: 6,
                    fontSize:     12,
                  }}>
                    ↑ {o}
                  </span>
                ))}
              </div>
            </div>
          </div>
        )}

        {/* ── Best Matches ───────────────────────────────────────── */}
        <div style={{
          marginBottom: 20,
          background:   '#081122',
          border:       '1px solid #162235',
          borderRadius: 14,
          padding:      18,
        }}>
          <div style={{
            display:        'flex',
            justifyContent: 'space-between',
            alignItems:     'center',
            marginBottom:   16,
          }}>
            <h3 style={{ color: 'white', fontSize: 20, margin: 0 }}>
              🔥 Best Matches
            </h3>
            <span style={{ color: '#3d7eff', fontSize: 13 }}>
              AI-ranked jobs
            </span>
          </div>

          <div style={{ display: 'grid', gap: 12 }}>
            {(bestMatches ?? []).slice(0, 6).map((job: any) => (
              <div key={job.id} style={{
                background:   '#0b1728',
                border:       '1px solid #1a2a40',
                borderRadius: 12,
                padding:      14,
              }}>
                <div style={{
                  display:        'flex',
                  justifyContent: 'space-between',
                  alignItems:     'center',
                }}>
                  <div>
                    <div style={{ color: 'white', fontWeight: 700, fontSize: 16 }}>
                      {job.title}
                    </div>
                    <div style={{ color: '#8ba3be', marginTop: 4, fontSize: 13 }}>
                      {job.company}
                    </div>
                  </div>
                  <div style={{
                    background:   '#10233f',
                    color:        '#4da3ff',
                    padding:      '6px 10px',
                    borderRadius: 8,
                    fontWeight:   700,
                  }}>
                    {job.match_score}%
                  </div>
                </div>
                <div style={{ display: 'flex', gap: 10, marginTop: 12, flexWrap: 'wrap' }}>
                  <span style={{
                    background:   '#0f2b1e',
                    color:        '#4ade80',
                    padding:      '4px 8px',
                    borderRadius: 6,
                    fontSize:     12,
                  }}>
                    Callback {job.callback_prob}%
                  </span>
                  <span style={{
                    background:   '#1f1d0c',
                    color:        '#facc15',
                    padding:      '4px 8px',
                    borderRadius: 6,
                    fontSize:     12,
                  }}>
                    Score {job.total_score}
                  </span>
                </div>
              </div>
            ))}

            {(bestMatches ?? []).length === 0 && (
              <div style={{ color: '#5a6480', fontSize: 13, padding: '12px 0' }}>
                Run a scan to populate best matches
              </div>
            )}
          </div>
        </div>

        {/* ── Scan log table ─────────────────────────────────────── */}
        <div className={styles.chartCard} style={{ marginBottom: 20 }}>
          <div className={styles.chartHead}>
            <div className={styles.chartTitle}>Recent Scan Logs</div>
          </div>
          <table className={styles.logTable}>
            <thead>
              <tr>
                <th>Source</th>
                <th>Status</th>
                <th>Found</th>
                <th>New</th>
                <th>Duration</th>
                <th>Time</th>
              </tr>
            </thead>
            <tbody>
              {(scanStatus ?? []).map((log: any) => (
                <tr key={log.scanned_at}>
                  <td>{log.source}</td>
                  <td>
                    <span className={`${styles.logStatus} ${log.status === 'success' ? styles.logOk : styles.logErr}`}>
                      {log.status}
                    </span>
                  </td>
                  <td>{log.jobs_found}</td>
                  <td>{log.jobs_new}</td>
                  <td>{log.duration_ms}ms</td>
                  <td>{new Date(log.scanned_at).toLocaleString()}</td>
                </tr>
              ))}
              {!scanStatus?.length && (
                <tr>
                  <td colSpan={6} style={{ textAlign: 'center', color: 'var(--t4)', padding: '20px 0' }}>
                    No scan logs yet — hit Scan Now
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>

      </div>
    </div>
  );
}

function StatCard({ label, value, delta, suffix, accent, noDelta }: {
  label:   string;
  value:   string | number;
  delta:   number;
  suffix:  string;
  accent:  string;
  noDelta?: boolean;
}) {
  return (
    <div className={styles.statCard} style={{ '--accent': accent } as any}>
      <div className={styles.statLabel}>{label}</div>
      <div className={styles.statVal} style={{ color: accent }}>{value}</div>
      {!noDelta && (
        <div className={styles.statDelta}>
          <span style={{ color: delta >= 0 ? 'var(--green)' : 'var(--rose)' }}>
            {delta >= 0 ? '↑' : '↓'} {Math.abs(delta)}
          </span>
          {' '}
          <span style={{ color: 'var(--t3)' }}>{suffix}</span>
        </div>
      )}
      {noDelta && (
        <div className={styles.statDelta} style={{ color: 'var(--t3)' }}>
          {suffix}
        </div>
      )}
      <div className={styles.statAccentBar} style={{ background: accent }} />
    </div>
  );
}