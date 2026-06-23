'use client';
import { useState, useRef, useCallback, useEffect } from 'react';
import styles from './ResumeUpload.module.css';
import { api } from '../lib/api';

// ─── Types ──────────────────────────────────────────────────────────────────

type UploadState =
  | { phase: 'idle' }
  | { phase: 'dragging' }
  | { phase: 'uploading'; progress: number; fileName: string }
  | { phase: 'success'; result: UploadResult }
  | { phase: 'error'; message: string };

interface UploadResult {
  analysis_id:      string;
  extracted_skills: string[];
  experience_years: number;
  job_titles:       string[];
  education:        string[];
  projects:         string[];
  certifications:   string[];
  summary:          string;
  ai_summary:       string;
  ai_generated:     boolean;
  scores: {
    overall_score:      number;
    market_fit_score:   number;
    completeness_score: number;
    keyword_score:      number;
  };
  strengths:      string[];
  weaknesses:     string[];
  missing_skills: string[];
  improvements:   string[];
}

interface Props {
  userId:   string;
  onSuccess?: (result: UploadResult) => void;
}

// ─── Constants ───────────────────────────────────────────────────────────────

const MAX_FILE_SIZE = 5 * 1024 * 1024; // 5MB
const USER_ID       = '410b535f-a79b-4064-843f-8b6ad1817b71';

// ─── Component ───────────────────────────────────────────────────────────────

