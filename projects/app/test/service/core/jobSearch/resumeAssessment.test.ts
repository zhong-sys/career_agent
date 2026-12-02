import { expect, it } from 'vitest';
import { assessResumeMatch } from '@fastgpt/service/core/jobSearch/resume/assessment';
import {
  MatchResultSchema,
  type MatchEvidence,
  type MatchResult
} from '@fastgpt/global/core/jobSearch/resume/type';

const unit = (id: string, text = '熟悉 Python 岗位开发。'): MatchEvidence => ({
  id,
  kind: 'job',
  collectionId: '507f1f77bcf86cd799439001',
  title: '测试岗位',
  text
});
const row = (
  evidence: MatchEvidence,
  status: 'supported' | 'partial' | 'not_found'
): MatchResult['items'][number] => ({
  requirement: evidence.text,
  status,
  explanation: '已核对原文',
  jobEvidence: [evidence],
  resumeEvidence: []
});
it('uses all retrieved requirements as denominator instead of only model-selected matches', () => {
  const a = unit('J1'),
    b = unit('J2');
  const report = assessResumeMatch({ items: [row(a, 'supported')], evidence: [a, b] })!;
  expect(report.score).toBe(50);
  expect(report.evaluated).toBe(1);
  expect(report.level).toBe('needs_review');
  expect(report.criteria[1].status).toBe('unassessed');
});
it('does not inflate a score through repeated or conflicting judgments', () => {
  const a = unit('J1'),
    b = unit('J2');
  const report = assessResumeMatch({
    items: [row(a, 'supported'), row(a, 'supported'), row(a, 'partial'), row(b, 'not_found')],
    evidence: [a, a, b]
  })!;
  expect(report.criteria).toHaveLength(2);
  expect(report.score).toBe(25);
  expect(report.level).toBe('low_fit');
});
it.each([
  { statuses: ['supported', 'supported'], score: 100, level: 'good_fit' },
  { statuses: ['supported', 'partial'], score: 75, level: 'partial_fit' },
  { statuses: ['not_found', 'partial'], score: 25, level: 'low_fit' }
] as const)(
  'computes an explainable score and recommendation (%j)',
  ({ statuses, score, level }) => {
    const evidence = [unit('J1'), unit('J2')];
    const report = assessResumeMatch({
      evidence,
      items: evidence.map((e, i) => row(e, statuses[i]))
    })!;
    expect(report.score).toBe(score);
    expect(report.level).toBe(level);
    expect(report.recommendation.length).toBeGreaterThan(10);
    expect(report.actions.length).toBeGreaterThan(0);
  }
);
it('prioritizes unverified eligibility over a high technical evidence score', () => {
  const evidence = [unit('J1'), unit('J2'), unit('J3'), unit('J4', '仅限2027届本科毕业生。')];
  const report = assessResumeMatch({
    evidence,
    items: evidence.map((e, i) => row(e, i === 3 ? 'partial' : 'supported'))
  })!;
  expect(report.score).toBe(88);
  expect(report.level).toBe('needs_review');
  expect(report.actions[0].evidenceId).toBe('J4');
  expect(report.recommendation).toContain('先核实');
});
it.each(['硕士学历优先，熟悉 RAG 开发。', '2027届毕业生优先，至少2年项目经验优先。'])(
  'does not turn preferred qualifications into mandatory gates (%s)',
  (text) => {
    const evidence = [unit('J1', text)];
    const report = assessResumeMatch({ evidence, items: [row(evidence[0], 'partial')] })!;
    expect(report.criteria[0].hardRequirement).toBe(false);
    expect(report.level).toBe('partial_fit');
  }
);
it('does not manufacture zero points when no valid assessment was produced', () => {
  expect(assessResumeMatch({ items: [], evidence: [unit('J1')] })).toBeUndefined();
});
it('reads old reports without inventing a score', () => {
  const report = MatchResultSchema.parse({
    status: 'completed',
    summary: '旧结果',
    items: [],
    recall: { job: 1, resume: 1 }
  });
  expect(report.assessment).toBeUndefined();
});
