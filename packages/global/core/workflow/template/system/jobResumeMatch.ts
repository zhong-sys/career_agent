import { FlowNodeInputTypeEnum, FlowNodeTypeEnum } from '../../node/constant';
import { JobKnowledgeNode } from './jobKnowledge';
import type { FlowNodeTemplateType } from '../../type/node';

/** 简历匹配仅由求职入口提供请求级资料能力，图中不携带私人正文。 */
export const JobResumeMatchNode: FlowNodeTemplateType = {
  ...JobKnowledgeNode,
  id: FlowNodeTypeEnum.jobResumeMatch,
  flowNodeType: FlowNodeTypeEnum.jobResumeMatch,
  name: '简历岗位匹配阶段',
  intro: '双库检索、匹配、引用校验；仅支持本人从求职助手入口运行。',
  inputs: [
    {
      ...JobKnowledgeNode.inputs[0],
      value: 'retrieve',
      renderTypeList: [FlowNodeInputTypeEnum.select],
      list: [
        { label: '双库检索', value: 'retrieve' },
        { label: '结构化匹配', value: 'analyze' },
        { label: '引用校验', value: 'validate' }
      ]
    }
  ],
  outputs: JobKnowledgeNode.outputs.filter(
    (output) => output.key === 'status' || output.key === 'answer'
  )
};
