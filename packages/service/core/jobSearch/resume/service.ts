import { createHash } from 'node:crypto';
import { injectRepo } from '@fastgpt/dal/db/container';
import { JobLibraryRepoToken } from '@fastgpt/dal/db/repos/jobLibrary/repo';
import type { JobLibraryRepository } from '@fastgpt/dal/db/repos/jobLibrary/repo.type';
import {
  ResumeListResultSchema,
  ResumePreviewSchema,
  ResumeSaveResultSchema,
  type ResumeParse,
  type ResumeSave
} from '@fastgpt/global/core/jobSearch/resume/type';
import { UserError } from '@fastgpt/global/common/error/utils';

/** 有界本地解析：只提取文本，确认前不保存文件、图片、向量或模型生成信息。 */
export async function previewResume({
  input,
  parseFile,
  signal
}: {
  input: ResumeParse;
  signal: AbortSignal;
  parseFile: (props: {
    extension: string;
    buffer: Buffer;
    encoding: string;
    textOnly: true;
  }) => Promise<{ rawText: string }>;
}) {
  const extension = input.filename.split('.').pop()?.toLowerCase();
  if (extension !== 'pdf' && extension !== 'docx')
    throw new UserError('仅支持 PDF、DOCX；也可以直接粘贴简历正文');
  if (!/^[A-Za-z0-9+/]+={0,2}$/.test(input.base64)) throw new UserError('文件编码无效');
  const buffer = Buffer.from(input.base64, 'base64');
  if (
    !buffer.length ||
    buffer.length > 2 * 1024 * 1024 ||
    buffer.toString('base64') !== input.base64
  )
    throw new UserError('文件无效或超过2MB');
  if (
    extension === 'pdf'
      ? !buffer.subarray(0, 5).equals(Buffer.from('%PDF-'))
      : !buffer.subarray(0, 4).equals(Buffer.from([0x50, 0x4b, 0x03, 0x04]))
  )
    throw new UserError('文件内容与扩展名不一致');
  signal.throwIfAborted();
  const { rawText } = await parseFile({ extension, buffer, encoding: 'utf-8', textOnly: true });
  signal.throwIfAborted();
  const text = rawText.replace(/\u0000/g, '').trim();
  if (text.length < 30) throw new UserError('未提取到足够文字；扫描简历请先转为文字或手动粘贴');
  if (text.length > 24000) throw new UserError('解析正文超过24000字符，请精简后粘贴确认');
  return ResumePreviewSchema.parse({
    title: input.filename.replace(/\.(pdf|docx)$/i, '').slice(0, 80),
    text
  });
}

/** 简历权威正文保存在原生 Collection 元数据，创建和索引由注入的原生写入口负责。 */
export class ResumeLibraryService {
  constructor(private readonly repo: JobLibraryRepository = injectRepo(JobLibraryRepoToken)) {}
  async list({
    actor,
    datasetId,
    page
  }: {
    actor: { teamId: string; tmbId: string };
    datasetId: string;
    page: number;
  }) {
    const result = await this.repo.listResumes({
      teamId: actor.teamId,
      tmbId: actor.tmbId,
      datasetId,
      offset: (page - 1) * 20,
      limit: 20
    });
    return ResumeListResultSchema.parse({
      total: result.total,
      items: result.rows.map((row) => ({ collectionId: row._id, ...row.metadata.jobResume }))
    });
  }
  async save({
    input,
    signal,
    createDocument
  }: {
    input: ResumeSave;
    signal: AbortSignal;
    createDocument: (document: {
      title: string;
      text: string;
      hash: string;
      confirmedAt: string;
    }) => Promise<string>;
  }) {
    signal.throwIfAborted();
    const hash = createHash('sha256').update(input.text).digest('hex');
    const collectionId = await createDocument({
      title: input.title,
      text: input.text,
      hash,
      confirmedAt: new Date().toISOString()
    });
    return ResumeSaveResultSchema.parse({ collectionId, status: 'queued' });
  }
}
