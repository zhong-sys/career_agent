import { expect, it } from 'vitest';
import createDataset from '@/pages/api/core/dataset/create';
import save from '@/pages/api/core/jobSearch/resume/save';
import list from '@/pages/api/core/jobSearch/resume/list';
import { getRootUser } from '@test/datas/users';
import { Call } from '@test/utils/request';
import { MongoDatasetCollection } from '@fastgpt/service/core/dataset/collection/schema';
import { MongoDatasetTraining } from '@fastgpt/service/core/dataset/training/schema';
const text =
  '合成测试简历：使用 Python 构建 RAG 检索系统，负责分块、向量召回、引用校验与自动评测。';
it('saves confirmed versions only in a private native dataset and isolates their owner', async () => {
  const owner = await getRootUser();
  const foreign = await getRootUser();
  const shared = await Call(createDataset, {
    auth: owner,
    method: 'POST',
    body: { name: 'shared-jobs', intro: '', type: 'dataset', inheritPermission: true }
  });
  const denied = await Call(save, {
    auth: owner,
    method: 'POST',
    body: { datasetId: shared.data, title: '合成简历', text, confirmed: true }
  });
  expect(denied.code).toBe(500);
  expect(String(denied.error)).toContain('不继承团队权限');
  const created = await Call(createDataset, {
    auth: owner,
    method: 'POST',
    body: { name: 'private-resume', intro: '', type: 'dataset', inheritPermission: false }
  });
  expect(created.code, String(created.error)).toBe(200);
  const datasetId = created.data;
  const body = { datasetId, title: '合成简历', text, confirmed: true };
  const unconfirmed = await Call(save, {
    auth: owner,
    method: 'POST',
    body: { ...body, confirmed: false }
  });
  expect(unconfirmed.code).toBe(500);
  expect(await MongoDatasetCollection.countDocuments({ datasetId })).toBe(0);
  const first = await Call(save, { auth: owner, method: 'POST', body });
  expect(first.code, String(first.error)).toBe(200);
  const second = await Call(save, {
    auth: owner,
    method: 'POST',
    body: { ...body, title: '第二版本' }
  });
  expect(second.code, String(second.error)).toBe(200);
  expect(first.data.collectionId).not.toBe(second.data.collectionId);
  expect(await MongoDatasetTraining.countDocuments({ datasetId })).toBeGreaterThan(0);
  const own = await Call(list, { auth: owner, method: 'POST', body: { datasetId } });
  expect(own.code, String(own.error)).toBe(200);
  expect(own.data.total).toBe(2);
  expect(own.data.items[0].text).toBe(text);
  const other = await Call(list, { auth: foreign, method: 'POST', body: { datasetId } });
  expect(other.code).toBe(500);
  const anonymous = await Call(list, { method: 'POST', body: { datasetId } });
  expect(anonymous.code).toBe(500);
});
