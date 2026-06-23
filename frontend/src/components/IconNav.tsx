'use client';
import styles from './IconNav.module.css';
import { ViewType } from './Dashboard';

interface Props {
  activeView:    ViewType;
  onViewChange:  (v: ViewType) => void;
  onProfileOpen: () => void;
  user?:         any;
}

export default function IconNav({ activeView, onViewChange, onProfileOpen, user }: Props) {
  const initials = user?.name?.split(' ').map((w: string) => w[0]).join('').slice(0, 2).toUpperCase() ?? 'AK';

  return (
    <nav className={styles.nav}>
      {/* Logo */}
      <div className={styles.logo} title="Career OS">
        <svg viewBox="0 0 24 24" fill="none" stroke="#fff" strokeWidth="2.5" width="18" height="18">
          <path d="M12 2L2 7l10 5 10-5-10-5zM2 17l10 5 10-5M2 12l10 5 10-5" />
        </svg>
      </div>

      {/* Jobs */}
      <NavIcon
        active={activeView === 'jobs' || activeView === 'new' || activeView === 'saved'}
        title="Job Board"
        onClick={() => onViewChange('jobs')}
      >
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8">
          <rect x="2" y="7" width="20" height="14" rx="2" />
          <path d="M16 7V5a2 2 0 00-2-2h-4a2 2 0 00-2 2v2" />
        </svg>
      </NavIcon>

      {/* Analytics */}
      <NavIcon
        active={activeView === 'analytics'}
        title="Market Analytics"
        onClick={() => onViewChange('analytics')}
      >
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8">
          <polyline points="22 12 18 12 15 21 9 3 6 12 2 12" />
        </svg>
      </NavIcon>

      {/* Saved */}
      <NavIcon
        active={activeView === 'saved'}
        title="Saved Jobs"
        onClick={() => onViewChange('saved')}
        dot
      >
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8">
          <path d="M19 21l-7-5-7 5V5a2 2 0 012-2h10a2 2 0 012 2z" />
        </svg>
      </NavIcon>

      {/* Resume */}
        <NavIcon
        active={activeView === 'resume'}
        title="Resume Intelligence"
        onClick={() => onViewChange('resume')}
     >
       <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8">
       <path d="M14 2H6a2 2 0 00-2 2v16a2 2 0 002 2h12a2 2 0 002-2V8z"/>
       <polyline points="14 2 14 8 20 8"/>
       <line x1="16" y1="13" x2="8" y2="13"/>
       <line x1="16" y1="17" x2="8" y2="17"/>
       <polyline points="10 9 9 9 8 9"/>
       </svg>
       </NavIcon>

      {/* New today */}
      <NavIcon
        active={false}
        title="New Today"
        onClick={() => onViewChange('new')}
        dot
      >
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8">
          <circle cx="12" cy="12" r="10" />
          <polyline points="12 6 12 12 16 14" />
        </svg>
      </NavIcon>

      {/* Spacer */}
      <div style={{ flex: 1 }} />

      {/* Avatar / profile */}
      <div className={styles.avatar} onClick={onProfileOpen} title="Edit Profile">
        {initials}
      </div>
    </nav>
  );
}

function NavIcon({ active, title, onClick, children, dot }: {
  active: boolean; title: string; onClick: () => void;
  children: React.ReactNode; dot?: boolean;
}) {
  return (
    <button className={`${styles.ico} ${active ? styles.icoActive : ''}`} onClick={onClick} title={title}>
      {children}
      {dot && <div className={styles.dot} />}
    </button>
  );
}
