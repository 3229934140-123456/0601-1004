import { Command } from 'commander';
import chalk from 'chalk';
import * as fs from 'fs';
import * as path from 'path';
import { storage } from '../store/storage';
import * as logger from '../utils/logger';
import { Article, StatsData } from '../types';

export function registerStatsCommand(program: Command): void {
  const stats = program
    .command('stats')
    .description('统计栏目阅读数据');

  stats
    .command('overview')
    .description('查看整体数据概览')
    .action(() => {
      try {
        storage.ensureInitialized();
        const data = computeStats();

        logger.title('数据概览');
        console.log('');

        const overviewTable = logger.createTable(['指标', '数值']);
        overviewTable.push(
          ['文章总数', String(data.totalArticles)],
          ['已发布', String(data.publishedCount)],
          ['草稿', String(data.draftCount)],
          ['待审核', String(data.reviewingCount)],
          ['发布失败', String(data.failedCount)],
          ['总阅读量', formatNumber(data.totalViews)],
          ['总点赞数', formatNumber(data.totalLikes)],
          ['总评论数', formatNumber(data.totalComments)]
        );
        console.log(overviewTable.toString());

        if (data.byCategory.length > 0) {
          console.log('');
          console.log(chalk.bold('栏目分布:'));

          const catTable = logger.createTable([
            '栏目',
            '文章数',
            '阅读量',
            '占比',
          ]);

          for (const cat of data.byCategory) {
            const percent =
              data.totalArticles > 0
                ? ((cat.count / data.totalArticles) * 100).toFixed(1) +
                  '%'
                : '0%';
            catTable.push([
              cat.category,
              String(cat.count),
              formatNumber(cat.views),
              percent,
            ]);
          }

          console.log(catTable.toString());
        }

        if (data.topArticles.length > 0) {
          console.log('');
          console.log(chalk.bold('热门文章 TOP 5:'));

          const topTable = logger.createTable([
            '排名',
            '标题',
            '阅读量',
            '点赞',
          ]);

          data.topArticles.forEach((article, index) => {
            topTable.push([
              chalk.yellow(`#${index + 1}`),
              logger.truncate(article.title, 30),
              formatNumber(article.views || 0),
              formatNumber(article.likes || 0),
            ]);
          });

          console.log(topTable.toString());
        }
      } catch (err) {
        const message =
          err instanceof Error ? err.message : String(err);
        logger.error(message);
        process.exit(1);
      }
    });

  stats
    .command('category')
    .description('按栏目统计')
    .option('--name <name>', '指定栏目名称')
    .action((options) => {
      try {
        storage.ensureInitialized();
        const data = computeStats();

        let categories = data.byCategory;
        if (options.name) {
          categories = categories.filter(
            (c) => c.category === options.name
          );
        }

        if (categories.length === 0) {
          logger.info('暂无数据');
          return;
        }

        logger.title('栏目统计');

        const table = logger.createTable([
          '栏目',
          '文章数',
          '阅读量',
          '平均阅读',
        ]);

        for (const cat of categories) {
          const avg = cat.count > 0 ? Math.round(cat.views / cat.count) : 0;
          table.push([
            cat.category,
            String(cat.count),
            formatNumber(cat.views),
            formatNumber(avg),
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

  stats
    .command('tag')
    .description('按标签统计')
    .option('--top <n>', '显示前 N 个标签', '10')
    .action((options) => {
      try {
        storage.ensureInitialized();
        const data = computeStats();
        const top = parseInt(options.top, 10);

        const tags = data.byTag.slice(0, top);

        if (tags.length === 0) {
          logger.info('暂无标签数据');
          return;
        }

        logger.title(`标签统计 TOP ${top}`);

        const maxCount = Math.max(...tags.map((t) => t.count));

        for (let i = 0; i < tags.length; i++) {
          const { tag: tagName, count } = tags[i];
          const barLength = Math.round(
            (count / maxCount) * 30
          );
          const bar = chalk.green('█'.repeat(barLength));
          const rank = chalk.yellow(
            String(i + 1).padStart(2, ' ')
          );

          console.log(
            `  ${rank}. ${tagName.padEnd(15, ' ')} ${bar} ${chalk.gray(count + ' 篇')}`
          );
        }
      } catch (err) {
        const message =
          err instanceof Error ? err.message : String(err);
        logger.error(message);
        process.exit(1);
      }
    });

  stats
    .command('export')
    .description('导出待审清单')
    .option('-s, --status <status>', '导出指定状态的文章', 'reviewing')
    .option('-f, --format <format>', '导出格式: csv, json', 'csv')
    .option('-o, --output <path>', '输出文件路径')
    .option('-c, --category <name>', '按栏目筛选')
    .action((options) => {
      try {
        storage.ensureInitialized();
        let articles = storage.getArticles();

        if (options.status) {
          const statuses = String(options.status)
            .split(',')
            .map((s) => s.trim());
          articles = articles.filter((a) => statuses.includes(a.status));
        }

        if (options.category) {
          articles = articles.filter(
            (a) => a.category === options.category
          );
        }

        if (articles.length === 0) {
          logger.info('没有符合条件的文章');
          return;
        }

        const format = options.format || 'csv';
        let outputPath = options.output;

        if (!outputPath) {
          const timestamp = new Date()
            .toISOString()
            .replace(/[:.]/g, '-')
            .slice(0, 19);
          outputPath = path.join(
            process.cwd(),
            `review-list-${timestamp}.${format}`
          );
        }

        let content: string;

        if (format === 'json') {
          content = JSON.stringify(articles, null, 2);
        } else {
          content = articlesToCSV(articles);
        }

        fs.writeFileSync(outputPath, content, 'utf-8');

        logger.success(`待审清单已导出`);
        console.log('');
        console.log(chalk.bold('  文章数: ') + articles.length + ' 篇');
        console.log(chalk.bold('  格式: ') + format.toUpperCase());
        console.log(chalk.bold('  输出路径: ') + chalk.gray(outputPath));
        console.log('');
      } catch (err) {
        const message =
          err instanceof Error ? err.message : String(err);
        logger.error(`导出失败: ${message}`);
        process.exit(1);
      }
    });

  stats
    .command('articles')
    .description('查看文章列表')
    .option('-s, --status <status>', '按状态筛选')
    .option('-c, --category <name>', '按栏目筛选')
    .option('--sort <field>', '排序字段: views, date, title', 'date')
    .option('--limit <n>', '显示数量', '20')
    .action((options) => {
      try {
        storage.ensureInitialized();
        let articles = storage.getArticles();

        if (options.status) {
          articles = articles.filter(
            (a) => a.status === options.status
          );
        }

        if (options.category) {
          articles = articles.filter(
            (a) => a.category === options.category
          );
        }

        if (options.sort === 'views') {
          articles.sort(
            (a, b) => (b.views || 0) - (a.views || 0)
          );
        } else if (options.sort === 'title') {
          articles.sort((a, b) => a.title.localeCompare(b.title));
        }

        const limit = parseInt(options.limit, 10);
        articles = articles.slice(0, limit);

        if (articles.length === 0) {
          logger.info('没有符合条件的文章');
          return;
        }

        logger.title(`文章列表 (${articles.length} 篇)`);

        const table = logger.createTable([
          '标题',
          '状态',
          '栏目',
          '阅读',
          '点赞',
          '更新时间',
        ]);

        for (const article of articles) {
          table.push([
            logger.truncate(article.title, 25),
            logger.statusText(article.status),
            article.category,
            formatNumber(article.views || 0),
            formatNumber(article.likes || 0),
            logger.formatDate(article.updatedAt),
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
}

function computeStats(): StatsData {
  const articles = storage.getArticles();

  const totalArticles = articles.length;
  const publishedCount = articles.filter(
    (a) => a.status === 'published'
  ).length;
  const draftCount = articles.filter((a) => a.status === 'draft').length;
  const reviewingCount = articles.filter(
    (a) => a.status === 'reviewing'
  ).length;
  const failedCount = articles.filter((a) => a.status === 'failed').length;

  const totalViews = articles.reduce(
    (sum, a) => sum + (a.views || 0),
    0
  );
  const totalLikes = articles.reduce(
    (sum, a) => sum + (a.likes || 0),
    0
  );
  const totalComments = articles.reduce(
    (sum, a) => sum + (a.comments || 0),
    0
  );

  const byCategoryMap = new Map<
    string,
    { count: number; views: number }
  >();
  for (const article of articles) {
    const cat = article.category || '未分类';
    const existing = byCategoryMap.get(cat) || { count: 0, views: 0 };
    existing.count++;
    existing.views += article.views || 0;
    byCategoryMap.set(cat, existing);
  }
  const byCategory = Array.from(byCategoryMap.entries()).map(
    ([category, data]) => ({
      category,
      count: data.count,
      views: data.views,
    })
  );
  byCategory.sort((a, b) => b.count - a.count);

  const tagMap = new Map<string, number>();
  for (const article of articles) {
    for (const tag of article.tags) {
      tagMap.set(tag, (tagMap.get(tag) || 0) + 1);
    }
  }
  const byTag = Array.from(tagMap.entries())
    .map(([tag, count]) => ({ tag, count }))
    .sort((a, b) => b.count - a.count);

  const topArticles = [...articles]
    .filter((a) => a.status === 'published')
    .sort((a, b) => (b.views || 0) - (a.views || 0))
    .slice(0, 5);

  return {
    totalArticles,
    publishedCount,
    draftCount,
    reviewingCount,
    failedCount,
    totalViews,
    totalLikes,
    totalComments,
    byCategory,
    byTag,
    topArticles,
  };
}

function formatNumber(num: number): string {
  if (num >= 10000) {
    return (num / 10000).toFixed(1) + 'w';
  }
  if (num >= 1000) {
    return (num / 1000).toFixed(1) + 'k';
  }
  return String(num);
}

function articlesToCSV(articles: Article[]): string {
  const headers = [
    'ID',
    '标题',
    '状态',
    '栏目',
    '作者',
    '标签',
    '阅读量',
    '点赞数',
    '评论数',
    '创建时间',
    '更新时间',
    '发布时间',
    '封面',
    '预览地址',
  ];

  const rows = articles.map((article) => [
    article.id,
    `"${article.title.replace(/"/g, '""')}"`,
    article.status,
    article.category,
    article.author,
    `"${article.tags.join('、')}"`,
    String(article.views || 0),
    String(article.likes || 0),
    String(article.comments || 0),
    article.createdAt,
    article.updatedAt,
    article.publishedAt || '',
    article.cover || '',
    article.reviewUrl || '',
  ]);

  return [headers.join(','), ...rows.map((r) => r.join(','))].join(
    '\n'
  );
}
