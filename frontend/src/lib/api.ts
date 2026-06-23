const BASE =
  typeof window === 'undefined'
    ? (process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:4000')
    : '';   // browser uses the Next.js rewrite proxy (/api/*)

async function apiFetch<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(`${BASE}${path}`, {
    headers: { 'Content-Type': 'application/json', ...(init?.headers ?? {}) },
    ...init,
  });
  if (!res.ok) {
    const body = await res.json().catch(() => ({}));
    throw new Error((body as any).error ?? `HTTP ${res.status}`);
  }
  return res.json() as Promise<T>;
}

/* ─── User ─────────────────────────────────────────────────────────────────── */
export const api = {
  user: {
    getDefault: () =>
      apiFetch<any>('/api/user/default/profile'),

    update: (id: string, data: Partial<any>) =>
      apiFetch<any>(`/api/user/${id}`, {
        method: 'PATCH',
        body: JSON.stringify(data),
      }),

    trackedJobs: (id: string) =>
      apiFetch<any[]>(`/api/user/${id}/tracked-jobs`),
  },

  /* ─── Jobs ──────────────────────────────────────────────────────────────── */
  jobs: {
    list: (userId: string, params?: Record<string, string>) => {
      const qs = new URLSearchParams({ userId, ...(params ?? {}) }).toString();
      return apiFetch<{ jobs: any[]; total: number }>(`/api/jobs?${qs}`);
    },

    get: (id: string, userId: string) =>
      apiFetch<any>(`/api/jobs/${id}?userId=${userId}`),

    analyse: (
      id: string,
      userId: string,
      type: 'analysis' | 'projects' | 'connections' | 'all' = 'all',
      force = false
    ) =>
      apiFetch<any>(`/api/jobs/${id}/analyse`, {
        method: 'POST',
        body: JSON.stringify({ userId, type, force }),
      }),

    setStatus: (
      id: string,
      userId: string,
      status: 'saved' | 'applied' | 'interviewing' | 'rejected' | 'offer',
      notes?: string
    ) =>
      apiFetch<any>(`/api/jobs/${id}/status`, {
        method: 'PATCH',
        body: JSON.stringify({ userId, status, notes }),
      }),
  },

  /* ─── Market ────────────────────────────────────────────────────────────── */
  market: {
  stats:       (days = 30)    => apiFetch<any[]>(`/api/market/stats?days=${days}`),
  today:       ()             => apiFetch<any>('/api/market/today'),
  skillDemand: ()             => apiFetch<Record<string, number>>('/api/market/skill-demand'),
  trending:    ()             => apiFetch<any[]>('/api/market/trending'),
  summary:     (userId: string) => apiFetch<any>(`/api/market/summary?userId=${userId}`),
  scanLogs:    ()             => apiFetch<any[]>('/api/market/scan-logs'),
},

feed: {
  get: (section: string, userId: string) =>
    apiFetch<any[]>(
      `/api/feed/${section}?userId=${userId}`
    ),
},

  /* ─── Scan ──────────────────────────────────────────────────────────────── */
  scan: {
    trigger: () =>
      apiFetch<{ message: string; timestamp: string }>('/api/scan', {
        method: 'POST',
      }),
    status: () => apiFetch<any[]>('/api/scan/status'),
  },

  health: () => apiFetch<{ status: string; db: string }>('/health'),


  resume: {
    upload: async (userId: string, file: File): Promise<any> => {
      const form = new FormData();
      form.append('resume', file);

      const BASE =
        typeof window === 'undefined'
          ? (process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:4000')
          : '';

      const res = await fetch(`${BASE}/api/resume/upload?userId=${userId}`, {
        method: 'POST',
        body:   form,
        // Do NOT set Content-Type — browser sets it automatically with boundary
      });

      if (!res.ok) {
        const body = await res.json().catch(() => ({}));
        throw new Error((body as any).error ?? `Upload failed: HTTP ${res.status}`);
      }

      return res.json();
    },

    latest: (userId: string) =>
      apiFetch<any>(`/api/resume/latest?userId=${userId}`),

    score: (userId: string) =>
      apiFetch<any>(`/api/resume/score?userId=${userId}`),

    history: (userId: string) =>
      apiFetch<any[]>(`/api/resume/history?userId=${userId}`),

    reanalyse: (userId: string) =>
      apiFetch<any>(`/api/resume/reanalyse?userId=${userId}`, {
        method: 'POST',
      }),

    marketComparison: (userId: string) =>
      apiFetch<any>(`/api/resume/market-comparison?userId=${userId}`),

    matchJob: (userId: string, jobId: string) =>
      apiFetch<any>(`/api/resume/match-job?userId=${userId}`, {
        method: 'POST',
        body:   JSON.stringify({ job_id: jobId }),
      }),

    delete: (userId: string) =>
      apiFetch<any>(`/api/resume?userId=${userId}`, { method: 'DELETE' }),
  },
};
