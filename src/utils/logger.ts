import chalk from 'chalk';
import Table from 'cli-table3';

export function success(message: string): void {
  console.log(chalk.green(`✓ ${message}`));
}

export function error(message: string): void {
  console.log(chalk.red(`✗ ${message}`));
}

export function warning(message: string): void {
  console.log(chalk.yellow(`⚠ ${message}`));
}

export function info(message: string): void {
  console.log(chalk.blue(`ℹ ${message}`));
}

export function title(text: string): void {
  console.log('');
  console.log(chalk.bold.cyan(text));
  console.log(chalk.cyan('─'.repeat(Math.min(text.length * 2, 50))));
}

export function createTable(headers: string[]): Table.Table {
  return new Table({
    head: headers.map((h) => chalk.bold.cyan(h)),
    style: {
      head: [],
      border: [],
    },
    wordWrap: true,
  });
}

export function formatDate(dateStr: string): string {
  const date = new Date(dateStr);
  return date.toLocaleString('zh-CN', {
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export function truncate(text: string, maxLen: number): string {
  if (text.length <= maxLen) return text;
  return text.slice(0, maxLen - 3) + '...';
}

export function statusText(status: string): string {
  const map: Record<string, string> = {
    draft: chalk.gray('草稿'),
    reviewing: chalk.yellow('待审核'),
    published: chalk.green('已发布'),
    failed: chalk.red('发布失败'),
    success: chalk.green('成功'),
    pending: chalk.yellow('待发布'),
  };
  return map[status] || status;
}
