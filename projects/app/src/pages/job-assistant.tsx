import React from 'react';
import { useUserStore } from '@/web/support/user/useUserStore';
import { JobAssistantWorkspace } from '@/pageComponents/jobSearch/Workspace';

/** 按账号和团队重新挂载工作区，避免用户切换身份后展示上一账号的结果和本机记录。 */
export default function JobAssistant() {
  const { userInfo } = useUserStore();
  if (!userInfo) return null;
  const ownerId = `${userInfo._id}:${userInfo.team.teamId}`;
  return <JobAssistantWorkspace key={ownerId} ownerId={ownerId} />;
}