export default function ResumeUpload({ userId, onSuccess }: Props) {
  const [state,    setState]    = useState<UploadState>({ phase: 'idle' });
  const [hasResume, setHasResume] = useState(false);
  const fileInputRef             = useRef<HTMLInputElement>(null);
  const dragCounter              = useRef(0);

  // Check if user already has a resume
  useEffect(() => {
    api.resume.score(userId)
      .then(() => setHasResume(true))
      .catch(() => setHasResume(false));
  }, [userId]);

  // ── File validation ────────────────────────────────────────────────────────

  function validateFile(file: File): string | null {
    if (file.type !== 'application/pdf') {
      return `Invalid file type: ${file.type || 'unknown'}. Only PDF files are accepted.`;
    }
    if (file.size > MAX_FILE_SIZE) {
      return `File too large: ${(file.size / 1024 / 1024).toFixed(1)}MB. Maximum size is 5MB.`;
    }
    if (file.size < 1000) {
      return 'File appears to be empty or corrupted.';
    }
    return null;
  }

  // ── Upload handler ─────────────────────────────────────────────────────────

  const handleUpload = useCallback(async (file: File) => {
    const validationError = validateFile(file);
    if (validationError) {
      setState({ phase: 'error', message: validationError });
      return;
    }

    setState({ phase: 'uploading', progress: 0, fileName: file.name });

    // Simulate progress while upload is happening
    // Real progress would need XHR — fetch API doesn't support upload progress
    const progressInterval = setInterval(() => {
      setState((prev) => {
        if (prev.phase !== 'uploading') return prev;
        const next = Math.min(prev.progress + Math.random() * 15, 85);
        return { ...prev, progress: next };
      });
    }, 300);

    try {
      const result = await api.resume.upload(userId, file);

      clearInterval(progressInterval);
      setState({ phase: 'uploading', progress: 100, fileName: file.name });

      // Brief pause so user sees 100%
      await new Promise((resolve) => setTimeout(resolve, 400));

      setState({ phase: 'success', result });
      setHasResume(true);
      onSuccess?.(result);

    } catch (err: any) {
      clearInterval(progressInterval);
      setState({
        phase:   'error',
        message: err.message ?? 'Upload failed. Please try again.',
      });
    }
  }, [userId, onSuccess]);

  // ── Drag and drop handlers ─────────────────────────────────────────────────

  const handleDragEnter = useCallback((e: React.DragEvent) => {
    e.preventDefault();
    dragCounter.current += 1;
    if (state.phase !== 'uploading') {
      setState({ phase: 'dragging' });
    }
  }, [state.phase]);

  const handleDragLeave = useCallback((e: React.DragEvent) => {
    e.preventDefault();
    dragCounter.current -= 1;
    if (dragCounter.current === 0 && state.phase === 'dragging') {
      setState({ phase: 'idle' });
    }
  }, [state.phase]);

  const handleDragOver = useCallback((e: React.DragEvent) => {
    e.preventDefault();
  }, []);

  const handleDrop = useCallback((e: React.DragEvent) => {
    e.preventDefault();
    dragCounter.current = 0;
    const file = e.dataTransfer.files?.[0];
    if (file) handleUpload(file);
  }, [handleUpload]);

  const handleFileChange = useCallback((e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) handleUpload(file);
    // Reset input so same file can be re-selected
    e.target.value = '';
  }, [handleUpload]);

  const handleDeleteResume = useCallback(async () => {
    try {
      await api.resume.delete(userId);
      setHasResume(false);
      setState({ phase: 'idle' });
    } catch {
      setState({ phase: 'error', message: 'Failed to delete resume. Try again.' });
    }
  }, [userId]);

  // ── Render ─────────────────────────────────────────────────────────────────

  return (
    <div className={styles.container}>

      {/* ── Header ─────────────────────────────────────────────── */}
      <div className={styles.header}>
        <div className={styles.headerLeft}>
          <div className={styles.headerIcon}>📄</div>
          <div>
            <div className={styles.title}>Resume Intelligence</div>
            <div className={styles.subtitle}>
              Upload your PDF resume to unlock AI-powered career analysis
            </div>
          </div>
        </div>
        {hasResume && state.phase !== 'success' && (
          <div className={styles.hasResumeTag}>
            <span className={styles.greenDot} />
            Resume on file
          </div>
        )}
      </div>

      {/* ── Upload zone ────────────────────────────────────────── */}
      {(state.phase === 'idle' || state.phase === 'dragging' || state.phase === 'error') && (
        <div
          className={`${styles.dropZone} ${state.phase === 'dragging' ? styles.dropZoneDragging : ''} ${state.phase === 'error' ? styles.dropZoneError : ''}`}
          onDragEnter={handleDragEnter}
          onDragLeave={handleDragLeave}
          onDragOver={handleDragOver}
          onDrop={handleDrop}
          onClick={() => fileInputRef.current?.click()}
          role="button"
          tabIndex={0}
          onKeyDown={(e) => e.key === 'Enter' && fileInputRef.current?.click()}
          aria-label="Upload resume PDF"
        >
          <input
            ref={fileInputRef}
            type="file"
            accept=".pdf,application/pdf"
            onChange={handleFileChange}
            className={styles.hiddenInput}
            aria-hidden="true"
          />

          <div className={styles.dropContent}>
            {state.phase === 'dragging' ? (
              <>
                <div className={styles.dropIconDragging}>📥</div>
                <div className={styles.dropTitle}>Drop your resume here</div>
                <div className={styles.dropSub}>Release to upload</div>
              </>
            ) : (
              <>
                <div className={styles.dropIcon}>
                  <svg width="40" height="40" viewBox="0 0 40 40" fill="none">
                    <rect width="40" height="40" rx="10" fill="rgba(61,126,255,0.1)" />
                    <path d="M20 26V14M20 14L15 19M20 14L25 19" stroke="#6198ff"
                      strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
                    <path d="M12 28H28" stroke="#6198ff" strokeWidth="2"
                      strokeLinecap="round" />
                  </svg>
                </div>
                <div className={styles.dropTitle}>
                  {hasResume ? 'Upload a new resume' : 'Upload your resume'}
                </div>
                <div className={styles.dropSub}>
                  Drag & drop your PDF here, or{' '}
                  <span className={styles.browseLink}>browse files</span>
                </div>
                <div className={styles.dropHint}>PDF only · Max 5MB · Text-based PDFs only</div>
              </>
            )}
          </div>

          {/* Error message inside drop zone */}
          {state.phase === 'error' && (
            <div className={styles.errorBox} onClick={(e) => e.stopPropagation()}>
              <span className={styles.errorIcon}>⚠</span>
              <div>
                <div className={styles.errorTitle}>Upload failed</div>
                <div className={styles.errorMsg}>{state.message}</div>
              </div>
              <button
                className={styles.retryBtn}
                onClick={(e) => { e.stopPropagation(); setState({ phase: 'idle' }); }}
              >
                Try again
              </button>
            </div>
          )}
        </div>
      )}

      {/* ── Uploading state ─────────────────────────────────────── */}
      {state.phase === 'uploading' && (
        <div className={styles.uploadingBox}>
          <div className={styles.uploadingHeader}>
            <div className={styles.uploadingIcon}>
              <div className={styles.spinRing} />
            </div>
            <div>
              <div className={styles.uploadingTitle}>Analysing your resume…</div>
              <div className={styles.uploadingFile}>{state.fileName}</div>
            </div>
            <div className={styles.uploadingPct}>
              {Math.round(state.progress)}%
            </div>
          </div>

          <div className={styles.progressBarWrap}>
            <div
              className={styles.progressBar}
              style={{ width: `${state.progress}%` }}
            />
          </div>

          <div className={styles.uploadingSteps}>
            <UploadStep done={state.progress >= 20} label="Extracting text from PDF" />
            <UploadStep done={state.progress >= 45} label="Detecting skills and experience" />
            <UploadStep done={state.progress >= 65} label="Scoring against market demand" />
            <UploadStep done={state.progress >= 85} label="Generating AI analysis" />
            <UploadStep done={state.progress >= 100} label="Saving to your profile" />
          </div>
        </div>
      )}

      {/* ── Success state ───────────────────────────────────────── */}
      {state.phase === 'success' && (
        <div className={styles.successBox}>
          <div className={styles.successHeader}>
            <div className={styles.successCheckWrap}>
              <div className={styles.successCheck}>✓</div>
            </div>
            <div>
              <div className={styles.successTitle}>Resume analysed successfully</div>
              <div className={styles.successSub}>
                {state.result.extracted_skills.length} skills detected ·{' '}
                {state.result.experience_years > 0
                  ? `${state.result.experience_years} years experience`
                  : 'Experience detected'
                }
              </div>
            </div>
          </div>

          {/* Quick score preview */}
          <div className={styles.quickScores}>
            <QuickScore
              label="Overall Score"
              value={state.result.scores.overall_score}
              color={scoreColor(state.result.scores.overall_score)}
            />
            <QuickScore
              label="Market Fit"
              value={state.result.scores.market_fit_score}
              color={scoreColor(state.result.scores.market_fit_score)}
            />
            <QuickScore
              label="Completeness"
              value={state.result.scores.completeness_score}
              color={scoreColor(state.result.scores.completeness_score)}
            />
            <QuickScore
              label="Keywords"
              value={state.result.scores.keyword_score}
              color={scoreColor(state.result.scores.keyword_score)}
            />
          </div>

          {/* Top skills */}
          {state.result.extracted_skills.length > 0 && (
            <div className={styles.skillsPreview}>
              <div className={styles.skillsLabel}>Skills detected</div>
              <div className={styles.skillsRow}>
                {state.result.extracted_skills.slice(0, 10).map((s) => (
                  <span key={s} className={styles.skillChip}>{s}</span>
                ))}
                {state.result.extracted_skills.length > 10 && (
                  <span className={styles.skillMore}>
                    +{state.result.extracted_skills.length - 10} more
                  </span>
                )}
              </div>
            </div>
          )}

          {/* AI summary */}
          {state.result.ai_summary && (
            <div className={styles.aiSummaryBox}>
              <div className={styles.aiSummaryLabel}>
                {state.result.ai_generated ? '🤖 AI Summary' : '📊 Profile Summary'}
              </div>
              <div className={styles.aiSummaryText}>{state.result.ai_summary}</div>
            </div>
          )}

          {/* Actions */}
          <div className={styles.successActions}>
            <button
              className={styles.viewAnalysisBtn}
              onClick={() => onSuccess?.(state.result)}
            >
              View Full Analysis →
            </button>
            <button
              className={styles.uploadNewBtn}
              onClick={() => setState({ phase: 'idle' })}
            >
              Upload new resume
            </button>
            <button
              className={styles.deleteBtn}
              onClick={handleDeleteResume}
            >
              Delete resume
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

// ─── Sub-components ─────────────────────────────────────────────────────────

function UploadStep({ done, label }: { done: boolean; label: string }) {
  return (
    <div style={{
      display:    'flex',
      alignItems: 'center',
      gap:        8,
      fontSize:   12,
      color:      done ? 'var(--green)' : 'var(--t4)',
      transition: 'color .3s ease',
    }}>
      <span style={{ fontSize: 11, minWidth: 14, textAlign: 'center' }}>
        {done ? '✓' : '○'}
      </span>
      {label}
    </div>
  );
}

function QuickScore({
  label, value, color,
}: { label: string; value: number; color: string }) {
  return (
    <div style={{
      background:   'var(--s3)',
      border:       '1px solid var(--b1)',
      borderRadius: 10,
      padding:      '10px 14px',
      textAlign:    'center',
      flex:         1,
    }}>
      <div style={{
        fontSize:   22,
        fontWeight: 700,
        color,
        fontFamily: 'var(--font-mono)',
      }}>
        {value}
      </div>
      <div style={{ fontSize: 10, color: 'var(--t4)', marginTop: 3 }}>{label}</div>
    </div>
  );
}

function scoreColor(score: number): string {
  if (score >= 75) return 'var(--green)';
  if (score >= 50) return 'var(--amber)';
  return 'var(--rose)';
}