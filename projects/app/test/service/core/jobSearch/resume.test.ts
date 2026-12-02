import { beforeEach, expect, it, vi } from 'vitest';
import {
  previewResume,
  ResumeLibraryService
} from '@fastgpt/service/core/jobSearch/resume/service';
import { validateResumeMatch, matchEvidence } from '@fastgpt/service/core/jobSearch/resume/match';
import { ResumeSaveSchema } from '@fastgpt/global/core/jobSearch/resume/type';
const collectionId = '507f1f77bcf86cd799439001';
const resumeId = '507f1f77bcf86cd799439002';
const text = '合成测试简历：使用 Python 开发 RAG 检索系统，完成文档分块、向量召回和引用展示。';
const parseFile = vi.fn();
beforeEach(() => vi.resetAllMocks());
it('returns editable text through text-only parsing before any persistence', async () => {
  parseFile.mockResolvedValue({ rawText: text });
  const result = await previewResume({
    input: { filename: '合成测试.PDF', base64: Buffer.from('%PDF-1.4 test').toString('base64') },
    signal: new AbortController().signal,
    parseFile
  });
  expect(result.text).toBe(text);
  expect(parseFile).toHaveBeenCalledWith(
    expect.objectContaining({ extension: 'pdf', textOnly: true })
  );
});
it('rejects unsupported, mismatched, oversized and scanned files at the preview boundary', async () => {
  const call = (filename: string, buffer: Buffer) =>
    previewResume({
      input: { filename, base64: buffer.toString('base64') },
      signal: new AbortController().signal,
      parseFile
    });
  await expect(call('test.exe', Buffer.from('test'))).rejects.toThrow('仅支持 PDF');
  await expect(call('test.pdf', Buffer.from('test'))).rejects.toThrow('文件内容与扩展名不一致');
  await expect(call('test.pdf', Buffer.alloc(2 * 1024 * 1024 + 1))).rejects.toThrow('超过2MB');
  expect(parseFile).not.toHaveBeenCalled();
  parseFile.mockResolvedValue({ rawText: ' ' });
  await expect(call('test.pdf', Buffer.from('%PDF-1.4'))).rejects.toThrow('未提取到足够文字');
});
it('requires explicit confirmation and creates a new native document without overwriting a version', async () => {
  expect(
    ResumeSaveSchema.safeParse({
      datasetId: collectionId,
      title: '测试简历',
      text,
      confirmed: false
    }).success
  ).toBe(false);
  const createDocument = vi.fn().mockResolvedValue(resumeId);
  const result = await new ResumeLibraryService({} as any).save({
    input: { datasetId: collectionId, title: '测试简历', text, confirmed: true },
    signal: new AbortController().signal,
    createDocument
  });
  expect(result).toEqual({ collectionId: resumeId, status: 'queued' });
  expect(createDocument).toHaveBeenCalledWith(
    expect.objectContaining({ text, hash: expect.stringMatching(/^[a-f0-9]{64}$/) })
  );
});
const evidence = [
  ...matchEvidence({
    hits: [{ id: 'job-chunk', text: '负责使用 Python 构建 RAG 知识检索系统。' }],
    kind: 'job',
    collectionId,
    title: 'RAG工程师'
  }),
  ...matchEvidence({
    hits: [{ id: 'resume-chunk', text }],
    kind: 'resume',
    collectionId: resumeId,
    title: '合成测试简历'
  })
];
const base = {
  status: 'insufficient_evidence' as const,
  summary: '',
  items: [],
  recall: { job: 1, resume: 1 },
  warnings: []
};
it('fills both quotations from native recalled evidence instead of accepting model-written facts', () => {
  const result = validateResumeMatch({
    base,
    evidence,
    draft: {
      items: [
        {
          status: 'supported',
          jobEvidenceIds: ['J1'],
          resumeEvidenceIds: ['R1'],
          requirement: '虚构要求',
          explanation: '虚构经历'
        }
      ]
    }
  });
  expect(result.items[0].requirement).toBe(evidence[0].text);
  expect(result.items[0].resumeEvidence[0].text).toBe(text);
  expect(JSON.stringify(result)).not.toContain('虚构');
});
it('rejects foreign evidence, wrong-sided IDs and unsupported positive judgments', () => {
  const run = (item: any) => validateResumeMatch({ base, evidence, draft: { items: [item] } });
  expect(() =>
    run({ status: 'supported', jobEvidenceIds: ['forged'], resumeEvidenceIds: ['R1'] })
  ).toThrow('匹配引用不属于');
  expect(() =>
    run({ status: 'supported', jobEvidenceIds: ['R1'], resumeEvidenceIds: ['J1'] })
  ).toThrow('匹配引用不属于');
  expect(() => run({ status: 'supported', jobEvidenceIds: ['J1'], resumeEvidenceIds: [] })).toThrow(
    '缺少对应的简历证据'
  );
  expect(() =>
    run({ status: 'not_found', jobEvidenceIds: ['J1'], resumeEvidenceIds: ['R1'] })
  ).toThrow('缺少对应的简历证据');
});
it('states missing evidence without declaring the candidate lacks the skill', () => {
  const result = validateResumeMatch({
    base,
    evidence,
    draft: { items: [{ status: 'not_found', jobEvidenceIds: ['J1'], resumeEvidenceIds: [] }] }
  });
  expect(result.items[0].explanation).toContain('不代表你不会');
});
it('does not turn a company introduction into a job requirement', () => {
  const items = matchEvidence({
    kind: 'job',
    collectionId,
    title: 'AI工程师',
    hits: [
      {
        id: 'native',
        text: '公司拥有多项知识产权，自主研发了智能芯片与人机交互平台。\n熟练掌握Python/C++/Java中至少一门主流编程语言。熟悉LangChain、LangGraph等至少一种框架。'
      }
    ]
  });
  expect(items).toHaveLength(2);
  expect(items.map((item) => item.text).join()).not.toContain('知识产权');
});
it('does not equate FastGPT with named frameworks, while allowing one of the alternative languages', () => {
  const check = (job: string, resume: string) => {
    const evidence = [
      ...matchEvidence({
        kind: 'job',
        collectionId,
        title: 'AI工程师',
        hits: [{ id: 'j', text: job }]
      }),
      ...matchEvidence({
        kind: 'resume',
        collectionId: resumeId,
        title: '简历',
        hits: [{ id: 'r', text: resume }]
      })
    ];
    return validateResumeMatch({
      base,
      evidence,
      draft: { items: [{ status: 'supported', jobEvidenceIds: ['J1'], resumeEvidenceIds: ['R1'] }] }
    }).items[0];
  };
  expect(
    check(
      '熟悉LangChain、LangGraph等至少一种开发框架。',
      '项目经历：使用 FastGPT 开发 RAG 检索助手。'
    ).status
  ).toBe('partial');
  expect(
    check(
      '熟练掌握Python/C++/Java中至少一门主流编程语言。',
      '项目经历：使用 Python 开发岗位检索服务。'
    ).status
  ).toBe('supported');
  expect(
    check('要求2027届本科毕业生，计算机相关专业优先。', '项目经历：使用 Python 开发岗位检索服务。')
      .status
  ).toBe('partial');
});
it('does not let an optional language hide a missing framework when legacy evidence groups requirements', () => {
  const evidence = [
    ...matchEvidence({
      kind: 'job',
      collectionId,
      title: '测试岗位',
      hits: [
        {
          id: 'job',
          text: '熟练掌握Python/C++/Java中至少一门主流编程语言。熟悉LangChain智能体开发框架。'
        }
      ]
    }),
    ...matchEvidence({
      kind: 'resume',
      collectionId: resumeId,
      title: '测试简历',
      hits: [{ id: 'resume', text: '项目经历：使用 Python 开发岗位检索服务。' }]
    })
  ];
  const result = validateResumeMatch({
    base,
    evidence,
    draft: {
      items: [{ status: 'supported', jobEvidenceIds: ['J1', 'J2'], resumeEvidenceIds: ['R1'] }]
    }
  });
  expect(result.items[0].status).toBe('partial');
  expect(result.assessment?.score).toBe(50);
});
