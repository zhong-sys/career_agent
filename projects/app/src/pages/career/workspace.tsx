import React from 'react';
import { Box, Container, Text } from '@chakra-ui/react';
import Auth from '@/components/Layout/auth';
import { CareerShell } from '@/pageComponents/jobSearch/CareerShell';
import { JobAssistantWorkspace } from '@/pageComponents/jobSearch/Workspace';
import { useUserStore } from '@/web/support/user/useUserStore';

/** 会话与API权限复用原实现，身份变化重新挂载私人工作区。 */
export default function CareerWorkspace() {
  const { userInfo } = useUserStore();
  const ownerId = userInfo ? `${userInfo._id}:${userInfo.team.teamId}` : undefined;
  return (
    <CareerShell>
      {!ownerId && (
        <Container py={12}>
          <Box role="status">
            <Text>正在确认登录状态…</Text>
          </Box>
        </Container>
      )}
      <Auth>
        {ownerId && <JobAssistantWorkspace key={ownerId} ownerId={ownerId} homeHref="/career" />}
      </Auth>
    </CareerShell>
  );
}
