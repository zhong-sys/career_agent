import { z } from 'zod';
import { SavedJobSchema, type SavedJob } from '@fastgpt/global/core/jobSearch/type';

const LocalJobsSchema = z.object({
  version: z.literal(1),
  entries: z.array(SavedJobSchema).max(100)
});
type JobsStorage = Pick<Storage, 'getItem' | 'setItem'>;
export type SavedJobsState = { entries: SavedJob[]; writable: boolean; error: string };

/** 按账号和团队隔离本机记录；不把收藏或备注写入服务器。 */
export function savedJobsKey(ownerId: string): string {
  return `fastgpt-job-assistant:v1:${encodeURIComponent(ownerId)}`;
}

/** 仅允许已接入招聘源的规范详情 URL，避免本机存储被篡改后生成危险跳转链接。 */
function isSafeSourceUrl(value: string): boolean {
  try {
    const url = new URL(value);
    if (url.protocol !== 'https:' || url.username || url.password) return false;
    if (url.hash) return false;
    return (
      (url.origin === 'https://www.ncss.cn' &&
        !url.search &&
        /^\/student\/jobs\/[a-zA-Z0-9_-]{1,80}\/detail\.html$/.test(url.pathname)) ||
      (url.origin === 'https://www.zhipin.com' &&
        !url.search &&
        /^\/job_detail\/[a-zA-Z0-9_-]+\.html$/.test(url.pathname)) ||
      (url.origin === 'https://www.shixiseng.com' &&
        !url.search &&
        /^\/intern\/inn_[a-z0-9]+$/.test(url.pathname)) ||
      (url.origin === 'https://careers.tencent.com' &&
        /^\/(?:zh-cn\/)?jobdesc\.html$/.test(url.pathname) &&
        [...url.searchParams.keys()].length === 1 &&
        /^\d+$/.test(url.searchParams.get('postId') ?? ''))
    );
  } catch {
    return false;
  }
}

/** 校验本机记录；内容损坏时保留原值并禁止覆盖，不静默清空用户收藏。 */
export function readSavedJobs(storage: JobsStorage, key: string): SavedJobsState {
  try {
    const raw = storage.getItem(key);
    if (!raw) return { entries: [], writable: true, error: '' };
    if (raw.length > 2 * 1024 * 1024) throw new Error('LOCAL_JOBS_TOO_LARGE');
    const data: unknown = JSON.parse(raw);
    const parsed = LocalJobsSchema.parse(data);
    if (parsed.entries.some((entry) => !isSafeSourceUrl(entry.job.url)))
      throw new Error('LOCAL_JOB_URL_INVALID');
    if (new Set(parsed.entries.map((entry) => entry.job.url)).size !== parsed.entries.length)
      throw new Error('LOCAL_JOB_DUPLICATE');
    return { entries: parsed.entries, writable: true, error: '' };
  } catch {
    return {
      entries: [],
      writable: false,
      error: '本机收藏暂时无法读取，原始记录未被覆盖；请检查浏览器存储权限或先备份原始记录。'
    };
  }
}

/** 每次更新都先读最新值，保留其他标签页的记录；写入失败时不显示虚假的“已保存”。 */
export function updateSavedJobs({
  storage,
  key,
  apply
}: {
  storage: JobsStorage;
  key: string;
  apply: (entries: SavedJob[]) => SavedJob[];
}): SavedJobsState {
  const previous = readSavedJobs(storage, key);
  if (!previous.writable) return previous;
  try {
    const next = LocalJobsSchema.parse({ version: 1, entries: apply(previous.entries) });
    if (next.entries.some((entry) => !isSafeSourceUrl(entry.job.url)))
      throw new Error('LOCAL_JOB_URL_INVALID');
    if (new Set(next.entries.map((entry) => entry.job.url)).size !== next.entries.length)
      throw new Error('LOCAL_JOB_DUPLICATE');
    const raw = JSON.stringify(next);
    if (raw.length > 2 * 1024 * 1024) throw new Error('LOCAL_JOBS_TOO_LARGE');
    storage.setItem(key, raw);
    return { entries: next.entries, writable: true, error: '' };
  } catch {
    return {
      ...previous,
      error: '保存失败：可能已达到100条上限、浏览器空间不足或禁止存储。原有记录仍保留。'
    };
  }
}

/** 导出本机求职记录为 CSV，保留原文并防止备注或岗位文字触发表格公式。 */
export function savedJobsToCsv(entries: SavedJob[]): string {
  const cell = (value: string) => {
    const safe = /^\s*[=+\-@]/.test(value) ? `'${value}` : value;
    return `"${safe.replace(/"/g, '""')}"`;
  };
  const rows = [
    [
      '岗位',
      '公司',
      '城市',
      '类型',
      '薪资原文',
      '学历',
      '经验',
      '实习安排',
      '刷新日期',
      '截止日期',
      '手动进度',
      '备注',
      '原始链接',
      '收藏时间'
    ],
    ...entries.map((entry) => [
      entry.job.title,
      entry.job.company,
      entry.job.city,
      entry.job.employmentType === 'unknown'
        ? '类型待核对'
        : entry.job.employmentType === 'fulltime'
          ? '全职'
          : '实习',
      entry.job.salary,
      entry.job.education,
      entry.job.experience ?? '',
      entry.job.schedule,
      entry.job.refreshedAt,
      entry.job.deadline,
      entry.status,
      entry.notes,
      entry.job.url,
      entry.savedAt
    ])
  ];
  return '\uFEFF' + rows.map((row) => row.map(cell).join(',')).join('\r\n');
}
