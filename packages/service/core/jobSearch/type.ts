import type { JobListing } from '@fastgpt/global/core/jobSearch/type';

export type JobSourceResult = {
  jobs: JobListing[];
  warnings: string[];
  available: boolean;
  hasMore: boolean;
  scannedCount: number;
  discoveredCount?: number;
};
