/** 仅供固定招聘来源读取公开响应；限制协议、来源、字节、时间和跳转，不接受用户 URL。 */
export async function readJobSource(url: URL | string, signal: AbortSignal): Promise<string> {
  const target = new URL(url);
  if (
    target.protocol !== 'https:' ||
    !['www.shixiseng.com', 'careers.tencent.com', 'www.ncss.cn'].includes(target.hostname)
  ) {
    throw new Error('JOB_SOURCE_NOT_ALLOWED');
  }
  const response = await fetch(target, { signal, redirect: 'error' });
  if (!response.ok || !response.body) {
    await response.body?.cancel();
    throw new Error('JOB_SOURCE_HTTP_ERROR');
  }
  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let bytes = 0;
  let text = '';
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      bytes += value.byteLength;
      if (bytes > 1024 * 1024) throw new Error('JOB_SOURCE_PAGE_TOO_LARGE');
      text += decoder.decode(value, { stream: true });
    }
    return text + decoder.decode();
  } finally {
    await reader.cancel().catch(() => undefined);
    reader.releaseLock();
  }
}
