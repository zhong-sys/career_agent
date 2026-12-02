import React, { useEffect, useRef, useState } from 'react';
import {
  Alert,
  AlertIcon,
  Badge,
  Box,
  Button,
  Container,
  Flex,
  Heading,
  Link,
  Stack,
  Tab,
  TabList,
  TabPanel,
  TabPanels,
  Tabs,
  Text
} from '@chakra-ui/react';
import { POST } from '@/web/common/api/request';
import {
  JobSearchResultSchema,
  type JobListing,
  type JobSearchInput,
  type JobSearchResult
} from '@fastgpt/global/core/jobSearch/type';
import { getJobKey } from '@fastgpt/global/core/jobSearch/utils';
import { getErrText } from '@fastgpt/global/common/error/utils';
import { useSavedJobs } from '@/web/jobSearch/useSavedJobs';
import { savedJobsKey, savedJobsToCsv } from '@/web/jobSearch/storage';
import { JobSearchForm } from './SearchForm';
import { JobCard } from './JobCard';
import { SavedPanel } from './SavedPanel';
import { ComparePanel } from './ComparePanel';
import { jobSourceLabels } from './constants';
import { JobRagPanel } from './RagPanel';
import { JobLibraryPanel } from './LibraryPanel';
import { JobResumePanel } from './ResumePanel';

