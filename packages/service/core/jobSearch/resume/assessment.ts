import type {
  MatchAssessment,
  MatchEvidence,
  MatchResult
} from '@fastgpt/global/core/jobSearch/resume/type';

/** 按真实要求ID计算证据分；漏评和未核实的门槛优先于推荐投递，不把分数解释为录用概率。 */
export function assessResumeMatch({
  items,
  evidence
}: {
  items: MatchResult['items'];
  evidence: MatchEvidence[];
}): MatchAssessment | undefined {
  if (!items.length) return;
  const weights = { supported: 1, partial: 0.5, not_found: 0, unassessed: 0 };
  const requirements = [
    ...new Map(
      evidence.filter((unit) => unit.kind === 'job').map((unit) => [unit.id, unit])
    ).values()
  ];
  if (!requirements.length) return;
  const criteria = requirements.map((unit) => {
    const judgments = items.filter((item) => item.jobEvidence.some((cite) => cite.id === unit.id));
    const status: MatchAssessment['criteria'][number]['status'] = judgments.length
      ? judgments.reduce(
          (lowest, item) => (weights[item.status] < weights[lowest] ? item.status : lowest),
          judgments[0].status
        )
      : 'unassessed';
    const hardRequirement = unit.text
      .split(/[，,；;。]/)
      .some(
        (clause) =>
          /必须|硬性|仅限/.test(clause) ||
          (/[12]\d{3}届|应届|至少\s*\d+\s*年|学历|本科|硕士|博士|大专|毕业|\d+\s*年以上.*经验|工作经验/.test(
            clause
          ) &&
            !/优先|加分|preferred|bonus/i.test(clause))
      );
    return { evidence: unit, status, hardRequirement };
  });
  const evaluated = criteria.filter((item) => item.status !== 'unassessed').length;
  if (!evaluated) return;
  const score = Math.round(
    (100 * criteria.reduce((sum, item) => sum + weights[item.status], 0)) / criteria.length
  );
  const level = criteria.some(
    (item) => item.status === 'unassessed' || (item.hardRequirement && item.status !== 'supported')
  )
    ? 'needs_review'
    : score >= 80
      ? 'good_fit'
      : score >= 50
        ? 'partial_fit'
        : 'low_fit';
  const recommendation = {
    good_fit: '当前简历证据与本次识别的岗位要求较吻合，建议投递，并准备引用项目的实现过程和结果。',
    partial_fit: '当前资料部分符合，建议先补充相关真实经历、针对主要缺口准备，再投递。',
    low_fit:
      '当前简历证据匹配较弱，建议先补齐最关键的项目或技能证据；这不等于你实际不具备相关能力。',
    needs_review:
      '先核实未确认的硬性条件或未评估要求，再决定是否投递；当前分数不能证明已满足岗位门槛。'
  }[level];
  const pending = criteria
    .filter((item) => item.status !== 'supported')
    .sort(
      (a, b) =>
        Number(b.hardRequirement) - Number(a.hardRequirement) ||
        weights[a.status] - weights[b.status]
    );
  const actions = (pending.length ? pending : criteria.slice(0, 1)).slice(0, 3).map((item) => ({
    evidenceId: item.evidence.id,
    text:
      item.hardRequirement && item.status !== 'supported'
        ? `先核实条件：${item.evidence.text} 对照自己的学历、届别或经历核实，只补充可证明的真实信息。`
        : item.status === 'unassessed'
          ? `补充评估：${item.evidence.text} 本次尚未形成有效判断，请核对原文并重新匹配。`
          : item.status === 'supported'
            ? `准备面试说明：${item.evidence.text} 结合所引用项目，说明你的职责、实现方案和实际结果。`
            : `优先补充证据：${item.evidence.text} 已做过则补充技术方案与实际结果；尚未实践则围绕这条要求完成可展示的小项目。`
  }));
  return { score, level, recommendation, evaluated, criteria, actions };
}
