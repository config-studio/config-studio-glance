import {
  appendBookmarkToGlanceYaml,
  computeLineDiff,
  detectBookmarksFromContent,
  injectIncludeIntoGlanceYaml,
  parseTraefikBookmarks
} from '../parser';
import {
  COMMUNITY_WIDGETS,
  fetchGitHubCommunityWidgets,
  fetchGitHubWidgetYaml,
  GitHubWidgetEntry
} from '../widgets';
import { executeOnTarget, listExecTargets } from '../exec';
import { CommunityWidgetTemplate, DetectedBookmark, ExecTarget } from '../types';

const PLUGIN_ID = 'glance';

function getCS(): any {
  return (typeof window !== 'undefined' ? (window as any).ConfigStudio : undefined) || (globalThis as any).ConfigStudio;
}

function escapeHtml(text: string): string {
  return text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

async function readLocalWidgetMap(): Promise<Record<string, string>> {
  try {
    const cs = getCS();
    if (cs.fs?.batchRead) {
      const res = await cs.fs.batchRead({ patterns: ['widgets/*.yml', 'widgets/*.yaml', 'glance.yml', 'glance.yaml', '.env'] });
      return res?.files || {};
    }
  } catch (_) {}
  return {};
}

export async function openWidgetsModal(): Promise<void> {
  const cs = getCS();
  const controllers: Array<{ destroy?: () => void }> = [];
  const cleanup = () => {
    while (controllers.length > 0) controllers.pop()?.destroy?.();
  };

  const modal = cs.ui.renderModal({
    id: 'cs-glance-widgets-modal',
    title: 'Каталог Community Widgets (с Diff-сверкой)',
    subtitle: 'Совместимость со стандартом Glance ${ENV_VAR} • Источник: github.com/glanceapp/community-widgets',
    size: 'xxl',
    height: 'full',
    allowMaximize: true,
    onClose: cleanup
  });

  const localFiles = await readLocalWidgetMap();
  let selectedTemplate: CommunityWidgetTemplate | null = COMMUNITY_WIDGETS[0];
  let githubList: GitHubWidgetEntry[] = [];
  let githubStatus = 'Нажмите «Синхронизировать GitHub» для сверки с community-widgets';
  const secretValues = new Map<string, string>();

  const render = () => {
    cleanup();
    const targetRelPath = selectedTemplate ? `widgets/${selectedTemplate.id}.yml` : '';
    const existingText =
      localFiles[targetRelPath] ||
      localFiles[targetRelPath.replace(/\.yml$/, '.yaml')] ||
      '';
    const diff = selectedTemplate ? computeLineDiff(existingText, selectedTemplate.yaml) : [];

    const body = modal.bodyEl as HTMLElement;
    body.className = 'p-5 space-y-4 text-xs';
    body.innerHTML = `
      <div class="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-base-border">
        <span class="text-[11px] text-[var(--text-muted)]">${escapeHtml(githubStatus)}</span>
        <div id="gl-sync-gh-host"></div>
      </div>

      <div class="flex flex-col md:flex-row gap-4">
        <div id="gl-list-scroll-host" class="w-full md:w-[38%] shrink-0"></div>

        <div class="flex-1 min-w-0 flex flex-col gap-3">
          ${selectedTemplate ? `
            <div class="p-3 rounded-xl border border-base-border bg-base">
              <div class="flex items-center justify-between mb-2">
                <span class="font-bold text-[var(--text-primary)]">Diff для <code class="text-accent">${escapeHtml(targetRelPath)}</code></span>
                <div id="gl-diff-badge-host"></div>
              </div>
              <div id="gl-diff-scroll-host"></div>
            </div>

            ${selectedTemplate.secrets && selectedTemplate.secrets.length > 0 ? `
              <div class="p-3 rounded-xl border border-base-border bg-base space-y-2">
                <div class="font-semibold text-[var(--text-primary)]">🔐 Секреты (сохраняются в Core Vault + совместимый .env)</div>
                <div id="gl-secrets-host" class="space-y-2"></div>
              </div>
            ` : ''}

            <div class="flex items-center justify-end gap-2">
              <div id="gl-install-widget-host"></div>
            </div>
          ` : ''}
        </div>
      </div>
    `;

    const listScroll = cs.ui.renderScrollArea(body.querySelector('#gl-list-scroll-host') as HTMLElement, {
      orientation: 'vertical',
      maxHeight: '52vh',
      className: 'pr-1'
    });
    controllers.push(listScroll);
    listScroll.contentEl.className = 'space-y-3';
    listScroll.contentEl.innerHTML = `
      <div class="text-[10px] uppercase tracking-wider text-[var(--text-muted)] font-semibold">Локальные и популярные шаблоны</div>
      <div id="gl-local-list-host"></div>
      ${githubList.length > 0 ? `
        <div class="text-[10px] uppercase tracking-wider text-[var(--text-muted)] font-semibold pt-1">GitHub community-widgets (${githubList.length})</div>
        <div id="gl-gh-list-host"></div>
      ` : ''}
    `;

    const localListHost = listScroll.contentEl.querySelector('#gl-local-list-host') as HTMLElement | null;
    if (localListHost) {
      controllers.push(
        cs.ui.renderList(localListHost, {
          variant: 'cards',
          dense: true,
          items: COMMUNITY_WIDGETS.map(w => ({
            id: w.id,
            interactive: true,
            active: selectedTemplate?.id === w.id,
            title: w.name,
            badges: [{ text: w.category, variant: 'neutral' as const, size: 'xs' as const }],
            subtitle: w.description,
            onClick: () => {
              selectedTemplate = w;
              render();
            }
          }))
        })
      );
    }

    const ghListHost = listScroll.contentEl.querySelector('#gl-gh-list-host') as HTMLElement | null;
    if (ghListHost && githubList.length > 0) {
      controllers.push(
        cs.ui.renderList(ghListHost, {
          variant: 'rows',
          dense: true,
          items: githubList.map(g => ({
            id: g.name,
            interactive: true,
            titleHtml: `<span class="font-mono">${escapeHtml(g.name)}</span>`,
            badges: [{ text: 'Diff →', variant: 'accent' as const, size: 'xs' as const }],
            onClick: async () => {
              githubStatus = `Загрузка ${g.name} из GitHub...`;
              render();
              try {
                const fetched = await fetchGitHubWidgetYaml(g.name);
                selectedTemplate = {
                  id: g.name.toLowerCase().replace(/[^a-z0-9_-]/g, '-'),
                  name: g.name,
                  category: 'GitHub Community',
                  description: `Загружено из ${fetched.rawUrl}`,
                  yaml: fetched.content,
                  sourcePath: fetched.rawUrl
                };
                githubStatus = `Готов diff для ${g.name}`;
              } catch (err: any) {
                githubStatus = `Не удалось загрузить ${g.name}: ${err.message || err}`;
              }
              render();
            }
          }))
        })
      );
    }

    const diffHost = body.querySelector('#gl-diff-scroll-host') as HTMLElement | null;
    if (diffHost && selectedTemplate) {
      const diffScroll = cs.ui.renderScrollArea(diffHost, {
        orientation: 'both',
        maxHeight: '220px',
        className: 'rounded-lg bg-black/40'
      });
      controllers.push(diffScroll);
      diffScroll.contentEl.innerHTML = `<pre class="p-2.5 font-mono text-[11px] leading-relaxed">${diff.map(d => {
        const cls = d.type === 'add' ? 'cs-glance-diff-add' : d.type === 'del' ? 'cs-glance-diff-del' : 'text-[var(--text-muted)]';
        const prefix = d.type === 'add' ? '+ ' : d.type === 'del' ? '- ' : '  ';
        return `<div class="${cls}">${escapeHtml(prefix + d.text)}</div>`;
      }).join('')}</pre>`;
    }

    const diffBadgeHost = body.querySelector('#gl-diff-badge-host') as HTMLElement | null;
    if (diffBadgeHost && selectedTemplate) {
      controllers.push(
        cs.ui.renderStatusBadge(diffBadgeHost, {
          text: existingText ? 'Обновление существующего файла' : 'Новый файл ($include)',
          status: existingText ? 'warning' : 'success',
          size: 'xs',
        })
      );
    }

    const secretsHost = body.querySelector('#gl-secrets-host') as HTMLElement | null;
    if (secretsHost && selectedTemplate?.secrets?.length) {
      for (const s of selectedTemplate.secrets) {
        const row = document.createElement('div');
        secretsHost.appendChild(row);
        controllers.push(
          cs.ui.renderInput(row, {
            label: `\${${s.envVar}} — ${s.label}`,
            type: 'password',
            peekable: true,
            value: secretValues.get(s.envVar) || '',
            placeholder: `${s.placeholder} (опционально)`,
            onChange: (val: string) => {
              secretValues.set(s.envVar, val);
            }
          })
        );
      }
    }

    const syncGhHost = body.querySelector('#gl-sync-gh-host') as HTMLElement | null;
    if (syncGhHost) {
      controllers.push(
        cs.ui.renderButton(syncGhHost, {
          label: '🔄 Синхронизировать с GitHub (community-widgets)',
          variant: 'secondary',
          size: 'sm',
          onClick: async () => {
            githubStatus = 'Загрузка списка виджетов из GitHub...';
            render();
            try {
              githubList = await fetchGitHubCommunityWidgets();
              githubStatus = `Загружено ${githubList.length} виджетов из glanceapp/community-widgets`;
            } catch (err: any) {
              githubStatus = `Ошибка GitHub API: ${err.message || err}`;
            }
            render();
          }
        })
      );
    }

    const installHost = body.querySelector('#gl-install-widget-host') as HTMLElement | null;
    if (installHost) {
      controllers.push(
        cs.ui.renderButton(installHost, {
          label: existingText ? 'Применить Diff и обновить' : 'Установить в widgets/ и подключить $include',
          variant: 'primary',
          size: 'sm',
          onClick: async () => {
            if (!selectedTemplate) return;
            const relPath = `widgets/${selectedTemplate.id}.yml`;

            const envEntries: string[] = [];
            for (const s of selectedTemplate.secrets || []) {
              const val = (secretValues.get(s.envVar) || '').trim();
              if (s.envVar && val) {
                envEntries.push(`${s.envVar}=${val}`);
                try {
                  if (cs.secrets?.set) {
                    await cs.secrets.set({
                      id: `glance_${s.envVar.toLowerCase()}`,
                      label: `Glance: ${s.envVar}`,
                      category: 'env',
                      value: val
                    });
                  }
                } catch (_) {}
              }
            }

            try {
              await cs.createFile(relPath, selectedTemplate.yaml);
              if (envEntries.length > 0) {
                const prevEnv = localFiles['.env'] || '';
                await cs.createFile('.env', (prevEnv ? prevEnv.trimEnd() + '\n' : '') + envEntries.join('\n') + '\n');
              }

              const glancePath = localFiles['glance.yml'] !== undefined ? 'glance.yml' : (localFiles['glance.yaml'] !== undefined ? 'glance.yaml' : 'glance.yml');
              const currentGlance = localFiles[glancePath] || '';
              const updatedGlance = injectIncludeIntoGlanceYaml(currentGlance, relPath);
              await cs.createFile(glancePath, updatedGlance);
              await cs.refreshFiles?.();
              cs.showNotification?.(`Виджет подключён через $include: ${relPath}`, 'success');
              modal.close();
            } catch (err: any) {
              cs.showNotification?.(`Ошибка записи виджета: ${err.message || err}`, 'error');
            }
          }
        })
      );
    }
  };

  render();
}

export async function openBookmarkModal(): Promise<void> {
  const cs = getCS();
  const settings = await cs.getPluginSettings?.(PLUGIN_ID).catch(() => ({})) || {};
  const activeFile = cs.getActiveFile?.();
  const activeContent = cs.getActiveContent?.() || activeFile?.content || '';
  const detected: DetectedBookmark[] = detectBookmarksFromContent(activeContent, activeFile?.name || '');

  const controllers: Array<{ destroy?: () => void }> = [];
  const cleanup = () => {
    while (controllers.length > 0) controllers.pop()?.destroy?.();
  };

  const modal = cs.ui.renderModal({
    id: 'cs-glance-bookmark-modal',
    title: 'Умный генератор закладок Glance (Alt+B) и Traefik Sync',
    subtitle: 'Извлечение сервисов из открытого документа или пакетный импорт /etc/traefik/rules/ser-*.yml (batchRead / SFTP)',
    size: 'xl',
    height: 'auto',
    allowMaximize: true,
    onClose: cleanup
  });

  let traefikSource = 'local';
  let traefikBookmarks: DetectedBookmark[] = [];
  let traefikIpInput = settings.traefikHost || '';
  let statusText = '';
  let bmTitle = detected[0]?.title || '';
  let bmUrl = detected[0]?.url || 'http://';
  let bmGroup = 'Сервисы';

  const render = () => {
    cleanup();
    const allItems = [...detected, ...traefikBookmarks];
    const sshHosts = cs.ssh?.list ? cs.ssh.list() : [];

    const body = modal.bodyEl as HTMLElement;
    body.className = 'p-5 space-y-4 text-xs';
    body.innerHTML = `
      <div class="p-3.5 rounded-xl border border-base-border bg-base space-y-2.5">
        <div class="font-bold text-[var(--text-primary)]">1. Синхронизация с Traefik (batchRead / удалённый IP)</div>
        <div class="grid grid-cols-1 sm:grid-cols-3 gap-2 items-center">
          <div id="gl-tr-source-host"></div>
          <div id="gl-tr-ip-host"></div>
          <div id="gl-tr-scan-host"></div>
        </div>
        ${statusText ? `<div class="text-[11px] text-accent">${escapeHtml(statusText)}</div>` : ''}
      </div>

      ${allItems.length > 0 ? `
        <div class="space-y-1.5">
          <div class="text-[11px] font-semibold text-[var(--text-muted)]">Найдено сервисов (${allItems.length}) — выберите для добавления в glance.yml:</div>
          <div id="gl-bm-list-host"></div>
        </div>
      ` : ''}

      <div class="p-3.5 rounded-xl border border-base-border bg-base space-y-2">
        <div class="font-bold text-[var(--text-primary)]">2. Ручное добавление закладки</div>
        <div class="grid grid-cols-1 sm:grid-cols-3 gap-2">
          <div id="gl-bm-title-host"></div>
          <div id="gl-bm-url-host"></div>
          <div id="gl-bm-group-host"></div>
        </div>
        <div class="flex justify-end">
          <div id="gl-bm-save-host"></div>
        </div>
      </div>
    `;

    controllers.push(
      cs.ui.renderDropdown(body.querySelector('#gl-tr-source-host') as HTMLElement, {
        size: 'sm',
        searchable: sshHosts.length > 4,
        value: traefikSource,
        options: [
          { value: 'local', label: 'Локальный Workspace (fs.batchRead)', badge: 'LOCAL', badgeColor: 'blue' },
          ...sshHosts.map((h: any) => ({
            value: String(h.id),
            label: `SFTP Хост: ${h.name || h.host}`,
            badge: 'SFTP',
            badgeColor: 'purple'
          }))
        ],
        onChange: (val: string) => {
          traefikSource = val || 'local';
        }
      })
    );

    const bmListHost = body.querySelector('#gl-bm-list-host') as HTMLElement | null;
    if (bmListHost && allItems.length > 0) {
      controllers.push(
        cs.ui.renderList(bmListHost, {
          variant: 'cards',
          dense: true,
          scrollable: true,
          maxHeight: '180px',
          items: allItems.map((b, idx) => ({
            id: `${idx}:${b.url}`,
            title: b.title,
            subtitleHtml: `<span class="font-mono text-accent">${escapeHtml(b.url)}</span> <span class="text-[var(--text-muted)]">(${escapeHtml(b.source)})</span>`,
            actions: [
              {
                label: '+ Добавить',
                variant: 'secondary' as const,
                size: 'xs' as const,
                onClick: async () => {
                  await addBookmark(b.title, b.url, 'Сервисы');
                }
              }
            ]
          }))
        })
      );
    }

    const ipHost = body.querySelector('#gl-tr-ip-host') as HTMLElement | null;
    const ipCtrl = ipHost
      ? cs.ui.renderInput(ipHost, {
          value: traefikIpInput,
          placeholder: 'IP / домен Traefik (опционально)',
          onChange: (val: string) => {
            traefikIpInput = val;
          }
        })
      : null;
    if (ipCtrl) controllers.push(ipCtrl);

    const scanHost = body.querySelector('#gl-tr-scan-host') as HTMLElement | null;
    if (scanHost) {
      controllers.push(
        cs.ui.renderButton(scanHost, {
          label: 'Считать ser-*.yml',
          variant: 'primary',
          size: 'sm',
          onClick: async () => {
            traefikIpInput = (ipCtrl?.getValue?.() ?? traefikIpInput).trim();
            statusText = 'Чтение маршрутов Traefik...';
            render();
            try {
              let filesMap: Record<string, string> = {};
              if (traefikSource === 'local') {
                const res = await cs.fs.batchRead({ patterns: ['**/ser-*.yml', '**/ser-*.yaml', '/etc/traefik/rules/ser-*.yml'] });
                filesMap = res?.files || {};
              } else {
                const host = cs.ssh.get(traefikSource);
                const res = await cs.sftpBatchRead({
                  host: host.host,
                  port: host.port,
                  user: host.user,
                  authType: host.authType,
                  identityId: host.identityId,
                  baseDir: '/etc/traefik/rules',
                  patterns: ['ser-*.yml', 'ser-*.yaml']
                });
                filesMap = res?.files || {};
              }
              traefikBookmarks = parseTraefikBookmarks(filesMap, traefikIpInput);
              statusText = `Считано файлов: ${Object.keys(filesMap).length}, найдено маршрутов: ${traefikBookmarks.length}`;
            } catch (err: any) {
              statusText = `Ошибка чтения Traefik: ${err.message || err}`;
            }
            render();
          }
        })
      );
    }

    const addBookmark = async (title: string, url: string, group: string) => {
      const files = await readLocalWidgetMap();
      const targetPath = files['glance.yaml'] !== undefined ? 'glance.yaml' : 'glance.yml';
      const updated = appendBookmarkToGlanceYaml(files[targetPath] || '', group, { title, url });
      await cs.createFile(targetPath, updated);
      await cs.refreshFiles?.();
      cs.showNotification?.(`Закладка «${title}» добавлена в ${targetPath}`, 'success');
    };

    const bmTitleHost = body.querySelector('#gl-bm-title-host') as HTMLElement | null;
    const bmTitleCtrl = bmTitleHost
      ? cs.ui.renderInput(bmTitleHost, {
          value: bmTitle,
          placeholder: 'Название (напр. Grafana)',
          onChange: (val: string) => {
            bmTitle = val;
          }
        })
      : null;
    if (bmTitleCtrl) controllers.push(bmTitleCtrl);

    const bmUrlHost = body.querySelector('#gl-bm-url-host') as HTMLElement | null;
    const bmUrlCtrl = bmUrlHost
      ? cs.ui.renderInput(bmUrlHost, {
          value: bmUrl,
          placeholder: 'https://...',
          onChange: (val: string) => {
            bmUrl = val;
          }
        })
      : null;
    if (bmUrlCtrl) controllers.push(bmUrlCtrl);

    const bmGroupHost = body.querySelector('#gl-bm-group-host') as HTMLElement | null;
    const bmGroupCtrl = bmGroupHost
      ? cs.ui.renderInput(bmGroupHost, {
          value: bmGroup,
          placeholder: 'Группа (Сервисы)',
          onChange: (val: string) => {
            bmGroup = val;
          }
        })
      : null;
    if (bmGroupCtrl) controllers.push(bmGroupCtrl);

    const bmSaveHost = body.querySelector('#gl-bm-save-host') as HTMLElement | null;
    if (bmSaveHost) {
      controllers.push(
        cs.ui.renderButton(bmSaveHost, {
          label: 'Добавить в glance.yml',
          variant: 'primary',
          size: 'sm',
          onClick: async () => {
            const title = (bmTitleCtrl?.getValue?.() ?? bmTitle).trim();
            const url = (bmUrlCtrl?.getValue?.() ?? bmUrl).trim();
            const group = (bmGroupCtrl?.getValue?.() ?? bmGroup).trim() || 'Сервисы';
            if (!title || !url) return;
            await addBookmark(title, url, group);
            modal.close();
          }
        })
      );
    }
  };

  render();
}

export async function openUpdaterModal(): Promise<void> {
  const cs = getCS();
  const targets = await listExecTargets(PLUGIN_ID);
  const settings = await cs.getPluginSettings?.(PLUGIN_ID).catch(() => ({})) || {};

  let selectedTarget: ExecTarget = targets[0];
  let mode: 'baremetal' | 'docker' = settings.installMode === 'docker' ? 'docker' : 'baremetal';
  let latestTag = 'latest';
  let outputLog = '';

  try {
    const res = await fetch('https://api.github.com/repos/glanceapp/glance/releases/latest');
    if (res.ok) {
      const json = await res.json();
      if (typeof json.tag_name === 'string' && /^[v0-9a-zA-Z._-]+$/.test(json.tag_name)) {
        latestTag = json.tag_name;
      }
    }
  } catch (_) {}

  const controllers: Array<{ destroy?: () => void }> = [];
  const cleanup = () => {
    while (controllers.length > 0) controllers.pop()?.destroy?.();
  };

  const modal = cs.ui.renderModal({
    id: 'cs-glance-updater-modal',
    title: 'Обновление Glance (Baremetal & Docker)',
    subtitle: `Последний релиз GitHub: ${latestTag} • Нативное выполнение на Local / SSH / Agent`,
    size: 'lg',
    height: 'auto',
    allowMaximize: true,
    onClose: cleanup
  });

  const buildScript = (): string => {
    if (mode === 'docker') {
      return `docker compose pull glance && docker compose up -d glance && docker compose ps glance`;
    }
    return `set -e
ARCH=$(uname -m)
case "$ARCH" in x86_64) GOARCH="amd64";; aarch64|arm64) GOARCH="arm64";; *) echo "Unsupported arch: $ARCH"; exit 1;; esac
VER="${latestTag}"
URL="https://github.com/glanceapp/glance/releases/download/$VER/glance-linux-$GOARCH.tar.gz"
TMP=$(mktemp -d)
curl -fsSL "$URL" -o "$TMP/glance.tar.gz"
tar -xzf "$TMP/glance.tar.gz" -C "$TMP"
mkdir -p /opt/glance
mv "$TMP/glance" /opt/glance/glance.new
chmod +x /opt/glance/glance.new
mv /opt/glance/glance.new /opt/glance/glance
rm -rf "$TMP"
systemctl restart glance || true
/opt/glance/glance --version || true`;
  };

  const render = () => {
    cleanup();
    const script = buildScript();
    const body = modal.bodyEl as HTMLElement;
    body.className = 'p-5 space-y-4 text-xs';
    body.innerHTML = `
      <div class="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <div>
          <label class="block text-[11px] text-[var(--text-muted)] mb-1">Целевой узел</label>
          <div id="gl-up-target-host"></div>
        </div>
        <div>
          <label class="block text-[11px] text-[var(--text-muted)] mb-1">Режим установки Glance</label>
          <div id="gl-up-mode-host"></div>
        </div>
      </div>

      <div id="gl-up-script-scroll"></div>

      <div class="flex items-center justify-end gap-2">
        <div id="gl-up-copy-host"></div>
        <div id="gl-up-run-host"></div>
      </div>

      ${outputLog ? `<div id="gl-up-log-scroll"></div>` : ''}
    `;

    controllers.push(
      cs.ui.renderDropdown(body.querySelector('#gl-up-target-host') as HTMLElement, {
        size: 'sm',
        value: String(Math.max(0, targets.indexOf(selectedTarget))),
        options: targets.map((t, i) => ({
          value: String(i),
          label: t.label,
          badge: t.mode.toUpperCase(),
          badgeColor: t.mode === 'local' ? 'blue' : t.mode === 'ssh' ? 'purple' : 'green'
        })),
        onChange: (val: string) => {
          selectedTarget = targets[Number(val)] || targets[0];
        }
      })
    );

    controllers.push(
      cs.ui.renderDropdown(body.querySelector('#gl-up-mode-host') as HTMLElement, {
        size: 'sm',
        value: mode,
        options: [
          { value: 'baremetal', label: 'Baremetal (/opt/glance/glance + systemd)' },
          { value: 'docker', label: 'Docker Compose (pull + up -d)' }
        ],
        onChange: (val: string) => {
          mode = val === 'docker' ? 'docker' : 'baremetal';
          render();
        }
      })
    );

    const scriptHost = body.querySelector('#gl-up-script-scroll') as HTMLElement | null;
    if (scriptHost) {
      controllers.push(
        cs.ui.renderCodeBlock(scriptHost, {
          code: script,
          title: 'Скрипт обновления (можно скопировать или запустить напрямую)',
          language: 'bash',
          copyable: true,
          maxHeight: '220px'
        })
      );
    }

    const logHost = body.querySelector('#gl-up-log-scroll') as HTMLElement | null;
    if (logHost && outputLog) {
      controllers.push(
        cs.ui.renderCodeBlock(logHost, {
          code: outputLog,
          title: 'Лог обновления',
          language: 'bash',
          copyable: true,
          wrap: true,
          maxHeight: '160px'
        })
      );
    }

    const copyHost = body.querySelector('#gl-up-copy-host') as HTMLElement | null;
    if (copyHost) {
      controllers.push(
        cs.ui.renderCopyButton(copyHost, {
          value: () => buildScript(),
          label: 'Копировать скрипт',
          copiedLabel: 'Скопировано!',
          variant: 'secondary',
          size: 'sm',
          onCopied: () => {
            cs.showNotification?.('Скрипт обновления скопирован в буфер обмена', 'info');
          }
        })
      );
    }

    const runHost = body.querySelector('#gl-up-run-host') as HTMLElement | null;
    if (runHost) {
      controllers.push(
        cs.ui.renderButton(runHost, {
          label: '▶ Выполнить обновление',
          variant: 'primary',
          size: 'sm',
          onClick: async () => {
            outputLog = 'Выполнение обновления...';
            render();
            const res = await executeOnTarget(PLUGIN_ID, selectedTarget, script);
            outputLog = `Exit code: ${res.exitCode}\n${res.stdout}\n${res.stderr}`.trim();
            render();
          }
        })
      );
    }
  };

  render();
}
