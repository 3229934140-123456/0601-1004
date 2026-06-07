import { Command } from 'commander';
import chalk from 'chalk';
import * as fs from 'fs';
import * as path from 'path';
import inquirer from 'inquirer';
import { storage } from '../store/storage';
import * as logger from '../utils/logger';
import {
  readMaterialFile,
  scanMaterialsDir,
  formatFileSize,
} from '../utils/material';
import { filterArticlesByTag } from '../utils/checker';
import { Article } from '../types';

export function registerDraftCommand(program: Command): void {
  const draft = program
    .command('draft')
    .description('管理文章草稿');

  draft
    .command('list')
    .description('列出所有草稿')
    .option('-t, --tag <tags>', '按标签筛选，多个标签用逗号分隔')
    .option('-c, --category <name>', '按栏目筛选')
    .option('--limit <n>', '显示数量限制', '20')
    .action((options) => {
      try {
        storage.ensureInitialized();
        let drafts = storage.getDrafts();

        if (options.tag) {
          const tags = String(options.tag)
            .split(',')
            .map((t: string) => t.trim());
          drafts = filterArticlesByTag(drafts, tags);
        }

        if (options.category) {
          drafts = drafts.filter((a) => a.category === options.category);
        }

        const limit = parseInt(options.limit, 10);
        drafts = drafts.slice(0, limit);

        if (drafts.length === 0) {
          logger.info('暂无草稿文章');
          return;
        }

        logger.title(`草稿列表 (${drafts.length} 篇)`);

        const table = logger.createTable([
          'ID',
          '标题',
          '栏目',
          '标签',
          '版本',
          '更新时间',
        ]);

        for (const draft of drafts) {
          table.push([
            chalk.gray(draft.id.slice(0, 8)),
            logger.truncate(draft.title, 30),
            draft.category,
            draft.tags.length > 0
              ? draft.tags.slice(0, 3).join(', ')
              : '-',
            `v${draft.version}`,
            logger.formatDate(draft.updatedAt),
          ]);
        }

        console.log(table.toString());
      } catch (err) {
        const message =
          err instanceof Error ? err.message : String(err);
        logger.error(message);
        process.exit(1);
      }
    });

  draft
    .command('create')
    .description('创建新的文章草稿')
    .option('-t, --title <title>', '文章标题')
    .option('-c, --category <name>', '栏目名称')
    .option('--tags <tags>', '标签，逗号分隔')
    .option('-f, --file <path>', '从本地素材文件导入')
    .option('--dir <path>', '从素材目录批量导入')
    .action(async (options) => {
      try {
        storage.ensureInitialized();

        if (options.dir) {
          await importFromDir(options.dir, options.category);
          return;
        }

        if (options.file) {
          await importFromFile(options.file, options.category);
          return;
        }

        await createInteractive(options);
      } catch (err) {
        const message =
          err instanceof Error ? err.message : String(err);
        logger.error(`创建失败: ${message}`);
        process.exit(1);
      }
    });

  draft
    .command('show <id>')
    .description('查看草稿详情')
    .action((id) => {
      try {
        storage.ensureInitialized();
        const article = storage.getArticleById(id);

        if (!article || article.status !== 'draft') {
          logger.error(`未找到草稿: ${id}`);
          process.exit(1);
        }

        showArticleDetail(article);
      } catch (err) {
        const message =
          err instanceof Error ? err.message : String(err);
        logger.error(message);
        process.exit(1);
      }
    });

  draft
    .command('category')
    .description('栏目管理')
    .option('-l, --list', '列出所有栏目')
    .option('-a, --add <name>', '添加新栏目')
    .option('--slug <slug>', '栏目 slug')
    .option('--desc <description>', '栏目描述')
    .action((options) => {
      try {
        storage.ensureInitialized();

        if (options.add) {
          const name = options.add;
          const slug = options.slug || name.toLowerCase().replace(/\s+/g, '-');
          const category = storage.addCategory(name, slug, options.desc);
          logger.success(`栏目已添加: ${category.name} (${category.slug})`);
          return;
        }

        const categories = storage.getCategoriesWithCount();
        logger.title(`栏目列表 (${categories.length} 个)`);

        const table = logger.createTable([
          'ID',
          '名称',
          'Slug',
          '文章总数',
          '已发布',
          '草稿',
          '描述',
        ]);

        for (const cat of categories) {
          table.push([
            chalk.gray(cat.id.slice(0, 8)),
            cat.name,
            cat.slug,
            String(cat.articleCount),
            chalk.green(String(cat.publishedCount)),
            chalk.gray(String(cat.draftCount)),
            cat.description || '-',
          ]);
        }

        console.log(table.toString());
      } catch (err) {
        const message =
          err instanceof Error ? err.message : String(err);
        logger.error(message);
        process.exit(1);
      }
    });

  draft
    .command('materials')
    .description('查看本地素材')
    .option('-p, --path <dir>', '素材目录路径')
    .action((options) => {
      try {
        storage.ensureInitialized();
        const materialsDir = options.path || storage.getMaterialsDir();

        if (!fs.existsSync(materialsDir)) {
          logger.warning(`素材目录不存在: ${materialsDir}`);
          return;
        }

        const files = scanMaterialsDir(materialsDir);

        if (files.length === 0) {
          logger.info('素材目录为空');
          return;
        }

        logger.title(
          `本地素材 (${files.length} 个文件)`
        );

        const table = logger.createTable([
          '文件名',
          '类型',
          '大小',
          '修改时间',
        ]);

        for (const file of files) {
          let typeLabel = chalk.gray('其他');
          if (file.type === 'markdown') {
            typeLabel = chalk.green('文档');
          } else if (file.type === 'image') {
            typeLabel = chalk.yellow('图片');
          }

          table.push([
            logger.truncate(file.name, 40),
            typeLabel,
            formatFileSize(file.size),
            logger.formatDate(file.modifiedAt),
          ]);
        }

        console.log(table.toString());
        console.log(chalk.gray(`  目录: ${materialsDir}`));
      } catch (err) {
        const message =
          err instanceof Error ? err.message : String(err);
        logger.error(message);
        process.exit(1);
      }
    });
}

