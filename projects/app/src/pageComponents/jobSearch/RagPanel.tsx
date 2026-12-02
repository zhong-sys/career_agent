import React, { useEffect, useRef, useState } from 'react';
import {
  Alert,
  AlertIcon,
  Badge,
  Box,
  Button,
  Flex,
  FormControl,
  FormLabel,
  Heading,
  Link,
  Stack,
  Table,
  Tbody,
  Td,
  Text,
  Textarea,
  Th,
  Thead,
  Tr
} from '@chakra-ui/react';
import { POST } from '@/web/common/api/request';
import { getErrText } from '@fastgpt/global/common/error/utils';
import { createJobKnowledgeWorkflow } from '@fastgpt/global/core/jobSearch/rag/workflow';
import { AppTypeEnum } from '@fastgpt/global/core/app/constants';
import {
  AskJobKnowledgeInputSchema,
  AskJobKnowledgeResultSchema,
  type JobKnowledgeMeta,
  type AskJobKnowledgeResult
} from '@fastgpt/global/core/jobSearch/rag/type';

/** 本批岗位的证据问答；引用、召回与工具记录可核对，取消或切换快照后迟到响应不能覆盖新状态。 */
export function JobRagPanel({ knowledge }: { knowledge?: JobKnowledgeMeta }) {
  const [question, setQuestion] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [creatingWorkflow, setCreatingWorkflow] = useState(false);
  const [workflowAppId, setWorkflowAppId] = useState<string>();
  const [turns, setTurns] = useState<{ question: string; result: AskJobKnowledgeResult }[]>([]);
  const request = useRef<AbortController>();
  const createWorkflow = async () => {
    if (!knowledge || creatingWorkflow) return;
    setCreatingWorkflow(true);
    setError('');
    try {
      const graph = createJobKnowledgeWorkflow(knowledge.id);
      const id = await POST<string>('/core/app/create', {
        name: '求职助手 · 岗位 RAG 工作流',
        type: AppTypeEnum.workflow,
        intro:
          '用户问题 → 范围规划 → 混合检索与重排 → 引用校验 → 回复。快照仅属于创建者，有效期8小时。',
        ...graph,
        chatConfig: {}
      });
      setWorkflowAppId(id);
    } catch (cause) {
      setError(getErrText(cause, '工作流创建失败，请检查应用创建权限。'));
    } finally {
      setCreatingWorkflow(false);
    }
  };
  useEffect(
    () => () => {
      request.current?.abort();
      request.current = undefined;
    },
    []
  );
  const cancel = () => {
    request.current?.abort();
    request.current = undefined;
    setBusy(false);
  };
  const ask = async (event: React.FormEvent) => {
    event.preventDefault();
    if (request.current || !knowledge) return;
    const parsed = AskJobKnowledgeInputSchema.safeParse({ knowledgeId: knowledge.id, question });
    if (!parsed.success) {
      setError('请输入2～800字的岗位问题。');
      return;
    }
    const controller = new AbortController();
    request.current = controller;
    setBusy(true);
    setError('');
    try {
      const raw = await POST<unknown>('/core/jobSearch/ask', parsed.data, {
        timeout: 170000,
        cancelToken: controller
      });
      const result = AskJobKnowledgeResultSchema.parse(raw);
      if (request.current !== controller || controller.signal.aborted) return;
      setTurns((previous) => [...previous, { question: parsed.data.question, result }].slice(-6));
      setQuestion('');
    } catch (cause) {
      if (request.current === controller && !controller.signal.aborted)
        setError(getErrText(cause, '证据问答未完成，请重试。'));
    } finally {
      if (request.current === controller) {
        request.current = undefined;
        setBusy(false);
      }
    }
  };
  if (!knowledge)
    return (
      <Alert status="info">
        <AlertIcon />
        先在“找岗位”完成一次检索，工具会用已核实的岗位建立本批知识快照。
      </Alert>
    );
  return (
    <Stack spacing={5}>
      <Box bg="blue.50" p={5} borderRadius="lg">
        <Heading size="sm">本批岗位知识问答</Heading>
        <Text mt={2} fontSize="sm">
          由 FastGPT 原生工作流执行：用户问题 → 规划 → 检索重排 → 引用生成 → 回复。
        </Text>
        <Button
          mt={3}
          size="sm"
          onClick={createWorkflow}
          isLoading={creatingWorkflow}
          isDisabled={!!workflowAppId}
        >
          创建可编辑工作流
        </Button>
        {workflowAppId && (
          <Link
            ml={3}
            href={`/job-assistant/workflow?appId=${encodeURIComponent(workflowAppId)}`}
            color="blue.600"
          >
            打开原生工作流画布
          </Link>
        )}
        <Text mt={2} fontSize="xs">
          创建后可在画布保存、调试；快照过期后需替换规划节点的快照
          ID。分享应用不会授予他人访问你的岗位快照。
        </Text>
        <Box as="details" mt={2} fontSize="xs">
          <Box as="summary" cursor="pointer">
            更新已有工作流的快照
          </Box>
          <Text mt={2}>
            重新查找岗位后，将此 ID 填入画布中规划节点的“岗位快照 ID”字段，再从用户问题节点运行。
          </Text>
          <Box as="code" display="block" mt={2} userSelect="all">
            {knowledge.id}
          </Box>
        </Box>
        <Text mt={2}>
          仅依据最近一批 {knowledge.jobCount} 条岗位、{knowledge.chunkCount}{' '}
          个原文块回答。翻页或重新查询后使用新的快照。
        </Text>
        <Text mt={2} fontSize="sm">
          索引有效至 {new Date(knowledge.expiresAt).toLocaleString()}
          ；最近两轮问答用于理解指代，事实仍来自岗位原文。
        </Text>
        {knowledge.truncated && (
          <Text mt={2} color="orange.700">
            本批内容超过索引上限，部分岗位或长文尾部未参与问答。
          </Text>
        )}
      </Box>
      <Box as="form" onSubmit={ask} bg="white" p={5} borderRadius="lg" borderWidth="1px">
        <FormControl>
          <FormLabel htmlFor="job-rag-question">想了解这些岗位的什么信息？</FormLabel>
          <Textarea
            id="job-rag-question"
            value={question}
            onChange={(event) => setQuestion(event.target.value)}
            placeholder="例如：哪些岗位要求 Python 或 RAG？比较前两个岗位的技能要求。"
            maxLength={800}
            isDisabled={busy}
          />
        </FormControl>
        <Flex gap={2} mt={3} wrap="wrap">
          {[
            '哪些岗位要求 Python 或 RAG？',
            '比较前两个岗位的技能要求',
            '这些岗位的实习安排有什么差异？'
          ].map((value) => (
            <Button
              key={value}
              size="sm"
              variant="outline"
              isDisabled={busy}
              onClick={() => setQuestion(value)}
            >
              {value}
            </Button>
          ))}
        </Flex>
        <Flex gap={3} mt={4}>
          <Button
            colorScheme="blue"
            type="submit"
            isLoading={busy}
            loadingText="检索证据并生成回答"
          >
            基于岗位证据回答
          </Button>
          {busy && <Button onClick={cancel}>取消问答</Button>}
        </Flex>
        <Text mt={3} fontSize="sm" color="gray.600">
          首次问答会构建本地向量索引。证据不足时明确说明，模型不可用时标明仅展示原文。
        </Text>
      </Box>
      {error && (
        <Alert status="error">
          <AlertIcon />
          {error}
        </Alert>
      )}
      {turns.map((turn, index) => (
        <Box key={`${index}:${turn.question}`} bg="white" p={5} borderWidth="1px" borderRadius="lg">
          <Heading size="sm">问：{turn.question}</Heading>
          <Flex mt={3} gap={2} wrap="wrap">
            <Badge colorScheme={turn.result.retrieval.mode === 'hybrid' ? 'green' : 'orange'}>
              {turn.result.retrieval.mode === 'hybrid' ? '真实向量 + 关键词检索' : '仅关键词检索'}
            </Badge>
            <Badge>{turn.result.retrieval.reranked ? '已由模型重排' : '采用召回排序'}</Badge>
            <Badge>
              {turn.result.status === 'answered'
                ? '引用已校验'
                : turn.result.status === 'extractive'
                  ? '原文摘录'
                  : turn.result.status === 'clarify'
                    ? '需要明确问题'
                    : '证据不足'}
            </Badge>
          </Flex>
          {!turn.result.points.length && (
            <Text mt={4} whiteSpace="pre-wrap">
              {turn.result.answer}
            </Text>
          )}
          {turn.result.points.map((point, pointIndex) => (
            <Box key={pointIndex} mt={4}>
              <Text fontWeight="medium">{point.text}</Text>
              {point.citations.map((citation, citationIndex) => (
                <Box
                  key={`${citation.chunkId}:${citationIndex}`}
                  mt={2}
                  p={3}
                  bg="gray.50"
                  borderLeftWidth="3px"
                  borderColor="blue.300"
                >
                  <Text fontSize="sm" whiteSpace="pre-wrap">
                    “{citation.quote}”
                  </Text>
                  <Link href={citation.url} isExternal color="blue.600" fontSize="sm">
                    证据：{citation.company} · {citation.title}
                  </Link>
                </Box>
              ))}
            </Box>
          ))}
          {turn.result.warnings.map((warning) => (
            <Text mt={3} key={warning} color="orange.700" fontSize="sm">
              {warning}
            </Text>
          ))}
          <Box as="details" mt={4}>
            <Box as="summary" cursor="pointer">
              查看工具调用与检索记录
            </Box>
            {turn.result.workflow && (
              <Box mt={3}>
                <Text fontWeight="bold">FastGPT 原生节点执行记录</Text>
                {turn.result.workflow.nodes.map((node) => (
                  <Text key={node.nodeId} fontSize="sm">
                    {node.name}：
                    {node.status === 'success'
                      ? '成功'
                      : node.status === 'failed'
                        ? '失败'
                        : '未执行'}{' '}
                    · {Math.round(node.durationMs)} ms
                  </Text>
                ))}
              </Box>
            )}
            <Text mt={2} fontSize="sm">
              工具：{turn.result.plan.tool} · 实际检索问题：{turn.result.plan.query}
            </Text>
            <Table size="sm" mt={3}>
              <Thead>
                <Tr>
                  <Th>执行步骤</Th>
                  <Th>状态</Th>
                  <Th isNumeric>毫秒</Th>
                  <Th isNumeric>条数</Th>
                </Tr>
              </Thead>
              <Tbody>
                {turn.result.trace.map((step, stepIndex) => (
                  <Tr key={stepIndex}>
                    <Td title={step.message}>
                      {step.tool}
                      <Text fontSize="xs" color="gray.600">
                        {step.message}
                      </Text>
                    </Td>
                    <Td>
                      {step.status === 'ok'
                        ? '完成'
                        : step.status === 'fallback'
                          ? '已降级'
                          : '未执行'}
                    </Td>
                    <Td isNumeric>{step.durationMs}</Td>
                    <Td isNumeric>{step.count ?? '—'}</Td>
                  </Tr>
                ))}
              </Tbody>
            </Table>
            {turn.result.retrieval.hits.map((hit) => (
              <Box key={hit.chunkId} mt={3} fontSize="sm">
                <Text fontWeight="medium">
                  {hit.title} · 关键词 {hit.lexicalScore.toFixed(3)} · 向量{' '}
                  {hit.vectorScore?.toFixed(3) ?? '未使用'} · RRF {hit.fusionScore.toFixed(4)}
                </Text>
                <Text whiteSpace="pre-wrap" color="gray.600">
                  {hit.excerpt}
                </Text>
              </Box>
            ))}
          </Box>
        </Box>
      ))}
    </Stack>
  );
}
