import test from 'node:test';
import assert from 'node:assert/strict';
import {
  appendBookmarkToGlanceYaml,
  computeLineDiff,
  detectBookmarksFromContent,
  injectIncludeIntoGlanceYaml,
  isGlanceFile,
  parseGlanceIncludes,
  parseGlanceOutline,
  parseTraefikBookmarks
} from '../src/parser';

test('Glance: detects glance.yml and widgets/*.yml paths', () => {
  assert.equal(isGlanceFile('glance.yml'), true);
  assert.equal(isGlanceFile('widgets/proxmox.yaml'), true);
  assert.equal(isGlanceFile('docker-compose.yml'), false);
});

test('Glance: parses $include directives with line numbers', () => {
  const yaml = `pages:\n  - name: Home\n    columns:\n      - size: full\n        widgets:\n          - $include: widgets/proxmox.yml\n`;
  const refs = parseGlanceIncludes(yaml);
  assert.equal(refs.length, 1);
  assert.equal(refs[0].path, 'widgets/proxmox.yml');
  assert.equal(refs[0].line, 6);
  const outline = parseGlanceOutline(yaml, 'glance.yml');
  assert.ok(outline.length > 0);
});

test('Glance: detects bookmarks from Compose, Traefik, and URLs', () => {
  const compose = `services:\n  grafana:\n    image: grafana/grafana\n    ports:\n      - "3000:3000"\n`;
  const list = detectBookmarksFromContent(compose, 'docker-compose.yml', '10.0.0.5');
  assert.ok(list.some(b => b.url === 'http://10.0.0.5:3000' && b.title === 'grafana'));
});

test('Glance: parses Traefik batchRead files with separate Traefik IP override', () => {
  const files = {
    'ser-vault.yml': 'http:\n  routers:\n    vault:\n      rule: "Host(`vault.local`)"\n      tls:\n        certResolver: le\n'
  };
  const bms = parseTraefikBookmarks(files, '192.168.1.50');
  assert.equal(bms.length, 1);
  assert.equal(bms[0].url, 'https://vault.local');
  assert.ok(bms[0].source.includes('192.168.1.50'));
});

test('Glance: injects $include and appends bookmarks preserving YAML structure', () => {
  const base = 'pages:\n  - name: Home\n    columns:\n      - size: full\n        widgets:\n          - type: clock\n';
  const withInc = injectIncludeIntoGlanceYaml(base, 'widgets/immich.yml');
  assert.ok(withInc.includes('- $include: widgets/immich.yml'));
  const withBm = appendBookmarkToGlanceYaml(withInc, 'Apps', { title: 'Immich', url: 'http://localhost:2283' });
  assert.ok(withBm.includes('title: Immich'));
});

test('Glance: computes accurate line diff for widget updates', () => {
  const oldYml = 'title: Proxmox\ncache: 1m\nurl: http://old';
  const newYml = 'title: Proxmox\ncache: 5m\nurl: http://new';
  const diff = computeLineDiff(oldYml, newYml);
  assert.ok(diff.some(d => d.type === 'same' && d.text === 'title: Proxmox'));
  assert.ok(diff.some(d => d.type === 'del' && d.text === 'cache: 1m'));
  assert.ok(diff.some(d => d.type === 'add' && d.text === 'cache: 5m'));
});
