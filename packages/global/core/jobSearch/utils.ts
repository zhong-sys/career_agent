import type { JobFilters, JobListing } from './type';

/** 只解析原文明确标注的日/月薪，不跨单位折算；面议、乱码和不完整区间保持未知。 */
export function parseJobSalary(
  raw: string
): { minimum: number; maximum: number; unit: 'day' | 'month' } | undefined {
  const value = raw.replace(/[,，\s]/g, '').toLowerCase();
  const unit = /\/天|元\/日|元每天/.test(value)
    ? 'day'
    : /\/月|元每月|k(?:[·•]|$|\/月)/.test(value)
      ? 'month'
      : undefined;
  if (!unit || /面议|待定|[\ue000-\uf8ff]/.test(value)) return;
  const match = value.match(/^(\d+(?:\.\d+)?)([k万]?)(?:[-~～—至](\d+(?:\.\d+)?)([k万]?))?/);
  if (!match) return;
  const scale = (suffix: string) => (suffix === 'k' ? 1000 : suffix === '万' ? 10000 : 1);
  const firstSuffix = match[2] || match[4] || '';
  const minimum = Number(match[1]) * scale(firstSuffix);
  const maximum = match[3] ? Number(match[3]) * scale(match[4] || match[2] || '') : minimum;
  if (!Number.isFinite(minimum) || !Number.isFinite(maximum) || minimum < 0 || maximum < minimum)
    return;
  return { minimum, maximum, unit };
}

/** 按来源日历日期计算岗位年龄；非法日期和未来日期保持未知，不伪装成新岗位。 */
export function getJobAgeDays(date: string, now: Date): number | undefined {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return;
  const timestamp = Date.parse(`${date}T00:00:00+08:00`);
  if (!Number.isFinite(timestamp)) return;
  const day = new Date(timestamp + 8 * 3600000).toISOString().slice(0, 10);
  if (day !== date) return;
  const age = Math.floor((now.getTime() - timestamp) / 86400000);
  return age >= 0 ? age : undefined;
}

/** 在推理前按权威原文筛选；缺失信息是否保留由用户明确选择，薪资按区间下限比较。 */
export function matchesJobFilters(
  job: JobListing,
  { filters = {}, now = new Date() }: { filters?: JobFilters; now?: Date } = {}
): boolean {
  const unknownAllowed = filters.includeUnknown !== false;
  const salary = parseJobSalary(job.salary);
  if (salary) {
    const threshold = salary.unit === 'day' ? filters.minDailySalary : filters.minMonthlySalary;
    if (threshold !== undefined && salary.minimum < threshold) return false;
  } else if ((filters.minDailySalary || filters.minMonthlySalary) && !unknownAllowed) return false;
  const levels = { college: 1, bachelor: 2, master: 3, doctor: 4 };
  if (filters.education && filters.education !== 'any') {
    const required = /博士/.test(job.education)
      ? 4
      : /硕士|研究生/.test(job.education)
        ? 3
        : /本科/.test(job.education)
          ? 2
          : /大专|专科/.test(job.education)
            ? 1
            : /不限|中专|高中/.test(job.education)
              ? 0
              : undefined;
    if (required === undefined ? !unknownAllowed : required > levels[filters.education])
      return false;
  }
  if ((job.employmentType ?? 'internship') !== 'fulltime') {
    if (filters.availableDaysPerWeek !== undefined) {
      const days = job.schedule.match(/(\d)(?:\s*[-~～至]\s*\d)?\s*天[／/]周/);
      if (days ? Number(days[1]) > filters.availableDaysPerWeek : !unknownAllowed) return false;
    }
    if (filters.availableMonths !== undefined) {
      const months = job.schedule.match(/(\d+)(?:\s*[-~～至]\s*\d+)?\s*个?月/);
      if (months ? Number(months[1]) > filters.availableMonths : !unknownAllowed) return false;
    }
  }
  if (filters.maxAgeDays !== undefined) {
    const age = getJobAgeDays(job.refreshedAt, now);
    if (age === undefined ? !unknownAllowed : age > filters.maxAgeDays) return false;
  }
  return true;
}

/** 收藏和跨来源去重使用规范化原站 URL，不依赖不同平台可能重复的岗位数字 ID。 */
export function getJobKey(job: JobListing): string {
  const url = new URL(job.url);
  url.hash = '';
  return url.toString();
}

/** 按独立城市字段匹配，支持来源明确列出的多个城市；“全国”不额外限制地点。 */
export function matchesJobLocation(actual: string, expected: string): boolean {
  const normalize = (value: string) => value.trim().replace(/市$/, '');
  if (expected === '全国') return true;
  return actual.split(/[、,，/|]/).some((city) => normalize(city) === normalize(expected));
}

