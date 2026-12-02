import React, { useEffect } from 'react';
import { Box } from '@chakra-ui/react';
import { useContextSelector } from 'use-context-selector';
import AppContextProvider, { AppContext } from '@/pageComponents/app/detail/context';
import Workflow from '@/pageComponents/app/detail/Workflow';
import { useChatStore } from '@/web/core/chat/context/useChatStore';
import { ChatSourceEnum } from '@fastgpt/global/core/chat/constants';
import { AppTypeEnum } from '@fastgpt/global/core/app/constants';
import { useRequiredQueryParam } from '@/web/common/hooks/useRequiredQueryParam';

/** 复用平台完整画布、保存与调试能力；AppContext 保持原应用权限检查。 */
function Editor() {
  const appId = useContextSelector(AppContext, (ctx) => ctx.appId);
  const detail = useContextSelector(AppContext, (ctx) => ctx.appDetail);
  const { appId: storeAppId, source, setAppId, setSource } = useChatStore();
  useEffect(() => {
    if (detail._id === appId) {
      setSource(ChatSourceEnum.test);
      setAppId(appId);
    }
  }, [appId, detail._id, setAppId, setSource]);
  if (!detail._id || detail._id !== appId) return null;
  if (detail.type !== AppTypeEnum.workflow) return <Box p={6}>请选择工作流应用。</Box>;
  if (storeAppId !== appId || source !== ChatSourceEnum.test) return null;
  return <Workflow key={appId} />;
}
export default function JobWorkflowEditor() {
  const appId = useRequiredQueryParam('appId', { fallbackRoute: '/job-assistant' });
  return appId ? (
    <AppContextProvider>
      <Editor />
    </AppContextProvider>
  ) : null;
}
