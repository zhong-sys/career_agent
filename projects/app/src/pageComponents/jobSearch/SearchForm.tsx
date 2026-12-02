import React, { useState } from 'react';
import {
  Accordion,
  AccordionButton,
  AccordionItem,
  AccordionPanel,
  Alert,
  AlertIcon,
  Box,
  Button,
  Checkbox,
  Flex,
  FormControl,
  FormLabel,
  Input,
  Select,
  SimpleGrid,
  Stack,
  Text
} from '@chakra-ui/react';
import { JobSearchInputSchema, type JobSearchInput } from '@fastgpt/global/core/jobSearch/type';

/** 将城市、类型和可选条件一次性校验为共享查询契约；明确提交后才发起检索。 */
export function JobSearchForm({
  busy,
  onSearch,
  onCancel
}: {
  busy: boolean;
  onSearch: (input: JobSearchInput) => void;
  onCancel: () => void;
}) {
  const [city, setCity] = useState('');
  const [keyword, setKeyword] = useState('');
  const [employmentType, setEmploymentType] = useState('all');
  const [pageSize, setPageSize] = useState('20');
  const [error, setError] = useState('');
  const [filters, setFilters] = useState({
    minDailySalary: '',
    minMonthlySalary: '',
    education: 'any',
    availableDaysPerWeek: '',
    availableMonths: '',
    maxAgeDays: '',
    includeUnknown: true
  });
  const numberOrUndefined = (value: string) => (value === '' ? undefined : Number(value));
  const submit = (event: React.FormEvent) => {
    event.preventDefault();
    if (busy) return;
    const parsed = JobSearchInputSchema.safeParse({
      city,
      keyword,
      employmentType,
      pageSize: Number(pageSize),
      page: 1,
      filters: {
        minDailySalary: numberOrUndefined(filters.minDailySalary),
        minMonthlySalary: numberOrUndefined(filters.minMonthlySalary),
        availableDaysPerWeek: numberOrUndefined(filters.availableDaysPerWeek),
        availableMonths: numberOrUndefined(filters.availableMonths),
        maxAgeDays: numberOrUndefined(filters.maxAgeDays),
        education: filters.education,
        includeUnknown: filters.includeUnknown
      }
    });
    if (!parsed.success) {
      setError('请填写有效的城市、岗位方向和筛选值：天数为1～7，月数为1～36，薪资不能为负数。');
      return;
    }
    setError('');
    onSearch(parsed.data);
  };
  return (
    <Box as="form" onSubmit={submit} bg="white" p={6} borderRadius="xl" borderWidth="1px">
      <SimpleGrid columns={{ base: 1, md: 3 }} gap={4}>
        <FormControl isRequired>
          <FormLabel htmlFor="job-city">城市</FormLabel>
          <Input
            id="job-city"
            value={city}
            onChange={(e) => setCity(e.target.value)}
            placeholder="例如：杭州，也可填全国"
            maxLength={30}
            isDisabled={busy}
          />
        </FormControl>
        <FormControl isRequired>
          <FormLabel htmlFor="job-keyword">岗位方向</FormLabel>
          <Input
            id="job-keyword"
            value={keyword}
            onChange={(e) => setKeyword(e.target.value)}
            placeholder="例如：前端、产品、运营"
            maxLength={60}
            isDisabled={busy}
          />
        </FormControl>
        <FormControl>
          <FormLabel htmlFor="job-kind">求职类型</FormLabel>
          <Select
            id="job-kind"
            value={employmentType}
            onChange={(e) => setEmploymentType(e.target.value)}
            isDisabled={busy}
          >
            <option value="all">实习与全职</option>
            <option value="internship">实习</option>
            <option value="fulltime">全职</option>
          </Select>
        </FormControl>
      </SimpleGrid>
      <Flex mt={3} gap={2} wrap="wrap">
        {['全国', '杭州', '上海', '北京', '深圳', '广州'].map((value) => (
          <Button
            key={value}
            type="button"
            size="xs"
            variant="ghost"
            isDisabled={busy}
            onClick={() => setCity(value)}
          >
            {value}
          </Button>
        ))}
      </Flex>
      <Accordion allowToggle mt={3}>
        <AccordionItem border="0">
          <AccordionButton px={0}>更多筛选：薪资、学历、实习安排、新鲜度</AccordionButton>
          <AccordionPanel px={0}>
            <SimpleGrid columns={{ base: 1, md: 3 }} gap={4}>
              <FormControl>
                <FormLabel htmlFor="job-daily">最低日薪（元/天）</FormLabel>
                <Input
                  id="job-daily"
                  type="number"
                  min={0}
                  max={10000}
                  value={filters.minDailySalary}
                  onChange={(e) => setFilters({ ...filters, minDailySalary: e.target.value })}
                  isDisabled={busy}
                  placeholder="不限"
                />
              </FormControl>
              <FormControl>
                <FormLabel htmlFor="job-monthly">最低月薪（元/月）</FormLabel>
                <Input
                  id="job-monthly"
                  type="number"
                  min={0}
                  max={200000}
                  value={filters.minMonthlySalary}
                  onChange={(e) => setFilters({ ...filters, minMonthlySalary: e.target.value })}
                  isDisabled={busy}
                  placeholder="不限"
                />
              </FormControl>
              <FormControl>
                <FormLabel htmlFor="job-education">我的最高学历</FormLabel>
                <Select
                  id="job-education"
                  value={filters.education}
                  onChange={(e) => setFilters({ ...filters, education: e.target.value })}
                  isDisabled={busy}
                >
                  <option value="any">不限制</option>
                  <option value="college">大专</option>
                  <option value="bachelor">本科</option>
                  <option value="master">硕士</option>
                  <option value="doctor">博士</option>
                </Select>
              </FormControl>
              <FormControl>
                <FormLabel htmlFor="job-days">每周最多可到岗（天）</FormLabel>
                <Input
                  id="job-days"
                  type="number"
                  min={1}
                  max={7}
                  value={filters.availableDaysPerWeek}
                  onChange={(e) => setFilters({ ...filters, availableDaysPerWeek: e.target.value })}
                  isDisabled={busy}
                  placeholder="仅实习，不限"
                />
              </FormControl>
              <FormControl>
                <FormLabel htmlFor="job-months">最多可实习（月）</FormLabel>
                <Input
                  id="job-months"
                  type="number"
                  min={1}
                  max={36}
                  value={filters.availableMonths}
                  onChange={(e) => setFilters({ ...filters, availableMonths: e.target.value })}
                  isDisabled={busy}
                  placeholder="不限"
                />
              </FormControl>
              <FormControl>
                <FormLabel htmlFor="job-age">岗位刷新时间</FormLabel>
                <Select
                  id="job-age"
                  value={filters.maxAgeDays}
                  onChange={(e) => setFilters({ ...filters, maxAgeDays: e.target.value })}
                  isDisabled={busy}
                >
                  <option value="">不限</option>
                  <option value="7">最近7天</option>
                  <option value="30">最近30天</option>
                  <option value="90">最近90天</option>
                  <option value="365">最近一年</option>
                </Select>
              </FormControl>
              <FormControl>
                <FormLabel htmlFor="job-size">每个来源最多读取</FormLabel>
                <Select
                  id="job-size"
                  value={pageSize}
                  onChange={(e) => setPageSize(e.target.value)}
                  isDisabled={busy}
                >
                  <option value="10">10条详情</option>
                  <option value="20">20条详情（推荐）</option>
                  <option value="30">30条详情（耗时较长）</option>
                </Select>
              </FormControl>
            </SimpleGrid>
            <Checkbox
              mt={4}
              isChecked={filters.includeUnknown}
              onChange={(e) => setFilters({ ...filters, includeUnknown: e.target.checked })}
              isDisabled={busy}
            >
              保留筛选信息未注明的岗位，之后到原站核对
            </Checkbox>
            <Text mt={2} fontSize="sm" color="gray.500">
              薪资按区间下限筛选，日薪和月薪不折算；学历要求不高于所选学历。实习安排不影响全职岗位。
            </Text>
          </AccordionPanel>
        </AccordionItem>
      </Accordion>
      <Stack direction="row" mt={4}>
        <Button colorScheme="blue" type="submit" isLoading={busy} loadingText="正在查询">
          查找岗位
        </Button>
        {busy && (
          <Button type="button" onClick={onCancel}>
            取消本次查询
          </Button>
        )}
      </Stack>
      {error && (
        <Alert status="error" mt={4}>
          <AlertIcon />
          {error}
        </Alert>
      )}
      <Text mt={3} fontSize="sm" color="gray.500">
        输入城市和岗位后，工具会调用本地模型、自动检索已接入来源并整理岗位。当前来源为公共就业平台、实习僧和腾讯官方招聘；BOSS
        尚未接入。
      </Text>
    </Box>
  );
}
