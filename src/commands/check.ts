import { Command } from 'commander';
import chalk from 'chalk';
import ora from 'ora';
import { storage } from '../store/storage';
import * as logger from '../utils/logger';
import {
  checkArticle,
  replaceLinks,
  syncAuthorInfo,
} from '../utils/checker';
import { CheckResult } from '../types';

export function registerCheckCommand(program: Command): void {
  const check = program
    .command('check')
    .description('文章内容校验');

  check
    .command('article <id>')
    .description('校验单篇文章')
    .option('--fix', '自动修复可修复的问题')
    .action((id, options) => {
      try {
        storage.ensureInitialized();
        const article = storage.getArticleById(id);

        if (!article) {
          logger.error(`未找到文章: ${id}`);
          process.exit(1);
        }

        const config = storage.getConfig();
        const result = checkArticle(article, config);

        printCheckResult(result);

        if (options.fix && !result.passed) {
          autoFix(id);
        }
      } catch (err) {
        const message =
          err instanceof Error ? err.message : String(err);
        logger.error(message);
        process.exit(1);
      }
    });

  check
    .command('all')
    .description('校验所有草稿文章')
    .option('-s, --status <status>', '按状态筛选', 'draft')
    .action((options) => {
      try {
        storage.ensureInitialized();
        const config = storage.getConfig();
        let articles = storage.getArticles();

        if (options.status) {
          articles = articles.filter(
            (a) => a.status === options.status
          );
        }

        if (articles.length === 0) {
          logger.info('没有需要校验的文章');
          return;
        }

        const spinner = ora('正在校验...').start();
        const results: CheckResult[] = [];

        for (const article of articles) {
          const result = checkArticle(article, config);
          results.push(result);
        }

        spinner.stop();

        const passed = results.filter((r) => r.passed).length;
        const failed = results.filter((r) => !r.passed).length;

        logger.title(`校验结果汇总`);
        console.log(`  总数: ${articles.length} 篇`);
        console.log(
          `  ${chalk.green('通过')}: ${passed} 篇`
        );
        console.log(
          `  ${chalk.red('未通过')}: ${failed} 篇`
        );
        console.log('');

        if (failed > 0) {
          console.log(chalk.bold('未通过的文章:'));
          for (const result of results.filter((r) => !r.passed)) {
            console.log(
              `  ${chalk.red('✗')} ${result.articleTitle}`
            );
            for (const err of result.errors) {
              console.log(
                `    ${chalk.red('-')} ${err.message}`
              );
            }
          }
        }
      } catch (err) {
        const message =
          err instanceof Error ? err.message : String(err);
        logger.error(message);
        process.exit(1);
      }
    });

  check
    .command('links')
    .description('批量替换文章中的链接')
    .option('--all', '替换所有文章', false)
    .option('--id <id>', '指定文章 ID')
    .option('--dry-run', '只预览不实际替换', false)
    .action((options) => {
      try {
        storage.ensureInitialized();
        const config = storage.getConfig();

        if (config.linkReplaceRules.length === 0) {
          logger.warning('没有配置链接替换规则');
          return;
        }

        let articles = storage.getArticles();

        if (options.id) {
          const article = storage.getArticleById(options.id);
          if (!article) {
            logger.error(`未找到文章: ${options.id}`);
            process.exit(1);
          }
          articles = [article];
        } else if (!options.all) {
          articles = articles.filter((a) => a.status === 'draft');
        }

        let totalReplaced = 0;
        let affectedArticles = 0;

        logger.title(
          `链接替换 ${options.dryRun ? '(预览模式)' : ''}`
        );

        for (const article of articles) {
          const { content, replacedCount } = replaceLinks(
            article.content,
            config.linkReplaceRules
          );

          if (replacedCount > 0) {
            affectedArticles++;
            totalReplaced += replacedCount;

            console.log(
              `  ${chalk.cyan(article.title)}: ${replacedCount} 处替换`
            );

            if (!options.dryRun) {
              article.content = content;
              storage.saveArticle(article);
            }
          }
        }

        console.log('');
        if (options.dryRun) {
          logger.info(
            `预览完成，将影响 ${affectedArticles} 篇文章，共 ${totalReplaced} 处替换`
          );
        } else {
          logger.success(
            `替换完成，影响 ${affectedArticles} 篇文章，共 ${totalReplaced} 处`
          );
        }
      } catch (err) {
        const message =
          err instanceof Error ? err.message : String(err);
        logger.error(message);
        process.exit(1);
      }
    });

  check
    .command('author')
    .description('同步作者信息')
    .option('--all', '同步所有文章', false)
    .option('--id <id>', '指定文章 ID')
    .option('--dry-run', '只预览不同步', false)
    .action((options) => {
      try {
        storage.ensureInitialized();
        const config = storage.getConfig();

        let articles = storage.getArticles();

        if (options.id) {
          const article = storage.getArticleById(options.id);
          if (!article) {
            logger.error(`未找到文章: ${options.id}`);
            process.exit(1);
          }
          articles = [article];
        } else if (!options.all) {
          articles = articles.filter((a) => a.status === 'draft');
        }

        let updated = 0;

        logger.title(
          `作者信息同步 ${options.dryRun ? '(预览模式)' : ''}`
        );

        for (const article of articles) {
          const result = syncAuthorInfo(article, config);

          if (result.updated) {
            updated++;
            console.log(
              `  ${chalk.cyan(article.title)}: ${result.message}`
            );

            if (!options.dryRun) {
              const author = config.authors.find(
                (a) => a.id === article.authorId
              );
              if (author) {
                article.author = author.name;
                storage.saveArticle(article);
              }
            }
          }
        }

        console.log('');
        if (options.dryRun) {
          logger.info(`预览完成，将同步 ${updated} 篇文章`);
        } else {
          logger.success(`同步完成，共更新 ${updated} 篇文章`);
        }
      } catch (err) {
        const message =
          err instanceof Error ? err.message : String(err);
        logger.error(message);
        process.exit(1);
      }
    });

  check
    .command('sensitive')
    .description('扫描敏感词')
    .option('-s, --status <status>', '按状态筛选', 'draft')
    .action((options) => {
      try {
        storage.ensureInitialized();
        const config = storage.getConfig();

        let articles = storage.getArticles();
        if (options.status) {
          articles = articles.filter(
            (a) => a.status === options.status
          );
        }

        if (articles.length === 0) {
          logger.info('没有需要扫描的文章');
          return;
        }

        const sensitiveWords = config.sensitiveWords.words;
        let totalFound = 0;
        const affected: {
          title: string;
          words: string[];
        }[] = [];

        for (const article of articles) {
          const found: string[] = [];
          const content = article.title + '\n' + article.content;

          for (const word of sensitiveWords) {
            if (content.includes(word)) {
              found.push(word);
            }
          }

          if (found.length > 0) {
            totalFound += found.length;
            affected.push({ title: article.title, words: found });
          }
        }

        logger.title(`敏感词扫描结果`);
        console.log(`  扫描文章: ${articles.length} 篇`);
        console.log(`  敏感词库: ${sensitiveWords.length} 个词`);
        console.log(`  发现问题: ${affected.length} 篇文章，${totalFound} 处`);
        console.log('');

        if (affected.length > 0) {
          console.log(chalk.bold('问题文章:'));
          for (const item of affected) {
            console.log(`  ${chalk.red('✗')} ${item.title}`);
            console.log(
              `    ${chalk.gray('敏感词:')} ${item.words.join(', ')}`
            );
          }
        } else {
          logger.success('所有文章未发现敏感词');
        }
      } catch (err) {
        const message =
          err instanceof Error ? err.message : String(err);
        logger.error(message);
        process.exit(1);
      }
    });
}

