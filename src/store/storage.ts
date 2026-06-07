import * as fs from 'fs';
import * as path from 'path';
import { v4 as uuidv4 } from 'uuid';
import dayjs from 'dayjs';
import {
  Article,
  Category,
  CliConfig,
  PublishRecord,
  Author,
} from '../types';

const WORKSPACE_DIR = '.cpub';
const CONFIG_FILE = 'config.json';
const ARTICLES_DIR = 'articles';
const CATEGORIES_FILE = 'categories.json';
const PUBLISH_RECORDS_FILE = 'publish-records.json';
const DRAFTS_DIR = 'drafts';
const MATERIALS_DIR = 'materials';

export class Storage {
  private basePath: string;

  constructor(cwd?: string) {
    this.basePath = path.resolve(cwd || process.cwd(), WORKSPACE_DIR);
  }

  getWorkspacePath(): string {
    return this.basePath;
  }

  isInitialized(): boolean {
    return fs.existsSync(path.join(this.basePath, CONFIG_FILE));
  }

  ensureInitialized(): void {
    if (!this.isInitialized()) {
      throw new Error(
        '工作目录未初始化，请先运行 cpub init 命令'
      );
    }
  }

  initWorkspace(config: Partial<CliConfig> = {}): CliConfig {
    const dirs = [
      this.basePath,
      path.join(this.basePath, ARTICLES_DIR),
      path.join(this.basePath, DRAFTS_DIR),
      path.join(this.basePath, MATERIALS_DIR),
    ];

    for (const dir of dirs) {
      if (!fs.existsSync(dir)) {
        fs.mkdirSync(dir, { recursive: true });
      }
    }

    const defaultConfig: CliConfig = {
      workspace: this.basePath,
      previewBaseUrl: 'https://preview.example.com',
      publishBaseUrl: 'https://www.example.com',
      titleMaxLength: 50,
      titleMinLength: 5,
      coverRequired: true,
      coverMaxSizeKB: 2048,
      coverAllowedTypes: ['.jpg', '.jpeg', '.png', '.gif', '.webp'],
      sensitiveWords: {
        words: ['敏感词1', '敏感词2', '违禁词'],
        replaceWith: '***',
      },
      linkReplaceRules: [
        {
          pattern: 'old-domain.com',
          replacement: 'new-domain.com',
        },
      ],
      authors: [
        {
          id: 'author-default',
          name: '默认作者',
          bio: '官方账号',
        },
      ],
      defaultAuthorId: 'author-default',
    };

    const mergedConfig = { ...defaultConfig, ...config };
    this.writeJSON(path.join(this.basePath, CONFIG_FILE), mergedConfig);

    const defaultCategory: Category = {
      id: uuidv4(),
      name: '默认栏目',
      slug: 'default',
      description: '默认栏目',
      articleCount: 0,
    };
    this.writeJSON(
      path.join(this.basePath, CATEGORIES_FILE),
      [defaultCategory]
    );

    this.writeJSON(
      path.join(this.basePath, PUBLISH_RECORDS_FILE),
      []
    );

    return mergedConfig;
  }

  getConfig(): CliConfig {
    this.ensureInitialized();
    return this.readJSON<CliConfig>(
      path.join(this.basePath, CONFIG_FILE)
    );
  }

  saveConfig(config: CliConfig): void {
    this.writeJSON(
      path.join(this.basePath, CONFIG_FILE),
      config
    );
  }

  getCategories(): Category[] {
    this.ensureInitialized();
    return this.readJSON<Category[]>(
      path.join(this.basePath, CATEGORIES_FILE)
    );
  }

  getCategoriesWithCount(): (Category & { articleCount: number; publishedCount: number; draftCount: number })[] {
    this.ensureInitialized();
    const categories = this.getCategories();
    const articles = this.getArticles();

    return categories.map((cat) => {
      const catArticles = articles.filter(
        (a) => a.category === cat.slug
      );
      const publishedCount = catArticles.filter(
        (a) => a.status === 'published'
      ).length;
      const draftCount = catArticles.filter(
        (a) => a.status === 'draft'
      ).length;
      return {
        ...cat,
        articleCount: catArticles.length,
        publishedCount,
        draftCount,
      };
    });
  }

  saveCategories(categories: Category[]): void {
    this.writeJSON(
      path.join(this.basePath, CATEGORIES_FILE),
      categories
    );
  }

