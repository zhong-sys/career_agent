import { createJobKnowledgeWorkflow } from '../rag/workflow';
import { JobResumeMatchNode } from '../../workflow/template/system/jobResumeMatch';

/** 直接执行该五节点图，阶段正文留在服务端请求上下文，输出只包含状态。 */
export function createResumeMatchWorkflow() {
  const graph = createJobKnowledgeWorkflow('');
  const stages = ['retrieve', 'analyze', 'validate'];
  const names = ['双库证据检索', '简历岗位结构化匹配', '双侧引用校验'];
  stages.forEach((stage, index) => {
    const old = graph.nodes[index + 1];
    graph.nodes[index + 1] = {
      ...structuredClone(JobResumeMatchNode),
      nodeId: old.nodeId,
      position: old.position,
      name: names[index],
      inputs: JobResumeMatchNode.inputs.map((input) => ({
        ...structuredClone(input),
        value: stage
      }))
    };
  });
  return graph;
}
