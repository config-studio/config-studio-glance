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

function renderGlancePanel(container: HTMLElement): void {
  container.innerHTML = '';
  const root = document.createElement('div');
  root.className = 'cs-glance-panel flex flex-col h-full w-full text-xs select-none';

  root.innerHTML = `
    <div class="cs-glance-chrome-bar flex flex-wrap items-center gap-1.5 px-2.5 py-2">
      <button id="gl-p-reload" class="px-2 py-1 rounded bg-base-surface hover:bg-base-surface-hover border border-base-border cursor-pointer" title="Обновить превью">↻</button>
      <input id="gl-p-url" type="text" value="${escapeAttr(currentUrl)}" class="flex-1 min-w-[140px] px-2.5 py-1 rounded bg-base-surface border border-base-border font-mono text-[11px] text-base-primary outline-none" />
      <button id="gl-p-widgets" class="px-2 py-1 rounded bg-base-surface hover:bg-base-surface-hover border border-base-border cursor-pointer font-medium">🧩 Виджеты (Diff)</button>
      <button id="gl-p-bm" class="px-2 py-1 rounded bg-base-surface hover:bg-base-surface-hover border border-base-border cursor-pointer font-medium">🔖 Alt+B</button>
      <button id="gl-p-up" class="px-2 py-1 rounded bg-base-surface hover:bg-base-surface-hover border border-base-border cursor-pointer font-medium">⬆ Update</button>
      <div class="flex items-center gap-0.5 ml-auto">
        <button data-w="100%" class="px-1.5 py-0.5 rounded text-[10px] border border-base-border cursor-pointer">Full</button>
        <button data-w="1280px" class="px-1.5 py-0.5 rounded text-[10px] border border-base-border cursor-pointer">1280</button>
        <button data-w="375px" class="px-1.5 py-0.5 rounded text-[10px] border border-base-border cursor-pointer">375</button>
      </div>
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
  scrollCtrl.contentEl.className = 'h-full flex items-center justify-center';
  scrollCtrl.contentEl.style.height = '100%';
  requestAnimationFrame(() => {
    if (scrollCtrl.contentEl.parentElement) scrollCtrl.contentEl.parentElement.style.height = '100%';
    if (scrollCtrl.contentEl.parentElement?.parentElement) scrollCtrl.contentEl.parentElement.parentElement.style.height = '100%';
  });
  scrollCtrl.contentEl.innerHTML = `<iframe id="cs-glance-iframe" src="${escapeAttr(currentUrl)}" style="width: ${deviceWidth}; height: 100%;" class="rounded border border-base-border bg-slate-950 transition-all"></iframe>`;

  const iframe = scrollCtrl.contentEl.querySelector('#cs-glance-iframe') as HTMLIFrameElement;
  const urlInput = root.querySelector('#gl-p-url') as HTMLInputElement;

  urlInput.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') {
      currentUrl = sanitizeHttpUrl(urlInput.value);
      urlInput.value = currentUrl;
      iframe.src = currentUrl;
    }
  });

  root.querySelector('#gl-p-reload')?.addEventListener('click', () => {
    currentUrl = sanitizeHttpUrl(urlInput.value || currentUrl);
    iframe.src = currentUrl;
  });
  root.querySelector('#gl-p-widgets')?.addEventListener('click', () => openWidgetsModal());
  root.querySelector('#gl-p-bm')?.addEventListener('click', () => openBookmarkModal());
  root.querySelector('#gl-p-up')?.addEventListener('click', () => openUpdaterModal());

  root.querySelectorAll('[data-w]').forEach(btn => {
    btn.addEventListener('click', () => {
      deviceWidth = btn.getAttribute('data-w') || '100%';
      iframe.style.width = deviceWidth;
    });
  });
}