  addCategory(name: string, slug: string, description?: string): Category {
    const categories = this.getCategories();
    const category: Category = {
      id: uuidv4(),
      name,
      slug,
      description,
      articleCount: 0,
    };
    categories.push(category);
    this.saveCategories(categories);
    return category;
  }

  getArticles(): Article[] {
    this.ensureInitialized();
    const articlesDir = path.join(this.basePath, ARTICLES_DIR);
    if (!fs.existsSync(articlesDir)) return [];

    const files = fs
      .readdirSync(articlesDir)
      .filter((f) => f.endsWith('.json'));

    const articles: Article[] = [];
    for (const file of files) {
      try {
        const article = this.readJSON<Article>(
          path.join(articlesDir, file)
        );
        articles.push(article);
      } catch (e) {
        // skip invalid files
      }
    }
    return articles.sort(
      (a, b) =>
        new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime()
    );
  }

  getArticleById(id: string): Article | null {
    const articlesDir = path.join(this.basePath, ARTICLES_DIR);
    const filePath = path.join(articlesDir, `${id}.json`);
    if (!fs.existsSync(filePath)) return null;
    return this.readJSON<Article>(filePath);
  }

  saveArticle(article: Article): Article {
    const articlesDir = path.join(this.basePath, ARTICLES_DIR);
    if (!fs.existsSync(articlesDir)) {
      fs.mkdirSync(articlesDir, { recursive: true });
    }
    article.updatedAt = dayjs().toISOString();
    this.writeJSON(
      path.join(articlesDir, `${article.id}.json`),
      article
    );
    return article;
  }

  createArticle(data: Partial<Article>): Article {
    const config = this.getConfig();
    const now = dayjs().toISOString();
    const article: Article = {
      id: uuidv4(),
      title: data.title || '无标题文章',
      content: data.content || '',
      cover: data.cover,
      summary: data.summary,
      author: data.author || config.authors[0]?.name || '未知作者',
      authorId: data.authorId || config.defaultAuthorId || '',
      category: data.category || 'default',
      tags: data.tags || [],
      status: 'draft',
      version: 1,
      createdAt: now,
      updatedAt: now,
      views: 0,
      likes: 0,
      comments: 0,
    };
    return this.saveArticle(article);
  }

  deleteArticle(id: string): boolean {
    const articlesDir = path.join(this.basePath, ARTICLES_DIR);
    const filePath = path.join(articlesDir, `${id}.json`);
    if (fs.existsSync(filePath)) {
      fs.unlinkSync(filePath);
      return true;
    }
    return false;
  }

  getDrafts(): Article[] {
    return this.getArticles().filter((a) => a.status === 'draft');
  }

  getPublishRecords(): PublishRecord[] {
    this.ensureInitialized();
    const filePath = path.join(
      this.basePath,
      PUBLISH_RECORDS_FILE
    );
    if (!fs.existsSync(filePath)) return [];
    return this.readJSON<PublishRecord[]>(filePath).sort(
      (a, b) =>
        new Date(b.publishedAt).getTime() -
        new Date(a.publishedAt).getTime()
    );
  }

  addPublishRecord(record: Omit<PublishRecord, 'id' | 'publishedAt'>): PublishRecord {
    const records = this.getPublishRecords();
    const newRecord: PublishRecord = {
      ...record,
      id: uuidv4(),
      publishedAt: dayjs().toISOString(),
    };
    records.unshift(newRecord);
    this.writeJSON(
      path.join(this.basePath, PUBLISH_RECORDS_FILE),
      records
    );
    return newRecord;
  }

  getMaterialsDir(): string {
    return path.join(this.basePath, MATERIALS_DIR);
  }

  getDraftsDir(): string {
    return path.join(this.basePath, DRAFTS_DIR);
  }

  private readJSON<T>(filePath: string): T {
    const content = fs.readFileSync(filePath, 'utf-8');
    return JSON.parse(content) as T;
  }

  private writeJSON(filePath: string, data: unknown): void {
    const dir = path.dirname(filePath);
    if (!fs.existsSync(dir)) {
      fs.mkdirSync(dir, { recursive: true });
    }
    fs.writeFileSync(filePath, JSON.stringify(data, null, 2), 'utf-8');
  }
}

export const storage = new Storage();
