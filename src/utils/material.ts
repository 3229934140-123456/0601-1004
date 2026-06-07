import * as fs from 'fs';
import * as path from 'path';
import { MaterialFile } from '../types';

export function readMaterialFile(filePath: string): {
  title: string;
  content: string;
  cover?: string;
  tags: string[];
  summary?: string;
} {
  const content = fs.readFileSync(filePath, 'utf-8');
  const ext = path.extname(filePath).toLowerCase();

  if (ext === '.md' || ext === '.markdown') {
    return parseMarkdown(content);
  }

  return {
    title: path.basename(filePath, ext),
    content,
    tags: [],
  };
}

function parseMarkdown(content: string): {
  title: string;
  content: string;
  cover?: string;
  tags: string[];
  summary?: string;
} {
  let result: {
    title: string;
    content: string;
    cover?: string;
    tags: string[];
    summary?: string;
  } = {
    title: '',
    content: '',
    tags: [],
  };

  const frontMatterMatch = content.match(/^---\s*\n([\s\S]*?)\n---\s*\n/);
  let body = content;

  if (frontMatterMatch) {
    const frontMatter = frontMatterMatch[1];
    body = content.slice(frontMatterMatch[0].length);

    const lines = frontMatter.split('\n');
    for (const line of lines) {
      const colonIndex = line.indexOf(':');
      if (colonIndex > 0) {
        const key = line.slice(0, colonIndex).trim();
        const value = line.slice(colonIndex + 1).trim();

        if (key === 'title') {
          result.title = value.replace(/^["']|["']$/g, '');
        } else if (key === 'cover' || key === 'image') {
          result.cover = value.replace(/^["']|["']$/g, '');
        } else if (key === 'tags' || key === 'tag') {
          result.tags = value
            .replace(/^\[|\]$/g, '')
            .split(',')
            .map((t) => t.trim().replace(/^["']|["']$/g, ''))
            .filter(Boolean);
        } else if (key === 'summary' || key === 'description') {
          result.summary = value.replace(/^["']|["']$/g, '');
        }
      }
    }
  }

  if (!result.title) {
    const titleMatch = body.match(/^#\s+(.+)$/m);
    if (titleMatch) {
      result.title = titleMatch[1].trim();
      body = body.replace(/^#\s+.+$\n?/m, '');
    }
  }

  if (!result.summary) {
    const firstPara = body
      .replace(/^#.*$/gm, '')
      .trim()
      .split('\n\n')[0];
    if (firstPara && firstPara.length < 200) {
      result.summary = firstPara.replace(/[#*`]/g, '').trim();
    }
  }

  result.content = body.trim();

  return result;
}

export function scanMaterialsDir(dirPath: string): MaterialFile[] {
  if (!fs.existsSync(dirPath)) return [];

  const results: MaterialFile[] = [];

  function scan(currentPath: string) {
    const entries = fs.readdirSync(currentPath, { withFileTypes: true });

    for (const entry of entries) {
      const fullPath = path.join(currentPath, entry.name);

      if (entry.isDirectory()) {
        scan(fullPath);
      } else if (entry.isFile()) {
        const stat = fs.statSync(fullPath);
        const ext = path.extname(entry.name).toLowerCase();

        let type: MaterialFile['type'] = 'other';
        if (['.md', '.markdown', '.txt'].includes(ext)) {
          type = 'markdown';
        } else if (
          ['.jpg', '.jpeg', '.png', '.gif', '.webp', '.svg'].includes(ext)
        ) {
          type = 'image';
        }

        results.push({
          path: fullPath,
          name: entry.name,
          type,
          size: stat.size,
          modifiedAt: stat.mtime.toISOString(),
        });
      }
    }
  }

  scan(dirPath);
  return results.sort(
    (a, b) =>
      new Date(b.modifiedAt).getTime() - new Date(a.modifiedAt).getTime()
  );
}

export function formatFileSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}
