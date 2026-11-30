import { DetectedBookmark, GlanceDiffLine, GlanceIncludeRef } from './types';

export interface GlanceOutlineNode {
  id: string;
  label: string;
  type: string;
  line: number;
  children?: GlanceOutlineNode[];
}

export function isGlanceFile(pathOrName?: string): boolean {
  if (!pathOrName) return false;
  const lower = pathOrName.toLowerCase();
  return (
    /(^|[\\/])glance\.ya?ml$/.test(lower) ||
    /(^|[\\/])widgets[\\/][^\\/]+\.ya?ml$/.test(lower)
  );
}

export function parseGlanceIncludes(content: string): GlanceIncludeRef[] {
  const refs: GlanceIncludeRef[] = [];
  const lines = content.split('\n');
  for (let i = 0; i < lines.length; i++) {
    const match = lines[i].match(/^\s*(?:-\s*)?\$include:\s*["']?([^"'\s#]+)["']?/);
    if (match) {
      const col = lines[i].indexOf(match[1]) + 1;
      refs.push({ path: match[1].trim(), line: i + 1, column: col });
    }
  }
  return refs;
}

export function parseGlanceOutline(content: string, filename: string): GlanceOutlineNode[] {
  const lines = content.split('\n');
  const root: GlanceOutlineNode[] = [];
  let idCounter = 0;
  let pagesNode: GlanceOutlineNode | null = null;
  let currentPage: GlanceOutlineNode | null = null;
  let currentCol: GlanceOutlineNode | null = null;

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    const lineNum = i + 1;
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#')) continue;

    if (/^pages:\s*$/.test(trimmed)) {
      pagesNode = { id: `gl_${idCounter++}`, label: '📄 Страницы (pages)', type: 'section', line: lineNum, children: [] };
      root.push(pagesNode);
      continue;
    }

    const includeMatch = line.match(/^\s*-\s*\$include:\s*["']?([^"'\s#]+)["']?/);
    if (includeMatch) {
      const node: GlanceOutlineNode = {
        id: `gl_${idCounter++}`,
        label: `🔗 $include: ${includeMatch[1]}`,
        type: 'string',
        line: lineNum
      };
      if (currentCol) currentCol.children!.push(node);
      else if (currentPage) currentPage.children!.push(node);
      else root.push(node);
      continue;
    }

    const pageNameMatch = line.match(/^  -\s*name:\s*(.+)$/);
    if (pageNameMatch && pagesNode) {
      currentPage = {
        id: `gl_${idCounter++}`,
        label: `📑 ${pageNameMatch[1].trim().replace(/^["']|["']$/g, '')}`,
        type: 'section',
        line: lineNum,
        children: []
      };
      pagesNode.children!.push(currentPage);
      currentCol = null;
      continue;
    }

    const sizeMatch = line.match(/^\s+-\s*size:\s*(full|small)/);
    if (sizeMatch && currentPage) {
      currentCol = {
        id: `gl_${idCounter++}`,
        label: `📐 Колонка (${sizeMatch[1]})`,
        type: 'object',
        line: lineNum,
        children: []
      };
      currentPage.children!.push(currentCol);
      continue;
    }

    const widgetMatch = line.match(/^\s+-\s*type:\s*([a-zA-Z0-9_-]+)/);
    if (widgetMatch) {
      const node: GlanceOutlineNode = {
        id: `gl_${idCounter++}`,
        label: `🧩 ${widgetMatch[1]}`,
        type: 'function',
        line: lineNum
      };
      if (currentCol) currentCol.children!.push(node);
      else if (currentPage) currentPage.children!.push(node);
      else root.push(node);
    }
  }

  return root.length > 0 ? root : parseGlanceIncludes(content).map(r => ({
    id: `gl_${idCounter++}`,
    label: `🔗 $include: ${r.path}`,
    type: 'string',
    line: r.line
  }));
}

