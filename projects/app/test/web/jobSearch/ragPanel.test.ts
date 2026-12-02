import React, { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { JSDOM } from 'jsdom';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { JobRagPanel } from '@/pageComponents/jobSearch/RagPanel';
import type {
  AskJobKnowledgeResult,
  JobKnowledgeMeta
} from '@fastgpt/global/core/jobSearch/rag/type';
const mocks = vi.hoisted(() => ({ post: vi.fn() }));
vi.mock('@/web/common/api/request', () => ({ POST: mocks.post }));
vi.mock('@chakra-ui/react', () =>
  Object.fromEntries(
    [
      'Alert',
      'AlertIcon',
      'Badge',
      'Box',
      'Button',
      'Flex',
      'FormControl',
      'FormLabel',
      'Heading',
      'Link',
      'Stack',
      'Table',
      'Tbody',
      'Td',
      'Text',
      'Textarea',
      'Th',
      'Thead',
      'Tr'
    ].map((name) => [
      name,
      ({ children, onClick, onSubmit, onChange, value, href, as, id, type }: any) =>
        React.createElement(
          as ??
            (
              {
                Button: 'button',
                Link: 'a',
                Textarea: 'textarea',
                FormLabel: 'label',
                Table: 'table',
                Tbody: 'tbody',
                Td: 'td',
                Th: 'th',
                Thead: 'thead',
                Tr: 'tr'
              } as any
            )[name] ??
            'div',
          { onClick, onSubmit, onChange, value, href, id, type },
          children
        )
    ])
  )
);
const knowledge: JobKnowledgeMeta = {
  id: 'f509b950-9175-4fd6-b5ea-b99cc92675f1',
  jobCount: 2,
  chunkCount: 3,
  mode: 'lexical',
  coverage: 'latest_batch',
  truncated: false,
  expiresAt: new Date(Date.now() + 100000).toISOString()
};
const response = (text: string): AskJobKnowledgeResult => ({
  knowledge,
  plan: { tool: 'hybrid_search', query: 'Python RAG', jobIds: [] },
  status: 'answered',
  answer: text,
  points: [
    {
      text,
      citations: [
        {
          chunkId: 'a'.repeat(24),
          jobId: 'job',
          title: '测试岗位',
          company: '测试公司',
          url: 'https://example.com/job',
          quote: '岗位原文需要Python和RAG'
        }
      ]
    }
  ],
  retrieval: { mode: 'hybrid', reranked: true, hits: [] },
  trace: [],
  warnings: []
});
let dom: JSDOM;
let root: Root;
let container: HTMLDivElement;
beforeEach(async () => {
  mocks.post.mockReset();
  dom = new JSDOM('<html><body></body></html>', { url: 'http://localhost/' });
  vi.stubGlobal('window', dom.window);
  vi.stubGlobal('document', dom.window.document);
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  container = document.createElement('div');
  document.body.appendChild(container);
  root = createRoot(container);
  await act(async () => root.render(React.createElement(JobRagPanel, { knowledge })));
});
afterEach(async () => {
  await act(async () => root.unmount());
  dom.window.close();
  vi.unstubAllGlobals();
});
async function click(label: string) {
  const button = [...container.querySelectorAll('button')].find(
    (button) => button.textContent === label
  );
  expect(button).toBeDefined();
  await act(async () =>
    button!.dispatchEvent(new dom.window.MouseEvent('click', { bubbles: true }))
  );
}
async function submit() {
  await act(async () =>
    container
      .querySelector('form')!
      .dispatchEvent(new dom.window.Event('submit', { bubbles: true, cancelable: true }))
  );
}
it('renders a grounded answer and only sends the server snapshot ID and question', async () => {
  mocks.post.mockResolvedValue(response('可核对的回答'));
  await click('哪些岗位要求 Python 或 RAG？');
  await submit();
  expect(mocks.post.mock.calls[0][1]).toEqual({
    knowledgeId: knowledge.id,
    question: '哪些岗位要求 Python 或 RAG？'
  });
  expect(container.textContent).toContain('可核对的回答');
  expect(container.textContent).toContain('岗位原文需要Python和RAG');
  expect(container.textContent).toContain('真实向量 + 关键词检索');
  expect(container.querySelector('a')?.getAttribute('href')).toBe('https://example.com/job');
});
it('ignores a late answer after cancellation and keeps the later result', async () => {
  let resolveOld!: (value: AskJobKnowledgeResult) => void;
  mocks.post.mockReturnValueOnce(
    new Promise((resolve) => {
      resolveOld = resolve;
    })
  );
  await click('哪些岗位要求 Python 或 RAG？');
  await submit();
  await click('取消问答');
  mocks.post.mockResolvedValueOnce(response('最新回答'));
  await submit();
  await act(async () => resolveOld(response('迟到的旧回答')));
  expect(container.textContent).toContain('最新回答');
  expect(container.textContent).not.toContain('迟到的旧回答');
});
