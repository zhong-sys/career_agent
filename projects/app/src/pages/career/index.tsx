import React from 'react';
import { Box, Container, Flex, Heading, Link, SimpleGrid, Text } from '@chakra-ui/react';
import { CareerShell } from '@/pageComponents/jobSearch/CareerShell';

/** 独立求职产品首页；访客不读取私人资料，开始使用后进入已有账号的认证流程。 */
export default function CareerHome() {
  return (
    <CareerShell>
      <Box bg="#10243b" color="white" py={{ base: 14, md: 24 }}>
        <Container maxW="1100px">
          <Text color="cyan.200" fontWeight="bold" mb={5}>
            你的求职 Agent
          </Text>
          <Heading as="h1" fontSize={{ base: '36px', md: '58px' }} lineHeight="1.2" maxW="750px">
            让每一次投递
            <br />
            都有依据。
          </Heading>
          <Text mt={6} maxW="650px" fontSize="lg" color="gray.200" lineHeight="1.9">
            告诉职途你想去的城市和岗位方向。查找真实岗位，整理你的简历，再用双方原文回答：哪里适合、哪里需要补充、下一步该做什么。
          </Text>
          <Flex gap={4} mt={8} wrap="wrap">
            <Link
              href="/career/workspace"
              bg="cyan.300"
              color="#10243b"
              fontWeight="bold"
              px={7}
              py={4}
              borderRadius="lg"
            >
              开始找工作 →
            </Link>
            <Link
              href="/login?lastRoute=%2Fcareer%2Fworkspace"
              border="1px solid"
              borderColor="whiteAlpha.500"
              px={7}
              py={4}
              borderRadius="lg"
            >
              登录已有账号
            </Link>
          </Flex>
          <Text mt={4} fontSize="sm" color="gray.300">
            沿用现有账号登录，验证完成后直接返回求职工作台。
          </Text>
        </Container>
      </Box>
      <Container maxW="1100px" py={14}>
        <Heading size="lg">从找到岗位，到做出投递决定</Heading>
        <SimpleGrid columns={{ base: 1, md: 3 }} gap={6} mt={7}>
          {[
            ['01', '找到合适的方向', '输入城市与岗位，查看可核实的来源详情，收藏并对比候选机会。'],
            [
              '02',
              '整理属于你的资料',
              '保存岗位、上传并核对简历，建立自己的资料库，保留不同简历版本。'
            ],
            ['03', '带着证据做决定', '查看匹配分、原文引用和投递建议，优先处理条件缺口与准备事项。']
          ].map(([step, title, description]) => (
            <Box key={step} bg="white" borderWidth="1px" borderRadius="xl" p={7}>
              <Text color="blue.600" fontWeight="bold">
                {step}
              </Text>
              <Heading size="md" mt={4}>
                {title}
              </Heading>
              <Text color="gray.600" mt={4} lineHeight="1.8">
                {description}
              </Text>
            </Box>
          ))}
        </SimpleGrid>
        <Box mt={8} p={7} borderRadius="xl" bg="blue.50">
          <Heading size="sm">建议有出处，决定在你手里</Heading>
          <Text mt={3} color="gray.600">
            支持实习僧、国家大学生就业服务平台和腾讯校招等已接入来源。简历确认后才入库；匹配分依据本次证据计算，供你核对和判断，不自动投递。
          </Text>
        </Box>
      </Container>
    </CareerShell>
  );
}
