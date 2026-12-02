import { describe, expect, it } from 'vitest';
import {
  chunkJobDocuments,
  rankJobChunksBm25,
  rankJobChunksVector,
  fuseJobChunkRanks
} from '../../../../core/jobSearch/rag/retrieval';
import { jobRagEvaluationJobs, jobRagEvaluationCases } from './fixtures';
describe('job RAG retrieval', () => {
  it('creates stable scoped chunks and honestly reports coverage limits', () => {
    const first = chunkJobDocuments(jobRagEvaluationJobs);
    const second = chunkJobDocuments(jobRagEvaluationJobs);
    expect(first.chunks).toEqual(second.chunks);
    expect(first.truncated).toBe(false);
    expect(first.chunks.every((chunk) => chunk.text.length <= 750)).toBe(true);
    const long = chunkJobDocuments([
      { ...jobRagEvaluationJobs[0], description: '很长的岗位描述。'.repeat(1500) }
    ]);
    expect(long.chunks).toHaveLength(8);
    expect(long.truncated).toBe(true);
    const many = chunkJobDocuments(
      Array.from({ length: 21 }, (_, i) => ({
        ...jobRagEvaluationJobs[0],
        id: `job${i}`,
        url: `https://example.com/jobs/${i}`
      }))
    );
    expect(many.jobs).toHaveLength(20);
    expect(many.truncated).toBe(true);
  });
  it('recalls relevant bilingual skill evidence and returns no artificial matches for empty terms', () => {
    const { chunks } = chunkJobDocuments(jobRagEvaluationJobs);
    const byId = new Map(chunks.map((chunk) => [chunk.id, chunk.jobId]));
    expect(byId.get(rankJobChunksBm25(chunks, 'Python RAG BM25')[0].id)).toBe('eval_rag');
    expect(byId.get(rankJobChunksBm25(chunks, 'Java Spring Boot JVM')[0].id)).toBe('eval_java');
    expect(rankJobChunksBm25(chunks, '！！！')).toEqual([]);
  });
  it('uses real vector values and rejects invalid dimensions, nonfinite values and zero vectors', () => {
    const chunks = chunkJobDocuments(jobRagEvaluationJobs.slice(0, 2)).chunks;
    const result = rankJobChunksVector({
      chunks,
      vectors: [
        [1, 0],
        [0, 1]
      ],
      query: [1, 0]
    });
    expect(result[0]).toMatchObject({ id: chunks[0].id, score: 1 });
    expect(result[1].score).toBe(0);
    expect(() => rankJobChunksVector({ chunks, vectors: [[1], [0, 1]], query: [1, 0] })).toThrow(
      'JOB_VECTOR_DIMENSION'
    );
    expect(() =>
      rankJobChunksVector({
        chunks,
        vectors: [
          [1, 0],
          [0, 0]
        ],
        query: [1, 0]
      })
    ).toThrow('JOB_VECTOR_ZERO');
    expect(() =>
      rankJobChunksVector({
        chunks,
        vectors: [
          [1, 0],
          [0, 1]
        ],
        query: [NaN, 0]
      })
    ).toThrow('JOB_VECTOR_DIMENSION');
  });
  it('fuses ranks instead of adding incompatible score scales', () => {
    const lexical = [
      { id: 'a', score: 900 },
      { id: 'b', score: 4 }
    ];
    const vector = [
      { id: 'b', score: 0.8 },
      { id: 'c', score: 0.7 }
    ];
    const result = fuseJobChunkRanks({ lexical, vector });
    expect(result[0].id).toBe('b');
    expect(lexical[0].score).toBe(900);
  });
  it('covers the fixed thirty-query synthetic benchmark without counting chunks as distinct jobs', () => {
    const { chunks } = chunkJobDocuments(jobRagEvaluationJobs);
    const byId = new Map(chunks.map((chunk) => [chunk.id, chunk.jobId]));
    expect(jobRagEvaluationCases).toHaveLength(30);
    const hits = jobRagEvaluationCases.filter((test) =>
      rankJobChunksBm25(chunks, test.question)
        .slice(0, 3)
        .some((hit) => byId.get(hit.id) === test.expectedJobId)
    );
    expect(hits.length).toBeGreaterThanOrEqual(27);
  });
});
