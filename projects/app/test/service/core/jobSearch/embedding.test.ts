import { afterEach, describe, expect, it, vi } from 'vitest';
import { embedJobTexts } from '@fastgpt/service/core/jobSearch/rag/embedding';
vi.mock('@fastgpt/service/env', async (importOriginal) => ({
  ...(await importOriginal()),
  serviceEnv: {
    JOB_SEARCH_MODEL_BASE_URL: 'http://127.0.0.1:1235/v1',
    JOB_SEARCH_EMBEDDING_MODEL: 'test-embed',
    JOB_SEARCH_EMBEDDING_PREFIX: 'nomic'
  }
}));
afterEach(() => vi.unstubAllGlobals());
describe('local embedding response integrity', () => {
  it('batches requests and restores returned vector ordering by index', async () => {
    let round = 0;
    const fetcher = vi.fn().mockImplementation(async (_url, options) => {
      round++;
      const data = JSON.parse(options.body);
      return Response.json({
        data: data.input
          .map((_: string, index: number) => ({ index, embedding: [round, index + 1] }))
          .reverse()
      });
    });
    vi.stubGlobal('fetch', fetcher);
    const result = await embedJobTexts({
      texts: Array.from({ length: 17 }, (_, index) => `text${index}`),
      kind: 'document',
      signal: new AbortController().signal
    });
    expect(fetcher).toHaveBeenCalledTimes(2);
    expect(result[0]).toEqual([1, 1]);
    expect(result[15]).toEqual([1, 16]);
    expect(result[16]).toEqual([2, 1]);
    expect(JSON.parse(fetcher.mock.calls[0][1].body).input[0]).toBe('search_document: text0');
  });
  it('rejects missing vectors and changed dimensions rather than filling values', async () => {
    const fetcher = vi
      .fn()
      .mockResolvedValueOnce(Response.json({ data: [{ index: 0, embedding: [1, 2] }] }))
      .mockResolvedValueOnce(
        Response.json({
          data: [
            { index: 0, embedding: [1, 2] },
            { index: 1, embedding: [1, 2, 3] }
          ]
        })
      );
    vi.stubGlobal('fetch', fetcher);
    const options = {
      texts: ['one', 'two'],
      kind: 'query' as const,
      signal: new AbortController().signal
    };
    await expect(embedJobTexts(options)).rejects.toThrow('JOB_EMBEDDING_INVALID');
    await expect(embedJobTexts(options)).rejects.toThrow('JOB_EMBEDDING_DIMENSION');
  });
  it('rejects a zero vector and stops before requesting an already cancelled embedding', async () => {
    const fetcher = vi
      .fn()
      .mockResolvedValue(Response.json({ data: [{ index: 0, embedding: [0, 0] }] }));
    vi.stubGlobal('fetch', fetcher);
    await expect(
      embedJobTexts({ texts: ['one'], kind: 'query', signal: new AbortController().signal })
    ).rejects.toThrow('Zero embedding vector');
    const controller = new AbortController();
    controller.abort();
    await expect(
      embedJobTexts({ texts: ['one'], kind: 'query', signal: controller.signal })
    ).rejects.toMatchObject({ name: 'AbortError' });
    expect(fetcher).toHaveBeenCalledTimes(1);
  });
});
