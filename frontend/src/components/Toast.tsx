'use client';
import styles from './Toast.module.css';

export default function Toast({ message }: { message: string | null }) {
  return (
    <div className={`${styles.toast} ${message ? styles.visible : ''}`}>
      <span className={styles.icon}>✦</span>
      <span>{message}</span>
    </div>
  );
}
