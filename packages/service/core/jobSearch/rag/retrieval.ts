import { createHash } from 'node:crypto';
import type { JobListing } from '@fastgpt/global/core/jobSearch/type';
import type { JobChunk } from '@fastgpt/global/core/jobSearch/rag/type';

/** 小语料分块保留岗位条件与原文引用；每岗最多8块，窗口重叠80字，超限明确返回截断信号。 */
export function chunkJobDocuments(jobs: JobListing[]): {
  jobs: JobListing[];
  chunks: JobChunk[];
  truncated: boolean;
} {
  const selected = jobs.slice(0, 20);
  const chunks: JobChunk[] = [];
  let truncated = jobs.length > 20;
  for (const job of selected) {
    const facts = [
      `岗位：${job.title}`,
      `公司：${job.company}`,
      `城市：${job.city}`,
      `薪资：${job.salary || '未注明'}`,
      `学历：${job.education || '未注明'}`,
      `经验：${job.experience || '未注明'}`,
      `安排：${job.schedule || '未注明'}`,
      `类型：${job.employmentType === 'fulltime' ? '全职' : job.employmentType === 'unknown' ? '待核实' : '实习'}`,
      `刷新：${job.refreshedAt || '未注明'}`,
      `截止：${job.deadline || '未注明'}`
    ].join('\n');
    const text = `${facts}\n职责与要求：\n${job.description}`.replace(/\r\n/g, '\n');
    const windows: string[] = [];
    for (let start = 0; start < text.length; start += 470) {
      if (windows.length === 8) {
        truncated = true;
        break;
      }
      windows.push(text.slice(start, start + 550));
      if (start + 550 >= text.length) break;
    }
    windows.forEach((part, order) => {
      const content = order ? `岗位：${job.title}\n${part}` : part;
      chunks.push({
        id: createHash('sha256')
          .update(`${job.url}\0${order}\0${content}`)
          .digest('hex')
          .slice(0, 24),
        jobId: job.id,
        text: content.slice(0, 750),
        order
      });
    });
  }
  return { jobs: selected, chunks, truncated };
}

/** 使用内置中英分词并保留中文双字词，避免中文整句只能进行字面完全匹配。 */
export function jobRagTokens(text: string): string[] {
  const normalized = text.normalize('NFKC').toLowerCase();
  const stop = new Set([
    '的',
    '了',
    '是',
    '哪些',
    '岗位',
    '工作',
    '要求',
    '需要',
    '请',
    '比较',
    '什么',
    '有没有'
  ]);
  const words = [...new Intl.Segmenter('zh', { granularity: 'word' }).segment(normalized)]
    .filter((item) => item.isWordLike)
    .map((item) => item.segment)
    .filter((word) => !stop.has(word));
  const bigrams = [...normalized.matchAll(/[\p{Script=Han}]{2,}/gu)].flatMap((match) =>
    Array.from({ length: match[0].length - 1 }, (_, index) => match[0].slice(index, index + 2))
  );
  return [...words, ...bigrams.filter((word) => !stop.has(word))];
}

/** BM25 保留原始词频/文档频率，空查询不返回伪命中。 */
export function rankJobChunksBm25(
  chunks: JobChunk[],
  query: string
): { id: string; score: number }[] {
  const terms = [...new Set(jobRagTokens(query))];
  if (!terms.length || !chunks.length) return [];
  const docs = chunks.map((chunk) => {
    const tokens = jobRagTokens(chunk.text);
    const freq = new Map<string, number>();
    tokens.forEach((token) => freq.set(token, (freq.get(token) ?? 0) + 1));
    return { id: chunk.id, freq, length: tokens.length };
  });
  const avg = docs.reduce((sum, doc) => sum + doc.length, 0) / docs.length || 1;
  const df = new Map(terms.map((term) => [term, docs.filter((doc) => doc.freq.has(term)).length]));
  return docs
    .map((doc) => ({
      id: doc.id,
      score: terms.reduce((sum, term) => {
        const frequency = doc.freq.get(term) ?? 0;
        const idf = Math.log(
          1 + (docs.length - (df.get(term) ?? 0) + 0.5) / ((df.get(term) ?? 0) + 0.5)
        );
        return (
          sum + (idf * frequency * 2.2) / (frequency + 1.2 * (0.25 + (0.75 * doc.length) / avg))
        );
      }, 0)
    }))
    .filter((item) => item.score > 0)
    .sort((a, b) => b.score - a.score || a.id.localeCompare(b.id));
}

/** 小规模 Redis 索引使用精确余弦检索；维度或零向量异常直接拒绝，不生成替代向量。 */
export function rankJobChunksVector({
  chunks,
  vectors,
  query
}: {
  chunks: JobChunk[];
  vectors: number[][];
  query: number[];
}): { id: string; score: number }[] {
  if (vectors.length !== chunks.length || !query.length || !query.every(Number.isFinite))
    throw new Error('JOB_VECTOR_DIMENSION');
  const qNorm = Math.hypot(...query);
  if (!qNorm) throw new Error('JOB_VECTOR_ZERO');
  return chunks
    .map((chunk, index) => {
      const vector = vectors[index];
      if (vector.length !== query.length || !vector.every(Number.isFinite))
        throw new Error('JOB_VECTOR_DIMENSION');
      const norm = Math.hypot(...vector);
      if (!norm) throw new Error('JOB_VECTOR_ZERO');
      return {
        id: chunk.id,
        score: vector.reduce((sum, value, i) => sum + value * query[i], 0) / (norm * qNorm)
      };
    })
    .sort((a, b) => b.score - a.score || a.id.localeCompare(b.id));
}

/** RRF 使用名次融合 BM25 与向量结果，不直接相加不同量纲分数；保留各通道分数供复核。 */
export function fuseJobChunkRanks({
  lexical,
  vector
}: {
  lexical: { id: string; score: number }[];
  vector: { id: string; score: number }[];
}): { id: string; lexicalScore: number; vectorScore?: number; fusionScore: number }[] {
  const byId = new Map<
    string,
    { id: string; lexicalScore: number; vectorScore?: number; fusionScore: number }
  >();
  for (const [channel, list] of [
    ['lexical', lexical],
    ['vector', vector]
  ] as const) {
    list.slice(0, 12).forEach((hit, index) => {
      const item = byId.get(hit.id) ?? { id: hit.id, lexicalScore: 0, fusionScore: 0 };
      if (channel === 'lexical') item.lexicalScore = hit.score;
      else item.vectorScore = hit.score;
      item.fusionScore += 1 / (60 + index + 1);
      byId.set(hit.id, item);
    });
  }
  return [...byId.values()].sort(
    (a, b) => b.fusionScore - a.fusionScore || a.id.localeCompare(b.id)
  );
}
