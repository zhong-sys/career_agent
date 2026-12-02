import React from 'react';
import {
  Box,
  Button,
  Link,
  Table,
  TableContainer,
  Tbody,
  Td,
  Th,
  Thead,
  Tr,
  Text
} from '@chakra-ui/react';
import type { JobListing } from '@fastgpt/global/core/jobSearch/type';
import { getJobKey } from '@fastgpt/global/core/jobSearch/utils';
import { jobEmploymentLabels } from './constants';

/** 最多三条岗位的原文对比；不使用模型补齐缺失字段。 */
export function ComparePanel({
  jobs,
  onRemove
}: {
  jobs: JobListing[];
  onRemove: (job: JobListing) => void;
}) {
  if (!jobs.length)
    return <Text color="gray.600">在查询结果或收藏中点击“加入对比”，最多选择三个岗位。</Text>;
  const rows: { label: string; value: (job: JobListing) => string }[] = [
    { label: '公司', value: (j) => j.company },
    { label: '城市', value: (j) => j.city },
    { label: '类型', value: (j) => jobEmploymentLabels[j.employmentType ?? 'internship'] },
    { label: '薪资原文', value: (j) => j.salary },
    { label: '学历', value: (j) => j.education },
    { label: '经验', value: (j) => j.experience ?? '' },
    { label: '实习安排', value: (j) => j.schedule },
    { label: '刷新日期', value: (j) => j.refreshedAt },
    { label: '截止日期', value: (j) => j.deadline },
    { label: '工作地址', value: (j) => j.address }
  ];
  return (
    <Box>
      <Text mb={4} fontSize="sm" color="gray.600">
        日薪与月薪保留各自单位，不能直接比较数字大小；未公布的信息不作推测。
      </Text>
      <TableContainer bg="white" borderWidth="1px" borderRadius="lg">
        <Table size="sm">
          <Thead>
            <Tr>
              <Th>对比项</Th>
              {jobs.map((j) => (
                <Th key={getJobKey(j)} minW="200px" maxW="320px" whiteSpace="normal">
                  <Link href={j.url} isExternal color="blue.600">
                    {j.title}
                  </Link>
                  <Button display="block" mt={2} size="xs" onClick={() => onRemove(j)}>
                    移出对比
                  </Button>
                </Th>
              ))}
            </Tr>
          </Thead>
          <Tbody>
            {rows.map((row) => (
              <Tr key={row.label}>
                <Td fontWeight="bold">{row.label}</Td>
                {jobs.map((job) => (
                  <Td key={getJobKey(job)} whiteSpace="normal" verticalAlign="top">
                    {row.value(job) || '未注明'}
                  </Td>
                ))}
              </Tr>
            ))}
          </Tbody>
        </Table>
      </TableContainer>
    </Box>
  );
}
