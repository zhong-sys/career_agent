import React, { useState } from 'react';
import Head from 'next/head';
import { Box, Button, Container, Flex, Link, Text } from '@chakra-ui/react';
import { useRouter } from 'next/router';
import { useUserStore } from '@/web/support/user/useUserStore';
import { clearToken } from '@/web/support/user/auth';
import { useToast } from '@fastgpt/web/hooks/useToast';
import { getErrText } from '@fastgpt/global/common/error/utils';

/** 独立产品导航；共享后端会话和业务接口，不挂载平台管理导航或弹窗。 */
export function CareerShell({ children }: { children: React.ReactNode }) {
  const { userInfo, setUserInfo } = useUserStore();
  const router = useRouter();
  const { toast } = useToast();
  const [leaving, setLeaving] = useState(false);
  return (
    // 全局主题锁定了页面滚动，独立网页由公共布局承接滚动。
    <Box h="100%" overflowY="auto" bg="#f5f7fb" color="#152238">
      <Head>
        <title>职途 · Career Agent</title>
        <meta name="description" content="查找岗位、管理简历，用原文证据分析岗位适配与投递方向。" />
      </Head>
      <Box as="header" bg="white" borderBottom="1px solid" borderColor="gray.200">
        <Container maxW="1200px">
          <Flex minH="72px" align="center" justify="space-between" gap={4} wrap="wrap" py={3}>
            <Link
              href="/career"
              fontWeight="bold"
              fontSize="xl"
              _hover={{ textDecoration: 'none' }}
            >
              职途{' '}
              <Text as="span" fontSize="sm" color="blue.600">
                Career Agent
              </Text>
            </Link>
            <Flex as="nav" gap={6} fontSize="sm" align="center">
              <Link href="/career">首页</Link>
              <Link href="/career/workspace">求职工作台</Link>
              {userInfo && (
                <Button
                  size="sm"
                  variant="ghost"
                  isLoading={leaving}
                  onClick={async () => {
                    setLeaving(true);
                    try {
                      await clearToken();
                      setUserInfo(null);
                      await router.replace('/career');
                    } catch (error) {
                      toast({ status: 'error', title: getErrText(error, '退出未完成，请重试') });
                    } finally {
                      setLeaving(false);
                    }
                  }}
                >
                  退出登录
                </Button>
              )}
            </Flex>
          </Flex>
        </Container>
      </Box>
      <Box as="main">{children}</Box>
      <Box as="footer" textAlign="center" py={6} fontSize="sm" color="gray.600">
        职途 · 用真实岗位和简历证据，辅助你的求职决策
      </Box>
    </Box>
  );
}
