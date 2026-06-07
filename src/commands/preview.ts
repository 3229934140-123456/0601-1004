import { Command } from 'commander';
import chalk from 'chalk';
import { storage } from '../store/storage';
import * as logger from '../utils/logger';

export function registerPreviewCommand(program: Command): void {
  const preview = program
    .command('preview')
    .description('生成文章预览地址');

  preview
    .command('article <id>')
    .description('生成单篇文章预览地址')
    .option('--expire <hours>', '预览有效期（小时）', '24')
    .action((id, options) => {
      try {
        storage.ensureInitialized();
        const article = storage.getArticleById(id);

        if (!article) {
          logger.error(`未找到文章: ${id}`);
          process.exit(1);
        }

        const config = storage.getConfig();
        const previewToken = generatePreviewToken(article.id);
        const previewUrl = `${config.previewBaseUrl}/preview/${article.id}?token=${previewToken}&expire=${options.expire}`;

        article.reviewUrl = previewUrl;
        storage.saveArticle(article);

        logger.success('预览地址已生成');
        console.log('');
        console.log(chalk.bold('  文章标题: ') + article.title);
        console.log(
          chalk.bold('  预览地址: ') + chalk.cyan.underline(previewUrl)
        );
        console.log(
          chalk.gray(`  有效期: ${options.expire} 小时`)
        );
        console.log('');
        console.log(
          chalk.green('  提示: ') +
            chalk.gray('可将地址发送给审稿人进行预览审核')
        );
      } catch (err) {
        const message =
          err instanceof Error ? err.message : String(err);
        logger.error(message);
        process.exit(1);
      }
    });

  preview
    .command('batch')
    .description('批量生成预览地址')
    .option('-s, --status <status>', '按状态筛选', 'draft')
    .option('-c, --category <name>', '按栏目筛选')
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

        if (articles.length === 0) {
          logger.info('没有符合条件的文章');
          return;
        }

        const config = storage.getConfig();
        let count = 0;

        logger.title(`批量生成预览地址`);

        for (const article of articles) {
          const previewToken = generatePreviewToken(article.id);
          const previewUrl = `${config.previewBaseUrl}/preview/${article.id}?token=${previewToken}`;

          article.reviewUrl = previewUrl;
          article.status = 'reviewing';
          storage.saveArticle(article);
          count++;

          console.log(
            `  ${chalk.green('✓')} ${logger.truncate(article.title, 40)}`
          );
          console.log(
            `    ${chalk.gray(previewUrl)}`
          );
        }

        console.log('');
        logger.success(`已为 ${count} 篇文章生成预览地址`);
      } catch (err) {
        const message =
          err instanceof Error ? err.message : String(err);
        logger.error(message);
        process.exit(1);
      }
    });
}

function generatePreviewToken(articleId: string): string {
  const timestamp = Date.now().toString(36);
  const random = Math.random().toString(36).slice(2, 10);
  return `${articleId.slice(0, 8)}-${timestamp}-${random}`;
}
