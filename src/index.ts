#!/usr/bin/env node

import { Command } from 'commander';
import chalk from 'chalk';
import { registerInitCommand } from './commands/init';
import { registerDraftCommand } from './commands/draft';
import { registerCheckCommand } from './commands/check';
import { registerPreviewCommand } from './commands/preview';
import { registerPublishCommand } from './commands/publish';
import { registerRollbackCommand } from './commands/rollback';
import { registerStatsCommand } from './commands/stats';

const program = new Command();

program
  .name('cpub')
  .description(
    '内容发布命令行工具 - 在终端完成文章整理、校验和批量发布'
  )
  .version('1.0.0', '-v, --version', '显示版本号')
  .helpOption('-h, --help', '显示帮助信息');

program.addHelpText(
  'beforeAll',
  `
${chalk.bold.cyan('  ╔══════════════════════════════════════╗')}
${chalk.bold.cyan('  ║')}   内容发布 CLI 工具 (content-pub)   ${chalk.bold.cyan('║')}
${chalk.bold.cyan('  ╚══════════════════════════════════════╝')}
`
);

program.addHelpText(
  'after',
  `

${chalk.bold('  快速开始:')}
    ${chalk.gray('1. 初始化工作目录')}
       $ cpub init

    ${chalk.gray('2. 创建文章草稿')}
       $ cpub draft create

    ${chalk.gray('3. 校验文章内容')}
       $ cpub check all

    ${chalk.gray('4. 生成预览地址')}
       $ cpub preview article <id>

    ${chalk.gray('5. 发布文章')}
       $ cpub publish article <id>

${chalk.bold('  命令列表:')}
    ${chalk.cyan('init')}       初始化工作目录
    ${chalk.cyan('draft')}      管理文章草稿和栏目
    ${chalk.cyan('check')}      文章内容校验
    ${chalk.cyan('preview')}    生成预览地址
    ${chalk.cyan('publish')}    发布文章
    ${chalk.cyan('rollback')}   回滚文章版本
    ${chalk.cyan('stats')}      数据统计和导出

${chalk.gray('  使用 cpub <command> --help 查看详细用法')}
`
);

registerInitCommand(program);
registerDraftCommand(program);
registerCheckCommand(program);
registerPreviewCommand(program);
registerPublishCommand(program);
registerRollbackCommand(program);
registerStatsCommand(program);

program.parse(process.argv);
