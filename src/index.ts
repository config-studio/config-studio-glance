import { isGlanceFile, parseGlanceIncludes, parseGlanceOutline } from './parser';
import { openBookmarkModal, openUpdaterModal, openWidgetsModal } from './ui/modals';
import { reloadGlancePreview, toggleGlanceSplitPreview } from './ui/previewPanel';

const PLUGIN_ID = 'glance';
let keydownBound = false;

async function validateGlanceIncludes(): Promise<void> {
  const cs = (typeof window !== 'undefined' ? (window as any).ConfigStudio : undefined) || (globalThis as any).ConfigStudio;
  const editor = cs?.getEditor?.();
  const monaco = cs?.getMonaco?.();
  const model = editor?.getModel?.();
  const file = cs?.getActiveFile?.();
  if (!editor || !monaco || !model || !file || !isGlanceFile(file.path || file.name)) return;

  const refs = parseGlanceIncludes(model.getValue());
  if (refs.length === 0) {
    monaco.editor.setModelMarkers(model, 'glance-include-linter', []);
    return;
  }

  let existingPaths = new Set<string>();
  try {
    const res = await cs.fs.batchRead({ patterns: ['widgets/*.yml', 'widgets/*.yaml', '*.yml', '*.yaml'] });
    existingPaths = new Set(Object.keys(res?.files || {}).map(p => p.replace(/\\/g, '/')));
  } catch (_) {
    return;
  }

  const markers = [];
  for (const r of refs) {
    const normalized = r.path.replace(/^\.\//, '');
    if (!existingPaths.has(normalized)) {
      markers.push({
        startLineNumber: r.line,
        startColumn: r.column,
        endLineNumber: r.line,
        endColumn: r.column + r.path.length,
        message: `Glance $include: файл '${r.path}' не найден в рабочем каталоге`,
        severity: monaco.MarkerSeverity ? monaco.MarkerSeverity.Warning : 4
      });
    }
  }
  monaco.editor.setModelMarkers(model, 'glance-include-linter', markers);
}

function registerMonacoCapabilities(cs: any): void {
  const monaco = cs?.getMonaco?.();
  if (!monaco) return;

  // Go to Definition (F12 / Ctrl+Click) on $include: widgets/...yml
  const defProvider = {
    provideDefinition: async (model: any, position: any) => {
      const lineText = model.getLineContent(position.lineNumber);
      const match = lineText.match(/\$include:\s*["']?([^"'\s#]+)["']?/);
      if (match && cs.openFile) {
        await cs.openFile(match[1].trim(), { line: 1, column: 1, highlight: true });
      }
      return null;
    }
  };

  try {
    monaco.languages.registerDefinitionProvider('yaml', defProvider);
  } catch (_) {}

  // Alt+B inside Monaco Editor
  const editor = cs.getEditor?.();
  if (editor && typeof editor.addAction === 'function') {
    editor.addAction({
      id: 'glance-add-bookmark-alt-b',
      label: 'Glance: Добавить закладку (Alt+B)',
      keybindings: [monaco.KeyMod.Alt | monaco.KeyCode.KeyB],
      run: () => openBookmarkModal()
    });
  }
}

async function extractSelectionToInclude(): Promise<void> {
  const cs = (typeof window !== 'undefined' ? (window as any).ConfigStudio : undefined) || (globalThis as any).ConfigStudio;
  const editor = cs?.getEditor?.();
  if (!editor) return;
  const selection = editor.getSelection?.();
  const model = editor.getModel?.();
  if (!selection || !model || selection.isEmpty()) {
    cs.showNotification?.('Выделите YAML-блок виджета для выноса в widgets/*.yml', 'info');
    return;
  }

  const blockText = model.getValueInRange(selection);
  const promptMessage = 'Имя файла виджета (без .yml):';
  const rawName = typeof cs.ui?.prompt === 'function'
    ? await cs.ui.prompt({
        title: 'Вынести виджет в файл',
        label: promptMessage,
        defaultValue: 'custom-widget',
        placeholder: 'custom-widget',
        required: true,
        requiredMessage: 'Введите имя файла',
        confirmText: 'Вынести',
        cancelText: 'Отмена',
        validate: (val: string) => /^[a-z0-9_-]+$/i.test(val.trim())
          ? null
          : 'Допустимы только латинские буквы, цифры, - и _'
      })
    : window.prompt(promptMessage, 'custom-widget');
  const name = rawName?.trim();
  if (!name) return;

  const safeName = name.toLowerCase().replace(/[^a-z0-9_-]/g, '-');
  const relPath = `widgets/${safeName}.yml`;
  await cs.createFile(relPath, blockText);

  const indentMatch = blockText.match(/^(\s*)/);
  const indent = indentMatch ? indentMatch[1] : '          ';
  editor.executeEdits('glance-extract', [{
    range: selection,
    text: `${indent}- $include: ${relPath}`
  }]);
  cs.showNotification?.(`Виджет вынесен в ${relPath}`, 'success');
}

export function initializePlugin(_manifest?: { id?: string; name?: string; version?: string }): void {
  const cs = (typeof window !== 'undefined' ? (window as any).ConfigStudio : undefined) || (globalThis as any).ConfigStudio;
  if (!cs) {
    console.warn('[Glance Studio] ConfigStudio API not found.');
    return;
  }

  // 1. AST Outline Provider
  if (typeof cs.registerOutlineProvider === 'function') {
    cs.registerOutlineProvider({ language: 'yaml', parse: (c: string, f: string) => isGlanceFile(f) ? parseGlanceOutline(c, f) : [] });
  }

  // 2. Toolbar Split Action Button
  cs.registerToolbarButton?.({
    id: `${_manifest?.id || PLUGIN_ID}-action`,
    pluginId: _manifest?.id || PLUGIN_ID,
    label: 'Glance Studio',
    title: 'Glance Dashboard & Smart Bookmarks Studio',
    icon: 'layout-dashboard',
    options: [
      { id: 'preview', label: 'Glance Split Preview', isDefault: true, onClick: () => toggleGlanceSplitPreview() },
      { id: 'widgets', label: 'Каталог Community Widgets (Diff)', onClick: () => openWidgetsModal() },
      { id: 'bookmark', label: 'Добавить закладку (Alt+B)', onClick: () => openBookmarkModal() },
      { id: 'updater', label: 'Обновить Glance (Baremetal/Docker)', onClick: () => openUpdaterModal() }
    ],
    onClick: () => toggleGlanceSplitPreview()
  });

  // 3. Context Menu Items (Any document bookmark + $include extract)
  cs.registerContextMenu?.({
    id: 'glance-add-bookmark-ctx',
    pluginId: PLUGIN_ID,
    label: '🔖 Добавить закладку в Glance (Alt+B)',
    group: 'tools',
    shortcut: 'Alt+B',
    onClick: () => openBookmarkModal()
  });

  cs.registerContextMenu?.({
    id: 'glance-extract-include-ctx',
    pluginId: PLUGIN_ID,
    label: '🧩 Вынести выделение в widgets/$include',
    group: 'tools',
    fileMatches: ['.yml', '.yaml'],
    onClick: () => extractSelectionToInclude()
  });

  // 4. Global Alt+B Shortcut fallback
  if (typeof window !== 'undefined' && !keydownBound) {
    keydownBound = true;
    window.addEventListener('keydown', (e: KeyboardEvent) => {
      if (e.altKey && (e.key === 'b' || e.key === 'B' || e.code === 'KeyB')) {
        e.preventDefault();
        openBookmarkModal();
      }
    });
  }

  // 5. File Save & Open Lifecycle
  cs.onFileSave?.((file: any) => {
    if (isGlanceFile(file?.path || file?.name)) {
      reloadGlancePreview();
      validateGlanceIncludes();
    }
  });
  cs.onFileOpen?.((file: any) => {
    if (isGlanceFile(file?.path || file?.name)) {
      setTimeout(validateGlanceIncludes, 150);
    }
  });

  registerMonacoCapabilities(cs);
  console.log('[Glance Studio v1.0.0] Loaded.');
}

if (typeof window !== 'undefined') {
  initializePlugin();
}
