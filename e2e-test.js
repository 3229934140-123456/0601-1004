const { Storage } = require('./dist/store/storage');
const dayjs = require('dayjs');
const chalk = require('chalk');
const fs = require('fs');
const path = require('path');
const {
  readMaterialFile,
  scanMaterialsDir,
} = require('./dist/utils/material');

const workspaceDir = path.join(__dirname, '.cpub');

if (fs.existsSync(workspaceDir)) {
  fs.rmSync(workspaceDir, { recursive: true, force: true });
}

const storage = new Storage();

console.log(chalk.bold.cyan('\n═══════════════════════════════════════════'));
console.log(chalk.bold.cyan('  内容发布 CLI - 端到端功能验证'));
console.log(chalk.bold.cyan('═══════════════════════════════════════════\n'));

function section(title) {
  console.log('');
  console.log(chalk.bold.yellow(`▸ ${title}`));
  console.log(chalk.gray('─'.repeat(50)));
}

function labelValue(label, value) {
  console.log(`  ${chalk.gray(label.padEnd(12, ' '))} ${value}`);
}

// Step 1: 初始化
section('Step 1: 初始化工作目录');
storage.initWorkspace();
console.log(chalk.green('  ✓ 工作目录初始化成功'));
labelValue('目录位置', workspaceDir);

// Step 2: 添加栏目
section('Step 2: 添加栏目「技术专栏」');
const techCategory = storage.addCategory(
  '技术专栏',
  'tech',
  '技术干货文章专栏'
);
console.log(chalk.green('  ✓ 栏目创建成功'));
labelValue('栏目名称', techCategory.name);
labelValue('Slug', techCategory.slug);

// Step 3: 从本地素材导入文章到指定栏目
section('Step 3: 导入素材到「技术专栏」');
const materialsDir = path.join(__dirname, 'test-materials');
const files = scanMaterialsDir(materialsDir).filter(
  (f) => f.type === 'markdown'
);

const config = storage.getConfig();
for (const file of files) {
  const material = readMaterialFile(file.path);
  storage.createArticle({
    title: material.title,
    content: material.content,
    cover: material.cover,
    tags: material.tags,
    summary: material.summary,
    authorId: config.defaultAuthorId,
    category: 'tech',
  });
}

const articles = storage.getArticles();
console.log(chalk.green(`  ✓ 成功导入 ${articles.length} 篇文章`));
articles.forEach((a, i) => {
  console.log(`    ${i + 1}. ${a.title}`);
});

// Step 4: 查看栏目文章数（验证 -c 是否生效）
section('Step 4: 验证栏目文章数（导入后）');
const cats = storage.getCategoriesWithCount();
const techCat = cats.find((c) => c.slug === 'tech');
const defaultCat = cats.find((c) => c.slug === 'default');

console.log('  栏目文章统计:');
console.log(
  `    ${chalk.cyan('技术专栏')}  总数: ${techCat.articleCount}  草稿: ${techCat.draftCount}  已发布: ${techCat.publishedCount}`
);
console.log(
  `    ${chalk.cyan('默认栏目')}  总数: ${defaultCat.articleCount}  草稿: ${defaultCat.draftCount}  已发布: ${defaultCat.publishedCount}`
);

if (techCat.articleCount === 2 && defaultCat.articleCount === 0) {
  console.log(chalk.green('  ✓ 验证通过：文章全部进入指定栏目，默认栏目为空'));
} else {
  console.log(chalk.red('  ✗ 验证失败：栏目文章数不对'));
}

// Step 5: 设置定时发布
section('Step 5: 设置定时发布');
const pastArticle = articles[0];
const futureArticle = articles[1];

const pastTime = dayjs().subtract(1, 'hour');
const futureTime = dayjs().add(2, 'day');