async function createInteractive(options: {
  title?: string;
  category?: string;
  tags?: string;
}): Promise<void> {
  const categories = storage.getCategories();
  const config = storage.getConfig();

  const answers = await inquirer.prompt([
    {
      type: 'input',
      name: 'title',
      message: '文章标题:',
      default: options.title,
      validate: (input: string) => {
        if (!input.trim()) return '标题不能为空';
        if (input.length > config.titleMaxLength)
          return `标题不能超过 ${config.titleMaxLength} 字`;
        return true;
      },
    },
    {
      type: 'list',
      name: 'category',
      message: '选择栏目:',
      choices: categories.map((c) => ({
        name: c.name,
        value: c.slug,
      })),
      default: options.category,
    },
    {
      type: 'input',
      name: 'tags',
      message: '标签（逗号分隔）:',
      default: options.tags || '',
    },
  ]);

  const tags = answers.tags
    ? String(answers.tags)
        .split(',')
        .map((t: string) => t.trim())
        .filter(Boolean)
    : [];

  const article = storage.createArticle({
    title: answers.title,
    category: answers.category,
    tags,
    content: '',
  });

  logger.success(`草稿创建成功！`);
  console.log('');
  console.log(chalk.cyan('  标题: ') + article.title);
  console.log(chalk.cyan('  ID:   ') + chalk.gray(article.id));
  console.log('');
  console.log(
    chalk.green('  下一步: ') +
      chalk.gray(`cpub draft show ${article.id.slice(0, 8)}  查看详情`)
  );
}

async function importFromFile(filePath: string, category?: string): Promise<void> {
  const absPath = path.resolve(filePath);

  if (!fs.existsSync(absPath)) {
    logger.error(`文件不存在: ${absPath}`);
    process.exit(1);
  }

  const material = readMaterialFile(absPath);
  const config = storage.getConfig();

  const article = storage.createArticle({
    title: material.title || path.basename(absPath),
    content: material.content,
    cover: material.cover,
    tags: material.tags,
    summary: material.summary,
    authorId: config.defaultAuthorId,
    category,
  });

  logger.success(`从文件导入成功: ${material.title}`);
  console.log(chalk.gray(`  栏目: ${article.category}`));
  console.log(chalk.gray(`  文章 ID: ${article.id}`));
}

async function importFromDir(dirPath: string, category?: string): Promise<void> {
  const absPath = path.resolve(dirPath);

  if (!fs.existsSync(absPath)) {
    logger.error(`目录不存在: ${absPath}`);
    process.exit(1);
  }

  const files = scanMaterialsDir(absPath).filter(
    (f) => f.type === 'markdown'
  );

  if (files.length === 0) {
    logger.warning('目录中没有找到可导入的文档');
    return;
  }

  const config = storage.getConfig();
  let count = 0;

  for (const file of files) {
    try {
      const material = readMaterialFile(file.path);
      storage.createArticle({
        title: material.title || file.name,
        content: material.content,
        cover: material.cover,
        tags: material.tags,
        summary: material.summary,
        authorId: config.defaultAuthorId,
        category,
      });
      count++;
    } catch (e) {
      logger.warning(`导入失败: ${file.name}`);
    }
  }

  logger.success(`批量导入完成，成功 ${count} 篇，共 ${files.length} 个文件`);
  if (category) {
    console.log(chalk.gray(`  目标栏目: ${category}`));
  }
}

function showArticleDetail(article: Article): void {
  console.log('');
  console.log(chalk.bold.cyan(article.title));
  console.log(chalk.gray('─'.repeat(50)));
  console.log('');

  const metaTable = logger.createTable(['字段', '值']);
  metaTable.push(
    ['ID', chalk.gray(article.id)],
    ['状态', logger.statusText(article.status)],
    ['版本', `v${article.version}`],
    ['栏目', article.category],
    ['作者', article.author],
    ['标签', article.tags.join(', ') || '-'],
    ['封面', article.cover ? logger.truncate(article.cover, 40) : '无'],
    ['创建时间', logger.formatDate(article.createdAt)],
    ['更新时间', logger.formatDate(article.updatedAt)]
  );

  console.log(metaTable.toString());
  console.log('');

  if (article.summary) {
    console.log(chalk.bold('摘要:'));
    console.log(chalk.gray(article.summary));
    console.log('');
  }

  if (article.content) {
    console.log(chalk.bold('内容预览:'));
    const preview = article.content.slice(0, 300);
    console.log(chalk.gray(preview + (article.content.length > 300 ? '...' : '')));
    console.log('');
  }
}
