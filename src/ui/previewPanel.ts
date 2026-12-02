import { openBookmarkModal, openUpdaterModal, openWidgetsModal } from './modals';

const PLUGIN_ID = 'glance';
let glancePreviewOpen = false;
let currentUrl = 'http://localhost:8080';
let deviceWidth = '100%';

function sanitizeHttpUrl(raw: string): string {
  const trimmed = (raw || '').trim();
  return /^https?:\/\//i.test(trimmed) ? trimmed : 'http://localhost:8080';
}

function escapeAttr(text: string): string {
  return text.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

export async function toggleGlanceSplitPreview(): Promise<void> {
  const cs = (typeof window !== 'undefined' ? (window as any).ConfigStudio : undefined) || (globalThis as any).ConfigStudio;
  glancePreviewOpen = !glancePreviewOpen;

  try {
    const settings = await cs.getPluginSettings?.(PLUGIN_ID);
    if (settings?.glanceUrl) currentUrl = sanitizeHttpUrl(settings.glanceUrl);
  } catch (_) {}

  cs.toggleSplitPanel({
    id: 'glance-live-preview',
    pluginId: PLUGIN_ID,
    title: 'Glance — Live Dashboard',
    icon: 'layout-dashboard',
    open: glancePreviewOpen,
    render: (container: HTMLElement) => renderGlancePanel(container)
  });
}

export function reloadGlancePreview(): void {
  if (!glancePreviewOpen) return;
  const frame = document.getElementById('cs-glance-iframe') as HTMLIFrameElement | null;
  if (frame) {
    frame.src = frame.src;
  }
}

const previewControllers: Array<{ destroy?: () => void }> = [];

function renderGlancePanel(container: HTMLElement): void {
  while (previewControllers.length > 0) previewControllers.pop()?.destroy?.();
  container.innerHTML = '';
  const root = document.createElement('div');
  root.className = 'cs-glance-panel flex flex-col h-full w-full text-xs select-none';

  root.innerHTML = `
    <div class="cs-glance-chrome-bar flex flex-wrap items-center gap-1.5 px-2.5 py-2">
      <div id="gl-p-reload-host"></div>
      <div id="gl-p-url-host" class="flex-1 min-w-[140px]"></div>
      <div id="gl-p-widgets-host"></div>
      <div id="gl-p-bm-host"></div>
      <div id="gl-p-up-host"></div>
      <div id="gl-p-width-host" class="ml-auto"></div>
    </div>
    <div id="gl-p-scroll-host" class="flex-1 min-h-0 bg-black/20"></div>
  `;

  container.appendChild(root);

  const cs = (typeof window !== 'undefined' ? (window as any).ConfigStudio : undefined) || (globalThis as any).ConfigStudio;
  const scrollCtrl = cs.ui.renderScrollArea(root.querySelector('#gl-p-scroll-host') as HTMLElement, {
    orientation: 'both',
    fillHeight: true,
    className: 'h-full p-2',
    contentClassName: 'h-full flex items-center justify-center'
  });
  previewControllers.push(scrollCtrl);
  scrollCtrl.contentEl.className = 'h-full flex items-center justify-center';
  scrollCtrl.contentEl.style.height = '100%';
  requestAnimationFrame(() => {
    if (scrollCtrl.contentEl.parentElement) scrollCtrl.contentEl.parentElement.style.height = '100%';
    if (scrollCtrl.contentEl.parentElement?.parentElement) scrollCtrl.contentEl.parentElement.parentElement.style.height = '100%';
  });
  scrollCtrl.contentEl.innerHTML = `<iframe id="cs-glance-iframe" src="${escapeAttr(currentUrl)}" style="width: ${deviceWidth}; height: 100%;" class="rounded border border-base-border bg-slate-950 transition-all"></iframe>`;

  const iframe = scrollCtrl.contentEl.querySelector('#cs-glance-iframe') as HTMLIFrameElement;

  const urlHost = root.querySelector('#gl-p-url-host') as HTMLElement | null;
  const urlCtrl = urlHost
    ? cs.ui.renderInput(urlHost, {
        value: currentUrl,
        placeholder: 'http://localhost:8080',
        className: 'font-mono text-[11px]',
        onChange: (val: string) => {
          currentUrl = val;
        },
        onEnter: (val: string) => {
          currentUrl = sanitizeHttpUrl(val);
          urlCtrl?.setValue?.(currentUrl);
          iframe.src = currentUrl;
        }
      })
    : null;
  if (urlCtrl) previewControllers.push(urlCtrl);

  const reloadHost = root.querySelector('#gl-p-reload-host') as HTMLElement | null;
  if (reloadHost) {
    previewControllers.push(
      cs.ui.renderButton(reloadHost, {
        label: '↻',
        title: 'Обновить превью',
        variant: 'secondary',
        size: 'xs',
        onClick: () => {
          currentUrl = sanitizeHttpUrl(urlCtrl?.getValue?.() || currentUrl);
          urlCtrl?.setValue?.(currentUrl);
          iframe.src = currentUrl;
        }
      })
    );
  }

  const widgetsHost = root.querySelector('#gl-p-widgets-host') as HTMLElement | null;
  if (widgetsHost) {
    previewControllers.push(
      cs.ui.renderButton(widgetsHost, {
        label: '🧩 Виджеты (Diff)',
        variant: 'secondary',
        size: 'xs',
        onClick: () => openWidgetsModal()
      })
    );
  }

  const bmHost = root.querySelector('#gl-p-bm-host') as HTMLElement | null;
  if (bmHost) {
    previewControllers.push(
      cs.ui.renderButton(bmHost, {
        label: '🔖 Alt+B',
        variant: 'secondary',
        size: 'xs',
        onClick: () => openBookmarkModal()
      })
    );
  }

  const upHost = root.querySelector('#gl-p-up-host') as HTMLElement | null;
  if (upHost) {
    previewControllers.push(
      cs.ui.renderButton(upHost, {
        label: '⬆ Update',
        variant: 'secondary',
        size: 'xs',
        onClick: () => openUpdaterModal()
      })
    );
  }

  const widthHost = root.querySelector('#gl-p-width-host') as HTMLElement | null;
  if (widthHost) {
    previewControllers.push(
      cs.ui.renderPillTabs(widthHost, {
        variant: 'segmented',
        size: 'sm',
        activeId: deviceWidth,
        items: [
          { id: '100%', label: 'Full' },
          { id: '1280px', label: '1280' },
          { id: '375px', label: '375' }
        ],
        onChange: (id: string) => {
          deviceWidth = id || '100%';
          iframe.style.width = deviceWidth;
        }
      })
    );
  }
}
