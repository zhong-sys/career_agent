import React from 'react';
import { Badge, Box, Button, Flex, Heading, Link, Stack, Text } from '@chakra-ui/react';
import type { JobListing } from '@fastgpt/global/core/jobSearch/type';
import { getJobAgeDays } from '@fastgpt/global/core/jobSearch/utils';
import { jobSourceLabels, jobEmploymentLabels } from './constants';

/** 原文岗位卡片；详细职责按需展开，模型说明与来源事实分开呈现。 */
export function JobCard({
  job,
  saved,
  comparing,
  onSave,
  onCompare,
  canSave
}: {
  job: JobListing;
  saved: boolean;
  comparing: boolean;
  onSave?: () => void;
  onCompare: () => void;
  canSave: boolean;
}) {
  const age = getJobAgeDays(job.refreshedAt, new Date());
  return (
    <Box bg="white" p={6} borderWidth="1px" borderRadius="xl">
      <Flex gap={2} mb={3} wrap="wrap">
        <Badge>{jobSourceLabels[job.source ?? 'shixiseng']}</Badge>
        <Badge colorScheme="blue">{jobEmploymentLabels[job.employmentType ?? 'internship']}</Badge>
        {job.detailLevel === 'summary' && (
          <Badge colorScheme="orange">仅列表摘要 · 详情请到原站核对</Badge>
        )}
        {age !== undefined && age > 90 && <Badge colorScheme="orange">刷新时间较久，请核实</Badge>}
      </Flex>
      <Flex justify="space-between" gap={3} wrap="wrap">
        <Heading size="md">{job.title}</Heading>
        <Text color="blue.600" fontWeight="bold">
          {job.salary || '薪资未公布'}
        </Text>
      </Flex>
      <Text mt={2}>
        {job.company || '公司名未提供'} · {job.city} · {job.education || '学历未注明'}
      </Text>
      <Text mt={2} color="gray.600">
        {job.experience ||
          (job.employmentType === 'fulltime' ? '经验未注明' : job.schedule || '实习安排未注明')}
      </Text>
      <Text mt={2} fontSize="sm" color="gray.600">
        原站刷新：{job.refreshedAt || '未知'} ｜ 截止：{job.deadline || '未注明'}
      </Text>
      {job.reason && (
        <Box bg="green.50" p={3} mt={4} borderRadius="md">
          <Text fontSize="sm">条件匹配说明（模型生成）：{job.reason}</Text>
        </Box>
      )}
      <Box as="details" mt={4}>
        <Box as="summary" cursor="pointer" fontWeight="bold">
          展开职责与要求（原文）
        </Box>
        <Text mt={3} whiteSpace="pre-wrap" lineHeight="1.9">
          {job.description || '当前仅有列表摘要，请打开原站详情，再点击读取以补充。'}
        </Text>
        <Text mt={3} fontSize="sm">
          工作地址：{job.address || '未提供'}
        </Text>
      </Box>
      <Stack mt={5} direction={{ base: 'column', sm: 'row' }} gap={3}>
        {onSave && (
          <Button
            size="sm"
            onClick={onSave}
            isDisabled={!canSave}
            colorScheme={saved ? 'green' : 'gray'}
          >
            {saved ? '已收藏 · 管理' : '收藏岗位'}
          </Button>
        )}
        <Button size="sm" variant={comparing ? 'solid' : 'outline'} onClick={onCompare}>
          {comparing ? '移出对比' : '加入对比'}
        </Button>
        <Link alignSelf="center" href={job.url} isExternal color="blue.600">
          到原站核对详情与投递 →
        </Link>
      </Stack>
    </Box>
  );
}
