import fs from 'node:fs';
import path from 'node:path';
import {
  chunkJobDocuments,
  rankJobChunksBm25,
  rankJobChunksVector,
  fuseJobChunkRanks
} from '@fastgpt/service/core/jobSearch/rag/retrieval';
import {
  jobRagEvaluationJobs,
  jobRagEvaluationCases
} from '../../../packages/service/test/core/jobSearch/rag/fixtures';
import { embedJobTexts } from '@fastgpt/service/core/jobSearch/rag/embedding';

/** 固定合成语料的可复现召回基准；输出检索指标，不能冒充真实招聘覆盖率或端到端回答准确率。 */
async function main() {
  const root = [process.cwd(), path.resolve(process.cwd(), '../..')].find((candidate) =>
    fs.existsSync(path.join(candidate, 'pnpm-workspace.yaml'))
  );
  if (!root) throw new Error('REPOSITORY_ROOT_NOT_FOUND');
  const { chunks } = chunkJobDocuments(jobRagEvaluationJobs);
  const index = Date.now();
  const signal = AbortSignal.timeout(180000);
  const vectors = await embedJobTexts({
    texts: chunks.map((chunk) => chunk.text),
    kind: 'document',
    signal
  });
  const indexMs = Date.now() - index;
  const embedStarted = Date.now();
  const queries = await embedJobTexts({
    texts: jobRagEvaluationCases.map((test) => test.question),
    kind: 'query',
    signal
  });
  const queryEmbeddingMs = Date.now() - embedStarted;
  const byId = new Map(chunks.map((chunk) => [chunk.id, chunk.jobId]));
  const rows = jobRagEvaluationCases.map((test, index) => {
    const lexical = rankJobChunksBm25(chunks, test.question);
    const dense = rankJobChunksVector({ chunks, vectors, query: queries[index] });
    const hybrid = fuseJobChunkRanks({ lexical, vector: dense });
    const rank = (hits: { id: string }[]) => {
      const jobs = [...new Set(hits.map((hit) => byId.get(hit.id)))];
      const position = jobs.indexOf(test.expectedJobId);
      return position >= 0 && position < 3 ? position + 1 : 0;
    };
    return {
      ...test,
      lexicalRank: rank(lexical),
      denseRank: rank(dense),
      hybridRank: rank(hybrid)
    };
  });
  const metric = (key: 'lexicalRank' | 'denseRank' | 'hybridRank') => ({
    recallAt3: rows.filter((row) => row[key] > 0).length / rows.length,
    mrrAt3: rows.reduce((sum, row) => sum + (row[key] ? 1 / row[key] : 0), 0) / rows.length
  });
  const result = {
    dataset: 'synthetic-job-rag-v1',
    synthetic: true,
    caseCount: rows.length,
    jobCount: jobRagEvaluationJobs.length,
    chunkCount: chunks.length,
    embeddingDimensions: vectors[0].length,
    metrics: {
      bm25: metric('lexicalRank'),
      dense: metric('denseRank'),
      hybrid: metric('hybridRank')
    },
    timing: { indexMs, queryEmbeddingMs },
    rows
  };
  const output = path.join(root, 'tmp/job-rag-evaluation.json');
  fs.mkdirSync(path.dirname(output), { recursive: true });
  fs.writeFileSync(output, JSON.stringify(result, null, 2));
  console.log(JSON.stringify({ ...result, rows: undefined, artifact: output }));
}
main().catch((error) => {
  console.error(error.name);
  process.exitCode = 1;
});
