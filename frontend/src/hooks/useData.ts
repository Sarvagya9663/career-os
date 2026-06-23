import useSWR, { mutate as globalMutate } from 'swr';
import { api } from '../lib/api';

/* ─── User ─────────────────────────────────────────────────────────────────── */
export function useUser() {
  const { data, error, isLoading, mutate } = useSWR(
    'user/default',
    () => api.user.getDefault(),
    { revalidateOnFocus: false }
  );
  return { user: data, error, isLoading, mutate };
}

/* ─── Jobs ─────────────────────────────────────────────────────────────────── */
export function useJobs(
  userId?: string,
  params?: Record<string, string>
) {
  const key = userId ? ['jobs', userId, JSON.stringify(params)] : null;
  const { data, error, isLoading, mutate } = useSWR(
    key,
    () => api.jobs.list(userId!, params),
    { revalidateOnFocus: false, dedupingInterval: 30_000 }
  );
  return { jobs: data?.jobs ?? [], total: data?.total ?? 0, error, isLoading, mutate };
}

export function useJob(id?: string, userId?: string) {
  const { data, error, isLoading, mutate } = useSWR(
    id && userId ? ['job', id, userId] : null,
    () => api.jobs.get(id!, userId!),
    { revalidateOnFocus: false }
  );
  return { job: data, error, isLoading, mutate };
}

export function useTrackedJobs(userId?: string) {
  const { data, error, isLoading, mutate } = useSWR(
    userId ? ['tracked', userId] : null,
    () => api.user.trackedJobs(userId!),
    { revalidateOnFocus: false }
  );
  return { tracked: data ?? [], error, isLoading, mutate };
}

/* ─── Market ────────────────────────────────────────────────────────────────── */
export function useMarketStats(days = 30) {
  const { data, error, isLoading } = useSWR(
    ['market/stats', days],
    () => api.market.stats(days),
    { revalidateOnFocus: false, dedupingInterval: 60_000 }
  );
  return { stats: data ?? [], error, isLoading };
}

export function useMarketToday() {
  const { data, error, isLoading } = useSWR(
    'market/today',
    () => api.market.today(),
    { revalidateOnFocus: false, refreshInterval: 300_000 } // refresh every 5 min
  );
  return { today: data, error, isLoading };
}

export function useSkillDemand() {
  const { data, error, isLoading } = useSWR(
    'market/skill-demand',
    () => api.market.skillDemand(),
    { revalidateOnFocus: false, dedupingInterval: 60_000 }
  );
  return { skillDemand: data ?? {}, error, isLoading };
}

export function useScanStatus() {
  const { data, error, isLoading, mutate } = useSWR(
    'scan/status',
    () => api.scan.status(),
    { refreshInterval: 10_000 }   // poll every 10s to detect running scans
  );
  return { scanStatus: data ?? [], error, isLoading, mutate };
}
export function useMarketTrending() {
  const { data, error, isLoading } = useSWR(
    'market/trending',
    () => api.market.trending()
  );
  return { trending: data ?? [], error, isLoading };
}

export function useMarketSummary(userId?: string) {
  const { data, error, isLoading } = useSWR(
    userId ? ['market/summary', userId] : null,
    () => api.market.summary(userId!)
  );
  return { summary: data, error, isLoading };
}

export function useFeed(
  section: string,
  userId?: string
) {
  const { data, error, isLoading } = useSWR(
    userId
      ? ['feed', section, userId]
      : null,

    () => api.feed.get(section, userId!),

    {
      refreshInterval: 300000,
      revalidateOnFocus: false,
    }
  );

  return {
    jobs: data ?? [],
    error,
    isLoading,
  };
}

export function useResumeScore(userId?: string) {
  const { data, error, isLoading, mutate } = useSWR(
    userId ? ['resume/score', userId] : null,
    () => api.resume.score(userId!),
    { revalidateOnFocus: false }
  );
  return { scoreData: data, error, isLoading, mutate };
}

export function useResumeAnalysis(userId?: string) {
  const { data, error, isLoading, mutate } = useSWR(
    userId ? ['resume/latest', userId] : null,
    () => api.resume.latest(userId!),
    { revalidateOnFocus: false }
  );
  return { analysis: data, error, isLoading, mutate };
}

export function useResumeMarketComparison(userId?: string) {
  const { data, error, isLoading } = useSWR(
    userId ? ['resume/market-comparison', userId] : null,
    () => api.resume.marketComparison(userId!),
    { revalidateOnFocus: false }
  );
  return { comparison: data, error, isLoading };
}