function printCheckResult(result: CheckResult): void {
  console.log('');
  console.log(
    chalk.bold(`校验结果: ${result.articleTitle}`)
  );
  console.log(chalk.gray('─'.repeat(50)));
  console.log('');

  if (result.passed) {
    logger.success('所有检查项通过 ✨');
  } else {
    console.log(
      chalk.red(`  错误: ${result.errors.length} 项`)
    );
    console.log(
      chalk.yellow(`  警告: ${result.warnings.length} 项`)
    );
    console.log('');

    if (result.errors.length > 0) {
      console.log(chalk.bold.red('  错误项:'));
      for (const err of result.errors) {
        console.log(
          `    ${chalk.red('✗')} [${err.type}] ${err.message}`
        );
      }
      console.log('');
    }

    if (result.warnings.length > 0) {
      console.log(chalk.bold.yellow('  警告项:'));
      for (const warn of result.warnings) {
        console.log(
          `    ${chalk.yellow('⚠')} [${warn.type}] ${warn.message}`
        );
      }
    }
  }

  console.log('');
}

function autoFix(articleId: string): void {
  const config = storage.getConfig();
  const article = storage.getArticleById(articleId);
  if (!article) return;

  logger.info('尝试自动修复...');

  let fixedCount = 0;

  if (config.linkReplaceRules.length > 0) {
    const { content, replacedCount } = replaceLinks(
      article.content,
      config.linkReplaceRules
    );
    if (replacedCount > 0) {
      article.content = content;
      fixedCount += replacedCount;
      logger.success(`链接替换: ${replacedCount} 处`);
    }
  }

  const authorResult = syncAuthorInfo(article, config);
  if (authorResult.updated) {
    const author = config.authors.find(
      (a) => a.id === article.authorId
    );
    if (author) {
      article.author = author.name;
      fixedCount++;
      logger.success(`作者信息已同步`);
    }
  }

  if (fixedCount > 0) {
    storage.saveArticle(article);
    logger.success(`自动修复完成，共修复 ${fixedCount} 处问题`);
  } else {
    logger.info('没有可自动修复的问题');
  }
}
