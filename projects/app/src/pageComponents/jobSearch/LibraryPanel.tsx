import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  Alert,
  AlertIcon,
  Box,
  Button,
  Checkbox,
  Flex,
  FormControl,
  FormLabel,
  Heading,
  Input,
  Link,
  Select,
  Stack,
  Text,
  Textarea
} from '@chakra-ui/react';
import { GET, POST } from '@/web/common/api/request';
import { getErrText } from '@fastgpt/global/common/error/utils';
import { useUserStore } from '@/web/support/user/useUserStore';
import {
  JobLibrarySetupSchema,
  JobLibraryListResultSchema,
  JobLibraryImportResultSchema,
  JobLibraryAnswerSchema,
  type JobLibrarySetup,
  type JobLibraryListResult,
  type JobLibraryImportResult,
  type JobLibraryAnswer
} from '@fastgpt/global/core/jobSearch/library/type';
import type { JobKnowledgeMeta } from '@fastgpt/global/core/jobSearch/rag/type';
import type { JobListing } from '@fastgpt/global/core/jobSearch/type';
import type { DatasetListItemType } from '@fastgpt/global/core/dataset/type';

/** 永久岗位库入口：原生 Dataset 存储、索引与权限；选择/切换库时清除旧答案并取消迟到请求。 */
export function JobLibraryPanel({
  knowledge,
  jobs
}: {
  knowledge?: JobKnowledgeMeta;
  jobs: JobListing[];
}) {
  const { userInfo } = useUserStore();
  const [setup, setSetup] = useState<JobLibrarySetup>();
  const [libraries, setLibraries] = useState<DatasetListItemType[]>([]);
  const [datasetId, setDatasetId] = useState('');
  const [name, setName] = useState('我的岗位知识库');
  const [documents, setDocuments] = useState<JobLibraryListResult>();
  const [page, setPage] = useState(1);
  const [selected, setSelected] = useState<string[]>([]);
  const [imported, setImported] = useState<JobLibraryImportResult>();
  const [selectionKnowledgeId, setSelectionKnowledgeId] = useState(knowledge?.id);
  const [question, setQuestion] = useState('');
  const [answer, setAnswer] = useState<JobLibraryAnswer>();
  const [busy, setBusy] = useState('');
  const [error, setError] = useState('');
  const request = useRef<AbortController>();
  const generation = useRef(0);
  const tmbId = userInfo?.team.tmbId;
  const candidates = (
    knowledge?.jobIds
      ? jobs.filter((job) => knowledge.jobIds!.includes(job.id))
      : jobs.slice(0, knowledge?.jobCount ?? 0)
  ).filter((job) => job.detailLevel !== 'summary');
  // 快照改变时在本次渲染中重置选择，避免先展示上一批岗位的导入结果。
  if (selectionKnowledgeId !== knowledge?.id) {
    setSelectionKnowledgeId(knowledge?.id);
    setSelected([]);
    setImported(undefined);
  }
  useEffect(() => () => request.current?.abort(), []);
  const fetchLibraries = useCallback(
    async (controller: AbortController) => {
      const response = await POST<{ list: DatasetListItemType[] }>(
        '/core/dataset/listV2',
        {
          pageNum: 1,
          pageSize: 100,
          type: 'dataset',
          tmbIds: tmbId ? [tmbId] : undefined
        },
        { cancelToken: controller }
      );
      return response.list.filter((item) => item.tmbId === tmbId && item.type === 'dataset');
    },
    [tmbId]
  );
  const loadLibraries = async (controller: AbortController) => {
    const own = await fetchLibraries(controller);
    if (!controller.signal.aborted) setLibraries(own);
    return own;
  };
  useEffect(() => {
    let active = true;
    const controller = new AbortController();
    GET('/core/jobSearch/library/setup')
      .then((value) => {
        if (active) setSetup(JobLibrarySetupSchema.parse(value));
      })
      .catch((cause) => {
        if (active) setError(getErrText(cause, '模型状态读取失败'));
      });
    fetchLibraries(controller)
      .then((own) => {
        if (active) setLibraries(own);
      })
      .catch((cause) => {
        if (active) setError(getErrText(cause, '知识库列表读取失败'));
      });
    return () => {
      active = false;
      controller.abort();
    };
  }, [fetchLibraries]);
  const perform = async (label: string, fn: (controller: AbortController) => Promise<void>) => {
    if (request.current) return;
    const controller = new AbortController();
    const token = ++generation.current;
    request.current = controller;
    setBusy(label);
    setError('');
    try {
      await fn(controller);
    } catch (cause) {
      if (!controller.signal.aborted && generation.current === token)
        setError(getErrText(cause, '操作未完成，请重试'));
    } finally {
      if (request.current === controller) {
        request.current = undefined;
        setBusy('');
      }
    }
  };
  const changeLibrary = (id: string) => {
    request.current?.abort();
    request.current = undefined;
    generation.current++;
    setBusy('');
    setDatasetId(id);
    setDocuments(undefined);
    setAnswer(undefined);
    setImported(undefined);
    setPage(1);
    if (id) void perform('读取归档', (signal) => loadDocuments(id, 1, signal));
  };
  const loadDocuments = async (id: string, nextPage: number, signal: AbortController) => {
    const value = await POST(
      '/core/jobSearch/library/list',
      { datasetId: id, page: nextPage, pageSize: 20 },
      { cancelToken: signal, timeout: 30000 }
    );
    if (!signal.signal.aborted) {
      setDocuments(JobLibraryListResultSchema.parse(value));
      setPage(nextPage);
    }
  };
  return (
    <Stack spacing={5}>
      <Box bg="blue.50" p={5} borderRadius="lg">
        <Heading size="sm">永久岗位知识库</Heading>
        <Text mt={2}>
          归档岗位保存在 FastGPT
          原生知识库中，刷新页面或8小时快照过期后仍可查询。全文与向量索引由平台处理；创建文档不等于索引完成。
        </Text>
        {!setup?.ready && (
          <Flex mt={3} align="center" gap={3}>
            <Text>需要先登记现有本地模型。</Text>
            {setup?.canInitialize && (
              <Button
                size="sm"
                isDisabled={!!busy}
                onClick={() =>
                  perform('登记本地模型', async (signal) => {
                    const value = await POST('/core/jobSearch/library/setup', undefined, {
                      cancelToken: signal,
                      timeout: 60000
                    });
                    if (!signal.signal.aborted) setSetup(JobLibrarySetupSchema.parse(value));
                  })
                }
              >
                登记本地知识库模型
              </Button>
            )}
          </Flex>
        )}
        <Flex mt={4} gap={3} wrap="wrap">
          <Select
            aria-label="选择岗位知识库"
            value={datasetId}
            maxW="400px"
            isDisabled={!!busy}
            placeholder="选择本人创建的知识库"
            onChange={(event) => changeLibrary(event.target.value)}
          >
            {libraries.map((item) => (
              <option key={item._id} value={item._id}>
                {item.name}
              </option>
            ))}
          </Select>
          <Button
            size="sm"
            isDisabled={!!busy}
            onClick={() =>
              perform('刷新知识库', async (signal) => {
                await loadLibraries(signal);
              })
            }
          >
            刷新知识库列表
          </Button>
        </Flex>
        <Flex mt={3} gap={3} wrap="wrap">
          <Input
            aria-label="新知识库名称"
            value={name}
            maxW="300px"
            maxLength={50}
            onChange={(event) => setName(event.target.value)}
          />
          <Button
            isDisabled={!setup?.ready || !!busy || !name.trim()}
            onClick={() =>
              perform('创建知识库', async (signal) => {
                const id = await POST<string>(
                  '/core/dataset/create',
                  {
                    name: name.trim(),
                    intro: '归档已核实岗位；来源内容保留原文，不代表企业已确认在招。',
                    type: 'dataset',
                    vectorModelId: setup?.vectorModelId,
                    agentModelId: setup?.agentModelId
                  },
                  { cancelToken: signal, timeout: 60000 }
                );
                if (signal.signal.aborted) return;
                await loadLibraries(signal);
                if (signal.signal.aborted) return;
                changeLibrary(id);
              })
            }
          >
            创建岗位知识库
          </Button>
        </Flex>
        {datasetId && (
          <Link
            display="inline-block"
            mt={3}
            href={`/dataset/detail?datasetId=${encodeURIComponent(datasetId)}`}
            color="blue.600"
          >
            打开原生知识库，查看索引状态与失败任务
          </Link>
        )}
      </Box>
      {error && (
        <Alert status="error">
          <AlertIcon />
          {error}
        </Alert>
      )}
      {busy && (
        <Flex align="center" gap={3}>
          <Text>正在{busy}…</Text>
          <Button
            size="sm"
            onClick={() => {
              request.current?.abort();
              request.current = undefined;
              generation.current++;
              setBusy('');
            }}
          >
            取消等待
          </Button>
        </Flex>
      )}
      <Box borderWidth="1px" borderRadius="lg" p={5}>
        <Heading size="sm">归档本批已核实岗位</Heading>
        <Text mt={2} fontSize="sm">
          仅归档最近一批最多20条；重复内容跳过，来源内容变化会提示核对，不覆盖原归档或用户编辑。
        </Text>
        {!knowledge ? (
          <Text mt={3}>先在“找岗位”完成查询。</Text>
        ) : (
          <Stack mt={3}>
            {candidates.map((job) => (
              <Checkbox
                key={job.id}
                isDisabled={!!busy}
                isChecked={selected.includes(job.id)}
                onChange={(event) =>
                  setSelected((ids) =>
                    event.target.checked ? [...ids, job.id] : ids.filter((id) => id !== job.id)
                  )
                }
              >
                {job.title} · {job.company} · {job.city}
              </Checkbox>
            ))}
            <Flex gap={3}>
              <Button
                size="sm"
                isDisabled={!!busy}
                onClick={() => setSelected(candidates.map((job) => job.id))}
              >
                选择本批岗位
              </Button>
              <Button
                size="sm"
                colorScheme="blue"
                isDisabled={!datasetId || !selected.length || !!busy}
                onClick={() =>
                  perform('归档岗位', async (signal) => {
                    const value = await POST(
                      '/core/jobSearch/library/import',
                      { datasetId, knowledgeId: knowledge.id, jobIds: selected },
                      { cancelToken: signal, timeout: 130000 }
                    );
                    if (signal.signal.aborted) return;
                    setImported(JobLibraryImportResultSchema.parse(value));
                    await loadDocuments(datasetId, 1, signal);
                  })
                }
              >
                归档所选岗位
              </Button>
            </Flex>
          </Stack>
        )}
        {imported?.items.map((item) => (
          <Text key={item.jobId} mt={2} fontSize="sm">
            {item.title}：{item.message}
          </Text>
        ))}
      </Box>
      <Box borderWidth="1px" borderRadius="lg" p={5}>
        <Heading size="sm">已归档岗位（{documents?.total ?? 0}）</Heading>
        <Flex mt={3} gap={3}>
          <Button
            size="sm"
            isDisabled={!datasetId || !!busy}
            onClick={() => perform('刷新归档', (signal) => loadDocuments(datasetId, page, signal))}
          >
            刷新归档
          </Button>
          <Button
            size="sm"
            isDisabled={!datasetId || page <= 1 || !!busy}
            onClick={() =>
              perform('读取归档', (signal) => loadDocuments(datasetId, page - 1, signal))
            }
          >
            上一页
          </Button>
          <Button
            size="sm"
            isDisabled={!documents || page * 20 >= documents.total || !!busy}
            onClick={() =>
              perform('读取归档', (signal) => loadDocuments(datasetId, page + 1, signal))
            }
          >
            下一页
          </Button>
        </Flex>
        {documents?.items.map((item) => (
          <Box key={item.collectionId} mt={3} p={3} bg="gray.50" borderRadius="md">
            <Text fontWeight="bold">
              {item.job.title} · {item.job.company}
            </Text>
            <Text fontSize="sm">
              {item.job.city} · {item.job.salary || '薪资未注明'} · 归档于{' '}
              {new Date(item.archivedAt).toLocaleString()}
            </Text>
            <Link href={item.job.url} isExternal color="blue.600">
              岗位原文
            </Link>
          </Box>
        ))}
      </Box>
      <Box
        as="form"
        borderWidth="1px"
        borderRadius="lg"
        p={5}
        onSubmit={(event: React.FormEvent) => {
          event.preventDefault();
          if (!datasetId || question.trim().length < 2) return;
          setAnswer(undefined);
          void perform('检索知识库', async (signal) => {
            const value = await POST(
              '/core/jobSearch/library/ask',
              { datasetId, question },
              { cancelToken: signal, timeout: 130000 }
            );
            if (!signal.signal.aborted) setAnswer(JobLibraryAnswerSchema.parse(value));
          });
        }}
      >
        <Heading size="sm">跨批次知识库问答</Heading>
        <FormControl mt={3}>
          <FormLabel htmlFor="job-library-question">根据已归档岗位提问</FormLabel>
          <Textarea
            id="job-library-question"
            value={question}
            maxLength={800}
            onChange={(event) => setQuestion(event.target.value)}
            placeholder="哪些岗位要求 Python 或 RAG？"
          />
        </FormControl>
        <Button
          mt={3}
          type="submit"
          colorScheme="blue"
          isDisabled={!datasetId || question.trim().length < 2 || !!busy}
        >
          检索知识库并回答
        </Button>
        {answer && (
          <Box mt={4}>
            <Text fontWeight="bold">
              {answer.status === 'answered'
                ? '基于知识库证据回答'
                : answer.status === 'extractive'
                  ? '仅展示召回原文'
                  : '证据不足'}
            </Text>
            <Text mt={2} whiteSpace="pre-wrap">
              {answer.answer}
            </Text>
            <Text fontSize="sm" mt={2}>
              原生检索模式：{answer.searchMode} · 匹配片段 {answer.recallCount} 条 ·{' '}
              {Math.round(answer.durationMs)} ms
            </Text>
            {answer.points.map((point, index) => (
              <Box key={index} mt={3}>
                <Text>{point.text}</Text>
                {point.citations.map((cite, index) => (
                  <Box key={index} mt={2} pl={3} borderLeftWidth="3px">
                    <Text whiteSpace="pre-wrap" fontSize="sm">
                      {cite.quote}
                    </Text>
                    <Link href={cite.url} isExternal color="blue.600">
                      {cite.title} · {cite.company}
                    </Link>
                  </Box>
                ))}
              </Box>
            ))}
            {answer.warnings.map((warning, index) => (
              <Text key={index} mt={2} color="orange.700">
                {warning}
              </Text>
            ))}
          </Box>
        )}
      </Box>
    </Stack>
  );
}
