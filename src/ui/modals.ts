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
        <button id="gl-sync-gh" class="px-3 py-1.5 rounded-lg bg-base-surface hover:bg-base-surface-hover border border-base-border text-[var(--text-primary)] font-medium cursor-pointer">
          🔄 Синхронизировать с GitHub (community-widgets)
        </button>
      </div>

      <div class="flex flex-col md:flex-row gap-4">
        <div id="gl-list-scroll-host" class="w-full md:w-[38%] shrink-0"></div>

        <div class="flex-1 min-w-0 flex flex-col gap-3">
          ${selectedTemplate ? `
            <div class="p-3 rounded-xl border border-base-border bg-base">
              <div class="flex items-center justify-between mb-2">
                <span class="font-bold text-[var(--text-primary)]">Diff для <code class="text-accent">${escapeHtml(targetRelPath)}</code></span>
                <span class="text-[10px] px-2 py-0.5 rounded ${existingText ? 'bg-amber-500/20 text-amber-300' : 'bg-emerald-500/20 text-emerald-300'}">
                  ${existingText ? 'Обновление существующего файла' : 'Новый файл ($include)'}
                </span>
              </div>
              <div id="gl-diff-scroll-host"></div>
            </div>

            ${selectedTemplate.secrets && selectedTemplate.secrets.length > 0 ? `
              <div class="p-3 rounded-xl border border-base-border bg-base space-y-2">
                <div class="font-semibold text-[var(--text-primary)]">🔐 Секреты (сохраняются в Core Vault + совместимый .env)</div>
                ${selectedTemplate.secrets.map(s => `
                  <div class="flex items-center gap-2">
                    <label class="w-48 font-mono text-[11px] text-accent truncate" title="${escapeHtml(s.label)}">\${${escapeHtml(s.envVar)}}</label>
                    <input data-secret-env="${escapeHtml(s.envVar)}" type="password" placeholder="${escapeHtml(s.placeholder)} (опционально)"
                      class="flex-1 px-2.5 py-1 rounded bg-base-surface border border-base-border text-[var(--text-primary)] outline-none" />
                  </div>
                `).join('')}
              </div>
            ` : ''}

            <div class="flex items-center justify-end gap-2">
              <button id="gl-install-widget" class="px-4 py-2 rounded-xl bg-accent text-slate-950 font-bold cursor-pointer hover:opacity-90">
                ${existingText ? 'Применить Diff и обновить' : 'Установить в widgets/ и подключить $include'}
              </button>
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
    listScroll.contentEl.className = 'space-y-2';
    listScroll.contentEl.innerHTML = `
      <div class="text-[10px] uppercase tracking-wider text-[var(--text-muted)] font-semibold">Локальные и популярные шаблоны</div>
      ${COMMUNITY_WIDGETS.map(w => `
        <button data-pick-local="${w.id}" class="w-full text-left p-2.5 rounded-xl border transition cursor-pointer ${
          selectedTemplate?.id === w.id ? 'border-accent bg-accent/10' : 'border-base-border bg-base hover:bg-base-surface-hover'
        }">
          <div class="flex items-center justify-between">
            <span class="font-bold text-[var(--text-primary)]">${escapeHtml(w.name)}</span>
            <span class="text-[10px] px-1.5 py-0.5 rounded bg-base-surface border border-base-border">${escapeHtml(w.category)}</span>
          </div>
          <p class="text-[11px] text-[var(--text-muted)] mt-1">${escapeHtml(w.description)}</p>
        </button>
      `).join('')}

      ${githubList.length > 0 ? `
        <div class="text-[10px] uppercase tracking-wider text-[var(--text-muted)] font-semibold pt-2">GitHub community-widgets (${githubList.length})</div>
        <div class="space-y-1">
          ${githubList.map(g => `
            <button data-pick-gh="${escapeHtml(g.name)}" class="w-full text-left px-2.5 py-1.5 rounded-lg border border-base-border hover:border-accent text-xs flex items-center justify-between cursor-pointer">
              <span class="font-mono">${escapeHtml(g.name)}</span>
              <span class="text-[10px] text-accent">Diff →</span>
            </button>
          `).join('')}
        </div>
      ` : ''}
    `;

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

    body.querySelector('#gl-sync-gh')?.addEventListener('click', async () => {
      githubStatus = 'Загрузка списка виджетов из GitHub...';
      render();
      try {
        githubList = await fetchGitHubCommunityWidgets();
        githubStatus = `Загружено ${githubList.length} виджетов из glanceapp/community-widgets`;
      } catch (err: any) {
        githubStatus = `Ошибка GitHub API: ${err.message || err}`;
      }
      render();
    });

    (listScroll.contentEl as HTMLElement).querySelectorAll('[data-pick-local]').forEach((btn: Element) => {
      btn.addEventListener('click', () => {
        const id = btn.getAttribute('data-pick-local');
        selectedTemplate = COMMUNITY_WIDGETS.find(w => w.id === id) || null;
        render();
      });
    });

    (listScroll.contentEl as HTMLElement).querySelectorAll('[data-pick-gh]').forEach((btn: Element) => {
      btn.addEventListener('click', async () => {
        const name = btn.getAttribute('data-pick-gh') || '';
        githubStatus = `Загрузка ${name} из GitHub...`;
        render();
        try {
          const fetched = await fetchGitHubWidgetYaml(name);
          selectedTemplate = {
            id: name.toLowerCase().replace(/[^a-z0-9_-]/g, '-'),
            name,
            category: 'GitHub Community',
            description: `Загружено из ${fetched.rawUrl}`,
            yaml: fetched.content,
            sourcePath: fetched.rawUrl
          };
          githubStatus = `Готов diff для ${name}`;
        } catch (err: any) {
          githubStatus = `Не удалось загрузить ${name}: ${err.message || err}`;
        }
        render();
      });
    });

    body.querySelector('#gl-install-widget')?.addEventListener('click', async () => {
      if (!selectedTemplate) return;
      const relPath = `widgets/${selectedTemplate.id}.yml`;

      const envEntries: string[] = [];
      const secretInputs = body.querySelectorAll<HTMLInputElement>('[data-secret-env]');
      for (const input of Array.from(secretInputs)) {
        const envVar = input.getAttribute('data-secret-env') || '';
        const val = input.value.trim();
        if (envVar && val) {
          envEntries.push(`${envVar}=${val}`);
          try {
            if (cs.secrets?.set) {
              await cs.secrets.set({
                id: `glance_${envVar.toLowerCase()}`,
                label: `Glance: ${envVar}`,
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
    });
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

  const render = () => {
    cleanup();
    const allItems = [...detected, ...traefikBookmarks];
    const sshHosts = cs.ssh?.list ? cs.ssh.list() : [];

    const body = modal.bodyEl as HTMLElement;
    body.className = 'p-5 space-y-4 text-xs';
    body.innerHTML = `
      <div class="p-3.5 rounded-xl border border-base-border bg-base space-y-2.5">
        <div class="font-bold text-[var(--text-primary)]">1. Синхронизация с Traefik (batchRead / удалённый IP)</div>
        <div class="grid grid-cols-1 sm:grid-cols-3 gap-2">
          <div id="gl-tr-source-host"></div>
          <input id="gl-tr-ip" type="text" value="${escapeHtml(traefikIpInput)}" placeholder="IP / домен Traefik (опционально)"
            class="px-2.5 py-1.5 rounded-lg bg-base-surface border border-base-border text-[var(--text-primary)] outline-none" />
          <button id="gl-tr-scan" class="px-3 py-1.5 rounded-lg bg-accent text-slate-950 font-bold cursor-pointer">
            Считать ser-*.yml
          </button>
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
          <input id="gl-bm-title" type="text" placeholder="Название (напр. Grafana)" value="${escapeHtml(detected[0]?.title || '')}"
            class="px-2.5 py-1.5 rounded-lg bg-base-surface border border-base-border text-[var(--text-primary)] outline-none" />
          <input id="gl-bm-url" type="text" placeholder="https://..." value="${escapeHtml(detected[0]?.url || 'http://')}"
            class="px-2.5 py-1.5 rounded-lg bg-base-surface border border-base-border text-[var(--text-primary)] outline-none" />
          <input id="gl-bm-group" type="text" placeholder="Группа (Сервисы)" value="Сервисы"
            class="px-2.5 py-1.5 rounded-lg bg-base-surface border border-base-border text-[var(--text-primary)] outline-none" />
        </div>
        <div class="flex justify-end">
          <button id="gl-bm-save" class="px-4 py-1.5 rounded-lg bg-accent text-slate-950 font-bold cursor-pointer">Добавить в glance.yml</button>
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
      const bmScroll = cs.ui.renderScrollArea(bmListHost, {
        orientation: 'vertical',
        maxHeight: '180px'
      });
      controllers.push(bmScroll);
      bmScroll.contentEl.className = 'space-y-1';
      bmScroll.contentEl.innerHTML = allItems.map((b, idx) => `
        <div class="flex items-center justify-between p-2 rounded-lg border border-base-border bg-base">
          <div class="min-w-0 pr-2">
            <div class="font-semibold text-[var(--text-primary)] truncate">${escapeHtml(b.title)}</div>
            <div class="text-[11px] font-mono text-accent truncate">${escapeHtml(b.url)} <span class="text-[var(--text-muted)]">(${escapeHtml(b.source)})</span></div>
          </div>
          <button data-add-idx="${idx}" class="px-2.5 py-1 rounded bg-base-surface hover:bg-accent hover:text-slate-950 border border-base-border font-semibold shrink-0 cursor-pointer">
            + Добавить
          </button>
        </div>
      `).join('');

      (bmScroll.contentEl as HTMLElement).querySelectorAll('[data-add-idx]').forEach((btn: Element) => {
        btn.addEventListener('click', async () => {
          const idx = Number(btn.getAttribute('data-add-idx'));
          const item = allItems[idx];
          if (item) {
            await addBookmark(item.title, item.url, 'Сервисы');
          }
        });
      });
    }

    body.querySelector('#gl-tr-scan')?.addEventListener('click', async () => {
      traefikIpInput = (body.querySelector('#gl-tr-ip') as HTMLInputElement)?.value.trim() || '';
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
    });

    const addBookmark = async (title: string, url: string, group: string) => {
      const files = await readLocalWidgetMap();
      const targetPath = files['glance.yaml'] !== undefined ? 'glance.yaml' : 'glance.yml';
      const updated = appendBookmarkToGlanceYaml(files[targetPath] || '', group, { title, url });
      await cs.createFile(targetPath, updated);
      await cs.refreshFiles?.();
      cs.showNotification?.(`Закладка «${title}» добавлена в ${targetPath}`, 'success');
    };

    body.querySelector('#gl-bm-save')?.addEventListener('click', async () => {
      const title = (body.querySelector('#gl-bm-title') as HTMLInputElement)?.value.trim();
      const url = (body.querySelector('#gl-bm-url') as HTMLInputElement)?.value.trim();
      const group = (body.querySelector('#gl-bm-group') as HTMLInputElement)?.value.trim() || 'Сервисы';
      if (!title || !url) return;
      await addBookmark(title, url, group);
      modal.close();
    });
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

      <div>
        <label class="block text-[11px] text-[var(--text-muted)] mb-1">Скрипт обновления (можно скопировать или запустить напрямую):</label>
        <div id="gl-up-script-scroll"></div>
      </div>

      <div class="flex items-center justify-end gap-2">
        <button id="gl-up-copy" class="px-3 py-1.5 rounded-lg bg-base-surface hover:bg-base-surface-hover border border-base-border cursor-pointer">Копировать скрипт</button>
        <button id="gl-up-run" class="px-4 py-1.5 rounded-lg bg-accent text-slate-950 font-bold cursor-pointer">▶ Выполнить обновление</button>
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

    const scriptScroll = cs.ui.renderScrollArea(body.querySelector('#gl-up-script-scroll') as HTMLElement, {
      orientation: 'both',
      maxHeight: '220px',
      className: 'rounded-xl bg-black/50 border border-base-border'
    });
    controllers.push(scriptScroll);
    scriptScroll.contentEl.innerHTML = `<pre class="p-3 font-mono text-[11px] text-emerald-300">${escapeHtml(script)}</pre>`;

    const logHost = body.querySelector('#gl-up-log-scroll') as HTMLElement | null;
    if (logHost && outputLog) {
      const logScroll = cs.ui.renderScrollArea(logHost, {
        orientation: 'both',
        maxHeight: '160px',
        className: 'rounded-xl bg-black/60 border border-base-border'
      });
      controllers.push(logScroll);
      logScroll.contentEl.innerHTML = `<pre class="p-3 font-mono text-[11px] whitespace-pre-wrap">${escapeHtml(outputLog)}</pre>`;
    }

    body.querySelector('#gl-up-copy')?.addEventListener('click', () => {
      navigator.clipboard?.writeText(script);
      cs.showNotification?.('Скрипт обновления скопирован в буфер обмена', 'info');
    });
    body.querySelector('#gl-up-run')?.addEventListener('click', async () => {
      outputLog = 'Выполнение обновления...';
      render();
      const res = await executeOnTarget(PLUGIN_ID, selectedTarget, script);
      outputLog = `Exit code: ${res.exitCode}\n${res.stdout}\n${res.stderr}`.trim();
      render();
    });
  };

  render();
}
