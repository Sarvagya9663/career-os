'use client';
import { useState, useEffect } from 'react';
import { api } from '../lib/api';

interface MatchResult {
  job_title:        string;
  company:          string;
  match_score:      number;
  match_keywords:   string[];
  missing_keywords: string[];
  suggestions:      string[];
  rewrite_tips:     string;
  ai_generated:     boolean;
  cached:           boolean;
}

interface Props {
  jobId:   string;
  userId:  string;
  company: string;
  title:   string;
}

type LoadState = 'idle' | 'loading' | 'done' | 'error' | 'no-resume';

export default function ResumeJobMatch({ jobId, userId, company, title }: Props) {
  const [state,  setState]  = useState<LoadState>('idle');
  const [result, setResult] = useState<MatchResult | null>(null);
  const [error,  setError]  = useState('');

  useEffect(() => {
    let cancelled = false;

    async function load() {
      setState('loading');
      try {
        const data = await api.resume.matchJob(userId, jobId);
        if (!cancelled) { setResult(data); setState('done'); }
      } catch (err: any) {
        if (cancelled) return;
        if (err.message?.includes('No resume uploaded')) {
          setState('no-resume');
        } else {
          setError(err.message ?? 'Analysis failed');
          setState('error');
        }
      }
    }

    load();
    return () => { cancelled = true; };
  }, [jobId, userId]);

  // ── Loading ──────────────────────────────────────────────────
  if (state === 'loading') {
    return (
      <div style={{
        display: 'flex', alignItems: 'center', gap: 10,
        padding: '16px 0', color: 'var(--t3)', fontSize: 12,
      }}>
        <div style={{
          width: 14, height: 14, flexShrink: 0,
          border: '2px solid var(--b2)',
          borderTopColor: 'var(--blue2)',
          borderRadius: '50%',
          animation: 'spin .7s linear infinite',
        }} />
        Comparing your resume against {company}…
      </div>
    );
  }

  // ── No resume ────────────────────────────────────────────────
  if (state === 'no-resume') {
    return (
      <div style={{
        background:   'var(--s3)',
        border:       '1px solid var(--b1)',
        borderRadius: 'var(--r)',
        padding:      '16px',
        textAlign:    'center',
      }}>
        <div style={{ fontSize: 20, marginBottom: 8 }}>📄</div>
        <div style={{
          fontSize: 13, fontWeight: 600,
          color: 'var(--t1)', marginBottom: 4,
          fontFamily: 'var(--font-display)',
        }}>
          No resume uploaded yet
        </div>
        <div style={{ fontSize: 12, color: 'var(--t3)', marginBottom: 12 }}>
          Upload your resume to get a personalised match analysis for this job
        </div>
        <a
          href="#resume"
          onClick={(e) => {
            e.preventDefault();
            // Dispatch a custom event that Dashboard can listen to
            window.dispatchEvent(new CustomEvent('career-os:navigate', {
              detail: { view: 'resume' }
            }));
          }}
          style={{
            display:      'inline-block',
            padding:      '8px 16px',
            background:   'var(--blue)',
            color:        '#fff',
            borderRadius: 'var(--r)',
            fontSize:     12,
            fontWeight:   600,
            textDecoration:'none',
            fontFamily:   'var(--font-display)',
          }}
        >
          Upload Resume →
        </a>
      </div>
    );
  }

  // ── Error ────────────────────────────────────────────────────
  if (state === 'error') {
    return (
      <div style={{
        background:   'var(--rose-g)',
        border:       '1px solid rgba(255,84,112,.25)',
        borderRadius: 'var(--r)',
        padding:      '12px 14px',
        fontSize:     12,
        color:        'var(--rose)',
      }}>
        ⚠ {error || 'Resume match analysis failed — try again later'}
      </div>
    );
  }

  // ── No result yet ────────────────────────────────────────────
  if (!result) return null;

  const matchPct = result.match_keywords.length > 0
    ? Math.round(
        (result.match_keywords.length /
          (result.match_keywords.length + result.missing_keywords.length)) * 100
      )
    : result.match_score;

  const matchColor =
    matchPct >= 70 ? 'var(--green)' :
    matchPct >= 45 ? 'var(--amber)' : 'var(--rose)';

  const verdict =
    matchPct >= 70 ? 'Strong match — your resume is well aligned' :
    matchPct >= 45 ? 'Decent match — a few additions would help' :
    'Weak match — consider tailoring your resume';

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>

      {/* ── Match score header ─────────────────────────────── */}
      <div style={{
        display:      'flex',
        alignItems:   'center',
        gap:          14,
        background:   'var(--s3)',
        border:       '1px solid var(--b1)',
        borderRadius: 'var(--r)',
        padding:      '12px 14px',
      }}>
        <div style={{
          fontSize:   28,
          fontWeight: 700,
          color:      matchColor,
          fontFamily: 'var(--font-mono)',
          flexShrink: 0,
        }}>
          {matchPct}%
        </div>
        <div>
          <div style={{
            fontSize: 13, fontWeight: 600,
            color: 'var(--t1)', marginBottom: 2,
            fontFamily: 'var(--font-display)',
          }}>
            Resume match for {company}
          </div>
          <div style={{ fontSize: 11, color: matchColor }}>
            {verdict}
          </div>
        </div>
        {result.cached && (
          <div style={{
            marginLeft:   'auto',
            fontSize:     10,
            color:        'var(--t4)',
            fontFamily:   'var(--font-mono)',
          }}>
            cached
          </div>
        )}
      </div>

      {/* ── Keyword match + missing ────────────────────────── */}
      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>

        {/* Matching keywords */}
        <div style={{
          background:   'var(--green-g)',
          border:       '1px solid rgba(41,232,154,.2)',
          borderRadius: 'var(--r)',
          padding:      '10px 12px',
        }}>
          <div style={{
            fontSize: 10, fontWeight: 700,
            color: 'var(--green)',
            textTransform: 'uppercase',
            letterSpacing: '.8px',
            fontFamily: 'var(--font-mono)',
            marginBottom: 8,
          }}>
            ✓ Matching ({result.match_keywords.length})
          </div>
          {result.match_keywords.length === 0 ? (
            <div style={{ fontSize: 11, color: 'var(--t4)', fontStyle: 'italic' }}>
              No keyword matches found
            </div>
          ) : (
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 4 }}>
              {result.match_keywords.map((kw) => (
                <span key={kw} style={{
                  fontSize:     10,
                  padding:      '3px 8px',
                  borderRadius: 20,
                  background:   'rgba(41,232,154,.15)',
                  color:        'var(--green)',
                  border:       '1px solid rgba(41,232,154,.3)',
                  fontFamily:   'var(--font-mono)',
                  fontWeight:   600,
                }}>
                  {kw}
                </span>
              ))}
            </div>
          )}
        </div>

        {/* Missing keywords */}
        <div style={{
          background:   'var(--rose-g)',
          border:       '1px solid rgba(255,84,112,.2)',
          borderRadius: 'var(--r)',
          padding:      '10px 12px',
        }}>
          <div style={{
            fontSize: 10, fontWeight: 700,
            color: 'var(--rose)',
            textTransform: 'uppercase',
            letterSpacing: '.8px',
            fontFamily: 'var(--font-mono)',
            marginBottom: 8,
          }}>
            ✗ Missing ({result.missing_keywords.length})
          </div>
          {result.missing_keywords.length === 0 ? (
            <div style={{ fontSize: 11, color: 'var(--t4)', fontStyle: 'italic' }}>
              No missing keywords — great coverage!
            </div>
          ) : (
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 4 }}>
              {result.missing_keywords.map((kw) => (
                <span key={kw} style={{
                  fontSize:     10,
                  padding:      '3px 8px',
                  borderRadius: 20,
                  background:   'rgba(255,84,112,.12)',
                  color:        'var(--rose)',
                  border:       '1px solid rgba(255,84,112,.25)',
                  fontFamily:   'var(--font-mono)',
                  fontWeight:   600,
                }}>
                  {kw}
                </span>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* ── AI Suggestion ──────────────────────────────────── */}
      {result.suggestions?.length > 0 && (
        <div style={{
          background:   'var(--s3)',
          border:       '1px solid var(--b1)',
          borderRadius: 'var(--r)',
          padding:      '12px 14px',
        }}>
          <div style={{
            fontSize: 10, fontWeight: 700,
            color: 'var(--blue2)',
            textTransform: 'uppercase',
            letterSpacing: '.8px',
            fontFamily: 'var(--font-mono)',
            marginBottom: 8,
          }}>
            💡 Add This to Your Resume
          </div>
          {result.suggestions.map((s, i) => (
            <div key={i} style={{
              fontSize: 12, color: 'var(--t2)',
              lineHeight: 1.6,
              display: 'flex', gap: 8, alignItems: 'flex-start',
            }}>
              <span style={{ color: 'var(--blue2)', flexShrink: 0 }}>→</span>
              {s}
            </div>
          ))}
        </div>
      )}

      {/* ── Rewrite tip ────────────────────────────────────── */}
      {result.rewrite_tips && (
        <div style={{
          background:   'var(--amber-g)',
          border:       '1px solid rgba(255,181,71,.2)',
          borderRadius: 'var(--r)',
          padding:      '10px 12px',
          fontSize:     12,
          color:        'var(--t2)',
          lineHeight:   1.6,
          display:      'flex',
          gap:          8,
          alignItems:   'flex-start',
        }}>
          <span style={{ color: 'var(--amber)', flexShrink: 0 }}>✏</span>
          <div>
            <span style={{ color: 'var(--amber)', fontWeight: 600 }}>
              Tailoring tip:{' '}
            </span>
            {result.rewrite_tips}
          </div>
        </div>
      )}

      {/* ── AI badge ───────────────────────────────────────── */}
      <div style={{
        fontSize: 10, color: 'var(--t4)',
        fontFamily: 'var(--font-mono)',
        textAlign: 'right',
      }}>
        {result.ai_generated ? '🤖 AI-generated · Phi-3' : '📊 Computed from keywords'}
      </div>
    </div>
  );
}