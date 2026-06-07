import { Command } from 'commander';
import chalk from 'chalk';
import { storage } from '../store/storage';
import * as logger from '../utils/logger';
import { Article, PublishRecord } from '../types';

export function registerRollbackCommand(program: Command): void {
  const rollback = program
    .command('rollback')
    .description('回滚文章到上一版本');

  rollback
    .command('article <id>')
    .description('回滚单篇文章')
    .option('-y, --yes', '跳过确认')
    .action(async (id, options) => {
      try {
        storage.ensureInitialized();
        const article = storage.getArticleById(id);

        if (!article) {
          logger.error(`未找到文章: ${id}`);
          process.exit(1);
        }

        if (article.version <= 1) {
          logger.warning('该文章只有一个版本，无法回滚');
          return;
        }

        const records = storage
          .getPublishRecords()
          .filter(
            (r) =>
              r.articleId === article.id && r.status === 'success'
          );

        if (records.length === 0) {
          logger.warning('没有可回滚的发布记录');
          return;
        }

        if (!options.yes) {
          const inquirer = await import('inquirer');
          const confirm = await inquirer.default.prompt([
            {
              type: 'confirm',
              name: 'ok',
              message: `确定要回滚「${article.title}」到上一版本吗？`,
              default: false,
            },
          ]);
          if (!confirm.ok) {
            logger.info('已取消');
            return;
          }
        }

        doRollback(article, records[0]);
      } catch (err) {
        const message =
          err instanceof Error ? err.message : String(err);
        logger.error(`回滚失败: ${message}`);
        process.exit(1);
      }
    });

  rollback
    .command('latest')
    .description('回滚最近一次发布')
    .option('-y, --yes', '跳过确认')
    .action(async (options) => {
      try {
        storage.ensureInitialized();
        const records = storage
          .getPublishRecords()
          .filter(
            (r) => r.status === 'success' && r.rollbackAvailable
          );

        if (records.length === 0) {
          logger.warning('没有可回滚的发布记录');
          return;
        }

        const latest = records[0];
        const article = storage.getArticleById(latest.articleId);

        if (!article) {
          logger.error('对应的文章不存在');
          process.exit(1);
        }

        logger.title('最近一次发布');
        console.log(`  文章: ${article.title}`);
        console.log(`  版本: v${latest.version}`);
        console.log(`  发布时间: ${logger.formatDate(latest.publishedAt)}`);
        console.log('');

        if (!options.yes) {
          const inquirer = await import('inquirer');
          const confirm = await inquirer.default.prompt([
            {
              type: 'confirm',
              name: 'ok',
              message: '确定要回滚这次发布吗？',
              default: false,
            },
          ]);
          if (!confirm.ok) {
            logger.info('已取消');
            return;
          }
        }

        doRollback(article, latest);
      } catch (err) {
        const message =
          err instanceof Error ? err.message : String(err);
        logger.error(`回滚失败: ${message}`);
        process.exit(1);
      }
    });

  rollback
    .command('history')
    .description('查看发布历史和可回滚版本')
    .option('--limit <n>', '显示数量', '10')
    .action((options) => {
      try {
        storage.ensureInitialized();
        const records = storage.getPublishRecords();
        const limit = parseInt(options.limit, 10);
        const recent = records.slice(0, limit);

        if (recent.length === 0) {
          logger.info('暂无发布记录');
          return;
        }

        logger.title(`发布历史 (最近 ${recent.length} 条)`);

        const table = logger.createTable([
          '状态',
          '文章标题',
          '版本',
          '发布时间',
          '可回滚',
        ]);

        for (const record of recent) {
          table.push([
            logger.statusText(record.status),
            logger.truncate(record.articleTitle, 25),
            `v${record.version}`,
            logger.formatDate(record.publishedAt),
            record.rollbackAvailable
              ? chalk.green('是')
              : chalk.gray('否'),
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

  rollback
    .command('failures')
    .description('列出发布失败的原因')
    .option('--limit <n>', '显示数量', '20')
    .action((options) => {
      try {
        storage.ensureInitialized();
        const records = storage
          .getPublishRecords()
          .filter((r) => r.status === 'failed');
        const limit = parseInt(options.limit, 10);
        const failures = records.slice(0, limit);

        if (failures.length === 0) {
          logger.success('暂无发布失败记录 🎉');
          return;
        }

        logger.title(`发布失败记录 (${failures.length} 条)`);

        const table = logger.createTable([
          '文章标题',
          '版本',
          '失败时间',
          '失败原因',
        ]);

        for (const record of failures) {
          table.push([
            logger.truncate(record.articleTitle, 20),
            `v${record.version}`,
            logger.formatDate(record.publishedAt),
            logger.truncate(record.errorMessage || '未知错误', 40),
          ]);
        }

        console.log(table.toString());

        const errorTypes: Record<string, number> = {};
        for (const record of failures) {
          const reason = record.errorMessage || '未知错误';
          const category = classifyError(reason);
          errorTypes[category] = (errorTypes[category] || 0) + 1;
        }

        console.log('');
        console.log(chalk.bold('失败类型统计:'));
        for (const [type, count] of Object.entries(errorTypes)) {
          console.log(
            `  ${chalk.red('✗')} ${type}: ${count} 次`
          );
        }
      } catch (err) {
        const message =
          err instanceof Error ? err.message : String(err);
        logger.error(message);
        process.exit(1);
      }
    });
}

function doRollback(article: Article, record: PublishRecord): void {
  article.status = 'draft';
  article.publishedAt = undefined;
  article.version--;
  article.failReason = undefined;
  storage.saveArticle(article);

  record.rollbackAvailable = false;

  storage.addPublishRecord({
    articleId: article.id,
    articleTitle: article.title,
    status: 'success',
    version: article.version,
    rollbackAvailable: article.version > 1,
    errorMessage: '回滚操作',
  });

  logger.success('回滚成功！');
  console.log('');
  console.log(chalk.bold('  文章: ') + article.title);
  console.log(
    chalk.bold('  当前版本: ') + `v${article.version}`
  );
  console.log(
    chalk.bold('  状态: ') + logger.statusText(article.status)
  );
  console.log('');
  console.log(
    chalk.gray('  文章已退回草稿状态，可重新编辑后再次发布')
  );
}

function classifyError(reason: string): string {
  if (reason.includes('校验')) return '内容校验失败';
  if (reason.includes('网络') || reason.includes('超时')) return '网络连接问题';
  if (reason.includes('权限') || reason.includes('授权')) return '权限认证问题';
  if (reason.includes('敏感') || reason.includes('违禁')) return '敏感词拦截';
  if (reason.includes('标题')) return '标题不合法';
  if (reason.includes('封面') || reason.includes('图片')) return '封面图片问题';
  if (reason.includes('作者')) return '作者信息问题';
  return '其他错误';
}
