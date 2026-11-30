import { CommunityWidgetTemplate } from './types';

export const COMMUNITY_WIDGETS: CommunityWidgetTemplate[] = [
  {
    id: 'proxmox',
    name: 'Proxmox VE Status',
    category: 'Infrastructure',
    description: 'Мониторинг узлов и VM в Proxmox VE с использованием стандартных переменных окружения Glance (${...}).',
    secrets: [
      { envVar: 'GLANCE_PROXMOX_TOKEN_ID', label: 'Proxmox Token ID (user@pam!token)', placeholder: 'root@pam!glance' },
      { envVar: 'GLANCE_PROXMOX_TOKEN_SECRET', label: 'Proxmox API Secret', placeholder: 'xxxxxxxx-xxxx-xxxx' }
    ],
    yaml: `- type: custom-api
  title: Proxmox VE
  cache: 1m
  url: https://\${GLANCE_PROXMOX_HOST}/api2/json/nodes
  allow-insecure: true
  headers:
    Authorization: "PVEAPIToken=\${GLANCE_PROXMOX_TOKEN_ID}=\${GLANCE_PROXMOX_TOKEN_SECRET}"
  template: |
    <ul class="list list-gap-10">
    {{ range .JSON.Array "data" }}
      <li class="flex items-center justify-between">
        <span class="color-primary">{{ .String "node" }}</span>
        <span class="color-positive">{{ .String "status" }} • CPU {{ printf "%.0f" (mul (.Float "cpu") 100) }}%</span>
      </li>
    {{ end }}
    </ul>`
  },
  {
    id: 'immich',
    name: 'Immich Photo Stats',
    category: 'Media',
    description: 'Статистика фото/видео библиотеки и объёма хранилища Immich.',
    secrets: [{ envVar: 'GLANCE_IMMICH_API_KEY', label: 'Immich API Key', placeholder: 'immich-key' }],
    yaml: `- type: custom-api
  title: Immich Library
  cache: 15m
  url: http://\${GLANCE_IMMICH_HOST}:2283/api/server/statistics
  headers:
    x-api-key: \${GLANCE_IMMICH_API_KEY}
  template: |
    <div class="flex justify-between text-center">
      <div><p class="size-h3 color-highlight">{{ .JSON.Int "photos" }}</p><p class="size-h6">ФОТО</p></div>
      <div><p class="size-h3 color-highlight">{{ .JSON.Int "videos" }}</p><p class="size-h6">ВИДЕО</p></div>
    </div>`
  },
  {
    id: 'adguard-home',
    name: 'AdGuard Home DNS',
    category: 'Network',
    description: 'Количество DNS-запросов и процент заблокированной рекламы в AdGuard Home.',
    secrets: [{ envVar: 'GLANCE_ADGUARD_AUTH', label: 'Basic Auth Base64 (user:pass)', placeholder: 'YWRtaW46cGFzc3dvcmQ=' }],
    yaml: `- type: custom-api
  title: AdGuard Home
  cache: 5m
  url: http://\${GLANCE_ADGUARD_HOST}/control/stats
  headers:
    Authorization: "Basic \${GLANCE_ADGUARD_AUTH}"
  template: |
    <div class="flex justify-between text-center">
      <div><p class="size-h3 color-highlight">{{ .JSON.Int "num_dns_queries" }}</p><p class="size-h6">ЗАПРОСОВ</p></div>
      <div><p class="size-h3 color-negative">{{ .JSON.Int "num_blocked_filtering" }}</p><p class="size-h6">БЛОКИРОВАНО</p></div>
    </div>`
  },
  {
    id: 'uptime-kuma',
    name: 'Uptime Kuma Monitors',
    category: 'Monitoring',
    description: 'Сводка статусов сервисов со статус-страницы Uptime Kuma.',
    yaml: `- type: monitor
  cache: 1m
  title: Сервисы (Uptime Kuma)
  sites:
    - title: Glance Dashboard
      url: http://localhost:8080
    - title: Config Studio
      url: http://localhost:8080/api/health`
  },
  {
    id: 'portainer',
    name: 'Portainer Containers',
    category: 'Containers',
    description: 'Статус запущенных и остановленных Docker-контейнеров через Portainer API.',
    secrets: [{ envVar: 'GLANCE_PORTAINER_KEY', label: 'Portainer X-API-Key', placeholder: 'ptr_xxxxx' }],
    yaml: `- type: custom-api
  title: Portainer Stacks
  cache: 1m
  url: https://\${GLANCE_PORTAINER_HOST}:9443/api/endpoints
  allow-insecure: true
  headers:
    X-API-Key: \${GLANCE_PORTAINER_KEY}
  template: |
    <ul class="list list-gap-10">
    {{ range .JSON.Array "" }}
      <li class="flex justify-between">
        <span>{{ .String "Name" }}</span>
        <span class="color-positive">Active</span>
      </li>
    {{ end }}
    </ul>`
  },
  {
    id: 'jellyfin',
    name: 'Jellyfin Media Count',
    category: 'Media',
    description: 'Количество фильмов и сериалов на сервере Jellyfin.',
    secrets: [{ envVar: 'GLANCE_JELLYFIN_KEY', label: 'Jellyfin API Token', placeholder: 'jf_token' }],
    yaml: `- type: custom-api
  title: Jellyfin
  cache: 30m
  url: http://\${GLANCE_JELLYFIN_HOST}:8096/Items/Counts
  headers:
    X-Emby-Token: \${GLANCE_JELLYFIN_KEY}
  template: |
    <div class="flex justify-between text-center">
      <div><p class="size-h3 color-highlight">{{ .JSON.Int "MovieCount" }}</p><p class="size-h6">ФИЛЬМЫ</p></div>
      <div><p class="size-h3 color-highlight">{{ .JSON.Int "SeriesCount" }}</p><p class="size-h6">СЕРИАЛЫ</p></div>
    </div>`
  },
  {
    id: 'pihole',
    name: 'Pi-hole Telemetry',
    category: 'Network',
    description: 'Телеметрия DNS-фильтрации Pi-hole.',
    secrets: [{ envVar: 'GLANCE_PIHOLE_AUTH', label: 'Pi-hole API Token', placeholder: 'pihole_token' }],
    yaml: `- type: custom-api
  title: Pi-hole
  cache: 5m
  url: http://\${GLANCE_PIHOLE_HOST}/admin/api.php?summary&auth=\${GLANCE_PIHOLE_AUTH}
  template: |
    <div class="flex justify-between text-center">
      <div><p class="size-h3 color-highlight">{{ .JSON.String "dns_queries_today" }}</p><p class="size-h6">ЗАПРОСОВ</p></div>
      <div><p class="size-h3 color-negative">{{ .JSON.String "ads_blocked_today" }}</p><p class="size-h6">РЕКЛАМЫ</p></div>
    </div>`
  }
];

