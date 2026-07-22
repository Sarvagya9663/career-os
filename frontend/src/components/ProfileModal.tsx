'use client';
import { useState } from 'react';
import styles from './ProfileModal.module.css';

interface Props {
  user:    any;
  onClose: () => void;
  onSave:  (data: any) => Promise<void>;
}

export default function ProfileModal({ user, onClose, onSave }: Props) {
  const [form, setForm] = useState({
    name:          user.name          ?? '',
    role:          user.role          ?? '',
    experience:    String(user.experience ?? 3),
    skills:        (user.skills ?? []).join(', '),
    location:      user.location      ?? '',
    salary_expect: user.salary_expect ?? '',
    github_url:    user.github_url    ?? '',
  });
  const [saving, setSaving] = useState(false);

  const set = (k: string) => (e: React.ChangeEvent<HTMLInputElement>) =>
    setForm((f) => ({ ...f, [k]: e.target.value }));

  const handleSave = async () => {
    setSaving(true);
    try {
      await onSave({
        name:          form.name,
        role:          form.role,
        experience:    parseInt(form.experience) || 0,
        skills: form.skills
  .split(',')
  .map((s: string) => s.trim())
  .filter((s: string) => s.length > 0),
        location:      form.location,
        salary_expect: form.salary_expect || undefined,
        github_url:    form.github_url    || undefined,
      });
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className={styles.overlay} onClick={(e) => e.target === e.currentTarget && onClose()}>
      <div className={styles.modal}>
        <div className={styles.header}>
          <div className={styles.headerTitle}>Edit Profile</div>
          <button className={styles.close} onClick={onClose}>×</button>
        </div>

        <div className={styles.body}>
          <Field label="FULL NAME"           id="name"   value={form.name}          onChange={set('name')} />
          <Field label="TARGET ROLE"         id="role"   value={form.role}          onChange={set('role')} />
          <Field label="YEARS OF EXPERIENCE" id="exp"    value={form.experience}    onChange={set('experience')} type="number" />
          <Field label="SKILLS (comma-separated)" id="skills" value={form.skills}  onChange={set('skills')}
            hint="e.g. React, Node.js, TypeScript, AWS, Python" />
          <Field label="LOCATION PREFERENCE" id="loc"   value={form.location}      onChange={set('location')}
            hint="e.g. Remote / Bangalore" />
          <Field label="SALARY EXPECTATION"  id="sal"   value={form.salary_expect} onChange={set('salary_expect')}
            hint="e.g. 25 LPA or $120K" />
          <Field label="GITHUB / PORTFOLIO"  id="gh"    value={form.github_url}    onChange={set('github_url')}
            hint="https://github.com/yourname" />
        </div>

        <div className={styles.footer}>
          <button className={styles.cancel} onClick={onClose}>Cancel</button>
          <button className={styles.save} onClick={handleSave} disabled={saving}>
            {saving ? 'Saving…' : 'Save & Re-Rank'}
          </button>
        </div>
      </div>
    </div>
  );
}

function Field({ label, id, value, onChange, type = 'text', hint }: {
  label: string; id: string; value: string;
  onChange: (e: React.ChangeEvent<HTMLInputElement>) => void;
  type?: string; hint?: string;
}) {
  return (
    <div className={styles.field}>
      <label htmlFor={id} className={styles.label}>{label}</label>
      <input
        id={id} type={type} value={value} onChange={onChange}
        placeholder={hint ?? ''}
        className={styles.input}
      />
    </div>
  );
}
