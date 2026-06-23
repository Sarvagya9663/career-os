'use client';
import { useState } from 'react';
import ResumeUpload      from './ResumeUpload';
import ResumeScoreCard   from './ResumeScoreCard';
import ResumeAnalysisPanel from './ResumeAnalysisPanel';
import { useResumeAnalysis } from '../hooks/useData';
import { api } from '../lib/api';
import ResumeMarketChart from './ResumeMarketChart';

interface Props {
  userId?: string;
}

const DEFAULT_USER_ID = '410b535f-a79b-4064-843f-8b6ad1817b71';

export default function ResumeView({ userId }: Props) {
  const uid = userId ?? DEFAULT_USER_ID;

  const { analysis, isLoading, mutate } = useResumeAnalysis(uid);
  const [reanalysing, setReanalysing]   = useState(false);
  const [showUpload,  setShowUpload]    = useState(false);

  const handleReanalyse = async () => {
    setReanalysing(true);
    try {
      await api.resume.reanalyse(uid);
      await mutate();
    } catch (err) {
      console.error('Reanalyse failed:', err);
    } finally {
      setReanalysing(false);
    }
  };

  const handleUploadSuccess = async () => {
    await mutate();
    setShowUpload(false);
  };

  return (
    <div style={{
      flex:      1,
      overflowY: 'auto',
      padding:   '24px 20px',
      background:'var(--bg)',
      display:   'flex',
      flexDirection: 'column',
      gap: 16,
    }}>

      {/* ── Page header ────────────────────────────────────── */}
      <div style={{
        display:        'flex',
        alignItems:     'center',
        justifyContent: 'space-between',
        paddingBottom:  16,
        borderBottom:   '1px solid var(--b1)',
      }}>
        <div>
          <div style={{
            fontFamily: 'var(--font-display)',
            fontSize:   20,
            fontWeight: 800,
            color:      'var(--t1)',
            marginBottom: 4,
          }}>
            Resume Intelligence
          </div>
          <div style={{ fontSize: 13, color: 'var(--t3)' }}>
            AI-powered resume analysis, market comparison, and career gap detection
          </div>
        </div>

        {analysis && !showUpload && (
          <button
            onClick={() => setShowUpload(true)}
            style={{
              padding:      '8px 16px',
              background:   'transparent',
              border:       '1px solid var(--b2)',
              color:        'var(--t2)',
              borderRadius: 'var(--r)',
              fontSize:     12,
              fontFamily:   'var(--font-body)',
              cursor:       'pointer',
            }}
          >
            ↑ Upload new resume
          </button>
        )}
      </div>

      {/* ── Loading state ───────────────────────────────────── */}
      {isLoading && (
        <div style={{ padding: 40, textAlign: 'center' }}>
          <div style={{
            width: 32, height: 32, margin: '0 auto 12px',
            border: '3px solid var(--b1)',
            borderTopColor: 'var(--blue)',
            borderRadius: '50%',
            animation: 'spin .7s linear infinite',
          }} />
          <div style={{ fontSize: 13, color: 'var(--t2)' }}>
            Loading resume analysis…
          </div>
        </div>
      )}

      {/* ── No resume yet / show upload ─────────────────────── */}
      {!isLoading && (!analysis || showUpload) && (
        <ResumeUpload
          userId={uid}
          onSuccess={handleUploadSuccess}
        />
      )}

      {/* ── Has analysis — show full dashboard ──────────────── */}
      {!isLoading && analysis && !showUpload && (
        <>
          {/* Score card */}
          <ResumeScoreCard
            overall_score={analysis.overall_score}
            market_fit_score={analysis.market_fit_score}
            completeness_score={analysis.completeness_score}
            keyword_score={analysis.keyword_score}
            uploaded_at={analysis.created_at}
            file_name={analysis.file_name}
            onReanalyse={handleReanalyse}
            reanalysing={reanalysing}
          />

          {/* Analysis panel */}
          <ResumeAnalysisPanel
            strengths={analysis.strengths      ?? []}
            weaknesses={analysis.weaknesses    ?? []}
            missing_skills={analysis.missing_skills ?? []}
            improvements={analysis.improvements ?? []}
            ai_summary={analysis.ai_summary}
            ai_generated={analysis.ai_generated}
            experience_years={analysis.experience_years ?? 0}
            job_titles={analysis.job_titles    ?? []}
            education={analysis.education      ?? []}
            projects={analysis.projects        ?? []}
            certifications={analysis.certifications ?? []}
          />

           {/* Market comparison chart */}
          <ResumeMarketChart userId={uid} />
        </>
      )}

    </div>
  );
}