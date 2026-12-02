import { describe, expect, it } from 'vitest';
import { chunkJobDocuments } from '../../../../core/jobSearch/rag/retrieval';
import {
  validateJobAnswer,
  buildJobEvidenceUnits,
  resolveJobComparison
} from '../../../../core/jobSearch/rag/answer';
import { jobRagEvaluationJobs } from './fixtures';
describe('job RAG evidence boundary', () => {
  it('builds selectable evidence from original substrings and honors explicit comparison numbers', () => {
    const doc = chunkJobDocuments(jobRagEvaluationJobs);
    const units = buildJobEvidenceUnits({ chunks: doc.chunks.slice(0, 2), query: 'Python RAG' });
    expect(units.length).toBeGreaterThan(0);
    expect(
      units.every((unit) =>
        doc.chunks.find((chunk) => chunk.id === unit.chunkId)!.text.includes(unit.quote)
      )
    ).toBe(true);
    expect(resolveJobComparison({ question: '比较前两个岗位', jobIds: ['a', 'b', 'c'] })).toEqual({
      explicit: true,
      valid: true,
      jobIds: ['a', 'b']
    });
    expect(
      resolveJobComparison({ question: '对比第二个和第三个岗位', jobIds: ['a', 'b', 'c'] })
    ).toEqual({ explicit: true, valid: true, jobIds: ['b', 'c'] });
    expect(resolveJobComparison({ question: '比较第九个岗位', jobIds: ['a', 'b'] })).toMatchObject({
      explicit: true,
      valid: false
    });
  });
  const { jobs, chunks } = chunkJobDocuments(jobRagEvaluationJobs);
  it('resolves citations from server facts without accepting model URLs', () => {
    const result = validateJobAnswer({
      jobs,
      chunks: chunks.slice(0, 1),
      value: {
        supported: true,
        points: [
          {
            text: '岗位涉及Python和RAG',
            citations: [
              { chunkId: chunks[0].id, quote: '使用 Python 构建 RAG', url: 'https://evil.test' }
            ]
          }
        ]
      }
    });
    expect(result.points[0].citations[0].url).toBe(jobs[0].url);
  });
  it('rejects invented chunks, quotes and references outside this retrieval', () => {
    const output = (chunkId: string, quote: string) => ({
      supported: true,
      points: [{ text: '结论', citations: [{ chunkId, quote }] }]
    });
    expect(() =>
      validateJobAnswer({ jobs, chunks, value: output('invented', '原文证据') })
    ).toThrow('JOB_RAG_INVALID_CITATION');
    expect(() =>
      validateJobAnswer({ jobs, chunks, value: output(chunks[0].id, '薪资100万元') })
    ).toThrow('JOB_RAG_INVALID_CITATION');
    expect(() =>
      validateJobAnswer({
        jobs,
        chunks: chunks.slice(0, 1),
        value: output(chunks[1].id, '使用 Java')
      })
    ).toThrow('JOB_RAG_INVALID_CITATION');
  });
  it('keeps insufficient evidence separate from an invented answer', () => {
    expect(validateJobAnswer({ jobs, chunks, value: { supported: false, points: [] } })).toEqual({
      supported: false,
      points: []
    });
    expect(() =>
      validateJobAnswer({ jobs, chunks, value: { supported: true, points: [] } })
    ).toThrow('JOB_RAG_MISSING_EVIDENCE');
  });
  it('rejects unsupported numbers and salary multipliers even if the citation itself is real', () => {
    const citation = { chunkId: chunks[0].id, quote: '使用 Python 构建 RAG' };
    expect(() =>
      validateJobAnswer({
        jobs,
        chunks,
        value: { supported: true, points: [{ text: '年薪100万元', citations: [citation] }] }
      })
    ).toThrow('JOB_RAG_UNSUPPORTED_NUMBER');
    const salaryChunk = { ...chunks[0], text: '薪资：14.2K/月' };
    expect(() =>
      validateJobAnswer({
        jobs,
        chunks: [salaryChunk],
        value: {
          supported: true,
          points: [
            {
              text: '薪资14.2万元',
              citations: [{ chunkId: salaryChunk.id, quote: salaryChunk.text }]
            }
          ]
        }
      })
    ).toThrow('JOB_RAG_UNSUPPORTED_UNIT');
  });
  it('does not complete a truncated skill name or strengthen optional requirements', () => {
    const skillChunk = { ...chunks[0], text: '加分项：有 LangGraph 经验；熟悉 Python 即可。' };
    expect(() =>
      validateJobAnswer({
        jobs,
        chunks: [skillChunk],
        value: {
          supported: true,
          points: [
            {
              text: '要求LangChain',
              citations: [{ chunkId: skillChunk.id, quote: skillChunk.text }]
            }
          ]
        }
      })
    ).toThrow('JOB_RAG_UNSUPPORTED_TERM');
    const optional = { ...chunks[0], text: '熟悉 LLM 应用开发，有以下任一经验即可：RAG、Agent。' };
    expect(() =>
      validateJobAnswer({
        jobs,
        chunks: [optional],
        value: {
          supported: true,
          points: [
            {
              text: '需掌握RAG、Agent',
              citations: [{ chunkId: optional.id, quote: optional.text }]
            }
          ]
        }
      })
    ).toThrow('JOB_RAG_STRENGTHENED_REQUIREMENT');
  });
});
