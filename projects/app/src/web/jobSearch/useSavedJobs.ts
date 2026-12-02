import { useCallback, useEffect, useState } from 'react';
import type { JobListing, SavedJob, SavedJobStatus } from '@fastgpt/global/core/jobSearch/type';
import { getJobKey } from '@fastgpt/global/core/jobSearch/utils';
import { readSavedJobs, savedJobsKey, updateSavedJobs, type SavedJobsState } from './storage';

/** 账号范围内的本机收藏；显式写入、跨标签页刷新、失败保留旧记录。 */
export function useSavedJobs(ownerId: string) {
  const key = savedJobsKey(ownerId);
  const [state, setState] = useState<SavedJobsState>({ entries: [], writable: false, error: '' });
  const [ready, setReady] = useState(false);
  useEffect(() => {
    const load = () => {
      try {
        setState(readSavedJobs(window.localStorage, key));
      } catch {
        setState({
          entries: [],
          writable: false,
          error: '浏览器禁止本机存储，仍可查询岗位，但无法保存记录。'
        });
      }
      setReady(true);
    };
    load();
    const onStorage = (event: StorageEvent) => {
      if (event.key === key || event.key === null) load();
    };
    window.addEventListener('storage', onStorage);
    return () => window.removeEventListener('storage', onStorage);
  }, [key]);

  const change = useCallback(
    (apply: (entries: SavedJob[]) => SavedJob[]) => {
      try {
        const next = updateSavedJobs({ storage: window.localStorage, key, apply });
        setState(next);
        return next.writable && !next.error;
      } catch {
        setState((previous) => ({ ...previous, error: '浏览器禁止保存，原记录未变。' }));
        return false;
      }
    },
    [key]
  );

  const save = useCallback(
    (job: JobListing) => {
      return change((entries) => {
        const url = getJobKey(job);
        const existing = entries.find((entry) => getJobKey(entry.job) === url);
        const now = new Date().toISOString();
        const entry: SavedJob = existing
          ? { ...existing, job, updatedAt: now }
          : { job, status: 'saved', notes: '', savedAt: now, updatedAt: now };
        return [entry, ...entries.filter((item) => getJobKey(item.job) !== url)];
      });
    },
    [change]
  );
  const update = useCallback(
    (url: string, patch: { notes?: string; status?: SavedJobStatus }) => {
      return change((entries) =>
        entries.map((entry) =>
          getJobKey(entry.job) === url
            ? { ...entry, ...patch, updatedAt: new Date().toISOString() }
            : entry
        )
      );
    },
    [change]
  );
  const remove = useCallback(
    (url: string) => {
      return change((entries) => entries.filter((entry) => getJobKey(entry.job) !== url));
    },
    [change]
  );
  return { ...state, ready, save, update, remove };
}
