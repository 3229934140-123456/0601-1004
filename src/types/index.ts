export interface Author {
  id: string;
  name: string;
  avatar?: string;
  bio?: string;
}

export interface Article {
  id: string;
  title: string;
  content: string;
  cover?: string;
  summary?: string;
  author: string;
  authorId: string;
  category: string;
  tags: string[];
  status: 'draft' | 'reviewing' | 'published' | 'failed';
  version: number;
  createdAt: string;
  updatedAt: string;
  scheduledAt?: string;
  publishedAt?: string;
  reviewUrl?: string;
  views?: number;
  likes?: number;
  comments?: number;
  failReason?: string;
}

export interface Category {
  id: string;
  name: string;
  slug: string;
  description?: string;
  articleCount: number;
}

export interface PublishRecord {
  id: string;
  articleId: string;
  articleTitle: string;
  status: 'success' | 'failed' | 'pending';
  publishedAt: string;
  version: number;
  errorMessage?: string;
  rollbackAvailable: boolean;
}

export interface SensitiveWordConfig {
  words: string[];
  replaceWith: string;
}

export interface LinkReplaceRule {
  pattern: string;
  replacement: string;
}

export interface CliConfig {
  workspace: string;
  previewBaseUrl: string;
  publishBaseUrl: string;
  titleMaxLength: number;
  titleMinLength: number;
  coverRequired: boolean;
  coverMaxSizeKB: number;
  coverAllowedTypes: string[];
  sensitiveWords: SensitiveWordConfig;
  linkReplaceRules: LinkReplaceRule[];
  authors: Author[];
  defaultAuthorId?: string;
}

export interface CheckResult {
  articleId: string;
  articleTitle: string;
  passed: boolean;
  errors: CheckIssue[];
  warnings: CheckIssue[];
}

export interface CheckIssue {
  type: 'title' | 'cover' | 'content' | 'sensitive' | 'author' | 'link';
  level: 'error' | 'warning';
  message: string;
  position?: string;
}

export interface StatsData {
  totalArticles: number;
  publishedCount: number;
  draftCount: number;
  reviewingCount: number;
  failedCount: number;
  totalViews: number;
  totalLikes: number;
  totalComments: number;
  byCategory: { category: string; count: number; views: number }[];
  byTag: { tag: string; count: number }[];
  topArticles: Article[];
}

export interface MaterialFile {
  path: string;
  name: string;
  type: 'markdown' | 'image' | 'other';
  size: number;
  modifiedAt: string;
}