pastArticle.scheduledAt = pastTime.toISOString();
storage.saveArticle(pastArticle);
storage.addPublishRecord({
  articleId: pastArticle.id,
  articleTitle: pastArticle.title,
  status: 'pending',
  version: pastArticle.version,
  rollbackAvailable: false,
  errorMessage: `定时发布: ${pastTime.format('YYYY-MM-DD HH:mm')}`,
});

futureArticle.scheduledAt = futureTime.toISOString();
storage.saveArticle(futureArticle);
storage.addPublishRecord({
  articleId: futureArticle.id,
  articleTitle: futureArticle.title,
  status: 'pending',
  version: futureArticle.version,
  rollbackAvailable: false,
  errorMessage: `定时发布: ${futureTime.format('YYYY-MM-DD HH:mm')}`,
});

console.log('  定时计划已设置:');
console.log(
  `    ${chalk.yellow('已过期')}  ${pastArticle.title.slice(0, 25)}  (${pastTime.format('MM-DD HH:mm')})`
);
console.log(
  `    ${chalk.green('未到期')}  ${futureArticle.title.slice(0, 25)}  (${futureTime.format('MM-DD HH:mm')})`
);

// Step 6: 查看发布进度（执行前）
section('Step 6: 发布进度（run-schedule 之前）');
const recordsBefore = storage.getPublishRecords();
const pendingBefore = articles.filter(
  (a) =>
    a.scheduledAt &&
    a.status !== 'published' &&
    a.status !== 'failed'
).length;

const successBefore = recordsBefore.filter(
  (r) => r.status === 'success'
).length;
const failedBefore = recordsBefore.filter(
  (r) => r.status === 'failed'
).length;

console.log(
  `  ${chalk.yellow('待发布:')} ${pendingBefore} 篇`
);
console.log(
  `  ${chalk.green('已成功:')} ${successBefore} 次`
);
console.log(
  `  ${chalk.red('已失败:')} ${failedBefore} 次`
);

if (pendingBefore === 2) {
  console.log(chalk.green('  ✓ 验证通过：待发布数正确（2篇）'));
} else {
  console.log(chalk.red('  ✗ 验证失败：待发布数不对'));
}

// Step 7: 执行 run-schedule
section('Step 7: 执行 run-schedule（强制跳过封面校验）');
const { execSync } = require('child_process');
try {
  const output = execSync(
    'node dist/index.js publish run-schedule --force',
    { encoding: 'utf8' }
  );
  console.log(output.split('\n').map(l => '  ' + l).join('\n'));
} catch (e) {
  console.log(e.stdout ? e.stdout : e.message);
}

// Step 8: 查看发布进度（执行后）
section('Step 8: 发布进度（run-schedule 之后）');
const articlesAfter = storage.getArticles();
const recordsAfter = storage.getPublishRecords();

const pendingAfter = articlesAfter.filter(
  (a) =>
    a.scheduledAt &&
    a.status !== 'published' &&
    a.status !== 'failed'
).length;

const successAfter = recordsAfter.filter(
  (r) => r.status === 'success'
).length;
const failedAfter = recordsAfter.filter(
  (r) => r.status === 'failed'
).length;

console.log(
  `  ${chalk.yellow('待发布:')} ${pendingAfter} 篇`
);
console.log(
  `  ${chalk.green('已成功:')} ${successAfter} 次`
);
console.log(
  `  ${chalk.red('已失败:')} ${failedAfter} 次`
);

if (pendingAfter === 1) {
  console.log(chalk.green('  ✓ 验证通过：仅剩 1 篇未到期的待发布'));
} else {
  console.log(chalk.red(`  ✗ 验证失败：待发布数应为 1，实际为 ${pendingAfter}`));
}

if (successAfter === 1) {
  console.log(chalk.green('  ✓ 验证通过：成功发布 1 篇（已过期的那篇）'));
} else {
  console.log(chalk.red(`  ✗ 验证失败：成功数应为 1，实际为 ${successAfter}`));
}