/** 去掉通用岗位尾缀，但保留 React、Java 等技能词；不把具体技能需求扩成任意技术岗位。 */
function coreJobKeyword(value: string): string {
  let result = value.trim().replace(/\s+/g, ' ');
  for (let index = 0; index < 2; index++)
    result = result.replace(/(?:开发工程师|工程师|实习生|应届生|实习|岗位|职位)$/, '').trim();
  return result || value.trim();
}

/** 确定性的同类岗位检索词，最多三个；仅放宽名称写法，不放宽城市、技能或学历条件。 */
export function buildJobKeywords(value: string): string[] {
  const core = coreJobKeyword(value);
  const compact = core.replace(/\s+/g, '').toLowerCase();
  const related = /^(?:web)?前端(?:开发)?$|^front[- ]?end(?:developer)?$/.test(compact)
    ? ['前端', 'web前端', '前端开发']
    : /^(?:后端|服务端|后台开发)(?:开发)?$/.test(compact)
      ? ['后端', '服务端', '后台开发']
      : /^(?:ai)?agents?(?:开发)?$|^智能体(?:开发)?$|^ai智能体(?:开发)?$/.test(compact)
        ? ['Agent', '智能体', '大模型应用']
        : [core];
  const unique = new Map<string, string>();
  for (const keyword of [value.trim(), ...related]) {
    if (keyword && !unique.has(keyword.toLowerCase())) unique.set(keyword.toLowerCase(), keyword);
  }
  return [...unique.values()].slice(0, 3);
}

/** 同类名称匹配不再要求“工程师/实习生”原样出现；多个技能词仍要求全部满足。 */
export function matchesJobKeyword(text: string, keyword: string): boolean {
  const content = text.toLowerCase();
  const core = coreJobKeyword(keyword);
  const variants = buildJobKeywords(core);
  return variants.some((variant) =>
    variant
      .split(/\s+/)
      .filter(Boolean)
      .every((word) => {
        const lower = word.toLowerCase();
        if (/^[a-z][a-z0-9+#.-]*$/i.test(lower)) {
          const escaped = lower.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
          return new RegExp(`(^|[^a-z])${escaped}([^a-z]|$)`, 'i').test(content);
        }
        return content.includes(lower);
      })
  );
}

/** 从岗位或生成结论提取显式技术名，排除不表达技能的英文连接词。 */
export function getJobTechnicalTerms(text: string): string[] {
  const generic = new Set(['and', 'or', 'the', 'of', 'in', 'for', 'with', 'to', 'a', 'an']);
  return (text.match(/(?<![A-Za-z0-9])[A-Za-z][A-Za-z0-9]*(?:[.+#/-][A-Za-z0-9+#]+)*/g) ?? [])
    .flatMap((term) => term.split('/'))
    .filter((term) => !generic.has(term.toLowerCase()));
}

/** 技术别名使用岗位搜索相同词表；AI/LLM/Agent/RAG 允许已有的中文等义证据。 */
export function isJobTechnicalTermSupported(evidence: string, term: string): boolean {
  const equivalents: Record<string, RegExp> = {
    ai: /人工智能|大模型|智能体|\bAI\b/i,
    llm: /大模型|大语言模型|\bLLM\b/i,
    agent: /智能体|\bAgent\b/i,
    rag: /检索增强生成|\bRAG\b/i
  };
  return Boolean(
    equivalents[term.toLowerCase()]?.test(evidence) || matchesJobKeyword(evidence, term)
  );
}

/** 裸 Agent 查询按本工具的 AI 研发/应用方向理解，排除只借用该词的推广、销售与运营岗位。 */
export function matchesJobRoleTitle(title: string, keyword: string): boolean {
  const core = coreJobKeyword(keyword).replace(/\s+/g, '').toLowerCase();
  if (!/^(?:ai)?agents?(?:开发)?$|^(?:ai)?智能体(?:开发)?$/.test(core)) return true;
  return (
    !/运营|推广|销售|营销|客服|保险|房产|经纪|\b(?:sales|marketing|insurance|broker|operations?)\b|real[\s-]?estate/i.test(
      title
    ) || /开发|研发|算法|工程师|研究|架构|developer|engineer|research/i.test(title)
  );
}

/** 来源和浏览器共用方向核验；关键词命中与岗位职责方向同时成立，不能只用正文里的 AI 词凑数。 */
export function matchesJobDirection(
  job: Pick<JobListing, 'title' | 'description'>,
  keyword: string
): boolean {
  return (
    matchesJobRoleTitle(job.title, keyword) &&
    matchesJobKeyword(`${job.title} ${job.description}`, keyword)
  );
}
