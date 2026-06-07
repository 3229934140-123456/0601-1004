import { Command } from 'commander';
import chalk from 'chalk';
import { storage } from '../store/storage';
import * as logger from '../utils/logger';

export function registerInitCommand(program: Command): void {
  program
    .command('init')
    .description('初始化内容发布工作目录')
    .option('-f, --force', '强制重新初始化')
    .action(async (options) => {
      try {
        const workspacePath = storage.getWorkspacePath();

        if (storage.isInitialized() && !options.force) {
          logger.warning(
            `工作目录已存在：${chalk.gray(workspacePath)}`
          );
          logger.info('使用 --force 参数强制重新初始化');
          return;
        }

        const config = storage.initWorkspace();

        logger.success('工作目录初始化成功！');
        console.log('');
        console.log(chalk.cyan('  工作目录: ') + workspacePath);
        console.log('');
        console.log(chalk.bold('  目录结构:'));
        console.log('    .cpub/');
        console.log('    ├── config.json          配置文件');
        console.log('    ├── categories.json      栏目配置');
        console.log('    ├── articles/            文章存储');
        console.log('    ├── drafts/              草稿目录');
        console.log('    ├── materials/           素材目录');
        console.log('    └── publish-records.json 发布记录');
        console.log('');
        console.log(
          chalk.gray(
            `  预览地址: ${config.previewBaseUrl}`
          )
        );
        console.log(
          chalk.gray(
            `  发布地址: ${config.publishBaseUrl}`
          )
        );
        console.log('');
        console.log(
          chalk.green('  下一步: ') +
            chalk.gray('cpub draft create  创建第一篇文章草稿')
        );
      } catch (err) {
        const message =
          err instanceof Error ? err.message : String(err);
        logger.error(`初始化失败: ${message}`);
        process.exit(1);
      }
    });
}
