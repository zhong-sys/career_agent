import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  Alert,
  AlertIcon,
  Box,
  Button,
  Checkbox,
  Flex,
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
import type { DatasetListItemType } from '@fastgpt/global/core/dataset/type';
import {
  JobLibrarySetupSchema,
  JobLibraryListResultSchema,
  type JobLibrarySetup,
  type JobLibraryListResult
} from '@fastgpt/global/core/jobSearch/library/type';
import {
  ResumeListResultSchema,
  ResumePreviewSchema,
  ResumeSaveResultSchema,
  MatchResultSchema,
  type ResumeListResult,
  type MatchResult
} from '@fastgpt/global/core/jobSearch/resume/type';

/** 用户确认后才归档；输入和报告只保留在当前页面内，切换资料或取消时丢弃旧回答。 */
export function JobResumePanel() {
  const { userInfo } = useUserStore();
  const tmbId = userInfo?.team.tmbId;
  const [libraries, setLibraries] = useState<DatasetListItemType[]>([]);
  const [setup, setSetup] = useState<JobLibrarySetup>();
  const [resumeDatasetId, setResumeDatasetId] = useState('');
  const [jobDatasetId, setJobDatasetId] = useState('');
  const [resumes, setResumes] = useState<ResumeListResult>();
  const [jobs, setJobs] = useState<JobLibraryListResult>();
  const [resumePage, setResumePage] = useState(1);
  const [jobPage, setJobPage] = useState(1);
  const [resumeCollectionId, setResumeCollectionId] = useState('');
  const [jobCollectionId, setJobCollectionId] = useState('');
  const [title, setTitle] = useState('我的简历');
  const [text, setText] = useState('');
  const [confirmed, setConfirmed] = useState(false);
  const [report, setReport] = useState<MatchResult>();
  const [busy, setBusy] = useState('');
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const request = useRef<AbortController>();
  const run = async (label: string, fn: (controller: AbortController) => Promise<void>) => {
    if (request.current) return;
    const controller = new AbortController();
    request.current = controller;
    setBusy(label);
    setError('');
    setNotice('');
    try {
      await fn(controller);
    } catch (error) {
      if (!controller.signal.aborted) setError(getErrText(error, '操作未完成'));
    } finally {
      if (request.current === controller) {
        request.current = undefined;
        setBusy('');
      }
    }
  };
  const cancel = () => {
    request.current?.abort();
    request.current = undefined;
    setBusy('');
  };
  useEffect(() => () => request.current?.abort(), []);
  const fetchLibraries = useCallback(
    async (controller: AbortController) => {
      const value = await POST<{ list: DatasetListItemType[] }>(
        '/core/dataset/listV2',
        { pageNum: 1, pageSize: 100, type: 'dataset', tmbIds: tmbId ? [tmbId] : undefined },
        { cancelToken: controller }
      );
      return value.list.filter((item) => item.tmbId === tmbId && item.type === 'dataset');
    },
    [tmbId]
  );
  const loadLibraries = async (controller: AbortController) => {
    const own = await fetchLibraries(controller);
    if (!controller.signal.aborted) setLibraries(own);
  };
  useEffect(() => {
    const controller = new AbortController();
    void Promise.all([
      fetchLibraries(controller).then((own) => {
        if (!controller.signal.aborted) setLibraries(own);
      }),
      GET('/core/jobSearch/library/setup').then((value) => {
        if (!controller.signal.aborted) setSetup(JobLibrarySetupSchema.parse(value));
      })
    ]).catch((error) => {
      if (!controller.signal.aborted) setError(getErrText(error));
    });
    return () => controller.abort();
  }, [fetchLibraries]);
  const loadResumes = async (id: string, page: number, controller: AbortController) => {
    const value = await POST(
      '/core/jobSearch/resume/list',
      { datasetId: id, page },
      { cancelToken: controller }
    );
    if (!controller.signal.aborted) {
      setResumes(ResumeListResultSchema.parse(value));
      setResumePage(page);
    }
  };
  const loadJobs = async (id: string, page: number, controller: AbortController) => {
    const value = await POST(
      '/core/jobSearch/library/list',
      { datasetId: id, page, pageSize: 20 },
      { cancelToken: controller }
    );
    if (!controller.signal.aborted) {
      setJobs(JobLibraryListResultSchema.parse(value));
      setJobPage(page);
    }
  };
  const edit = (value: string) => {
    setText(value);
    setConfirmed(false);
  };
  const selectResumeLibrary = (id: string) => {
    cancel();
    setResumeDatasetId(id);
    setResumeCollectionId('');
    setResumes(undefined);
    setReport(undefined);
    edit('');
    if (id) void run('读取简历', (controller) => loadResumes(id, 1, controller));
  };
  return (
    <Stack spacing={5}>
      <Box bg="blue.50" p={5} borderRadius="lg">
        <Heading size="sm">简历知识库与岗位匹配</Heading>
        <Text mt={2}>
          上传或粘贴简历，确认正文后保存到独立私有库。选择已归档岗位，查看证据匹配分、投递建议与改进意见。
        </Text>
        <Flex mt={3} gap={3} wrap="wrap">
          <Select
            aria-label="选择私有简历库"
            value={resumeDatasetId}
            maxW="360px"
            isDisabled={!!busy}
            placeholder="选择本人的私有简历库"
            onChange={(e) => selectResumeLibrary(e.target.value)}
          >
            {libraries
              .filter((item) => item.inheritPermission === false)
              .map((item) => (
                <option key={item._id} value={item._id}>
                  {item.name}
                </option>
              ))}
          </Select>
          <Button
            isDisabled={!!busy || !setup?.ready}
            onClick={() =>
              run('创建私有简历库', async (controller) => {
                const id = await POST<string>(
                  '/core/dataset/create',
                  {
                    name: '个人简历知识库',
                    intro: '用户确认的个人简历版本；默认不继承团队权限。',
                    type: 'dataset',
                    inheritPermission: false,
                    vectorModelId: setup?.vectorModelId,
                    agentModelId: setup?.agentModelId
                  },
                  { cancelToken: controller }
                );
                await loadLibraries(controller);
                if (!controller.signal.aborted) selectResumeLibrary(id);
              })
            }
          >
            创建私有简历库
          </Button>
          <Button isDisabled={!!busy} onClick={() => run('刷新知识库', loadLibraries)}>
            刷新知识库
          </Button>
        </Flex>
        {!setup?.ready && <Text mt={2}>请先在“岗位知识库”中登记现有本地模型。</Text>}
        {resumeDatasetId && (
          <Link
            display="inline-block"
            mt={3}
            color="blue.600"
            href={`/dataset/detail?datasetId=${resumeDatasetId}`}
          >
            查看简历索引处理状态
          </Link>
        )}
      </Box>
      {error && (
        <Alert status="error">
          <AlertIcon />
          {error}
        </Alert>
      )}
      {notice && (
        <Alert status="info">
          <AlertIcon />
          {notice}
        </Alert>
      )}
      {busy && (
        <Flex gap={3} align="center">
          <Text>正在{busy}…</Text>
          <Button size="sm" onClick={cancel}>
            取消等待
          </Button>
        </Flex>
      )}
      <Box p={5} borderWidth="1px" borderRadius="lg">
        <Heading size="sm">解析与确认</Heading>
        <Text mt={2} fontSize="sm">
          支持2MB以内的
          PDF、DOCX。仅本机提取文字，不保存原文件和照片；扫描件请转为文字后粘贴。确认前可删除姓名、电话等无需分析的信息。
        </Text>
        <Input
          mt={3}
          aria-label="上传简历文件"
          type="file"
          accept=".pdf,.docx"
          isDisabled={!!busy}
          onChange={(e) => {
            const file = e.target.files?.[0];
            e.target.value = '';
            if (!file) return;
            if (file.size > 2 * 1024 * 1024) {
              setError('文件不能超过2MB');
              return;
            }
            void run('解析简历', async (controller) => {
              const base64 = await new Promise<string>((resolve, reject) => {
                const reader = new FileReader();
                reader.onload = () => resolve(String(reader.result).split(',')[1]);
                reader.onerror = () => reject(new Error('文件读取失败'));
                reader.readAsDataURL(file);
              });
              if (controller.signal.aborted) return;
              const value = ResumePreviewSchema.parse(
                await POST(
                  '/core/jobSearch/resume/parse',
                  { filename: file.name, base64 },
                  { cancelToken: controller, timeout: 100000 }
                )
              );
              if (!controller.signal.aborted) {
                setTitle(value.title);
                edit(value.text);
              }
            });
          }}
        />
        <Input
          mt={3}
          aria-label="简历版本名称"
          value={title}
          maxLength={80}
          isDisabled={!!busy}
          onChange={(e) => {
            setTitle(e.target.value);
            setConfirmed(false);
          }}
        />
        <Textarea
          mt={3}
          aria-label="简历确认正文"
          value={text}
          rows={10}
          maxLength={24000}
          isDisabled={!!busy}
          onChange={(e) => edit(e.target.value)}
          placeholder="解析后在此核对，也可以直接粘贴简历正文。"
        />
        <Text fontSize="sm">{text.length}/24000 字符</Text>
        <Checkbox
          mt={3}
          isChecked={confirmed}
          isDisabled={!!busy}
          onChange={(e) => setConfirmed(e.target.checked)}
        >
          我已核对正文，确认保存为一个新的简历版本
        </Checkbox>
        <Button
          mt={3}
          display="block"
          colorScheme="blue"
          isDisabled={
            !resumeDatasetId || !confirmed || text.trim().length < 30 || !title.trim() || !!busy
          }
          onClick={() =>
            run('保存简历', async (controller) => {
              const value = ResumeSaveResultSchema.parse(
                await POST(
                  '/core/jobSearch/resume/save',
                  { datasetId: resumeDatasetId, title, text, confirmed: true },
                  { cancelToken: controller, timeout: 100000 }
                )
              );
              if (controller.signal.aborted) return;
              await loadResumes(resumeDatasetId, 1, controller);
              if (!controller.signal.aborted) {
                setResumeCollectionId(value.collectionId);
                setConfirmed(false);
                setReport(undefined);
                setNotice('已保存新版本并提交索引任务。请等待原生索引完成后再匹配。');
              }
            })
          }
        >
          确认并保存新版本
        </Button>
      </Box>
      <Box p={5} borderWidth="1px" borderRadius="lg">
        <Heading size="sm">选择资料并分析</Heading>
        <Select
          mt={3}
          aria-label="选择简历版本"
          value={resumeCollectionId}
          isDisabled={!!busy}
          placeholder="选择已完成索引的简历版本"
          onChange={(e) => {
            setResumeCollectionId(e.target.value);
            setReport(undefined);
          }}
        >
          {resumes?.items.map((item) => (
            <option key={item.collectionId} value={item.collectionId}>
              {item.title} · {new Date(item.confirmedAt).toLocaleString()}
            </option>
          ))}
        </Select>
        <Flex mt={2} gap={2}>
          <Button
            size="sm"
            isDisabled={!resumeCollectionId || !!busy}
            onClick={() => {
              const selected = resumes?.items.find(
                (item) => item.collectionId === resumeCollectionId
              );
              if (selected) {
                setTitle(selected.title);
                edit(selected.text);
              }
            }}
          >
            载入所选版本供修改
          </Button>
          <Button
            size="sm"
            isDisabled={!resumeDatasetId || !!busy}
            onClick={() => run('刷新简历', (c) => loadResumes(resumeDatasetId, resumePage, c))}
          >
            刷新简历版本
          </Button>
          <Button
            size="sm"
            isDisabled={resumePage <= 1 || !!busy}
            onClick={() => run('读取简历', (c) => loadResumes(resumeDatasetId, resumePage - 1, c))}
          >
            上一页简历
          </Button>
          <Button
            size="sm"
            isDisabled={!resumes || resumePage * 20 >= resumes.total || !!busy}
            onClick={() => run('读取简历', (c) => loadResumes(resumeDatasetId, resumePage + 1, c))}
          >
            下一页简历
          </Button>
          <Button
            size="sm"
            colorScheme="red"
            variant="outline"
            isDisabled={!resumeCollectionId || !!busy}
            onClick={() => {
              if (!window.confirm('确认删除所选简历版本及其索引？此操作无法撤销。')) return;
              void run('删除所选简历', async (controller) => {
                await POST(
                  '/core/dataset/collection/delete',
                  { id: resumeCollectionId },
                  { cancelToken: controller }
                );
                if (controller.signal.aborted) return;
                setResumeCollectionId('');
                setReport(undefined);
                await loadResumes(resumeDatasetId, 1, controller);
              });
            }}
          >
            删除所选简历版本
          </Button>
        </Flex>
        <Select
          mt={4}
          aria-label="选择岗位库进行匹配"
          value={jobDatasetId}
          isDisabled={!!busy}
          placeholder="选择岗位知识库"
          onChange={(e) => {
            const id = e.target.value;
            cancel();
            setJobDatasetId(id);
            setJobCollectionId('');
            setJobs(undefined);
            setReport(undefined);
            if (id) void run('读取岗位', (controller) => loadJobs(id, 1, controller));
          }}
        >
          {libraries
            .filter((item) => item._id !== resumeDatasetId)
            .map((item) => (
              <option key={item._id} value={item._id}>
                {item.name}
              </option>
            ))}
        </Select>
        <Select
          mt={3}
          aria-label="选择匹配岗位"
          value={jobCollectionId}
          isDisabled={!!busy}
          placeholder="选择已归档并完成索引的岗位"
          onChange={(e) => {
            setJobCollectionId(e.target.value);
            setReport(undefined);
          }}
        >
          {jobs?.items.map((item) => (
            <option key={item.collectionId} value={item.collectionId}>
              {item.job.title} · {item.job.company}
            </option>
          ))}
        </Select>
        <Flex mt={2} gap={2}>
          <Button
            size="sm"
            isDisabled={!jobDatasetId || !!busy}
            onClick={() => run('刷新岗位', (c) => loadJobs(jobDatasetId, jobPage, c))}
          >
            刷新归档岗位
          </Button>
          <Button
            size="sm"
            isDisabled={jobPage <= 1 || !!busy}
            onClick={() => run('读取岗位', (c) => loadJobs(jobDatasetId, jobPage - 1, c))}
          >
            上一页岗位
          </Button>
          <Button
            size="sm"
            isDisabled={!jobs || jobPage * 20 >= jobs.total || !!busy}
            onClick={() => run('读取岗位', (c) => loadJobs(jobDatasetId, jobPage + 1, c))}
          >
            下一页岗位
          </Button>
        </Flex>
        <Button
          mt={4}
          colorScheme="blue"
          isDisabled={!resumeCollectionId || !jobCollectionId || !!busy}
          onClick={() => {
            setReport(undefined);
            void run('运行匹配工作流', async (controller) => {
              const value = await POST(
                '/core/jobSearch/resume/match',
                { resumeDatasetId, resumeCollectionId, jobDatasetId, jobCollectionId },
                { cancelToken: controller, timeout: 160000 }
              );
              if (!controller.signal.aborted) setReport(MatchResultSchema.parse(value));
            });
          }}
        >
          运行简历岗位匹配
        </Button>
      </Box>
      {report && (
        <Box p={5} borderWidth="1px" borderRadius="lg">
          <Heading size="sm">匹配分析</Heading>
          {report.assessment ? (
            <Box mt={3} bg="blue.50" p={4} borderRadius="lg">
              <Flex gap={5} align="center" wrap="wrap">
                <Box>
                  <Text fontSize="sm">本次证据匹配分</Text>
                  <Text fontSize="3xl" fontWeight="bold">
                    {report.assessment.score}/100
                  </Text>
                </Box>
                <Heading size="md">
                  {
                    {
                      good_fit: '当前资料较符合',
                      partial_fit: '当前资料部分符合',
                      low_fit: '当前证据匹配较弱',
                      needs_review: '条件待核实，暂不能确认符合'
                    }[report.assessment.level]
                  }
                </Heading>
              </Flex>
              <Text mt={2} fontWeight="bold">
                投递建议
              </Text>
              <Text mt={1}>{report.assessment.recommendation}</Text>
              <Text mt={2} fontSize="sm">
                基于本次识别的 {report.assessment.criteria.length} 条岗位要求，已评估{' '}
                {report.assessment.evaluated} 条。分数衡量简历证据覆盖程度，不代表录用概率。
              </Text>
              <Box as="details" mt={3}>
                <Box as="summary" cursor="pointer">
                  查看评分依据与待核实条件
                </Box>
                <Text mt={2} fontSize="sm">
                  每条要求等权：有证据支持计1，部分相关计0.5，未找到或未评估计0；总分＝得分之和÷本次要求数×100。80分起较符合，50–79分部分符合，低于50分证据较弱；硬性条件未核实或漏评时优先提示核实。
                </Text>
                {report.assessment.criteria.map((item, index) => (
                  <Box mt={2} key={item.evidence.id}>
                    <Text fontWeight="bold">
                      要求 {index + 1} ·{' '}
                      {
                        {
                          supported: '有证据支持',
                          partial: '部分相关',
                          not_found: '未检索到对应证据',
                          unassessed: '尚未评估'
                        }[item.status]
                      }
                      {item.hardRequirement ? ' · 需核实的门槛条件' : ''}
                    </Text>
                    <Text fontSize="sm">{item.evidence.text}</Text>
                  </Box>
                ))}
              </Box>
              <Heading size="sm" mt={4}>
                优先改进意见
              </Heading>
              {report.assessment.actions.map((action, index) => (
                <Text mt={2} key={action.evidenceId}>
                  {index + 1}. {action.text}
                </Text>
              ))}
            </Box>
          ) : (
            <>
              <Text mt={3}>{report.summary}</Text>
              {report.status === 'completed' && (
                <Text mt={2} fontSize="sm">
                  重新运行匹配，可查看新增的匹配分和投递建议。
                </Text>
              )}
            </>
          )}
          <Text mt={2} fontSize="sm">
            真实召回：岗位 {report.recall.job} 块，简历 {report.recall.resume}{' '}
            块。未检索到不等于不具备；归档岗位也不保证当前仍在招聘。
          </Text>
          {report.items.map((item, index) => (
            <Box mt={4} p={4} bg="gray.50" borderRadius="md" key={index}>
              <Text fontWeight="bold">
                {
                  {
                    supported: '相关经历（模型判断）',
                    partial: '部分相关（模型判断）',
                    not_found: '未检索到对应证据'
                  }[item.status]
                }
              </Text>
              <Text mt={2}>{item.explanation}</Text>
              <Text mt={3} fontWeight="bold">
                岗位原文
              </Text>
              {item.jobEvidence.map((unit) => (
                <Text key={unit.id} whiteSpace="pre-wrap">
                  “{unit.text}”
                </Text>
              ))}
              <Link
                color="blue.600"
                href={`/dataset/detail?datasetId=${jobDatasetId}&collectionId=${jobCollectionId}`}
              >
                核对岗位文档
              </Link>
              <Text mt={3} fontWeight="bold">
                简历原文
              </Text>
              {item.resumeEvidence.length ? (
                item.resumeEvidence.map((unit) => (
                  <Text key={unit.id} whiteSpace="pre-wrap">
                    “{unit.text}”
                  </Text>
                ))
              ) : (
                <Text>本次检索未发现对应证据。</Text>
              )}
            </Box>
          ))}
          {report.workflow && (
            <Box mt={4}>
              <Text fontWeight="bold">FastGPT 原生工作流执行记录</Text>
              {report.workflow.nodes.map((node) => (
                <Text mt={1} key={node.nodeId}>
                  {node.name} ·{' '}
                  {{ success: '成功', failed: '失败', skipped: '未执行' }[node.status]} ·{' '}
                  {Math.round(node.durationMs)} ms
                </Text>
              ))}
            </Box>
          )}
        </Box>
      )}
    </Stack>
  );
}