/** 完整查询与本机求职管理工作区；父页面按账号身份挂载，避免切换账号后露出旧记录。 */
export function JobAssistantWorkspace({
  ownerId,
  homeHref = '/dashboard/agent'
}: {
  ownerId: string;
  homeHref?: string;
}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [result, setResult] = useState<JobSearchResult>();
  const [query, setQuery] = useState<JobSearchInput>();
  const [tab, setTab] = useState(0);
  const [comparison, setComparison] = useState<JobListing[]>([]);
  const requestRef = useRef<AbortController | undefined>(undefined);
  const saved = useSavedJobs(ownerId);
  useEffect(
    () => () => {
      requestRef.current?.abort();
      requestRef.current = undefined;
    },
    []
  );

  const runSearch = async (input: JobSearchInput, append = false) => {
    if (requestRef.current) return;
    const controller = new AbortController();
    requestRef.current = controller;
    setBusy(true);
    setError('');
    setNotice('');
    try {
      const response = await POST<unknown>('/core/jobSearch/search', input, {
        timeout: 170000,
        cancelToken: controller
      });
      const data = JobSearchResultSchema.parse(response);
      if (requestRef.current !== controller || controller.signal.aborted) return;
      setResult((previous) => {
        if (!append || !previous) return data;
        const byUrl = new Map(previous.jobs.map((job) => [getJobKey(job), job]));
        data.jobs.forEach((job) => byUrl.set(getJobKey(job), job));
        return {
          ...data,
          jobs: [...byUrl.values()],
          scannedCount: (previous.scannedCount ?? 0) + (data.scannedCount ?? 0),
          filteredCount: (previous.filteredCount ?? 0) + (data.filteredCount ?? 0)
        };
      });
      setQuery({ ...input, searchKeywords: data.searchPlan?.keywords ?? input.searchKeywords });
      if (!data.jobs.length)
        setNotice('这一页没有符合条件且可核实的岗位；如有后续页，可继续查询或放宽条件。');
    } catch (cause) {
      if (requestRef.current === controller && !controller.signal.aborted)
        setError(getErrText(cause, '查询失败，请确认已登录后重试。'));
    } finally {
      if (requestRef.current === controller) {
        requestRef.current = undefined;
        setBusy(false);
      }
    }
  };
  const cancel = () => {
    requestRef.current?.abort();
    requestRef.current = undefined;
    setBusy(false);
    setNotice('已取消本次查询，已有结果和收藏保留。');
  };
  const compare = (job: JobListing) => {
    const key = getJobKey(job);
    if (comparison.some((item) => getJobKey(item) === key)) {
      setComparison(comparison.filter((item) => getJobKey(item) !== key));
      return;
    }
    if (comparison.length >= 3) {
      setNotice('最多对比三个岗位，请先在“岗位对比”中移除一条。');
      return;
    }
    setComparison([...comparison, job]);
    setNotice('已加入对比，可打开“岗位对比”查看。');
  };
  const download = ({ name, content, type }: { name: string; content: string; type: string }) => {
    const url = URL.createObjectURL(new Blob([content], { type }));
    const link = document.createElement('a');
    link.href = url;
    link.download = name;
    document.body.appendChild(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };
  const backupRaw = () => {
    try {
      const raw = window.localStorage.getItem(savedJobsKey(ownerId));
      if (!raw) {
        setNotice('当前账号没有可备份的本机原始记录。');
        return;
      }
      download({
        name: '求职助手-原始备份.json',
        content: raw,
        type: 'application/json;charset=utf-8'
      });
    } catch {
      setNotice('浏览器不允许读取备份，请检查存储权限。');
    }
  };

  return (
    <Box bg="gray.50" minH="100vh" py={{ base: 6, md: 10 }}>
      <Container maxW="1100px">
        <Flex justify="space-between" align="center" mb={5} gap={4}>
          <Heading size="lg">求职助手</Heading>
          <Link href={homeHref} color="blue.600">
            {homeHref === '/career' ? '返回首页' : '返回工作台'}
          </Link>
        </Flex>
        <Text color="gray.600" mb={5}>
          找岗位、核对条件、收藏对比、记录投递进度。模型仅整理真实来源，不代替你投递。
        </Text>
        {saved.error && (
          <Alert status="warning" mb={4} borderRadius="md">
            <AlertIcon />
            <Box>
              <Text>{saved.error}</Text>
              <Button size="sm" mt={2} onClick={backupRaw}>
                导出原始备份
              </Button>
            </Box>
          </Alert>
        )}
        {notice && (
          <Alert status="info" mb={4} borderRadius="md">
            <AlertIcon />
            {notice}
          </Alert>
        )}
        {error && (
          <Alert status="error" mb={4} borderRadius="md">
            <AlertIcon />
            {error}
          </Alert>
        )}
        <Tabs index={tab} onChange={setTab} colorScheme="blue" isLazy lazyBehavior="keepMounted">
          <TabList mb={6}>
            <Tab>找岗位</Tab>
            <Tab>我的收藏（{saved.entries.length}）</Tab>
            <Tab>岗位对比（{comparison.length}/3）</Tab>
            <Tab>岗位知识问答</Tab>
            <Tab>岗位知识库</Tab>
            <Tab>简历与岗位匹配</Tab>
          </TabList>
          <TabPanels>
            <TabPanel p={0}>
              <JobSearchForm
                busy={busy}
                onSearch={(input) => {
                  void runSearch(input);
                }}
                onCancel={cancel}
              />
              {busy && (
                <Flex mt={4} gap={3} align="center">
                  <Text role="status">
                    正在读取真实岗位并调用本地模型，请稍候。已有结果仍保留。
                  </Text>
                  <Button size="sm" onClick={cancel}>
                    取消
                  </Button>
                </Flex>
              )}
              {result && (
                <Stack spacing={5} mt={6}>
                  {result.searchPlan && (
                    <Box bg="blue.50" p={4} borderRadius="lg">
                      <Text fontWeight="bold">{result.searchPlan.summary}</Text>
                      <Text mt={2}>实际检索词：{result.searchPlan.keywords.join('、')}</Text>
                    </Box>
                  )}
                  <Flex justify="space-between" wrap="wrap" gap={3}>
                    <Heading size="md">
                      {query?.city} · {query?.keyword}：{result.jobs.length} 条岗位
                    </Heading>
                    <Badge colorScheme={result.modelStatus === 'completed' ? 'green' : 'gray'}>
                      {result.modelStatus === 'completed'
                        ? '最近一批已由本地模型整理'
                        : result.modelStatus === 'partial'
                          ? '最近一批部分由模型整理'
                          : '最近一批为来源原始结果'}
                    </Badge>
                  </Flex>
                  <Text fontSize="sm" color="gray.600">
                    候选发现 {result.discoveredCount ?? '未知'} 条 · 已加载至第 {result.page ?? 1}{' '}
                    批 · 实际读取 {result.scannedCount ?? result.jobs.length} 条详情 · 条件排除{' '}
                    {result.filteredCount ?? 0} 条 · 最近一页查询：
                    {new Date(result.checkedAt).toLocaleString()}
                  </Text>
                  <Flex gap={2} wrap="wrap">
                    {result.sources?.map((source) => (
                      <Box key={source.source} title={source.message}>
                        <Badge
                          colorScheme={
                            source.status === 'available'
                              ? 'green'
                              : source.status === 'unavailable'
                                ? 'orange'
                                : 'gray'
                          }
                          p={2}
                        >
                          {jobSourceLabels[source.source]}：
                          {source.status === 'available'
                            ? '本次可读取'
                            : source.status === 'unavailable'
                              ? '本次未能读取'
                              : source.status === 'skipped'
                                ? '当前类型未查询'
                                : '未接入'}
                        </Badge>
                      </Box>
                    ))}
                  </Flex>
                  <Box as="details" bg="blue.50" p={4} borderRadius="lg">
                    <Box as="summary" cursor="pointer">
                      来源范围与核对提醒
                    </Box>
                    {[...new Set(result.warnings)].map((warning) => (
                      <Text key={warning} mt={2} fontSize="sm">
                        {warning}
                      </Text>
                    ))}
                  </Box>
                  {!result.jobs.length && (
                    <Text>暂无匹配结果。可放宽城市、岗位关键词、薪资或刷新时间条件。</Text>
                  )}
                  {result.jobs.map((job) => {
                    const isSaved = saved.entries.some(
                      (entry) => getJobKey(entry.job) === getJobKey(job)
                    );
                    return (
                      <JobCard
                        key={getJobKey(job)}
                        job={job}
                        saved={isSaved}
                        comparing={comparison.some((entry) => getJobKey(entry) === getJobKey(job))}
                        canSave={saved.ready && saved.writable}
                        onCompare={() => compare(job)}
                        onSave={() => {
                          if (isSaved) setTab(1);
                          else if (saved.save(job))
                            setNotice('已收藏，可在“我的收藏”记录备注和投递进度。');
                        }}
                      />
                    );
                  })}
                  {result.hasMore && query && (query.page ?? 1) < 20 && (
                    <Button
                      onClick={() => {
                        void runSearch({ ...query, page: (query.page ?? 1) + 1 }, true);
                      }}
                      isLoading={busy}
                    >
                      读取下一批详情（不保证有匹配结果）
                    </Button>
                  )}
                  {query && (
                    <Button
                      size="sm"
                      variant="outline"
                      isDisabled={busy}
                      onClick={() => void runSearch(query, true)}
                    >
                      重试当前批（已有岗位按链接去重）
                    </Button>
                  )}
                </Stack>
              )}
            </TabPanel>
            <TabPanel p={0}>
              <SavedPanel
                entries={saved.entries}
                writable={saved.writable}
                comparison={comparison}
                onCompare={compare}
                onUpdate={saved.update}
                onRemove={saved.remove}
                onExport={() =>
                  download({
                    name: `求职记录-${new Date().toISOString().slice(0, 10)}.csv`,
                    content: savedJobsToCsv(saved.entries),
                    type: 'text/csv;charset=utf-8'
                  })
                }
              />
            </TabPanel>
            <TabPanel p={0}>
              <ComparePanel jobs={comparison} onRemove={compare} />
            </TabPanel>
            <TabPanel p={0}>
              <JobRagPanel key={result?.knowledge?.id ?? 'empty'} knowledge={result?.knowledge} />
            </TabPanel>
            <TabPanel p={0}>
              <JobLibraryPanel knowledge={result?.knowledge} jobs={result?.jobs ?? []} />
            </TabPanel>
            <TabPanel p={0}>
              <JobResumePanel />
            </TabPanel>
          </TabPanels>
        </Tabs>
      </Container>
    </Box>
  );
}