export function detectBookmarksFromContent(
  content: string,
  filename = '',
  fallbackHost = 'localhost'
): DetectedBookmark[] {
  const found: DetectedBookmark[] = [];
  const seen = new Set<string>();
  const add = (title: string, url: string, source: string) => {
    if (!seen.has(url)) {
      seen.add(url);
      found.push({ title: title || url, url, source });
    }
  };

  // 1. Traefik Host(...) directives
  const hostRuleRegex = /Host\(`([^`]+)`\)/g;
  let m: RegExpExecArray | null;
  while ((m = hostRuleRegex.exec(content)) !== null) {
    const domain = m[1].trim();
    const isHttps = /tls:|certResolver/i.test(content);
    add(domain.split('.')[0], `${isHttps ? 'https' : 'http'}://${domain}`, filename || 'Traefik');
  }

  // 2. Docker Compose ports ("8080:80")
  const lines = content.split('\n');
  let currentService = '';
  for (const line of lines) {
    const svcMatch = line.match(/^  ([a-zA-Z0-9_-]+):\s*$/);
    if (svcMatch) currentService = svcMatch[1];
    const portMatch = line.match(/^\s*-\s*["']?(?:[0-9.]+:)?(\d{2,5}):\d{2,5}["']?/);
    if (portMatch) {
      const hostPort = portMatch[1];
      const scheme = hostPort === '443' ? 'https' : 'http';
      add(currentService || `Service :${hostPort}`, `${scheme}://${fallbackHost}:${hostPort}`, filename || 'Compose');
    }
  }

  // 3. Explicit http/https URLs
  const urlRegex = /https?:\/\/[a-zA-Z0-9.-]+(?::\d+)?(?:\/[^\s)"'`<>]*)?/g;
  while ((m = urlRegex.exec(content)) !== null) {
    const rawUrl = m[0].replace(/[.,;]+$/, '');
    if (/cdn\.|github\.com|schemas|w3\.org|docker\.io/.test(rawUrl)) continue;
    try {
      const u = new URL(rawUrl);
      add(u.hostname, rawUrl, filename || 'URL');
    } catch (_) {}
  }

  return found;
}

export function parseTraefikBookmarks(
  filesMap: Record<string, string>,
  traefikHost = ''
): DetectedBookmark[] {
  const results: DetectedBookmark[] = [];
  const cleanHost = traefikHost.replace(/^https?:\/\//, '').replace(/\/.*$/, '').trim();

  for (const [path, content] of Object.entries(filesMap)) {
    const hostRegex = /Host\(`([^`]+)`\)/g;
    let m: RegExpExecArray | null;
    while ((m = hostRegex.exec(content)) !== null) {
      const domain = m[1].trim();
      const hasTls = /tls\s*:|certResolver\s*:/i.test(content);
      const scheme = hasTls ? 'https' : 'http';
      const url = cleanHost && !domain.includes('.')
        ? `${scheme}://${cleanHost}`
        : `${scheme}://${domain}`;
      results.push({
        title: domain.split('.')[0].toUpperCase(),
        url,
        source: path + (cleanHost ? ` (via ${cleanHost})` : '')
      });
    }
  }
  return results;
}

export function appendBookmarkToGlanceYaml(
  yamlContent: string,
  groupTitle: string,
  bookmark: { title: string; url: string }
): string {
  const linkBlock = `            - title: ${bookmark.title}\n              url: ${bookmark.url}`;
  const bookmarksIdx = yamlContent.search(/type:\s*bookmarks/);
  if (bookmarksIdx !== -1) {
    // Look for matching group or links section after bookmarks widget
    const linksMatch = yamlContent.slice(bookmarksIdx).match(/links:\s*\n/);
    if (linksMatch && linksMatch.index !== undefined) {
      const insertPos = bookmarksIdx + linksMatch.index + linksMatch[0].length;
      return yamlContent.slice(0, insertPos) + linkBlock + '\n' + yamlContent.slice(insertPos);
    }
  }

  const fallbackSection =
    `\n        - type: bookmarks\n          groups:\n            - title: ${groupTitle || 'Сервисы'}\n              links:\n${linkBlock}\n`;

  if (/widgets:\s*\n/.test(yamlContent)) {
    return yamlContent.replace(/(widgets:\s*\n)/, `$1${fallbackSection}`);
  }
  return yamlContent.trimEnd() + `\n\n# Added by Glance Studio\npages:\n  - name: Home\n    columns:\n      - size: full\n        widgets:${fallbackSection}`;
}

export function injectIncludeIntoGlanceYaml(yamlContent: string, widgetRelPath: string): string {
  const includeLine = `          - $include: ${widgetRelPath}`;
  if (yamlContent.includes(`$include: ${widgetRelPath}`)) {
    return yamlContent;
  }
  if (/widgets:\s*\n/.test(yamlContent)) {
    return yamlContent.replace(/(widgets:\s*\n)/, `$1${includeLine}\n`);
  }
  return (
    yamlContent.trimEnd() +
    `\npages:\n  - name: Home\n    columns:\n      - size: full\n        widgets:\n${includeLine}\n`
  );
}

export function computeLineDiff(oldText: string, newText: string): GlanceDiffLine[] {
  const a = oldText ? oldText.split('\n') : [];
  const b = newText ? newText.split('\n') : [];
  const n = a.length;
  const m = b.length;

  // Guard huge files with simple fallback
  if (n * m > 40000) {
    return [
      ...a.map(text => ({ type: 'del' as const, text })),
      ...b.map(text => ({ type: 'add' as const, text }))
    ];
  }

  const dp: number[][] = Array.from({ length: n + 1 }, () => new Array(m + 1).fill(0));
  for (let i = n - 1; i >= 0; i--) {
    for (let j = m - 1; j >= 0; j--) {
      if (a[i] === b[j]) dp[i][j] = dp[i + 1][j + 1] + 1;
      else dp[i][j] = Math.max(dp[i + 1][j], dp[i][j + 1]);
    }
  }

  const diff: GlanceDiffLine[] = [];
  let i = 0;
  let j = 0;
  while (i < n && j < m) {
    if (a[i] === b[j]) {
      diff.push({ type: 'same', text: a[i] });
      i++;
      j++;
    } else if (dp[i + 1][j] >= dp[i][j + 1]) {
      diff.push({ type: 'del', text: a[i] });
      i++;
    } else {
      diff.push({ type: 'add', text: b[j] });
      j++;
    }
  }
  while (i < n) diff.push({ type: 'del', text: a[i++] });
  while (j < m) diff.push({ type: 'add', text: b[j++] });
  return diff;
}
