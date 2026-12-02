import React, { useState } from 'react';
import { Badge, Box, Button, Flex, Input, Select, Stack, Text, Textarea } from '@chakra-ui/react';
import {
  SavedJobStatusSchema,
  type JobListing,
  type SavedJob,
  type SavedJobStatus
} from '@fastgpt/global/core/jobSearch/type';
import { getJobKey } from '@fastgpt/global/core/jobSearch/utils';
import { savedJobStatusLabels } from './constants';
import { JobCard } from './JobCard';

function SavedRecord({
  entry,
  writable,
  comparing,
  onCompare,
  onUpdate,
  onRemove
}: {
  entry: SavedJob;
  writable: boolean;
  comparing: boolean;
  onCompare: (job: JobListing) => void;
  onUpdate: (url: string, patch: { notes?: string; status?: SavedJobStatus }) => boolean;
  onRemove: (url: string) => boolean;
}) {
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState('');
  const [baseNotes, setBaseNotes] = useState('');
  const url = getJobKey(entry.job);
  return (
    <Box>
      <JobCard
        job={entry.job}
        saved
        comparing={comparing}
        canSave={false}
        onCompare={() => onCompare(entry.job)}
      />
      <Box p={4} mt={-1} borderWidth="1px" borderTop="0" bg="white" borderBottomRadius="lg">
        <Flex gap={3} align="center" wrap="wrap">
          <Text fontWeight="bold">手动记录进度</Text>
          <Select
            aria-label={`${entry.job.title}的投递状态`}
            maxW="180px"
            value={entry.status}
            isDisabled={!writable}
            onChange={(e) => {
              const status = SavedJobStatusSchema.parse(e.target.value);
              onUpdate(url, { status });
            }}
          >
            {SavedJobStatusSchema.options.map((value) => (
              <option key={value} value={value}>
                {savedJobStatusLabels[value]}
              </option>
            ))}
          </Select>
          <Text fontSize="sm" color="gray.500">
            不会自动投递简历或联系招聘者
          </Text>
        </Flex>
        {editing ? (
          <Box mt={4}>
            <Textarea
              aria-label={`${entry.job.title}的备注`}
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
              maxLength={2000}
              rows={4}
              placeholder="记录投递渠道、面试时间、关注点等"
            />
            {baseNotes !== entry.notes && (
              <Text mt={2} color="orange.700" fontSize="sm">
                此记录已在其他标签页更新，请核对后再保存当前备注。
              </Text>
            )}
            <Text mt={1} fontSize="xs" color="gray.500">
              {draft.length}/2000
            </Text>
            <Stack direction="row" mt={2}>
              <Button
                size="sm"
                colorScheme="blue"
                isDisabled={!writable}
                onClick={() => {
                  if (onUpdate(url, { notes: draft })) setEditing(false);
                }}
              >
                保存备注
              </Button>
              <Button size="sm" onClick={() => setEditing(false)}>
                放弃本次编辑
              </Button>
            </Stack>
          </Box>
        ) : (
          <Box mt={4}>
            <Text whiteSpace="pre-wrap" color={entry.notes ? 'gray.800' : 'gray.500'}>
              {entry.notes || '暂无备注'}
            </Text>
            <Button
              mt={2}
              size="sm"
              variant="outline"
              isDisabled={!writable}
              onClick={() => {
                setDraft(entry.notes);
                setBaseNotes(entry.notes);
                setEditing(true);
              }}
            >
              编辑备注
            </Button>
          </Box>
        )}
        <Flex mt={4} justify="space-between" wrap="wrap" gap={3}>
          <Text fontSize="xs" color="gray.500">
            收藏于 {new Date(entry.savedAt).toLocaleString()}
          </Text>
          <Button
            size="xs"
            variant="ghost"
            colorScheme="red"
            isDisabled={!writable}
            onClick={() => {
              if (window.confirm('移除这条收藏及其本机备注和进度？原网站岗位不会受影响。'))
                onRemove(url);
            }}
          >
            移除记录
          </Button>
        </Flex>
      </Box>
    </Box>
  );
}

/** 收藏列表、个人备注和手动进度；筛选只影响显示，不修改存储中的原始记录。 */
export function SavedPanel({
  entries,
  writable,
  comparison,
  onCompare,
  onUpdate,
  onRemove,
  onExport
}: {
  entries: SavedJob[];
  writable: boolean;
  comparison: JobListing[];
  onCompare: (job: JobListing) => void;
  onUpdate: (url: string, patch: { notes?: string; status?: SavedJobStatus }) => boolean;
  onRemove: (url: string) => boolean;
  onExport: () => void;
}) {
  const [term, setTerm] = useState('');
  const [status, setStatus] = useState('all');
  const filtered = entries.filter(
    (entry) =>
      (status === 'all' || entry.status === status) &&
      `${entry.job.title} ${entry.job.company} ${entry.job.city} ${entry.notes}`
        .toLowerCase()
        .includes(term.trim().toLowerCase())
  );
  return (
    <Stack spacing={5}>
      <Text fontSize="sm" color="gray.600">
        记录仅保存在当前浏览器，按账号和团队隔离，不会自动跨设备同步。请定期导出备份。
      </Text>
      <Flex gap={3} wrap="wrap">
        {SavedJobStatusSchema.options.map((value) => (
          <Badge key={value} p={2}>
            {savedJobStatusLabels[value]} {entries.filter((entry) => entry.status === value).length}
          </Badge>
        ))}
      </Flex>
      <Flex gap={3} wrap="wrap">
        <Input
          aria-label="搜索我的收藏"
          value={term}
          onChange={(e) => setTerm(e.target.value)}
          placeholder="搜索岗位、公司、城市或备注"
          maxW="360px"
        />
        <Select
          aria-label="筛选投递进度"
          value={status}
          onChange={(e) => setStatus(e.target.value)}
          maxW="200px"
        >
          <option value="all">所有进度</option>
          {SavedJobStatusSchema.options.map((value) => (
            <option key={value} value={value}>
              {savedJobStatusLabels[value]}
            </option>
          ))}
        </Select>
        <Button onClick={onExport} isDisabled={!entries.length}>
          导出全部记录 CSV
        </Button>
      </Flex>
      {!filtered.length && (
        <Text color="gray.600">
          {entries.length
            ? '没有符合筛选条件的收藏。'
            : '还没有收藏。在查询结果中点击“收藏岗位”即可开始管理。'}
        </Text>
      )}
      {filtered.map((entry) => (
        <SavedRecord
          key={getJobKey(entry.job)}
          entry={entry}
          writable={writable}
          comparing={comparison.some((job) => getJobKey(job) === getJobKey(entry.job))}
          onCompare={onCompare}
          onUpdate={onUpdate}
          onRemove={onRemove}
        />
      ))}
    </Stack>
  );
}
