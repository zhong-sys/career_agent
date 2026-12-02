import {
  FlowNodeInputTypeEnum,
  FlowNodeOutputTypeEnum,
  FlowNodeTypeEnum
} from '../../node/constant';
import { FlowNodeTemplateTypeEnum, WorkflowIOValueTypeEnum } from '../../constants';
import type { FlowNodeTemplateType } from '../../type/node';

/** 本机岗位 RAG 的三个阶段复用同一节点类型，通过阶段设置在画布中组合。 */
export const JobKnowledgeNode: FlowNodeTemplateType = {
  id: FlowNodeTypeEnum.jobKnowledge,
  flowNodeType: FlowNodeTypeEnum.jobKnowledge,
  templateType: FlowNodeTemplateTypeEnum.tools,
  name: '岗位 RAG 阶段',
  intro: '规划、混合检索或引用生成；仅访问运行人本人的岗位快照。',
  avatar: 'core/workflow/template/datasetSearch',
  colorSchema: 'blue',
  showSourceHandle: true,
  showTargetHandle: true,
  showStatus: true,
  inputs: [
    {
      key: 'stage',
      label: '执行阶段',
      value: 'plan',
      valueType: WorkflowIOValueTypeEnum.string,
      renderTypeList: [FlowNodeInputTypeEnum.select],
      required: true,
      list: [
        { label: '问题规划', value: 'plan' },
        { label: '混合检索与重排', value: 'retrieve' },
        { label: '生成与引用校验', value: 'answer' }
      ]
    },
    {
      key: 'knowledgeId',
      label: '岗位快照 ID（规划阶段）',
      valueType: WorkflowIOValueTypeEnum.string,
      renderTypeList: [FlowNodeInputTypeEnum.input, FlowNodeInputTypeEnum.reference]
    },
    {
      key: 'question',
      label: '用户问题（规划阶段）',
      valueType: WorkflowIOValueTypeEnum.string,
      renderTypeList: [FlowNodeInputTypeEnum.reference, FlowNodeInputTypeEnum.textarea]
    },
    {
      key: 'state',
      label: '上一阶段凭据（检索 / 生成阶段）',
      valueType: WorkflowIOValueTypeEnum.string,
      renderTypeList: [FlowNodeInputTypeEnum.reference]
    }
  ],
  outputs: [
    {
      id: 'state',
      key: 'state',
      label: '下一阶段凭据',
      type: FlowNodeOutputTypeEnum.static,
      valueType: WorkflowIOValueTypeEnum.string
    },
    {
      id: 'answer',
      key: 'answer',
      label: '带引用的回答',
      type: FlowNodeOutputTypeEnum.static,
      valueType: WorkflowIOValueTypeEnum.string
    },
    {
      id: 'status',
      key: 'status',
      label: '问答状态',
      type: FlowNodeOutputTypeEnum.static,
      valueType: WorkflowIOValueTypeEnum.string
    },
    {
      id: 'result',
      key: 'result',
      label: '结构化问答结果',
      type: FlowNodeOutputTypeEnum.static,
      valueType: WorkflowIOValueTypeEnum.object
    }
  ]
};
