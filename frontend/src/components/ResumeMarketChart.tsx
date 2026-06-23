'use client';
import { useEffect, useRef } from 'react';
import {
  Chart,
  BarController,
  BarElement,
  CategoryScale,
  LinearScale,
  Tooltip,
} from 'chart.js';
import styles from './ResumeMarketChart.module.css';
import { useResumeMarketComparison } from '../hooks/useData';

Chart.register(BarController, BarElement, CategoryScale, LinearScale, Tooltip);

interface Props {
  userId: string;
}

export default function ResumeMarketChart({ userId }: Props) {
  const { comparison, isLoading } = useResumeMarketComparison(userId);
  const chartRef  = useRef<HTMLCanvasElement>(null);
  const chartInst = useRef<Chart | null>(null);

  useEffect(() => {
    if (!comparison?.comparison?.length || !chartRef.current) return;

    // Destroy previous instance
    if (chartInst.current) {
      chartInst.current.destroy();
      chartInst.current = null;
    }

    const items   = comparison.comparison.slice(0, 15);
    const labels  = items.map((d: any) => d.skill);
    const demands = items.map((d: any) => d.demand_pct);
    const colors  = items.map((d: any) =>
      d.user_has ? 'rgba(41,232,154,0.85)' : 'rgba(255,84,112,0.7)'
    );
    const borders = items.map((d: any) =>
      d.user_has ? '#29e89a' : '#ff5470'
    );

    chartInst.current = new Chart(chartRef.current, {
      type: 'bar',
      data: {
        labels,
        datasets: [{
          data:            demands,
          backgroundColor: colors,
          borderColor:     borders,
          borderWidth:     1,
          borderRadius:    5,
          borderSkipped:   false,
        }],
      },
      options: {
        indexAxis:           'y',
        responsive:          true,
        maintainAspectRatio: false,
        plugins: {
          legend: { display: false },
          tooltip: {
            backgroundColor: '#1e2435',
            titleColor:      '#eef0f8',
            bodyColor:       '#9aa3be',
            borderColor:     '#2e3650',
            borderWidth:     1,
            callbacks: {
              label: (ctx) => {
                const item = items[ctx.dataIndex];
                const have = item.user_has ? '✓ You have this' : '✗ Not on resume';
                return [`Demand: ${ctx.parsed.x}% of jobs`, have];
              },
            },
          },
        },
        scales: {
          x: {
            grid:  { color: '#1a1e28' },
            ticks: {
              color:    '#363d52',
              font:     { size: 10, family: 'JetBrains Mono' },
              callback: (v) => `${v}%`,
            },
            max: 100,
          },
          y: {
            grid:  { display: false },
            ticks: { color: '#9aa3be', font: { size: 11 } },
          },
        },
      },
    });

    return () => {
      chartInst.current?.destroy();
      chartInst.current = null;
    };
  }, [comparison]);

  if (isLoading) {
    return (
      <div className={styles.card}>
        <div className={styles.header}>
          <div className={styles.title}>Skills vs Market Demand</div>
        </div>
        <div className={styles.loading}>
          <div className={styles.spinner} />
          <span>Loading market data…</span>
        </div>
      </div>
    );
  }

  if (!comparison) {
    return (
      <div className={styles.card}>
        <div className={styles.header}>
          <div className={styles.title}>Skills vs Market Demand</div>
        </div>
        <div className={styles.empty}>
          <div className={styles.emptyIcon}>📊</div>
          <div className={styles.emptyTitle}>No market data yet</div>
          <div className={styles.emptySub}>Run a job scan to populate market demand data</div>
        </div>
      </div>
    );
  }

  const items       = comparison.comparison ?? [];
  const haveCount   = items.filter((i: any) => i.user_has).length;
  const missingCount= items.filter((i: any) => !i.user_has).length;

  return (
    <div className={styles.card}>

      {/* Header */}
      <div className={styles.header}>
        <div>
          <div className={styles.title}>Skills vs Market Demand</div>
          <div className={styles.subtitle}>
            How your resume skills compare to what employers are actively hiring for
          </div>
        </div>
        <div className={styles.headerStats}>
          <div className={styles.stat}>
            <span className={styles.statDot} style={{ background: '#29e89a' }} />
            <span className={styles.statNum} style={{ color: 'var(--green)' }}>
              {haveCount}
            </span>
            <span className={styles.statLabel}>you have</span>
          </div>
          <div className={styles.stat}>
            <span className={styles.statDot} style={{ background: '#ff5470' }} />
            <span className={styles.statNum} style={{ color: 'var(--rose)' }}>
              {missingCount}
            </span>
            <span className={styles.statLabel}>missing</span>
          </div>
          <div className={styles.stat}>
            <span className={styles.statNum} style={{ color: 'var(--blue2)' }}>
              {comparison.market_fit_score ?? 0}%
            </span>
            <span className={styles.statLabel}>market fit</span>
          </div>
        </div>
      </div>

      {/* Legend */}
      <div className={styles.legend}>
        <div className={styles.legendItem}>
          <div className={styles.legendBar} style={{ background: 'rgba(41,232,154,0.85)' }} />
          <span>Skills on your resume</span>
        </div>
        <div className={styles.legendItem}>
          <div className={styles.legendBar} style={{ background: 'rgba(255,84,112,0.7)' }} />
          <span>Skills missing from resume</span>
        </div>
        <div className={styles.legendNote}>
          Bar length = % of active jobs requiring this skill
        </div>
      </div>

      {/* Chart */}
      <div className={styles.chartWrap}>
        <canvas ref={chartRef} />
      </div>

      {/* Missing skills callout */}
      {comparison.missing_skills?.length > 0 && (
        <div className={styles.callout}>
          <div className={styles.calloutTitle}>
            🎯 Top skills to add for maximum market impact:
          </div>
          <div className={styles.calloutChips}>
            {comparison.missing_skills.slice(0, 6).map((s: string) => (
              <span key={s} className={styles.calloutChip}>{s}</span>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}