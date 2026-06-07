import * as fs from 'fs';
import * as path from 'path';
import { Article, CheckResult, CheckIssue, CliConfig } from '../types';

export function checkArticle(
  article: Article,
  config: CliConfig
): CheckResult {
  const errors: CheckIssue[] = [];
  const warnings: CheckIssue[] = [];

  const titleResult = checkTitle(article.title, config);
  errors.push(...titleResult.errors);
  warnings.push(...titleResult.warnings);

  const coverResult = checkCover(article.cover, config);
  errors.push(...coverResult.errors);
  warnings.push(...coverResult.warnings);

  const sensitiveResult = checkSensitiveWords(
    article.title + '\n' + article.content,
    config
  );
  errors.push(...sensitiveResult.errors);
  warnings.push(...sensitiveResult.warnings);

  const authorResult = checkAuthor(article.authorId, config);
  errors.push(...authorResult.errors);
  warnings.push(...authorResult.warnings);

  return {
    articleId: article.id,
    articleTitle: article.title,
    passed: errors.length === 0,
    errors,
    warnings,
  };
}

function checkTitle(
  title: string,
  config: CliConfig
): { errors: CheckIssue[]; warnings: CheckIssue[] } {
  const errors: CheckIssue[] = [];
  const warnings: CheckIssue[] = [];

  if (!title || title.trim().length === 0) {
    errors.push({
      type: 'title',
      level: 'error',
      message: '标题不能为空',
    });
    return { errors, warnings };
  }

  const len = title.trim().length;

  if (len < config.titleMinLength) {
    errors.push({
      type: 'title',
      level: 'error',
      message: `标题长度不足，当前 ${len} 字，最少需要 ${config.titleMinLength} 字`,
    });
  }

  if (len > config.titleMaxLength) {
    errors.push({
      type: 'title',
      level: 'error',
      message: `标题长度超限，当前 ${len} 字，最多允许 ${config.titleMaxLength} 字`,
    });
  }

  if (len > config.titleMaxLength * 0.8) {
    warnings.push({
      type: 'title',
      level: 'warning',
      message: `标题接近上限（${len}/${config.titleMaxLength}）`,
    });
  }

  return { errors, warnings };
}

function checkCover(
  cover: string | undefined,
  config: CliConfig
): { errors: CheckIssue[]; warnings: CheckIssue[] } {
  const errors: CheckIssue[] = [];
  const warnings: CheckIssue[] = [];

  if (!cover) {
    if (config.coverRequired) {
      errors.push({
        type: 'cover',
        level: 'error',
        message: '缺少封面图片',
      });
    } else {
      warnings.push({
        type: 'cover',
        level: 'warning',
        message: '建议添加封面图片以提升阅读体验',
      });
    }
    return { errors, warnings };
  }

  if (cover.startsWith('http://') || cover.startsWith('https://')) {
    return { errors, warnings };
  }

  if (fs.existsSync(cover)) {
    const ext = path.extname(cover).toLowerCase();
    if (!config.coverAllowedTypes.includes(ext)) {
      errors.push({
        type: 'cover',
        level: 'error',
        message: `封面图片格式不支持：${ext}，支持的格式：${config.coverAllowedTypes.join(
          ', '
        )}`,
      });
    }

    const stat = fs.statSync(cover);
    const sizeKB = stat.size / 1024;
    if (sizeKB > config.coverMaxSizeKB) {
      errors.push({
        type: 'cover',
        level: 'error',
        message: `封面图片过大：${sizeKB.toFixed(1)} KB，最大允许 ${config.coverMaxSizeKB} KB`,
      });
    }
  } else {
    warnings.push({
      type: 'cover',
      level: 'warning',
      message: `封面图片路径不存在或为远程地址：${cover}`,
    });
  }

  return { errors, warnings };
}

function checkSensitiveWords(
  content: string,
  config: CliConfig
): { errors: CheckIssue[]; warnings: CheckIssue[] } {
  const errors: CheckIssue[] = [];
  const warnings: CheckIssue[] = [];

  const found: string[] = [];
  for (const word of config.sensitiveWords.words) {
    if (content.includes(word)) {
      found.push(word);
    }
  }

  if (found.length > 0) {
    errors.push({
      type: 'sensitive',
      level: 'error',
      message: `发现 ${found.length} 个敏感词：${found.join('、')}`,
    });
  }

  return { errors, warnings };
}

function checkAuthor(
  authorId: string,
  config: CliConfig
): { errors: CheckIssue[]; warnings: CheckIssue[] } {
  const errors: CheckIssue[] = [];
  const warnings: CheckIssue[] = [];

  if (!authorId) {
    warnings.push({
      type: 'author',
      level: 'warning',
      message: '未设置作者信息',
    });
    return { errors, warnings };
  }

  const author = config.authors.find((a) => a.id === authorId);
  if (!author) {
    errors.push({
      type: 'author',
      level: 'error',
      message: `作者 ID 不存在：${authorId}`,
    });
  }

  return { errors, warnings };
}

export function replaceLinks(
  content: string,
  rules: { pattern: string; replacement: string }[]
): { content: string; replacedCount: number } {
  let result = content;
  let count = 0;

  for (const rule of rules) {
    const regex = new RegExp(escapeRegExp(rule.pattern), 'g');
    const matches = result.match(regex);
    if (matches) {
      count += matches.length;
      result = result.replace(regex, rule.replacement);
    }
  }

  return { content: result, replacedCount: count };
}

function escapeRegExp(string: string): string {
  return string.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

export function syncAuthorInfo(
  article: Article,
  config: CliConfig
): { updated: boolean; message: string } {
  const author = config.authors.find((a) => a.id === article.authorId);

  if (!author) {
    if (config.defaultAuthorId) {
      const defaultAuthor = config.authors.find(
        (a) => a.id === config.defaultAuthorId
      );
      if (defaultAuthor) {
        return {
          updated: true,
          message: `作者同步为默认作者：${defaultAuthor.name}`,
        };
      }
    }
    return { updated: false, message: '未找到匹配的作者' };
  }

  if (article.author !== author.name) {
    return {
      updated: true,
      message: `作者名同步：${article.author} → ${author.name}`,
    };
  }

  return { updated: false, message: '作者信息已是最新' };
}

export function filterArticlesByTag(
  articles: Article[],
  tags: string[]
): Article[] {
  if (tags.length === 0) return articles;

  return articles.filter((article) =>
    tags.some((tag) => article.tags.includes(tag))
  );
}