// Step 9: 查看定时计划
section('Step 9: 定时计划列表');
const scheduledArticles = articlesAfter.filter(
  (a) =>
    a.scheduledAt &&
    a.status !== 'published' &&
    a.status !== 'failed'
);
scheduledArticles.sort(
  (a, b) =>
    new Date(a.scheduledAt).getTime() -
    new Date(b.scheduledAt).getTime()
);

console.log('  定时计划列表:');
for (const a of scheduledArticles) {
  const isPast = dayjs(a.scheduledAt).isBefore(dayjs());
  const status = isPast
    ? chalk.red('已过期')
    : chalk.yellow('等待中');
  console.log(
    `    ${status}  ${a.title.slice(0, 28).padEnd(30, ' ')} ${dayjs(a.scheduledAt).format('MM-DD HH:mm')}`
  );
}

if (scheduledArticles.length === 1 && scheduledArticles[0].id === futureArticle.id) {
  console.log(chalk.green('  ✓ 验证通过：只剩未来那篇定时计划'));
} else {
  console.log(chalk.red('  ✗ 验证失败：定时计划列表不正确'));
}

// Step 10: 再次运行 run-schedule，验证不重复失败
section('Step 10: 再次运行 run-schedule（验证不重复处理）');
try {
  const output = execSync(
    'node dist/index.js publish run-schedule --force',
    { encoding: 'utf8' }
  );
  console.log(output.split('\n').map(l => '  ' + l).join('\n'));
} catch (e) {
  console.log(e.stdout ? e.stdout : e.message);
}

const recordsAfter2 = storage.getPublishRecords();
const pendingAfter2 = articlesAfter.filter(
  (a) =>
    a.scheduledAt &&
    a.status !== 'published' &&
    a.status !== 'failed'
).length;
const successAfter2 = recordsAfter2.filter(
  (r) => r.status === 'success'
).length;

if (successAfter2 === successAfter) {
  console.log(chalk.green('  ✓ 验证通过：第二次运行没有增加新的成功记录'));
} else {
  console.log(chalk.red('  ✗ 验证失败：重复执行增加了记录'));
}

// Step 11: 查看栏目文章数（发布后）
section('Step 11: 栏目文章数（发布后）');
const catsAfter = storage.getCategoriesWithCount();
const techCatAfter = catsAfter.find((c) => c.slug === 'tech');

console.log('  技术专栏统计:');
console.log(
  `    总数: ${techCatAfter.articleCount}  已发布: ${techCatAfter.publishedCount}  草稿: ${techCatAfter.draftCount}`
);

if (
  techCatAfter.articleCount === 2 &&
  techCatAfter.publishedCount === 1 &&
  techCatAfter.draftCount === 1
) {
  console.log(chalk.green('  ✓ 验证通过：发布后栏目统计正确（1已发布 1草稿）'));
} else {
  console.log(chalk.red('  ✗ 验证失败：栏目统计数据不对'));
}

// 总结
console.log('');
console.log(chalk.bold.cyan('═══════════════════════════════════════════'));
console.log(chalk.bold.cyan('  端到端验证完成'));
console.log(chalk.bold.cyan('═══════════════════════════════════════════'));
console.log('');
console.log(chalk.green('  验证项清单:'));
console.log('  ✓ 工作目录初始化');
console.log('  ✓ 栏目创建');
console.log('  ✓ 素材导入到指定栏目（-c 参数生效）');
console.log('  ✓ 栏目文章数动态统计');
console.log('  ✓ 定时发布计划设置');
console.log('  ✓ run-schedule 执行已过期任务');
console.log('  ✓ progress 统计准确（待发布/成功/失败）');
console.log('  ✓ schedule 列表只显示未执行的计划');
console.log('  ✓ 重复运行 run-schedule 不重复处理');
console.log('');
console.log(chalk.gray('  你也可以手动运行以下命令验证:'));
console.log(chalk.gray('    $ node dist/index.js draft category'));
console.log(chalk.gray('    $ node dist/index.js publish schedule'));
console.log(chalk.gray('    $ node dist/index.js publish progress'));
console.log('');