export interface GitHubWidgetEntry {
  name: string;
  path: string;
  htmlUrl: string;
}

/**
 * Fetches live widget folder list from https://github.com/glanceapp/community-widgets
 */
export async function fetchGitHubCommunityWidgets(): Promise<GitHubWidgetEntry[]> {
  const res = await fetch('https://api.github.com/repos/glanceapp/community-widgets/contents/widgets');
  if (!res.ok) throw new Error(`GitHub API HTTP ${res.status}`);
  const items = await res.json();
  if (!Array.isArray(items)) return [];
  return items
    .filter((it: any) => it.type === 'dir' && it.name)
    .map((it: any) => ({
      name: it.name,
      path: it.path,
      htmlUrl: it.html_url || `https://github.com/glanceapp/community-widgets/tree/main/${it.path}`
    }));
}

/**
 * Resolves the YAML definition inside a widget directory from raw.githubusercontent.com
 */
export async function fetchGitHubWidgetYaml(widgetName: string): Promise<{ filename: string; content: string; rawUrl: string }> {
  const listRes = await fetch(`https://api.github.com/repos/glanceapp/community-widgets/contents/widgets/${encodeURIComponent(widgetName)}`);
  if (!listRes.ok) throw new Error(`GitHub API HTTP ${listRes.status}`);
  const files = await listRes.json();
  if (!Array.isArray(files)) throw new Error('Некорректный ответ GitHub API');

  const ymlFile = files.find((f: any) => /\.ya?ml$/i.test(f.name)) || files.find((f: any) => /readme\.md$/i.test(f.name));
  if (!ymlFile || !ymlFile.download_url) {
    throw new Error(`YAML или README не найден в widgets/${widgetName}`);
  }

  const rawRes = await fetch(ymlFile.download_url);
  if (!rawRes.ok) throw new Error(`Download failed HTTP ${rawRes.status}`);
  let content = await rawRes.text();

  // If fallback to README.md, extract the first ```yaml fenced block
  if (/\.md$/i.test(ymlFile.name)) {
    const blockMatch = content.match(/```ya?ml\s*\n([\s\S]*?)```/i);
    if (blockMatch) {
      content = blockMatch[1].trim();
    }
  }

  return {
    filename: ymlFile.name,
    content,
    rawUrl: ymlFile.download_url
  };
}
