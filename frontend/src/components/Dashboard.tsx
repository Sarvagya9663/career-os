'use client';
import { useState, useCallback, useEffect } from 'react';
import styles from './Dashboard.module.css';
import Sidebar from './Sidebar';
import IconNav from './IconNav';
import JobBoard from './JobBoard';
import AnalyticsView from './AnalyticsView';
import ProfileModal from './ProfileModal';
import Toast from './Toast';
import { useUser, useJobs } from '../hooks/useData';
import { api } from '../lib/api';
import ResumeView from './ResumeView';

export type ViewType = 'jobs' | 'new' | 'saved' | 'analytics' | 'resume';

export default function Dashboard() {
  const [view, setView]               = useState<ViewType>('jobs');
  const [profileOpen, setProfileOpen] = useState(false);
  const [toast, setToast]             = useState<string | null>(null);
  const [scanning, setScanning]       = useState(false);
  // Listen for navigation events from child components
  useEffect(() => {
    const handler = (e: CustomEvent) => {
      if (e.detail?.view) setView(e.detail.view as ViewType);
    };
    window.addEventListener('career-os:navigate', handler as EventListener);
    return () => window.removeEventListener('career-os:navigate', handler as EventListener);
  }, []);

  const { user, mutate: mutateUser, isLoading: userLoading } = useUser();
  const {
    jobs,
    total,
    isLoading: jobsLoading,
    mutate: mutateJobs,
  } = useJobs(user?.id, view === 'new' ? { date_posted: 'today' } : undefined);

  const showToast = useCallback((msg: string) => {
    setToast(msg);
    setTimeout(() => setToast(null), 3000);
  }, []);

  const handleScan = useCallback(async () => {
    if (scanning) return;
    setScanning(true);
    try {
      await api.scan.trigger();
      showToast('Scan started — results will appear shortly');
      // Poll for new jobs after 15s
      setTimeout(() => mutateJobs(), 15_000);
      setTimeout(() => mutateJobs(), 30_000);
    } catch {
      showToast('Scan failed — check server logs');
    } finally {
      setScanning(false);
    }
  }, [scanning, mutateJobs, showToast]);

  return (
    <div className={styles.app}>
      <IconNav
        activeView={view}
        onViewChange={setView}
        onProfileOpen={() => setProfileOpen(true)}
        user={user}
      />

      <Sidebar
        user={user}
        userLoading={userLoading}
        jobs={jobs}
        scanning={scanning}
        onScan={handleScan}
        onEditProfile={() => setProfileOpen(true)}
      />

      <main className={styles.content}>
        {view === 'analytics' ? (
          <AnalyticsView userId={user?.id} jobTotal={total} />
          ) : view === 'resume' ? (
  <ResumeView userId={user?.id} />
        ) : (
          <JobBoard
            view={view}
            setView={setView}
            jobs={jobs}
            jobsLoading={jobsLoading}
            userId={user?.id}
            scanning={scanning}
            onScan={handleScan}
            onToast={showToast}
            onMutateJobs={mutateJobs}
          />
        )}
      </main>

      {profileOpen && user && (
        <ProfileModal
          user={user}
          onClose={() => setProfileOpen(false)}
          onSave={async (updates) => {
            await api.user.update(user.id, updates);
            await mutateUser();
            await mutateJobs();
            setProfileOpen(false);
            showToast('Profile updated — jobs re-ranked!');
          }}
        />
      )}

      <Toast message={toast} />
    </div>
  );
}
