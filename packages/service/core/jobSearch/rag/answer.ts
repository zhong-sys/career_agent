import { z } from 'zod';
import type { JobListing } from '@fastgpt/global/core/jobSearch/type';
import type { JobAnswerPoint, JobChunk } from '@fastgpt/global/core/jobSearch/rag/type';
import { rankJobChunksBm25 } from './retrieval';
import {
  getJobTechnicalTerms,
  isJobTechnicalTermSupported
} from '@fastgpt/global/core/jobSearch/utils';

export const JobGeneratedAnswerSchema = z.object({
  supported: z.boolean(),
  points: z
    .array(
      z.object({
        text: z.string().min(1).max(180),
        citations: z
          .array(z.object({ chunkId: z.string(), quote: z.string().min(4).max(200) }))
          .min(1)
          .max(2)
      })
    )
    .max(3)
});
export type JobGeneratedAnswer = z.infer<typeof JobGeneratedAnswerSchema>;

export type JobEvidenceUnit = { id: string; chunkId: string; jobId: string; quote: string };
/** 引文由服务端从召回块裁出，模型只选择证据编号，避免抄写时篡改原文字段。 */
export function buildJobEvidenceUnits({
  chunks,
  query
}: {
  chunks: JobChunk[];
  query: string;
}): JobEvidenceUnit[] {
  const result: JobEvidenceUnit[] = [];
  for (const chunk of chunks) {
    const sentences = [...chunk.text.matchAll(/[^。！？；;\n]+[。！？；;\n]?/g)].flatMap(
      (match) => {
        const text = match[0].trim();
        if (text.length < 4) return [];
        const parts: string[] = [];
        for (let start = 0; start < text.length; start += 100) {
          parts.push(text.slice(start, start + 120));
          if (start + 120 >= text.length) break;
        }
        return parts.filter((part) => part.length >= 4);
      }
    );
    const pieces = sentences.map((text, index) => ({
      id: `part-${index}`,
      jobId: chunk.jobId,
      text,
      order: index
    }));
    const scores = rankJobChunksBm25(pieces, query);
    const ranks = new Map(scores.map((hit, index) => [hit.id, index]));
    const selected = [...pieces]
      .sort(
        (a, b) =>
          (ranks.get(a.id) ?? 1000) - (ranks.get(b.id) ?? 1000) ||
          b.text.length - a.text.length ||
          a.order - b.order
      )
      .slice(0, 3);
    for (const piece of selected)
      result.push({
        id: `E${result.length + 1}`,
        chunkId: chunk.id,
        jobId: chunk.jobId,
        quote: piece.text
      });
  }
  return result;
}

/** 用户明确序号优先于模型推测；不明确的比较不能自动拿其他岗位替代。 */
export function resolveJobComparison({
  question,
  jobIds
}: {
  question: string;
  jobIds: string[];
}): { explicit: boolean; valid: boolean; jobIds: string[] } {
  if (!/比较|对比|差异|区别/.test(question)) return { explicit: false, valid: false, jobIds: [] };
  if (/前\s*(?:两|二|2)\s*(?:个|条|份|项)/.test(question))
    return { explicit: true, valid: jobIds.length >= 2, jobIds: jobIds.slice(0, 2) };
  const digits: Record<string, number> = {
    一: 1,
    二: 2,
    三: 3,
    四: 4,
    五: 5,
    六: 6,
    七: 7,
    八: 8,
    九: 9,
    十: 10
  };
  const indices = [
    ...question.matchAll(/第\s*(\d{1,2}|[一二三四五六七八九十]{1,3})\s*(?:个|条|份|项)?/g)
  ].map((match) => {
    const text = match[1];
    if (/^\d+$/.test(text)) return Number(text) - 1;
    if (digits[text]) return digits[text] - 1;
    const [left, right] = text.split('十');
    return (left ? digits[left] : 1) * 10 + (right ? digits[right] : 0) - 1;
  });
  const unique = [...new Set(indices)];
  return {
    explicit: unique.length > 0,
    valid:
      unique.length === 2 &&
      unique.every((index) => Number.isInteger(index) && index >= 0 && index < jobIds.length),
    jobIds: unique
      .filter((index) => index >= 0 && index < jobIds.length)
      .map((index) => jobIds[index])
  };
}

/** 只接受本轮召回块内的逐字原文引用，来源 URL 与公司岗位信息全部由服务端事实回填。 */
export function validateJobAnswer({
  value,
  jobs,
  chunks
}: {
  value: unknown;
  jobs: JobListing[];
  chunks: JobChunk[];
}): { supported: boolean; points: JobAnswerPoint[] } {
  const data = JobGeneratedAnswerSchema.parse(value);
  if (!data.supported) {
    if (data.points.length) throw new Error('JOB_RAG_UNSUPPORTED_POINTS');
    return { supported: false, points: [] };
  }
  if (!data.points.length) throw new Error('JOB_RAG_MISSING_EVIDENCE');
  const byChunk = new Map(chunks.map((chunk) => [chunk.id, chunk]));
  const byJob = new Map(jobs.map((job) => [job.id, job]));
  const normalize = (text: string) => text.replace(/\s+/g, ' ').trim();
  return {
    supported: true,
    points: data.points.map((point) => {
      const citations = point.citations.map((citation) => {
        const chunk = byChunk.get(citation.chunkId);
        const job = chunk && byJob.get(chunk.jobId);
        if (!chunk || !job || !normalize(chunk.text).includes(normalize(citation.quote)))
          throw new Error('JOB_RAG_INVALID_CITATION');
        return {
          chunkId: chunk.id,
          jobId: job.id,
          title: job.title,
          company: job.company,
          url: job.url,
          quote: citation.quote
        };
      });
      const evidenceText = citations
        .map((citation) => `${citation.title} ${citation.company} ${citation.quote}`)
        .join('\n');
      if (
        getJobTechnicalTerms(point.text).some(
          (term) => !isJobTechnicalTermSupported(evidenceText, term)
        )
      )
        throw new Error('JOB_RAG_UNSUPPORTED_TERM');
      if (
        /任一|任选|其中一种|其中之一/.test(evidenceText) &&
        point.text
          .split(/[，。；]/)
          .some(
            (clause) =>
              /必须|需掌握|要求掌握|同时掌握/.test(clause) &&
              !/或|任一|其中|可选/.test(clause) &&
              (clause.match(/[A-Za-z][A-Za-z0-9]+/g) ?? []).length >= 2
          )
      )
        throw new Error('JOB_RAG_STRENGTHENED_REQUIREMENT');
      const claimText = point.text
        .replace(/^\s*\d+[.、)]\s*/, '')
        .replace(/(?:第|岗位|职位)\s*\d+(?:个|条|项)?/g, '');
      const numbers = claimText.match(/\d+(?:\.\d+)?/g) ?? [];
      if (
        numbers.some(
          (number) =>
            !new RegExp(`(^|[^\\d.])${number.replace(/\./g, '\\.')}([^\\d.]|$)`).test(evidenceText)
        )
      )
        throw new Error('JOB_RAG_UNSUPPORTED_NUMBER');
      const normalizeUnits = (text: string) =>
        text.normalize('NFKC').replace(/\s+/g, '').replace(/万元/g, '万').toLowerCase();
      const units = claimText.match(/\d+(?:\.\d+)?\s*(?:万(?:元)?|[kK]|%)/g) ?? [];
      if (units.some((unit) => !normalizeUnits(evidenceText).includes(normalizeUnits(unit))))
        throw new Error('JOB_RAG_UNSUPPORTED_UNIT');
      return { text: point.text, citations };
    })
  };
}
