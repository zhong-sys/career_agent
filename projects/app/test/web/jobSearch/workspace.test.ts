import React, { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { JSDOM } from 'jsdom';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { JobAssistantWorkspace } from '@/pageComponents/jobSearch/Workspace';
import type { JobSearchResult } from '@fastgpt/global/core/jobSearch/type';

const mocks = vi.hoisted(() => ({ post: vi.fn() }));
vi.mock('@/web/common/api/request', () => ({ POST: mocks.post }));
vi.mock('@/web/jobSearch/useSavedJobs', () => ({
  useSavedJobs: () => ({
    entries: [],
    ready: true,
    writable: true,
    error: '',
    save: vi.fn(),
    update: vi.fn(),
    remove: vi.fn()
  })
}));
vi.mock('@/pageComponents/jobSearch/SearchForm', () => ({
  JobSearchForm: ({ onSearch, onCancel }: any) =>
    React.createElement(
      'div',
      null,
      React.createElement(
        'button',
        { onClick: () => onSearch({ city: '杭州', keyword: '前端' }) },
        '开始查询'
      ),
      React.createElement('button', { onClick: onCancel }, '取消查询')
    )
}));
vi.mock('@/pageComponents/jobSearch/JobCard', () => ({
  JobCard: ({ job }: any) => React.createElement('article', null, job.title)
}));
vi.mock('@/pageComponents/jobSearch/SavedPanel', () => ({ SavedPanel: () => null }));
vi.mock('@/pageComponents/jobSearch/ComparePanel', () => ({ ComparePanel: () => null }));
vi.mock('@/pageComponents/jobSearch/RagPanel', () => ({ JobRagPanel: () => null }));
vi.mock('@/pageComponents/jobSearch/LibraryPanel', () => ({ JobLibraryPanel: () => null }));
vi.mock('@/pageComponents/jobSearch/ResumePanel', () => ({ JobResumePanel: () => null }));
vi.mock('@chakra-ui/react', () =>
  Object.fromEntries(
    [
      'Alert',
      'AlertIcon',
      'Badge',
      'Box',
      'Container',
      'Flex',
      'Heading',
      'Link',
      'Stack',
      'Tab',
      'TabList',
      'TabPanel',
      'TabPanels',
      'Tabs',
      'Text',
      'Button'
    ].map((name) => [
      name,
      ({ children, onClick, href }: any) =>
        React.createElement(
          name === 'Button' ? 'button' : name === 'Link' ? 'a' : 'div',
          { onClick, href },
          children
        )
    ])
  )
);

let dom: JSDOM;
let root: Root;
let container: HTMLDivElement;
const result = (name: string): JobSearchResult => ({
  jobs: [
    {
      id: name,
      title: name,
      company: '示例',
      city: '杭州',
      salary: '',
      education: '',
      schedule: '',
      description: '前端',
      address: '',
      refreshedAt: '',
      deadline: '',
      url: `https://www.shixiseng.com/intern/inn_${name}`,
      reason: ''
    }
  ],
  modelStatus: 'unavailable',
  warnings: [],
  checkedAt: new Date().toISOString()
});
beforeEach(async () => {
  mocks.post.mockReset();
  dom = new JSDOM('<html><body></body></html>', { url: 'http://localhost/' });
  vi.stubGlobal('window', dom.window);
  vi.stubGlobal('document', dom.window.document);
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  container = document.createElement('div');
  document.body.appendChild(container);
  root = createRoot(container);
  await act(async () =>
    root.render(React.createElement(JobAssistantWorkspace, { ownerId: 'owner' }))
  );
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
it('preserves existing results during a query and ignores late responses after cancellation', async () => {
  mocks.post.mockResolvedValueOnce(result('first'));
  await click('开始查询');
  let completeOld!: (value: JobSearchResult) => void;
  mocks.post.mockReturnValueOnce(
    new Promise((resolve) => {
      completeOld = resolve;
    })
  );
  await click('开始查询');
  expect(container.querySelector('article')?.textContent).toBe('first');
  await click('取消查询');
  mocks.post.mockResolvedValueOnce(result('latest'));
  await click('开始查询');
  await act(async () => completeOld(result('stale')));
  expect(container.querySelector('article')?.textContent).toBe('latest');
});

it('reuses the returned search plan for the next batch without changing city or keyword', async () => {
  const searchPlan = {
    keywords: ['前端', 'web前端'],
    origin: 'model' as const,
    summary: '模型检索规划'
  };
  mocks.post.mockResolvedValueOnce({ ...result('first'), searchPlan, hasMore: true, page: 1 });
  await click('开始查询');
  mocks.post.mockResolvedValueOnce({ ...result('second'), searchPlan, hasMore: false, page: 2 });
  await click('读取下一批详情（不保证有匹配结果）');
  expect(mocks.post.mock.calls[1][1]).toEqual({
    city: '杭州',
    keyword: '前端',
    page: 2,
    searchKeywords: ['前端', 'web前端']
  });
  expect(container.querySelectorAll('article')).toHaveLength(2);
});

it('displays disconnected sources without sending users to external search pages', async () => {
  mocks.post.mockResolvedValueOnce({
    ...result('verified'),
    sources: [{ source: 'boss', status: 'not_connected', message: '尚无可用数据接口，未执行检索' }]
  });
  await click('开始查询');
  expect(container.querySelector('article')?.textContent).toBe('verified');
  expect(container.textContent).toContain('BOSS 直聘：未接入');
  expect(container.textContent).not.toContain('浏览器辅助读取');
  expect(
    [...container.querySelectorAll('a')].every((link) => !link.href.includes('zhipin.com'))
  ).toBe(true);
});
