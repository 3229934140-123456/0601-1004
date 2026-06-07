import { Command } from 'commander';
import chalk from 'chalk';
import ora from 'ora';
import dayjs from 'dayjs';
import { storage } from '../store/storage';
import * as logger from '../utils/logger';
import { checkArticle } from '../utils/checker';
import { Article, PublishRecord } from '../types';

export function registerPublishCommand(program: Command): void {
  const publish = program
    .command('publish')
    .description('发布文章');

  publish
    .command('article <id>')
    .description('发布单篇文章')
    .option('--schedule <time>', '定时发布时间 (YYYY-MM-DD HH:mm)')
    .option('--force', '跳过校验强制发布')
    .action(async (id, options) => {
      try {
        storage.ensureInitialized();
        const article = storage.getArticleById(id);

        if (!article) {
          logger.error(`未找到文章: ${id}`);
          process.exit(1);
        }

        if (article.status === 'published') {
          logger.warning('文章已发布');
          return;
        }

        const config = storage.getConfig();

        if (!options.force) {
          const checkResult = checkArticle(article, config);
          if (!checkResult.passed) {
            logger.error('文章校验未通过，无法发布');
            console.log('');
            for (const err of checkResult.errors) {
              console.log(`  ${chalk.red('✗')} ${err.message}`);
            }
            console.log('');
            console.log(
              chalk.gray('使用 --force 参数可跳过校验强制发布')
            );
            process.exit(1);
          }
        }

        if (options.schedule) {
          schedulePublish(article, options.schedule);
          return;
        }

        await doPublish(article);
      } catch (err) {
        const message =
          err instanceof Error ? err.message : String(err);
        logger.error(`发布失败: ${message}`);
        process.exit(1);
      }
    });

  publish
    .command('batch')
    .description('批量发布文章')
    .option('-s, --status <status>', '发布指定状态的文章', 'reviewing')
    .option('-c, --category <name>', '按栏目筛选')
    .option('--schedule <time>', '定时发布时间')
    .option('--force', '跳过校验强制发布')
    .action(async (options) => {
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

        if (articles.length === 0) {
          logger.info('没有符合条件的文章可发布');
          return;
        }

        logger.title(
          `批量发布 (${articles.length} 篇)`
        );

        const config = storage.getConfig();
        let successCount = 0;
        let failCount = 0;
        const failures: { title: string; reason: string }[] = [];

        const spinner = ora('发布中...').start();

        for (let i = 0; i < articles.length; i++) {
          const article = articles[i];
          spinner.text = `发布中 (${i + 1}/${articles.length}): ${article.title}`;

          try {
            if (!options.force) {
              const checkResult = checkArticle(article, config);
              if (!checkResult.passed) {
                throw new Error(
                  `校验失败: ${checkResult.errors[0]?.message || '未知错误'}`
                );
              }
            }

            if (options.schedule) {
              const scheduled = dayjs(options.schedule);
              if (!scheduled.isValid()) {
                throw new Error(`无效的时间格式: ${options.schedule}`);
              }
              article.scheduledAt = scheduled.toISOString();
              article.status = 'draft';
              storage.saveArticle(article);

              storage.addPublishRecord({
                articleId: article.id,
                articleTitle: article.title,
                status: 'pending',
                version: article.version,
                rollbackAvailable: false,
                errorMessage: `定时发布: ${options.schedule}`,
              });
            } else {
              article.status = 'published';
              article.publishedAt = dayjs().toISOString();
              article.version++;
              article.scheduledAt = undefined;
              storage.saveArticle(article);

              storage.addPublishRecord({
                articleId: article.id,
                articleTitle: article.title,
                status: 'success',
                version: article.version,
                rollbackAvailable: true,
              });
            }

            successCount++;
          } catch (err) {
            failCount++;
            const reason =
              err instanceof Error ? err.message : String(err);
            failures.push({ title: article.title, reason });

            article.status = 'failed';
            article.failReason = reason;
            storage.saveArticle(article);

            storage.addPublishRecord({
              articleId: article.id,
              articleTitle: article.title,
              status: 'failed',
              version: article.version,
              errorMessage: reason,
              rollbackAvailable: false,
            });
          }
        }

        spinner.stop();

        console.log('');
        logger.success(`发布完成`);
        console.log(`  ${chalk.green('成功:')} ${successCount} 篇`);
        console.log(`  ${chalk.red('失败:')} ${failCount} 篇`);

        if (failures.length > 0) {
          console.log('');
          console.log(chalk.bold.red('  失败详情:'));
          for (const f of failures) {
            console.log(
              `    ${chalk.red('✗')} ${f.title}`
            );
            console.log(
              `      ${chalk.gray(f.reason)}`
            );
          }
        }
      } catch (err) {
        const message =
          err instanceof Error ? err.message : String(err);
        logger.error(message);
        process.exit(1);
      }
    });

  publish
    .command('progress')
    .description('查看发布进度')
    .option('--limit <n>', '显示最近 N 条记录', '10')
    .action((options) => {
      try {
        storage.ensureInitialized();
        const articles = storage.getArticles();
        const records = storage.getPublishRecords();
        const limit = parseInt(options.limit, 10);
        const recent = records.slice(0, limit);

        const pendingCount = articles.filter(
          (a) =>
            a.scheduledAt &&
            a.status !== 'published' &&
            a.status !== 'failed'
        ).length;

        const successRecords = records.filter(
          (r) => r.status === 'success'
        );
        const failedRecords = records.filter(
          (r) => r.status === 'failed'
        );
        const actualRecords = [...successRecords, ...failedRecords].sort(
          (a, b) =>
            new Date(b.publishedAt).getTime() -
            new Date(a.publishedAt).getTime()
        );
        const recentActual = actualRecords.slice(0, limit);

        logger.title('发布进度');
        console.log(`  总发布次数: ${actualRecords.length}`);
        console.log(
          `  ${chalk.green('成功:')} ${successRecords.length}`
        );
        console.log(
          `  ${chalk.red('失败:')} ${failedRecords.length}`
        );
        console.log(
          `  ${chalk.yellow('待发布:')} ${pendingCount}`
        );
        console.log('');

        if (recentActual.length === 0) {
          console.log(chalk.gray('  暂无实际发布记录'));
          console.log(
            chalk.gray('  运行 cpub publish schedule 查看定时计划')
          );
          return;
        }

        console.log(chalk.bold('最近发布记录:'));
        const table = logger.createTable([
          '类型',
          '状态',
          '文章',
          '版本',
          '时间',
        ]);

        for (const record of recentActual) {
          let typeLabel = chalk.gray('直接发布');
          if (
            record.errorMessage &&
            record.errorMessage.includes('定时发布执行')
          ) {
            typeLabel = chalk.cyan('定时执行');
          }

          table.push([
            typeLabel,
            logger.statusText(record.status),
            logger.truncate(record.articleTitle, 25),
            `v${record.version}`,
            logger.formatDate(record.publishedAt),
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

  publish
    .command('schedule')
    .description('查看定时发布计划')
    .option('--retry-expired', '立即补发所有已过期的定时任务')
    .action(async (options) => {
      try {
        storage.ensureInitialized();
        const articles = storage
          .getArticles()
          .filter(
            (a) =>
              a.scheduledAt &&
              a.status !== 'published' &&
              a.status !== 'failed'
          );

        if (articles.length === 0) {
          logger.info('没有定时发布计划');
          return;
        }

        articles.sort(
          (a, b) =>
            new Date(a.scheduledAt!).getTime() -
            new Date(b.scheduledAt!).getTime()
        );

        const now = dayjs();
        const expired = articles.filter((a) =>
          dayjs(a.scheduledAt).isBefore(now)
        );
        const waiting = articles.filter((a) =>
          dayjs(a.scheduledAt).isAfter(now)
        );

        logger.title(`定时发布计划 (${articles.length} 篇)`);

        const table = logger.createTable([
          '文章标题',
          '栏目',
          '计划发布时间',
          '状态',
        ]);

        for (const article of articles) {
          const scheduled = dayjs(article.scheduledAt);
          const isPast = scheduled.isBefore(now);

          table.push([
            logger.truncate(article.title, 30),
            article.category,
            isPast
              ? chalk.red(logger.formatDate(article.scheduledAt!))
              : logger.formatDate(article.scheduledAt!),
            isPast
              ? chalk.red('已过期')
              : chalk.yellow('等待中'),
          ]);
        }

        console.log(table.toString());

        if (expired.length > 0) {
          console.log('');
          console.log(
            chalk.yellow(
              `  有 ${expired.length} 篇已过期，运行 `
            ) +
              chalk.cyan.bold('cpub publish run-schedule') +
              chalk.yellow(' 立即补发')
          );

          if (options.retryExpired) {
            console.log('');
            await runScheduledPublish(true);
          }
        }
      } catch (err) {
        const message =
          err instanceof Error ? err.message : String(err);
        logger.error(message);
        process.exit(1);
      }
    });

  publish
    .command('run-schedule')
    .description('执行已到时间的定时发布任务')
    .option('--all', '补发所有过期任务（含过期很久的）', false)
    .option('--dry-run', '预览执行结果，不实际发布', false)
    .option('--force', '跳过校验强制发布', false)
    .option('--retry-failed', '重试之前发布失败的定时任务', false)
    .action(async (options) => {
      try {
        storage.ensureInitialized();
        await runScheduledPublish(
          options.all,
          options.dryRun,
          options.force,
          options.retryFailed
        );
      } catch (err) {
        const message =
          err instanceof Error ? err.message : String(err);
        logger.error(`执行失败: ${message}`);
        process.exit(1);
      }
    });
}

async function doPublish(article: Article): Promise<void> {
  const spinner = ora('正在发布...').start();

  try {
    await new Promise((resolve) => setTimeout(resolve, 800));

    article.status = 'published';
    article.publishedAt = dayjs().toISOString();
    article.version++;
    article.views = 0;
    article.likes = 0;
    article.comments = 0;
    storage.saveArticle(article);

    storage.addPublishRecord({
      articleId: article.id,
      articleTitle: article.title,
      status: 'success',
      version: article.version,
      rollbackAvailable: true,
    });

    spinner.stop();
    logger.success('发布成功！');
    console.log('');
    console.log(chalk.bold('  标题: ') + article.title);
    console.log(
      chalk.bold('  版本: ') + `v${article.version}`
    );
    console.log(
      chalk.bold('  发布时间: ') +
        logger.formatDate(article.publishedAt!)
    );
  } catch (err) {
    spinner.stop();
    throw err;
  }
}

function schedulePublish(article: Article, scheduleTime: string): void {
  const scheduled = dayjs(scheduleTime);

  if (!scheduled.isValid()) {
    logger.error(`无效的时间格式: ${scheduleTime}`);
    console.log(chalk.gray('请使用格式: YYYY-MM-DD HH:mm'));
    process.exit(1);
  }

  const now = dayjs();
  if (scheduled.isBefore(now)) {
    logger.error('定时发布时间不能早于当前时间');
    process.exit(1);
  }

  article.scheduledAt = scheduled.toISOString();
  article.status = 'draft';
  storage.saveArticle(article);

  storage.addPublishRecord({
    articleId: article.id,
    articleTitle: article.title,
    status: 'pending',
    version: article.version,
    rollbackAvailable: false,
  });

  logger.success('已加入定时发布计划');
  console.log('');
  console.log(chalk.bold('  文章: ') + article.title);
  console.log(
    chalk.bold('  计划发布: ') +
      chalk.yellow(logger.formatDate(article.scheduledAt))
  );
  console.log(
    chalk.gray(
      `  距离发布还有: ${formatDuration(scheduled.diff(now, 'second'))}`
    )
  );
}

function formatDuration(seconds: number): string {
  if (seconds < 60) return `${seconds} 秒`;
  if (seconds < 3600) return `${Math.floor(seconds / 60)} 分钟`;
  if (seconds < 86400) {
    const hours = Math.floor(seconds / 3600);
    const minutes = Math.floor((seconds % 3600) / 60);
    return `${hours} 小时 ${minutes} 分`;
  }
  const days = Math.floor(seconds / 86400);
  const hours = Math.floor((seconds % 86400) / 3600);
  return `${days} 天 ${hours} 小时`;
}

async function runScheduledPublish(
  includeAllExpired: boolean = true,
  dryRun: boolean = false,
  force: boolean = false,
  retryFailed: boolean = false
): Promise<void> {
  const now = dayjs();
  let scheduledArticles = storage
    .getArticles()
    .filter(
      (a) =>
        a.scheduledAt &&
        a.status !== 'published' &&
        (retryFailed || a.status !== 'failed') &&
        dayjs(a.scheduledAt).isBefore(now)
    );

  if (!includeAllExpired) {
    scheduledArticles = scheduledArticles.filter((a) => {
      const scheduled = dayjs(a.scheduledAt);
      const diffHours = now.diff(scheduled, 'hour');
      return diffHours <= 24;
    });
  }

  if (retryFailed) {
    const failedOnes = scheduledArticles.filter((a) => a.status === 'failed');
    if (failedOnes.length > 0) {
      for (const article of failedOnes) {
        article.status = 'draft';
        article.failReason = undefined;
        if (!dryRun) {
          storage.saveArticle(article);
        }
      }
    }
  }

  if (scheduledArticles.length === 0) {
    logger.info('没有到期的定时发布任务');
    return;
  }

  scheduledArticles.sort(
    (a, b) =>
      new Date(a.scheduledAt!).getTime() -
      new Date(b.scheduledAt!).getTime()
  );

  const config = storage.getConfig();
  const total = scheduledArticles.length;
  let successCount = 0;
  let failCount = 0;
  const failures: { title: string; reason: string }[] = [];

  logger.title(
    `定时发布执行 ${dryRun ? '(预览模式)' : ''} (${total} 篇)`
  );

  const spinner = ora(dryRun ? '检查中...' : '发布中...').start();

  for (let i = 0; i < scheduledArticles.length; i++) {
    const article = scheduledArticles[i];
    spinner.text = `${dryRun ? '检查' : '发布'}中 (${i + 1}/${total}): ${article.title}`;

    try {
      if (!force) {
        const checkResult = checkArticle(article, config);
        if (!checkResult.passed) {
          throw new Error(
            `校验失败: ${checkResult.errors[0]?.message || '未知错误'}`
          );
        }
      }

      if (dryRun) {
        successCount++;
      } else {
        await new Promise((resolve) => setTimeout(resolve, 300));

        article.status = 'published';
        article.publishedAt = now.toISOString();
        article.version++;
        article.failReason = undefined;
        article.scheduledAt = undefined;
        storage.saveArticle(article);

        storage.addPublishRecord({
          articleId: article.id,
          articleTitle: article.title,
          status: 'success',
          version: article.version,
          rollbackAvailable: true,
          errorMessage: '定时发布执行成功',
        });

        successCount++;
      }
    } catch (err) {
      failCount++;
      const reason =
        err instanceof Error ? err.message : String(err);
      failures.push({ title: article.title, reason });

      if (!dryRun) {
        article.status = 'failed';
        article.failReason = reason;
        storage.saveArticle(article);

        storage.addPublishRecord({
          articleId: article.id,
          articleTitle: article.title,
          status: 'failed',
          version: article.version,
          errorMessage: reason,
          rollbackAvailable: false,
        });
      }
    }
  }

  spinner.stop();

  console.log('');
  if (dryRun) {
    logger.info('预览完成');
    console.log(`  ${chalk.green('预计成功:')} ${successCount} 篇`);
    console.log(`  ${chalk.red('预计失败:')} ${failCount} 篇`);
    console.log(
      chalk.gray('  去掉 --dry-run 参数后将实际执行发布')
    );
  } else {
    logger.success('定时发布执行完成');
    console.log(`  ${chalk.green('成功:')} ${successCount} 篇`);
    console.log(`  ${chalk.red('失败:')} ${failCount} 篇`);
  }

  if (failures.length > 0) {
    console.log('');
    console.log(chalk.bold.red('  失败详情:'));
    for (const f of failures) {
      console.log(
        `    ${chalk.red('✗')} ${f.title}`
      );
      console.log(
        `      ${chalk.gray(f.reason)}`
      );
    }
  }

  if (!dryRun && successCount > 0) {
    console.log('');
    console.log(
      chalk.gray(
        `  提示: 运行 cpub publish progress 查看完整发布记录`
      )
    );
  }
}
