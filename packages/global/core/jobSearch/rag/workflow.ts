import { JobKnowledgeNode } from '../../workflow/template/system/jobKnowledge';
import { WorkflowStart } from '../../workflow/template/system/workflowStart';
import { AssignedAnswerModule } from '../../workflow/template/system/assignedAnswer';
import { StoreNodeItemTypeSchema, type StoreNodeItemType } from '../../workflow/type/node';
import type { StoreEdgeItemType } from '../../workflow/type/edge';
import { FlowNodeInputTypeEnum } from '../../workflow/node/constant';
import { NodeInputKeyEnum, NodeOutputKeyEnum } from '../../workflow/constants';

/** 页面运行与导出的原生工作流共用一份图定义，不存在展示图与执行图两套逻辑。 */
export function createJobKnowledgeWorkflow(knowledgeId: string): {
  nodes: StoreNodeItemType[];
  edges: StoreEdgeItemType[];
} {
  const start = StoreNodeItemTypeSchema.parse({
    ...structuredClone(WorkflowStart),
    nodeId: 'job-start',
    name: '用户问题',
    position: { x: 0, y: 100 }
  });
  const stages = ['plan', 'retrieve', 'answer'] as const;
  const names = ['问题规划与岗位范围', '混合检索与模型重排', '证据生成与引用校验'];
  const nodes: StoreNodeItemType[] = [start];
  stages.forEach((stage, index) => {
    const node = StoreNodeItemTypeSchema.parse({
      ...structuredClone(JobKnowledgeNode),
      nodeId: `job-${stage}`,
      name: names[index],
      position: { x: 800 * (index + 1), y: 100 }
    });
    for (const input of node.inputs) {
      if (input.key === 'stage') input.value = stage;
      if (stage === 'plan' && input.key === 'knowledgeId') input.value = knowledgeId;
      if (stage === 'plan' && input.key === 'question') {
        input.value = ['job-start', NodeOutputKeyEnum.userChatInput];
        input.renderTypeList = [FlowNodeInputTypeEnum.reference];
      }
      if (stage !== 'plan' && input.key === 'state') {
        input.value = [`job-${stages[index - 1]}`, 'state'];
        input.renderTypeList = [FlowNodeInputTypeEnum.reference];
      }
    }
    nodes.push(node);
  });
  const reply = StoreNodeItemTypeSchema.parse({
    ...structuredClone(AssignedAnswerModule),
    nodeId: 'job-reply',
    name: '回复用户',
    position: { x: 3200, y: 100 }
  });
  const text = reply.inputs.find((input) => input.key === NodeInputKeyEnum.answerText)!;
  text.value = ['job-answer', 'answer'];
  text.renderTypeList = [FlowNodeInputTypeEnum.reference];
  nodes.push(reply);
  const edges = nodes.slice(1).map((node, index) => ({
    source: nodes[index].nodeId,
    target: node.nodeId,
    sourceHandle: `${nodes[index].nodeId}-source-right`,
    targetHandle: `${node.nodeId}-target-left`
  }));
  return { nodes, edges };
}
