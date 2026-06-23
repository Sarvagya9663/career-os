'use client';
import styles from './ResumeScoreCard.module.css';

interface Props {
  overall_score:      number;
  market_fit_score:   number;
  completeness_score: number;
  keyword_score:      number;
  uploaded_at?:       string;
  file_name?:         string;
  onReanalyse?:       () => void;
  reanalysing?:       boolean;
}

export default function ResumeScoreCard({
  overall_score,
  market_fit_score,
  completeness_score,
  keyword_score,
  uploaded_at,
  file_name,
  onReanalyse,
  reanalysing,
}: Props) {

  const grade = getGrade(overall_score);
  const color = scoreColor(overall_score);

  // SVG ring math
  const radius = 54;
  const circ   = 2 * Math.PI * radius;
  const offset = circ * (1 - overall_score / 100);

  return (
    <div className={styles.card}>

      {/* ── Left: main ring ──────────────────────────────────── */}
      <div className={styles.ringSection}>
        <div className={styles.ringWrap}>
          <svg width="140" height="140" viewBox="0 0 140 140">
            {/* Background track */}
            <circle
              cx="70" cy="70" r={radius}
              fill="none"
              stroke="var(--b1)"
              strokeWidth="10"
            />
            {/* Score arc */}
            <circle
              cx="70" cy="70" r={radius}
              fill="none"
              stroke={color}
              strokeWidth="10"
              strokeDasharray={circ.toFixed(1)}
              strokeDashoffset={offset.toFixed(1)}
              strokeLinecap="round"
              transform="rotate(-90 70 70)"
              style={{ transition: 'stroke-dashoffset 1s ease' }}
            />
          </svg>

          {/* Centre text */}
          <div className={styles.ringCenter}>
            <div className={styles.ringScore} style={{ color }}>
              {overall_score}
            </div>
            <div className={styles.ringGrade} style={{ color }}>
              {grade}
            </div>
            <div className={styles.ringLabel}>out of 100</div>
          </div>
        </div>

        {/* File info */}
        {file_name && (
          <div className={styles.fileInfo}>
            <span className={styles.fileIcon}>📄</span>
            <span className={styles.fileName}>{file_name}</span>
          </div>
        )}
        {uploaded_at && (
          <div className={styles.uploadedAt}>
            Uploaded {formatDate(uploaded_at)}
          </div>
        )}

        {onReanalyse && (
          <button
            className={styles.reanalyseBtn}
            onClick={onReanalyse}
            disabled={reanalysing}
          >
            {reanalysing
              ? <><span className={styles.spin} /> Analysing…</>
              : '↺ Re-analyse'
            }
          </button>
        )}
      </div>

      {/* ── Right: breakdown bars ────────────────────────────── */}
      <div className={styles.barsSection}>
        <div className={styles.barsTitle}>Score Breakdown</div>

        <ScoreBar
          label="Market Fit"
          value={market_fit_score}
          description="How well your skills match current job demand"
          color={scoreColor(market_fit_score)}
        />
        <ScoreBar
          label="Completeness"
          value={completeness_score}
          description="Coverage of key resume sections"
          color={scoreColor(completeness_score)}
        />
        <ScoreBar
          label="Keyword Score"
          value={keyword_score}
          description="In-demand tech keywords present"
          color={scoreColor(keyword_score)}
        />

        {/* Grade legend */}
        <div className={styles.legend}>
          <LegendItem color="var(--green)"  label="A  75–100  Excellent" />
          <LegendItem color="var(--cyan)"   label="B  60–74   Good"      />
          <LegendItem color="var(--amber)"  label="C  45–59   Fair"      />
          <LegendItem color="var(--rose)"   label="D  0–44    Needs work"/>
        </div>
      </div>

    </div>
  );
}

// ─── Sub-components ─────────────────────────────────────────────

function ScoreBar({
  label, value, description, color,
}: { label: string; value: number; description: string; color: string }) {
  return (
    <div className={styles.barRow}>
      <div className={styles.barHeader}>
        <span className={styles.barLabel}>{label}</span>
        <span className={styles.barValue} style={{ color }}>
          {value}
          <span className={styles.barMax}>/100</span>
        </span>
      </div>
      <div className={styles.barTrack}>
        <div
          className={styles.barFill}
          style={{ width: `${value}%`, background: color }}
        />
      </div>
      <div className={styles.barDesc}>{description}</div>
    </div>
  );
}

function LegendItem({ color, label }: { color: string; label: string }) {
  return (
    <div className={styles.legendItem}>
      <div className={styles.legendDot} style={{ background: color }} />
      <span className={styles.legendLabel}>{label}</span>
    </div>
  );
}

// ─── Helpers ────────────────────────────────────────────────────

function getGrade(score: number): string {
  if (score >= 75) return 'A';
  if (score >= 60) return 'B';
  if (score >= 45) return 'C';
  return 'D';
}

function scoreColor(score: number): string {
  if (score >= 75) return 'var(--green)';
  if (score >= 60) return 'var(--cyan)';
  if (score >= 45) return 'var(--amber)';
  return 'var(--rose)';
}

function formatDate(iso: string): string {
  return new Date(iso).toLocaleDateString('en-IN', {
    day:   'numeric',
    month: 'short',
    year:  'numeric',
  });
}