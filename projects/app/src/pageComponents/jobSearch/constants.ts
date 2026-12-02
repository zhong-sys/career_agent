import type { SavedJobStatus } from '@fastgpt/global/core/jobSearch/type';

export const savedJobStatusLabels: Record<SavedJobStatus, string> = {
  saved: '待投递',
  applied: '已投递',
  interview: '面试中',
  offer: '已获 Offer',
  closed: '已结束'
};
export const jobSourceLabels = {
  shixiseng: '实习僧',
  tencent: '腾讯招聘',
  boss: 'BOSS 直聘',
  ncss: '国家大学生就业服务平台'
};
export const jobEmploymentLabels = { internship: '实习', fulltime: '全职', unknown: '类型待核对' };
