"use strict";
var ConfigStudioCustomPlugin = (() => {
  var __defProp = Object.defineProperty;
  var __getOwnPropDesc = Object.getOwnPropertyDescriptor;
  var __getOwnPropNames = Object.getOwnPropertyNames;
  var __hasOwnProp = Object.prototype.hasOwnProperty;
  var __export = (target, all) => {
    for (var name in all)
      __defProp(target, name, { get: all[name], enumerable: true });
  };
  var __copyProps = (to, from, except, desc) => {
    if (from && typeof from === "object" || typeof from === "function") {
      for (let key of __getOwnPropNames(from))
        if (!__hasOwnProp.call(to, key) && key !== except)
          __defProp(to, key, { get: () => from[key], enumerable: !(desc = __getOwnPropDesc(from, key)) || desc.enumerable });
    }
    return to;
  };
  var __toCommonJS = (mod) => __copyProps(__defProp({}, "__esModule", { value: true }), mod);

  // src/index.ts
  var index_exports = {};
  __export(index_exports, {
    initializePlugin: () => initializePlugin
  });

  // src/parser.ts
  function isGlanceFile(pathOrName) {
    if (!pathOrName) return false;
    const lower = pathOrName.toLowerCase();
    return /(^|[\\/])glance\.ya?ml$/.test(lower) || /(^|[\\/])widgets[\\/][^\\/]+\.ya?ml$/.test(lower);
  }
  function parseGlanceIncludes(content) {
    const refs = [];
    const lines = content.split("\n");
    for (let i = 0; i < lines.length; i++) {
      const match = lines[i].match(/^\s*(?:-\s*)?\$include:\s*["']?([^"'\s#]+)["']?/);
      if (match) {
        const col = lines[i].indexOf(match[1]) + 1;
        refs.push({ path: match[1].trim(), line: i + 1, column: col });
      }
    }
    return refs;
  }
  function parseGlanceOutline(content, filename) {
    const lines = content.split("\n");
    const root = [];
    let idCounter = 0;
    let pagesNode = null;
    let currentPage = null;
    let currentCol = null;
    for (let i = 0; i < lines.length; i++) {
      const line = lines[i];
      const lineNum = i + 1;
      const trimmed = line.trim();
      if (!trimmed || trimmed.startsWith("#")) continue;
      if (/^pages:\s*$/.test(trimmed)) {
        pagesNode = { id: `gl_${idCounter++}`, label: "\u{1F4C4} \u0421\u0442\u0440\u0430\u043D\u0438\u0446\u044B (pages)", type: "section", line: lineNum, children: [] };
        root.push(pagesNode);
        continue;
      }
      const includeMatch = line.match(/^\s*-\s*\$include:\s*["']?([^"'\s#]+)["']?/);
      if (includeMatch) {
        const node = {
          id: `gl_${idCounter++}`,
          label: `\u{1F517} $include: ${includeMatch[1]}`,
          type: "string",
          line: lineNum
        };
        if (currentCol) currentCol.children.push(node);
        else if (currentPage) currentPage.children.push(node);
        else root.push(node);
        continue;
      }
      const pageNameMatch = line.match(/^  -\s*name:\s*(.+)$/);
      if (pageNameMatch && pagesNode) {
        currentPage = {
          id: `gl_${idCounter++}`,
          label: `\u{1F4D1} ${pageNameMatch[1].trim().replace(/^["']|["']$/g, "")}`,
          type: "section",
          line: lineNum,
          children: []
        };
        pagesNode.children.push(currentPage);
        currentCol = null;
        continue;
      }
      const sizeMatch = line.match(/^\s+-\s*size:\s*(full|small)/);
      if (sizeMatch && currentPage) {
        currentCol = {
          id: `gl_${idCounter++}`,
          label: `\u{1F4D0} \u041A\u043E\u043B\u043E\u043D\u043A\u0430 (${sizeMatch[1]})`,
          type: "object",
          line: lineNum,
          children: []
        };
        currentPage.children.push(currentCol);
        continue;
      }
      const widgetMatch = line.match(/^\s+-\s*type:\s*([a-zA-Z0-9_-]+)/);
      if (widgetMatch) {
        const node = {
          id: `gl_${idCounter++}`,
          label: `\u{1F9E9} ${widgetMatch[1]}`,
          type: "function",
          line: lineNum
        };
        if (currentCol) currentCol.children.push(node);
        else if (currentPage) currentPage.children.push(node);
        else root.push(node);
      }
    }
    return root.length > 0 ? root : parseGlanceIncludes(content).map((r) => ({
      id: `gl_${idCounter++}`,
      label: `\u{1F517} $include: ${r.path}`,
      type: "string",
      line: r.line
    }));
  }
  function detectBookmarksFromContent(content, filename = "", fallbackHost = "localhost") {
    const found = [];
    const seen = /* @__PURE__ */ new Set();
    const add = (title, url, source) => {
      if (!seen.has(url)) {
        seen.add(url);
        found.push({ title: title || url, url, source });
      }
    };
    const hostRuleRegex = /Host\(`([^`]+)`\)/g;
    let m;
    while ((m = hostRuleRegex.exec(content)) !== null) {
      const domain = m[1].trim();
      const isHttps = /tls:|certResolver/i.test(content);
      add(domain.split(".")[0], `${isHttps ? "https" : "http"}://${domain}`, filename || "Traefik");
    }
    const lines = content.split("\n");
    let currentService = "";
    for (const line of lines) {
      const svcMatch = line.match(/^  ([a-zA-Z0-9_-]+):\s*$/);
      if (svcMatch) currentService = svcMatch[1];
      const portMatch = line.match(/^\s*-\s*["']?(?:[0-9.]+:)?(\d{2,5}):\d{2,5}["']?/);
      if (portMatch) {
        const hostPort = portMatch[1];
        const scheme = hostPort === "443" ? "https" : "http";
        add(currentService || `Service :${hostPort}`, `${scheme}://${fallbackHost}:${hostPort}`, filename || "Compose");
      }
    }
    const urlRegex = /https?:\/\/[a-zA-Z0-9.-]+(?::\d+)?(?:\/[^\s)"'`<>]*)?/g;
    while ((m = urlRegex.exec(content)) !== null) {
      const rawUrl = m[0].replace(/[.,;]+$/, "");
      if (/cdn\.|github\.com|schemas|w3\.org|docker\.io/.test(rawUrl)) continue;
      try {
        const u = new URL(rawUrl);
        add(u.hostname, rawUrl, filename || "URL");
      } catch (_) {
      }
    }
    return found;
  }
  function parseTraefikBookmarks(filesMap, traefikHost = "") {
    const results = [];
    const cleanHost = traefikHost.replace(/^https?:\/\//, "").replace(/\/.*$/, "").trim();
    for (const [path, content] of Object.entries(filesMap)) {
      const hostRegex = /Host\(`([^`]+)`\)/g;
      let m;
      while ((m = hostRegex.exec(content)) !== null) {
        const domain = m[1].trim();
        const hasTls = /tls\s*:|certResolver\s*:/i.test(content);
        const scheme = hasTls ? "https" : "http";
        const url = cleanHost && !domain.includes(".") ? `${scheme}://${cleanHost}` : `${scheme}://${domain}`;
        results.push({
          title: domain.split(".")[0].toUpperCase(),
          url,
          source: path + (cleanHost ? ` (via ${cleanHost})` : "")
        });
      }
    }
    return results;
  }
  function appendBookmarkToGlanceYaml(yamlContent, groupTitle, bookmark) {
    const linkBlock = `            - title: ${bookmark.title}
              url: ${bookmark.url}`;
    const bookmarksIdx = yamlContent.search(/type:\s*bookmarks/);
    if (bookmarksIdx !== -1) {
      const linksMatch = yamlContent.slice(bookmarksIdx).match(/links:\s*\n/);
      if (linksMatch && linksMatch.index !== void 0) {
        const insertPos = bookmarksIdx + linksMatch.index + linksMatch[0].length;
        return yamlContent.slice(0, insertPos) + linkBlock + "\n" + yamlContent.slice(insertPos);
      }
    }
    const fallbackSection = `
        - type: bookmarks
          groups:
            - title: ${groupTitle || "\u0421\u0435\u0440\u0432\u0438\u0441\u044B"}
              links:
${linkBlock}
`;
    if (/widgets:\s*\n/.test(yamlContent)) {
      return yamlContent.replace(/(widgets:\s*\n)/, `$1${fallbackSection}`);
    }
    return yamlContent.trimEnd() + `

# Added by Glance Studio
pages:
  - name: Home
    columns:
      - size: full
        widgets:${fallbackSection}`;
  }
  function injectIncludeIntoGlanceYaml(yamlContent, widgetRelPath) {
    const includeLine = `          - $include: ${widgetRelPath}`;
    if (yamlContent.includes(`$include: ${widgetRelPath}`)) {
      return yamlContent;
    }
    if (/widgets:\s*\n/.test(yamlContent)) {
      return yamlContent.replace(/(widgets:\s*\n)/, `$1${includeLine}
`);
    }
    return yamlContent.trimEnd() + `
pages:
  - name: Home
    columns:
      - size: full
        widgets:
${includeLine}
`;
  }
  function computeLineDiff(oldText, newText) {
    const a = oldText ? oldText.split("\n") : [];
    const b = newText ? newText.split("\n") : [];
    const n = a.length;
    const m = b.length;
    if (n * m > 4e4) {
      return [
        ...a.map((text) => ({ type: "del", text })),
        ...b.map((text) => ({ type: "add", text }))
      ];
    }
    const dp = Array.from({ length: n + 1 }, () => new Array(m + 1).fill(0));
    for (let i2 = n - 1; i2 >= 0; i2--) {
      for (let j2 = m - 1; j2 >= 0; j2--) {
        if (a[i2] === b[j2]) dp[i2][j2] = dp[i2 + 1][j2 + 1] + 1;
        else dp[i2][j2] = Math.max(dp[i2 + 1][j2], dp[i2][j2 + 1]);
      }
    }
    const diff = [];
    let i = 0;
    let j = 0;
    while (i < n && j < m) {
      if (a[i] === b[j]) {
        diff.push({ type: "same", text: a[i] });
        i++;
        j++;
      } else if (dp[i + 1][j] >= dp[i][j + 1]) {
        diff.push({ type: "del", text: a[i] });
        i++;
      } else {
        diff.push({ type: "add", text: b[j] });
        j++;
      }
    }
    while (i < n) diff.push({ type: "del", text: a[i++] });
    while (j < m) diff.push({ type: "add", text: b[j++] });
    return diff;
  }

  // src/widgets.ts
  var COMMUNITY_WIDGETS = [
    {
      id: "proxmox",
      name: "Proxmox VE Status",
      category: "Infrastructure",
      description: "\u041C\u043E\u043D\u0438\u0442\u043E\u0440\u0438\u043D\u0433 \u0443\u0437\u043B\u043E\u0432 \u0438 VM \u0432 Proxmox VE \u0441 \u0438\u0441\u043F\u043E\u043B\u044C\u0437\u043E\u0432\u0430\u043D\u0438\u0435\u043C \u0441\u0442\u0430\u043D\u0434\u0430\u0440\u0442\u043D\u044B\u0445 \u043F\u0435\u0440\u0435\u043C\u0435\u043D\u043D\u044B\u0445 \u043E\u043A\u0440\u0443\u0436\u0435\u043D\u0438\u044F Glance (${...}).",
      secrets: [
        { envVar: "GLANCE_PROXMOX_TOKEN_ID", label: "Proxmox Token ID (user@pam!token)", placeholder: "root@pam!glance" },
        { envVar: "GLANCE_PROXMOX_TOKEN_SECRET", label: "Proxmox API Secret", placeholder: "xxxxxxxx-xxxx-xxxx" }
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
        <span class="color-positive">{{ .String "status" }} \u2022 CPU {{ printf "%.0f" (mul (.Float "cpu") 100) }}%</span>
      </li>
    {{ end }}
    </ul>`
    },
    {
      id: "immich",
      name: "Immich Photo Stats",
      category: "Media",
      description: "\u0421\u0442\u0430\u0442\u0438\u0441\u0442\u0438\u043A\u0430 \u0444\u043E\u0442\u043E/\u0432\u0438\u0434\u0435\u043E \u0431\u0438\u0431\u043B\u0438\u043E\u0442\u0435\u043A\u0438 \u0438 \u043E\u0431\u044A\u0451\u043C\u0430 \u0445\u0440\u0430\u043D\u0438\u043B\u0438\u0449\u0430 Immich.",
      secrets: [{ envVar: "GLANCE_IMMICH_API_KEY", label: "Immich API Key", placeholder: "immich-key" }],
      yaml: `- type: custom-api
  title: Immich Library
  cache: 15m
  url: http://\${GLANCE_IMMICH_HOST}:2283/api/server/statistics
  headers:
    x-api-key: \${GLANCE_IMMICH_API_KEY}
  template: |
    <div class="flex justify-between text-center">
      <div><p class="size-h3 color-highlight">{{ .JSON.Int "photos" }}</p><p class="size-h6">\u0424\u041E\u0422\u041E</p></div>
      <div><p class="size-h3 color-highlight">{{ .JSON.Int "videos" }}</p><p class="size-h6">\u0412\u0418\u0414\u0415\u041E</p></div>
    </div>`
    },
    {
      id: "adguard-home",
      name: "AdGuard Home DNS",
      category: "Network",
      description: "\u041A\u043E\u043B\u0438\u0447\u0435\u0441\u0442\u0432\u043E DNS-\u0437\u0430\u043F\u0440\u043E\u0441\u043E\u0432 \u0438 \u043F\u0440\u043E\u0446\u0435\u043D\u0442 \u0437\u0430\u0431\u043B\u043E\u043A\u0438\u0440\u043E\u0432\u0430\u043D\u043D\u043E\u0439 \u0440\u0435\u043A\u043B\u0430\u043C\u044B \u0432 AdGuard Home.",
      secrets: [{ envVar: "GLANCE_ADGUARD_AUTH", label: "Basic Auth Base64 (user:pass)", placeholder: "YWRtaW46cGFzc3dvcmQ=" }],
      yaml: `- type: custom-api
  title: AdGuard Home
  cache: 5m
  url: http://\${GLANCE_ADGUARD_HOST}/control/stats
  headers:
    Authorization: "Basic \${GLANCE_ADGUARD_AUTH}"
  template: |
    <div class="flex justify-between text-center">
      <div><p class="size-h3 color-highlight">{{ .JSON.Int "num_dns_queries" }}</p><p class="size-h6">\u0417\u0410\u041F\u0420\u041E\u0421\u041E\u0412</p></div>
      <div><p class="size-h3 color-negative">{{ .JSON.Int "num_blocked_filtering" }}</p><p class="size-h6">\u0411\u041B\u041E\u041A\u0418\u0420\u041E\u0412\u0410\u041D\u041E</p></div>
    </div>`
    },
    {
      id: "uptime-kuma",
      name: "Uptime Kuma Monitors",
      category: "Monitoring",
      description: "\u0421\u0432\u043E\u0434\u043A\u0430 \u0441\u0442\u0430\u0442\u0443\u0441\u043E\u0432 \u0441\u0435\u0440\u0432\u0438\u0441\u043E\u0432 \u0441\u043E \u0441\u0442\u0430\u0442\u0443\u0441-\u0441\u0442\u0440\u0430\u043D\u0438\u0446\u044B Uptime Kuma.",
      yaml: `- type: monitor
  cache: 1m
  title: \u0421\u0435\u0440\u0432\u0438\u0441\u044B (Uptime Kuma)
  sites:
    - title: Glance Dashboard
      url: http://localhost:8080
    - title: Config Studio
      url: http://localhost:8080/api/health`
    },
    {
      id: "portainer",
      name: "Portainer Containers",
      category: "Containers",
      description: "\u0421\u0442\u0430\u0442\u0443\u0441 \u0437\u0430\u043F\u0443\u0449\u0435\u043D\u043D\u044B\u0445 \u0438 \u043E\u0441\u0442\u0430\u043D\u043E\u0432\u043B\u0435\u043D\u043D\u044B\u0445 Docker-\u043A\u043E\u043D\u0442\u0435\u0439\u043D\u0435\u0440\u043E\u0432 \u0447\u0435\u0440\u0435\u0437 Portainer API.",
      secrets: [{ envVar: "GLANCE_PORTAINER_KEY", label: "Portainer X-API-Key", placeholder: "ptr_xxxxx" }],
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
      id: "jellyfin",
      name: "Jellyfin Media Count",
      category: "Media",
      description: "\u041A\u043E\u043B\u0438\u0447\u0435\u0441\u0442\u0432\u043E \u0444\u0438\u043B\u044C\u043C\u043E\u0432 \u0438 \u0441\u0435\u0440\u0438\u0430\u043B\u043E\u0432 \u043D\u0430 \u0441\u0435\u0440\u0432\u0435\u0440\u0435 Jellyfin.",
      secrets: [{ envVar: "GLANCE_JELLYFIN_KEY", label: "Jellyfin API Token", placeholder: "jf_token" }],
      yaml: `- type: custom-api
  title: Jellyfin
  cache: 30m
  url: http://\${GLANCE_JELLYFIN_HOST}:8096/Items/Counts
  headers:
    X-Emby-Token: \${GLANCE_JELLYFIN_KEY}
  template: |
    <div class="flex justify-between text-center">
      <div><p class="size-h3 color-highlight">{{ .JSON.Int "MovieCount" }}</p><p class="size-h6">\u0424\u0418\u041B\u042C\u041C\u042B</p></div>
      <div><p class="size-h3 color-highlight">{{ .JSON.Int "SeriesCount" }}</p><p class="size-h6">\u0421\u0415\u0420\u0418\u0410\u041B\u042B</p></div>
    </div>`
    },
    {
      id: "pihole",
      name: "Pi-hole Telemetry",
      category: "Network",
      description: "\u0422\u0435\u043B\u0435\u043C\u0435\u0442\u0440\u0438\u044F DNS-\u0444\u0438\u043B\u044C\u0442\u0440\u0430\u0446\u0438\u0438 Pi-hole.",
      secrets: [{ envVar: "GLANCE_PIHOLE_AUTH", label: "Pi-hole API Token", placeholder: "pihole_token" }],
      yaml: `- type: custom-api
  title: Pi-hole
  cache: 5m
  url: http://\${GLANCE_PIHOLE_HOST}/admin/api.php?summary&auth=\${GLANCE_PIHOLE_AUTH}
  template: |
    <div class="flex justify-between text-center">
      <div><p class="size-h3 color-highlight">{{ .JSON.String "dns_queries_today" }}</p><p class="size-h6">\u0417\u0410\u041F\u0420\u041E\u0421\u041E\u0412</p></div>
      <div><p class="size-h3 color-negative">{{ .JSON.String "ads_blocked_today" }}</p><p class="size-h6">\u0420\u0415\u041A\u041B\u0410\u041C\u042B</p></div>
    </div>`
    }
  ];
  async function fetchGitHubCommunityWidgets() {
    const res = await fetch("https://api.github.com/repos/glanceapp/community-widgets/contents/widgets");
    if (!res.ok) throw new Error(`GitHub API HTTP ${res.status}`);
    const items = await res.json();
    if (!Array.isArray(items)) return [];
    return items.filter((it) => it.type === "dir" && it.name).map((it) => ({
      name: it.name,
      path: it.path,
      htmlUrl: it.html_url || `https://github.com/glanceapp/community-widgets/tree/main/${it.path}`
    }));
  }
  async function fetchGitHubWidgetYaml(widgetName) {
    const listRes = await fetch(`https://api.github.com/repos/glanceapp/community-widgets/contents/widgets/${encodeURIComponent(widgetName)}`);
    if (!listRes.ok) throw new Error(`GitHub API HTTP ${listRes.status}`);
    const files = await listRes.json();
    if (!Array.isArray(files)) throw new Error("\u041D\u0435\u043A\u043E\u0440\u0440\u0435\u043A\u0442\u043D\u044B\u0439 \u043E\u0442\u0432\u0435\u0442 GitHub API");
    const ymlFile = files.find((f) => /\.ya?ml$/i.test(f.name)) || files.find((f) => /readme\.md$/i.test(f.name));
    if (!ymlFile || !ymlFile.download_url) {
      throw new Error(`YAML \u0438\u043B\u0438 README \u043D\u0435 \u043D\u0430\u0439\u0434\u0435\u043D \u0432 widgets/${widgetName}`);
    }
    const rawRes = await fetch(ymlFile.download_url);
    if (!rawRes.ok) throw new Error(`Download failed HTTP ${rawRes.status}`);
    let content = await rawRes.text();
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

  // src/exec.ts
  async function listExecTargets(pluginId) {
    const targets = [{ mode: "local", label: "\u041B\u043E\u043A\u0430\u043B\u044C\u043D\u0430\u044F \u043C\u0430\u0448\u0438\u043D\u0430 (Local)" }];
    const cs = (typeof window !== "undefined" ? window.ConfigStudio : void 0) || globalThis.ConfigStudio;
    if (!cs) return targets;
    try {
      const fleet = cs.services?.getOptional ? await cs.services.getOptional("fleet-manager", pluginId) : null;
      if (fleet && typeof fleet.getServers === "function") {
        const servers = fleet.getServers() || [];
        for (const srv of servers) {
          if (srv.id === "localhost") continue;
          if (srv.connection?.agent?.enabled && srv.connection.agent.url) {
            targets.push({
              mode: "agent",
              hostId: srv.id,
              agentUrl: srv.connection.agent.url,
              label: `\u26A1 Agent: ${srv.name || srv.id}`
            });
          } else if (srv.connection?.ssh?.enabled) {
            targets.push({
              mode: "ssh",
              hostId: srv.id,
              label: `\u{1F511} SSH (Fleet): ${srv.name || srv.id}`
            });
          }
        }
      }
    } catch (_) {
    }
    try {
      const sshHosts = cs.ssh?.list ? cs.ssh.list() : [];
      for (const h of sshHosts) {
        if (!targets.some((t) => t.hostId === h.id)) {
          targets.push({
            mode: "ssh",
            hostId: h.id,
            label: `\u{1F511} SSH: ${h.name || h.host}`
          });
        }
      }
    } catch (_) {
    }
    return targets;
  }
  async function executeOnTarget(pluginId, target, shellCmd) {
    const cs = (typeof window !== "undefined" ? window.ConfigStudio : void 0) || globalThis.ConfigStudio;
    if (!cs) return { exitCode: 1, stdout: "", stderr: "ConfigStudio API \u043D\u0435\u0434\u043E\u0441\u0442\u0443\u043F\u0435\u043D" };
    if (target.mode === "local") {
      const res2 = await cs.exec({
        pluginId,
        command: "sh",
        args: ["-c", shellCmd]
      });
      return {
        exitCode: res2.exitCode ?? 0,
        stdout: res2.stdout || "",
        stderr: res2.stderr || "",
        error: res2.error
      };
    }
    if (target.mode === "agent" && target.agentUrl) {
      const res2 = await fetch("/api/remote-proxy/api/plugins/exec", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "X-ConfigStudio-Web": "1",
          "X-Remote-Target": target.agentUrl
        },
        body: JSON.stringify({
          pluginId,
          command: "sh",
          args: ["-c", shellCmd],
          confirmed: true
        })
      });
      const data2 = await res2.json();
      if (!res2.ok) {
        return { exitCode: 1, stdout: "", stderr: data2.error || `HTTP ${res2.status}`, error: data2.error };
      }
      return {
        exitCode: data2.exitCode ?? 0,
        stdout: data2.stdout || "",
        stderr: data2.stderr || "",
        error: data2.error
      };
    }
    const res = await fetch("/api/ssh/exec", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "X-ConfigStudio-Web": "1"
      },
      body: JSON.stringify({
        hostId: target.hostId,
        cmd: shellCmd,
        timeoutSec: 30
      })
    });
    const data = await res.json();
    if (!res.ok) {
      return { exitCode: 1, stdout: "", stderr: data.error || `HTTP ${res.status}`, error: data.error };
    }
    return {
      exitCode: data.exitCode ?? 0,
      stdout: data.stdout || "",
      stderr: data.stderr || "",
      error: data.error
    };
  }

  // src/ui/modals.ts
  var PLUGIN_ID = "glance";
  function getCS() {
    return (typeof window !== "undefined" ? window.ConfigStudio : void 0) || globalThis.ConfigStudio;
  }
  function escapeHtml(text) {
    return text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
  }
  async function readLocalWidgetMap() {
    try {
      const cs = getCS();
      if (cs.fs?.batchRead) {
        const res = await cs.fs.batchRead({ patterns: ["widgets/*.yml", "widgets/*.yaml", "glance.yml", "glance.yaml", ".env"] });
        return res?.files || {};
      }
    } catch (_) {
    }
    return {};
  }
  async function openWidgetsModal() {
    const cs = getCS();
    const controllers = [];
    const cleanup = () => {
      while (controllers.length > 0) controllers.pop()?.destroy?.();
    };
    const modal = cs.ui.renderModal({
      id: "cs-glance-widgets-modal",
      title: "\u041A\u0430\u0442\u0430\u043B\u043E\u0433 Community Widgets (\u0441 Diff-\u0441\u0432\u0435\u0440\u043A\u043E\u0439)",
      subtitle: "\u0421\u043E\u0432\u043C\u0435\u0441\u0442\u0438\u043C\u043E\u0441\u0442\u044C \u0441\u043E \u0441\u0442\u0430\u043D\u0434\u0430\u0440\u0442\u043E\u043C Glance ${ENV_VAR} \u2022 \u0418\u0441\u0442\u043E\u0447\u043D\u0438\u043A: github.com/glanceapp/community-widgets",
      size: "xxl",
      height: "full",
      allowMaximize: true,
      onClose: cleanup
    });
    const localFiles = await readLocalWidgetMap();
    let selectedTemplate = COMMUNITY_WIDGETS[0];
    let githubList = [];
    let githubStatus = "\u041D\u0430\u0436\u043C\u0438\u0442\u0435 \xAB\u0421\u0438\u043D\u0445\u0440\u043E\u043D\u0438\u0437\u0438\u0440\u043E\u0432\u0430\u0442\u044C GitHub\xBB \u0434\u043B\u044F \u0441\u0432\u0435\u0440\u043A\u0438 \u0441 community-widgets";
    const secretValues = /* @__PURE__ */ new Map();
    const render = () => {
      cleanup();
      const targetRelPath = selectedTemplate ? `widgets/${selectedTemplate.id}.yml` : "";
      const existingText = localFiles[targetRelPath] || localFiles[targetRelPath.replace(/\.yml$/, ".yaml")] || "";
      const diff = selectedTemplate ? computeLineDiff(existingText, selectedTemplate.yaml) : [];
      const body = modal.bodyEl;
      body.className = "p-5 space-y-4 text-xs";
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
                <span class="font-bold text-[var(--text-primary)]">Diff \u0434\u043B\u044F <code class="text-accent">${escapeHtml(targetRelPath)}</code></span>
                <div id="gl-diff-badge-host"></div>
              </div>
              <div id="gl-diff-scroll-host"></div>
            </div>

            ${selectedTemplate.secrets && selectedTemplate.secrets.length > 0 ? `
              <div class="p-3 rounded-xl border border-base-border bg-base space-y-2">
                <div class="font-semibold text-[var(--text-primary)]">\u{1F510} \u0421\u0435\u043A\u0440\u0435\u0442\u044B (\u0441\u043E\u0445\u0440\u0430\u043D\u044F\u044E\u0442\u0441\u044F \u0432 Core Vault + \u0441\u043E\u0432\u043C\u0435\u0441\u0442\u0438\u043C\u044B\u0439 .env)</div>
                <div id="gl-secrets-host" class="space-y-2"></div>
              </div>
            ` : ""}

            <div class="flex items-center justify-end gap-2">
              <div id="gl-install-widget-host"></div>
            </div>
          ` : ""}
        </div>
      </div>
    `;
      const listScroll = cs.ui.renderScrollArea(body.querySelector("#gl-list-scroll-host"), {
        orientation: "vertical",
        maxHeight: "52vh",
        className: "pr-1"
      });
      controllers.push(listScroll);
      listScroll.contentEl.className = "space-y-3";
      listScroll.contentEl.innerHTML = `
      <div class="text-[10px] uppercase tracking-wider text-[var(--text-muted)] font-semibold">\u041B\u043E\u043A\u0430\u043B\u044C\u043D\u044B\u0435 \u0438 \u043F\u043E\u043F\u0443\u043B\u044F\u0440\u043D\u044B\u0435 \u0448\u0430\u0431\u043B\u043E\u043D\u044B</div>
      <div id="gl-local-list-host"></div>
      ${githubList.length > 0 ? `
        <div class="text-[10px] uppercase tracking-wider text-[var(--text-muted)] font-semibold pt-1">GitHub community-widgets (${githubList.length})</div>
        <div id="gl-gh-list-host"></div>
      ` : ""}
    `;
      const localListHost = listScroll.contentEl.querySelector("#gl-local-list-host");
      if (localListHost) {
        controllers.push(
          cs.ui.renderList(localListHost, {
            variant: "cards",
            dense: true,
            items: COMMUNITY_WIDGETS.map((w) => ({
              id: w.id,
              interactive: true,
              active: selectedTemplate?.id === w.id,
              title: w.name,
              badges: [{ text: w.category, variant: "neutral", size: "xs" }],
              subtitle: w.description,
              onClick: () => {
                selectedTemplate = w;
                render();
              }
            }))
          })
        );
      }
      const ghListHost = listScroll.contentEl.querySelector("#gl-gh-list-host");
      if (ghListHost && githubList.length > 0) {
        controllers.push(
          cs.ui.renderList(ghListHost, {
            variant: "rows",
            dense: true,
            items: githubList.map((g) => ({
              id: g.name,
              interactive: true,
              titleHtml: `<span class="font-mono">${escapeHtml(g.name)}</span>`,
              badges: [{ text: "Diff \u2192", variant: "accent", size: "xs" }],
              onClick: async () => {
                githubStatus = `\u0417\u0430\u0433\u0440\u0443\u0437\u043A\u0430 ${g.name} \u0438\u0437 GitHub...`;
                render();
                try {
                  const fetched = await fetchGitHubWidgetYaml(g.name);
                  selectedTemplate = {
                    id: g.name.toLowerCase().replace(/[^a-z0-9_-]/g, "-"),
                    name: g.name,
                    category: "GitHub Community",
                    description: `\u0417\u0430\u0433\u0440\u0443\u0436\u0435\u043D\u043E \u0438\u0437 ${fetched.rawUrl}`,
                    yaml: fetched.content,
                    sourcePath: fetched.rawUrl
                  };
                  githubStatus = `\u0413\u043E\u0442\u043E\u0432 diff \u0434\u043B\u044F ${g.name}`;
                } catch (err) {
                  githubStatus = `\u041D\u0435 \u0443\u0434\u0430\u043B\u043E\u0441\u044C \u0437\u0430\u0433\u0440\u0443\u0437\u0438\u0442\u044C ${g.name}: ${err.message || err}`;
                }
                render();
              }
            }))
          })
        );
      }
      const diffHost = body.querySelector("#gl-diff-scroll-host");
      if (diffHost && selectedTemplate) {
        const diffScroll = cs.ui.renderScrollArea(diffHost, {
          orientation: "both",
          maxHeight: "220px",
          className: "rounded-lg bg-black/40"
        });
        controllers.push(diffScroll);
        diffScroll.contentEl.innerHTML = `<pre class="p-2.5 font-mono text-[11px] leading-relaxed">${diff.map((d) => {
          const cls = d.type === "add" ? "cs-glance-diff-add" : d.type === "del" ? "cs-glance-diff-del" : "text-[var(--text-muted)]";
          const prefix = d.type === "add" ? "+ " : d.type === "del" ? "- " : "  ";
          return `<div class="${cls}">${escapeHtml(prefix + d.text)}</div>`;
        }).join("")}</pre>`;
      }
      const diffBadgeHost = body.querySelector("#gl-diff-badge-host");
      if (diffBadgeHost && selectedTemplate) {
        controllers.push(
          cs.ui.renderStatusBadge(diffBadgeHost, {
            text: existingText ? "\u041E\u0431\u043D\u043E\u0432\u043B\u0435\u043D\u0438\u0435 \u0441\u0443\u0449\u0435\u0441\u0442\u0432\u0443\u044E\u0449\u0435\u0433\u043E \u0444\u0430\u0439\u043B\u0430" : "\u041D\u043E\u0432\u044B\u0439 \u0444\u0430\u0439\u043B ($include)",
            status: existingText ? "warning" : "success",
            size: "xs"
          })
        );
      }
      const secretsHost = body.querySelector("#gl-secrets-host");
      if (secretsHost && selectedTemplate?.secrets?.length) {
        for (const s of selectedTemplate.secrets) {
          const row = document.createElement("div");
          secretsHost.appendChild(row);
          controllers.push(
            cs.ui.renderInput(row, {
              label: `\${${s.envVar}} \u2014 ${s.label}`,
              type: "password",
              peekable: true,
              value: secretValues.get(s.envVar) || "",
              placeholder: `${s.placeholder} (\u043E\u043F\u0446\u0438\u043E\u043D\u0430\u043B\u044C\u043D\u043E)`,
              onChange: (val) => {
                secretValues.set(s.envVar, val);
              }
            })
          );
        }
      }
      const syncGhHost = body.querySelector("#gl-sync-gh-host");
      if (syncGhHost) {
        controllers.push(
          cs.ui.renderButton(syncGhHost, {
            label: "\u{1F504} \u0421\u0438\u043D\u0445\u0440\u043E\u043D\u0438\u0437\u0438\u0440\u043E\u0432\u0430\u0442\u044C \u0441 GitHub (community-widgets)",
            variant: "secondary",
            size: "sm",
            onClick: async () => {
              githubStatus = "\u0417\u0430\u0433\u0440\u0443\u0437\u043A\u0430 \u0441\u043F\u0438\u0441\u043A\u0430 \u0432\u0438\u0434\u0436\u0435\u0442\u043E\u0432 \u0438\u0437 GitHub...";
              render();
              try {
                githubList = await fetchGitHubCommunityWidgets();
                githubStatus = `\u0417\u0430\u0433\u0440\u0443\u0436\u0435\u043D\u043E ${githubList.length} \u0432\u0438\u0434\u0436\u0435\u0442\u043E\u0432 \u0438\u0437 glanceapp/community-widgets`;
              } catch (err) {
                githubStatus = `\u041E\u0448\u0438\u0431\u043A\u0430 GitHub API: ${err.message || err}`;
              }
              render();
            }
          })
        );
      }
      const installHost = body.querySelector("#gl-install-widget-host");
      if (installHost) {
        controllers.push(
          cs.ui.renderButton(installHost, {
            label: existingText ? "\u041F\u0440\u0438\u043C\u0435\u043D\u0438\u0442\u044C Diff \u0438 \u043E\u0431\u043D\u043E\u0432\u0438\u0442\u044C" : "\u0423\u0441\u0442\u0430\u043D\u043E\u0432\u0438\u0442\u044C \u0432 widgets/ \u0438 \u043F\u043E\u0434\u043A\u043B\u044E\u0447\u0438\u0442\u044C $include",
            variant: "primary",
            size: "sm",
            onClick: async () => {
              if (!selectedTemplate) return;
              const relPath = `widgets/${selectedTemplate.id}.yml`;
              const envEntries = [];
              for (const s of selectedTemplate.secrets || []) {
                const val = (secretValues.get(s.envVar) || "").trim();
                if (s.envVar && val) {
                  envEntries.push(`${s.envVar}=${val}`);
                  try {
                    if (cs.secrets?.set) {
                      await cs.secrets.set({
                        id: `glance_${s.envVar.toLowerCase()}`,
                        label: `Glance: ${s.envVar}`,
                        category: "env",
                        value: val
                      });
                    }
                  } catch (_) {
                  }
                }
              }
              try {
                await cs.createFile(relPath, selectedTemplate.yaml);
                if (envEntries.length > 0) {
                  const prevEnv = localFiles[".env"] || "";
                  await cs.createFile(".env", (prevEnv ? prevEnv.trimEnd() + "\n" : "") + envEntries.join("\n") + "\n");
                }
                const glancePath = localFiles["glance.yml"] !== void 0 ? "glance.yml" : localFiles["glance.yaml"] !== void 0 ? "glance.yaml" : "glance.yml";
                const currentGlance = localFiles[glancePath] || "";
                const updatedGlance = injectIncludeIntoGlanceYaml(currentGlance, relPath);
                await cs.createFile(glancePath, updatedGlance);
                await cs.refreshFiles?.();
                cs.showNotification?.(`\u0412\u0438\u0434\u0436\u0435\u0442 \u043F\u043E\u0434\u043A\u043B\u044E\u0447\u0451\u043D \u0447\u0435\u0440\u0435\u0437 $include: ${relPath}`, "success");
                modal.close();
              } catch (err) {
                cs.showNotification?.(`\u041E\u0448\u0438\u0431\u043A\u0430 \u0437\u0430\u043F\u0438\u0441\u0438 \u0432\u0438\u0434\u0436\u0435\u0442\u0430: ${err.message || err}`, "error");
              }
            }
          })
        );
      }
    };
    render();
  }
  async function openBookmarkModal() {
    const cs = getCS();
    const settings = await cs.getPluginSettings?.(PLUGIN_ID).catch(() => ({})) || {};
    const activeFile = cs.getActiveFile?.();
    const activeContent = cs.getActiveContent?.() || activeFile?.content || "";
    const detected = detectBookmarksFromContent(activeContent, activeFile?.name || "");
    const controllers = [];
    const cleanup = () => {
      while (controllers.length > 0) controllers.pop()?.destroy?.();
    };
    const modal = cs.ui.renderModal({
      id: "cs-glance-bookmark-modal",
      title: "\u0423\u043C\u043D\u044B\u0439 \u0433\u0435\u043D\u0435\u0440\u0430\u0442\u043E\u0440 \u0437\u0430\u043A\u043B\u0430\u0434\u043E\u043A Glance (Alt+B) \u0438 Traefik Sync",
      subtitle: "\u0418\u0437\u0432\u043B\u0435\u0447\u0435\u043D\u0438\u0435 \u0441\u0435\u0440\u0432\u0438\u0441\u043E\u0432 \u0438\u0437 \u043E\u0442\u043A\u0440\u044B\u0442\u043E\u0433\u043E \u0434\u043E\u043A\u0443\u043C\u0435\u043D\u0442\u0430 \u0438\u043B\u0438 \u043F\u0430\u043A\u0435\u0442\u043D\u044B\u0439 \u0438\u043C\u043F\u043E\u0440\u0442 /etc/traefik/rules/ser-*.yml (batchRead / SFTP)",
      size: "xl",
      height: "auto",
      allowMaximize: true,
      onClose: cleanup
    });
    let traefikSource = "local";
    let traefikBookmarks = [];
    let traefikIpInput = settings.traefikHost || "";
    let statusText = "";
    let bmTitle = detected[0]?.title || "";
    let bmUrl = detected[0]?.url || "http://";
    let bmGroup = "\u0421\u0435\u0440\u0432\u0438\u0441\u044B";
    const render = () => {
      cleanup();
      const allItems = [...detected, ...traefikBookmarks];
      const sshHosts = cs.ssh?.list ? cs.ssh.list() : [];
      const body = modal.bodyEl;
      body.className = "p-5 space-y-4 text-xs";
      body.innerHTML = `
      <div class="p-3.5 rounded-xl border border-base-border bg-base space-y-2.5">
        <div class="font-bold text-[var(--text-primary)]">1. \u0421\u0438\u043D\u0445\u0440\u043E\u043D\u0438\u0437\u0430\u0446\u0438\u044F \u0441 Traefik (batchRead / \u0443\u0434\u0430\u043B\u0451\u043D\u043D\u044B\u0439 IP)</div>
        <div class="grid grid-cols-1 sm:grid-cols-3 gap-2 items-center">
          <div id="gl-tr-source-host"></div>
          <div id="gl-tr-ip-host"></div>
          <div id="gl-tr-scan-host"></div>
        </div>
        ${statusText ? `<div class="text-[11px] text-accent">${escapeHtml(statusText)}</div>` : ""}
      </div>

      ${allItems.length > 0 ? `
        <div class="space-y-1.5">
          <div class="text-[11px] font-semibold text-[var(--text-muted)]">\u041D\u0430\u0439\u0434\u0435\u043D\u043E \u0441\u0435\u0440\u0432\u0438\u0441\u043E\u0432 (${allItems.length}) \u2014 \u0432\u044B\u0431\u0435\u0440\u0438\u0442\u0435 \u0434\u043B\u044F \u0434\u043E\u0431\u0430\u0432\u043B\u0435\u043D\u0438\u044F \u0432 glance.yml:</div>
          <div id="gl-bm-list-host"></div>
        </div>
      ` : ""}

      <div class="p-3.5 rounded-xl border border-base-border bg-base space-y-2">
        <div class="font-bold text-[var(--text-primary)]">2. \u0420\u0443\u0447\u043D\u043E\u0435 \u0434\u043E\u0431\u0430\u0432\u043B\u0435\u043D\u0438\u0435 \u0437\u0430\u043A\u043B\u0430\u0434\u043A\u0438</div>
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
        cs.ui.renderDropdown(body.querySelector("#gl-tr-source-host"), {
          size: "sm",
          searchable: sshHosts.length > 4,
          value: traefikSource,
          options: [
            { value: "local", label: "\u041B\u043E\u043A\u0430\u043B\u044C\u043D\u044B\u0439 Workspace (fs.batchRead)", badge: "LOCAL", badgeColor: "blue" },
            ...sshHosts.map((h) => ({
              value: String(h.id),
              label: `SFTP \u0425\u043E\u0441\u0442: ${h.name || h.host}`,
              badge: "SFTP",
              badgeColor: "purple"
            }))
          ],
          onChange: (val) => {
            traefikSource = val || "local";
          }
        })
      );
      const bmListHost = body.querySelector("#gl-bm-list-host");
      if (bmListHost && allItems.length > 0) {
        controllers.push(
          cs.ui.renderList(bmListHost, {
            variant: "cards",
            dense: true,
            scrollable: true,
            maxHeight: "180px",
            items: allItems.map((b, idx) => ({
              id: `${idx}:${b.url}`,
              title: b.title,
              subtitleHtml: `<span class="font-mono text-accent">${escapeHtml(b.url)}</span> <span class="text-[var(--text-muted)]">(${escapeHtml(b.source)})</span>`,
              actions: [
                {
                  label: "+ \u0414\u043E\u0431\u0430\u0432\u0438\u0442\u044C",
                  variant: "secondary",
                  size: "xs",
                  onClick: async () => {
                    await addBookmark(b.title, b.url, "\u0421\u0435\u0440\u0432\u0438\u0441\u044B");
                  }
                }
              ]
            }))
          })
        );
      }
      const ipHost = body.querySelector("#gl-tr-ip-host");
      const ipCtrl = ipHost ? cs.ui.renderInput(ipHost, {
        value: traefikIpInput,
        placeholder: "IP / \u0434\u043E\u043C\u0435\u043D Traefik (\u043E\u043F\u0446\u0438\u043E\u043D\u0430\u043B\u044C\u043D\u043E)",
        onChange: (val) => {
          traefikIpInput = val;
        }
      }) : null;
      if (ipCtrl) controllers.push(ipCtrl);
      const scanHost = body.querySelector("#gl-tr-scan-host");
      if (scanHost) {
        controllers.push(
          cs.ui.renderButton(scanHost, {
            label: "\u0421\u0447\u0438\u0442\u0430\u0442\u044C ser-*.yml",
            variant: "primary",
            size: "sm",
            onClick: async () => {
              traefikIpInput = (ipCtrl?.getValue?.() ?? traefikIpInput).trim();
              statusText = "\u0427\u0442\u0435\u043D\u0438\u0435 \u043C\u0430\u0440\u0448\u0440\u0443\u0442\u043E\u0432 Traefik...";
              render();
              try {
                let filesMap = {};
                if (traefikSource === "local") {
                  const res = await cs.fs.batchRead({ patterns: ["**/ser-*.yml", "**/ser-*.yaml", "/etc/traefik/rules/ser-*.yml"] });
                  filesMap = res?.files || {};
                } else {
                  const host = cs.ssh.get(traefikSource);
                  const res = await cs.sftpBatchRead({
                    host: host.host,
                    port: host.port,
                    user: host.user,
                    authType: host.authType,
                    identityId: host.identityId,
                    baseDir: "/etc/traefik/rules",
                    patterns: ["ser-*.yml", "ser-*.yaml"]
                  });
                  filesMap = res?.files || {};
                }
                traefikBookmarks = parseTraefikBookmarks(filesMap, traefikIpInput);
                statusText = `\u0421\u0447\u0438\u0442\u0430\u043D\u043E \u0444\u0430\u0439\u043B\u043E\u0432: ${Object.keys(filesMap).length}, \u043D\u0430\u0439\u0434\u0435\u043D\u043E \u043C\u0430\u0440\u0448\u0440\u0443\u0442\u043E\u0432: ${traefikBookmarks.length}`;
              } catch (err) {
                statusText = `\u041E\u0448\u0438\u0431\u043A\u0430 \u0447\u0442\u0435\u043D\u0438\u044F Traefik: ${err.message || err}`;
              }
              render();
            }
          })
        );
      }
      const addBookmark = async (title, url, group) => {
        const files = await readLocalWidgetMap();
        const targetPath = files["glance.yaml"] !== void 0 ? "glance.yaml" : "glance.yml";
        const updated = appendBookmarkToGlanceYaml(files[targetPath] || "", group, { title, url });
        await cs.createFile(targetPath, updated);
        await cs.refreshFiles?.();
        cs.showNotification?.(`\u0417\u0430\u043A\u043B\u0430\u0434\u043A\u0430 \xAB${title}\xBB \u0434\u043E\u0431\u0430\u0432\u043B\u0435\u043D\u0430 \u0432 ${targetPath}`, "success");
      };
      const bmTitleHost = body.querySelector("#gl-bm-title-host");
      const bmTitleCtrl = bmTitleHost ? cs.ui.renderInput(bmTitleHost, {
        value: bmTitle,
        placeholder: "\u041D\u0430\u0437\u0432\u0430\u043D\u0438\u0435 (\u043D\u0430\u043F\u0440. Grafana)",
        onChange: (val) => {
          bmTitle = val;
        }
      }) : null;
      if (bmTitleCtrl) controllers.push(bmTitleCtrl);
      const bmUrlHost = body.querySelector("#gl-bm-url-host");
      const bmUrlCtrl = bmUrlHost ? cs.ui.renderInput(bmUrlHost, {
        value: bmUrl,
        placeholder: "https://...",
        onChange: (val) => {
          bmUrl = val;
        }
      }) : null;
      if (bmUrlCtrl) controllers.push(bmUrlCtrl);
      const bmGroupHost = body.querySelector("#gl-bm-group-host");
      const bmGroupCtrl = bmGroupHost ? cs.ui.renderInput(bmGroupHost, {
        value: bmGroup,
        placeholder: "\u0413\u0440\u0443\u043F\u043F\u0430 (\u0421\u0435\u0440\u0432\u0438\u0441\u044B)",
        onChange: (val) => {
          bmGroup = val;
        }
      }) : null;
      if (bmGroupCtrl) controllers.push(bmGroupCtrl);
      const bmSaveHost = body.querySelector("#gl-bm-save-host");
      if (bmSaveHost) {
        controllers.push(
          cs.ui.renderButton(bmSaveHost, {
            label: "\u0414\u043E\u0431\u0430\u0432\u0438\u0442\u044C \u0432 glance.yml",
            variant: "primary",
            size: "sm",
            onClick: async () => {
              const title = (bmTitleCtrl?.getValue?.() ?? bmTitle).trim();
              const url = (bmUrlCtrl?.getValue?.() ?? bmUrl).trim();
              const group = (bmGroupCtrl?.getValue?.() ?? bmGroup).trim() || "\u0421\u0435\u0440\u0432\u0438\u0441\u044B";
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
  async function openUpdaterModal() {
    const cs = getCS();
    const targets = await listExecTargets(PLUGIN_ID);
    const settings = await cs.getPluginSettings?.(PLUGIN_ID).catch(() => ({})) || {};
    let selectedTarget = targets[0];
    let mode = settings.installMode === "docker" ? "docker" : "baremetal";
    let latestTag = "latest";
    let outputLog = "";
    try {
      const res = await fetch("https://api.github.com/repos/glanceapp/glance/releases/latest");
      if (res.ok) {
        const json = await res.json();
        if (typeof json.tag_name === "string" && /^[v0-9a-zA-Z._-]+$/.test(json.tag_name)) {
          latestTag = json.tag_name;
        }
      }
    } catch (_) {
    }
    const controllers = [];
    const cleanup = () => {
      while (controllers.length > 0) controllers.pop()?.destroy?.();
    };
    const modal = cs.ui.renderModal({
      id: "cs-glance-updater-modal",
      title: "\u041E\u0431\u043D\u043E\u0432\u043B\u0435\u043D\u0438\u0435 Glance (Baremetal & Docker)",
      subtitle: `\u041F\u043E\u0441\u043B\u0435\u0434\u043D\u0438\u0439 \u0440\u0435\u043B\u0438\u0437 GitHub: ${latestTag} \u2022 \u041D\u0430\u0442\u0438\u0432\u043D\u043E\u0435 \u0432\u044B\u043F\u043E\u043B\u043D\u0435\u043D\u0438\u0435 \u043D\u0430 Local / SSH / Agent`,
      size: "lg",
      height: "auto",
      allowMaximize: true,
      onClose: cleanup
    });
    const buildScript = () => {
      if (mode === "docker") {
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
      const body = modal.bodyEl;
      body.className = "p-5 space-y-4 text-xs";
      body.innerHTML = `
      <div class="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <div>
          <label class="block text-[11px] text-[var(--text-muted)] mb-1">\u0426\u0435\u043B\u0435\u0432\u043E\u0439 \u0443\u0437\u0435\u043B</label>
          <div id="gl-up-target-host"></div>
        </div>
        <div>
          <label class="block text-[11px] text-[var(--text-muted)] mb-1">\u0420\u0435\u0436\u0438\u043C \u0443\u0441\u0442\u0430\u043D\u043E\u0432\u043A\u0438 Glance</label>
          <div id="gl-up-mode-host"></div>
        </div>
      </div>

      <div id="gl-up-script-scroll"></div>

      <div class="flex items-center justify-end gap-2">
        <div id="gl-up-copy-host"></div>
        <div id="gl-up-run-host"></div>
      </div>

      ${outputLog ? `<div id="gl-up-log-scroll"></div>` : ""}
    `;
      controllers.push(
        cs.ui.renderDropdown(body.querySelector("#gl-up-target-host"), {
          size: "sm",
          value: String(Math.max(0, targets.indexOf(selectedTarget))),
          options: targets.map((t, i) => ({
            value: String(i),
            label: t.label,
            badge: t.mode.toUpperCase(),
            badgeColor: t.mode === "local" ? "blue" : t.mode === "ssh" ? "purple" : "green"
          })),
          onChange: (val) => {
            selectedTarget = targets[Number(val)] || targets[0];
          }
        })
      );
      controllers.push(
        cs.ui.renderDropdown(body.querySelector("#gl-up-mode-host"), {
          size: "sm",
          value: mode,
          options: [
            { value: "baremetal", label: "Baremetal (/opt/glance/glance + systemd)" },
            { value: "docker", label: "Docker Compose (pull + up -d)" }
          ],
          onChange: (val) => {
            mode = val === "docker" ? "docker" : "baremetal";
            render();
          }
        })
      );
      const scriptHost = body.querySelector("#gl-up-script-scroll");
      if (scriptHost) {
        controllers.push(
          cs.ui.renderCodeBlock(scriptHost, {
            code: script,
            title: "\u0421\u043A\u0440\u0438\u043F\u0442 \u043E\u0431\u043D\u043E\u0432\u043B\u0435\u043D\u0438\u044F (\u043C\u043E\u0436\u043D\u043E \u0441\u043A\u043E\u043F\u0438\u0440\u043E\u0432\u0430\u0442\u044C \u0438\u043B\u0438 \u0437\u0430\u043F\u0443\u0441\u0442\u0438\u0442\u044C \u043D\u0430\u043F\u0440\u044F\u043C\u0443\u044E)",
            language: "bash",
            copyable: true,
            maxHeight: "220px"
          })
        );
      }
      const logHost = body.querySelector("#gl-up-log-scroll");
      if (logHost && outputLog) {
        controllers.push(
          cs.ui.renderCodeBlock(logHost, {
            code: outputLog,
            title: "\u041B\u043E\u0433 \u043E\u0431\u043D\u043E\u0432\u043B\u0435\u043D\u0438\u044F",
            language: "bash",
            copyable: true,
            wrap: true,
            maxHeight: "160px"
          })
        );
      }
      const copyHost = body.querySelector("#gl-up-copy-host");
      if (copyHost) {
        controllers.push(
          cs.ui.renderCopyButton(copyHost, {
            value: () => buildScript(),
            label: "\u041A\u043E\u043F\u0438\u0440\u043E\u0432\u0430\u0442\u044C \u0441\u043A\u0440\u0438\u043F\u0442",
            copiedLabel: "\u0421\u043A\u043E\u043F\u0438\u0440\u043E\u0432\u0430\u043D\u043E!",
            variant: "secondary",
            size: "sm",
            onCopied: () => {
              cs.showNotification?.("\u0421\u043A\u0440\u0438\u043F\u0442 \u043E\u0431\u043D\u043E\u0432\u043B\u0435\u043D\u0438\u044F \u0441\u043A\u043E\u043F\u0438\u0440\u043E\u0432\u0430\u043D \u0432 \u0431\u0443\u0444\u0435\u0440 \u043E\u0431\u043C\u0435\u043D\u0430", "info");
            }
          })
        );
      }
      const runHost = body.querySelector("#gl-up-run-host");
      if (runHost) {
        controllers.push(
          cs.ui.renderButton(runHost, {
            label: "\u25B6 \u0412\u044B\u043F\u043E\u043B\u043D\u0438\u0442\u044C \u043E\u0431\u043D\u043E\u0432\u043B\u0435\u043D\u0438\u0435",
            variant: "primary",
            size: "sm",
            onClick: async () => {
              outputLog = "\u0412\u044B\u043F\u043E\u043B\u043D\u0435\u043D\u0438\u0435 \u043E\u0431\u043D\u043E\u0432\u043B\u0435\u043D\u0438\u044F...";
              render();
              const res = await executeOnTarget(PLUGIN_ID, selectedTarget, script);
              outputLog = `Exit code: ${res.exitCode}
${res.stdout}
${res.stderr}`.trim();
              render();
            }
          })
        );
      }
    };
    render();
  }

  // src/ui/previewPanel.ts
  var PLUGIN_ID2 = "glance";
  var glancePreviewOpen = false;
  var currentUrl = "http://localhost:8080";
  var deviceWidth = "100%";
  function sanitizeHttpUrl(raw) {
    const trimmed = (raw || "").trim();
    return /^https?:\/\//i.test(trimmed) ? trimmed : "http://localhost:8080";
  }
  function escapeAttr(text) {
    return text.replace(/&/g, "&amp;").replace(/"/g, "&quot;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
  }
  async function toggleGlanceSplitPreview() {
    const cs = (typeof window !== "undefined" ? window.ConfigStudio : void 0) || globalThis.ConfigStudio;
    glancePreviewOpen = !glancePreviewOpen;
    try {
      const settings = await cs.getPluginSettings?.(PLUGIN_ID2);
      if (settings?.glanceUrl) currentUrl = sanitizeHttpUrl(settings.glanceUrl);
    } catch (_) {
    }
    cs.toggleSplitPanel({
      id: "glance-live-preview",
      pluginId: PLUGIN_ID2,
      title: "Glance \u2014 Live Dashboard",
      icon: "layout-dashboard",
      open: glancePreviewOpen,
      render: (container) => renderGlancePanel(container)
    });
  }
  function reloadGlancePreview() {
    if (!glancePreviewOpen) return;
    const frame = document.getElementById("cs-glance-iframe");
    if (frame) {
      frame.src = frame.src;
    }
  }
  var previewControllers = [];
  function renderGlancePanel(container) {
    while (previewControllers.length > 0) previewControllers.pop()?.destroy?.();
    container.innerHTML = "";
    const root = document.createElement("div");
    root.className = "cs-glance-panel flex flex-col h-full w-full text-xs select-none";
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
    const cs = (typeof window !== "undefined" ? window.ConfigStudio : void 0) || globalThis.ConfigStudio;
    const scrollCtrl = cs.ui.renderScrollArea(root.querySelector("#gl-p-scroll-host"), {
      orientation: "both",
      fillHeight: true,
      className: "h-full p-2",
      contentClassName: "h-full flex items-center justify-center"
    });
    previewControllers.push(scrollCtrl);
    scrollCtrl.contentEl.className = "h-full flex items-center justify-center";
    scrollCtrl.contentEl.style.height = "100%";
    requestAnimationFrame(() => {
      if (scrollCtrl.contentEl.parentElement) scrollCtrl.contentEl.parentElement.style.height = "100%";
      if (scrollCtrl.contentEl.parentElement?.parentElement) scrollCtrl.contentEl.parentElement.parentElement.style.height = "100%";
    });
    scrollCtrl.contentEl.innerHTML = `<iframe id="cs-glance-iframe" src="${escapeAttr(currentUrl)}" style="width: ${deviceWidth}; height: 100%;" class="rounded border border-base-border bg-slate-950 transition-all"></iframe>`;
    const iframe = scrollCtrl.contentEl.querySelector("#cs-glance-iframe");
    const urlHost = root.querySelector("#gl-p-url-host");
    const urlCtrl = urlHost ? cs.ui.renderInput(urlHost, {
      value: currentUrl,
      placeholder: "http://localhost:8080",
      className: "font-mono text-[11px]",
      onChange: (val) => {
        currentUrl = val;
      },
      onEnter: (val) => {
        currentUrl = sanitizeHttpUrl(val);
        urlCtrl?.setValue?.(currentUrl);
        iframe.src = currentUrl;
      }
    }) : null;
    if (urlCtrl) previewControllers.push(urlCtrl);
    const reloadHost = root.querySelector("#gl-p-reload-host");
    if (reloadHost) {
      previewControllers.push(
        cs.ui.renderButton(reloadHost, {
          label: "\u21BB",
          title: "\u041E\u0431\u043D\u043E\u0432\u0438\u0442\u044C \u043F\u0440\u0435\u0432\u044C\u044E",
          variant: "secondary",
          size: "xs",
          onClick: () => {
            currentUrl = sanitizeHttpUrl(urlCtrl?.getValue?.() || currentUrl);
            urlCtrl?.setValue?.(currentUrl);
            iframe.src = currentUrl;
          }
        })
      );
    }
    const widgetsHost = root.querySelector("#gl-p-widgets-host");
    if (widgetsHost) {
      previewControllers.push(
        cs.ui.renderButton(widgetsHost, {
          label: "\u{1F9E9} \u0412\u0438\u0434\u0436\u0435\u0442\u044B (Diff)",
          variant: "secondary",
          size: "xs",
          onClick: () => openWidgetsModal()
        })
      );
    }
    const bmHost = root.querySelector("#gl-p-bm-host");
    if (bmHost) {
      previewControllers.push(
        cs.ui.renderButton(bmHost, {
          label: "\u{1F516} Alt+B",
          variant: "secondary",
          size: "xs",
          onClick: () => openBookmarkModal()
        })
      );
    }
    const upHost = root.querySelector("#gl-p-up-host");
    if (upHost) {
      previewControllers.push(
        cs.ui.renderButton(upHost, {
          label: "\u2B06 Update",
          variant: "secondary",
          size: "xs",
          onClick: () => openUpdaterModal()
        })
      );
    }
    const widthHost = root.querySelector("#gl-p-width-host");
    if (widthHost) {
      previewControllers.push(
        cs.ui.renderPillTabs(widthHost, {
          variant: "segmented",
          size: "sm",
          activeId: deviceWidth,
          items: [
            { id: "100%", label: "Full" },
            { id: "1280px", label: "1280" },
            { id: "375px", label: "375" }
          ],
          onChange: (id) => {
            deviceWidth = id || "100%";
            iframe.style.width = deviceWidth;
          }
        })
      );
    }
  }

  // src/index.ts
  var PLUGIN_ID3 = "glance";
  var keydownBound = false;
  async function validateGlanceIncludes() {
    const cs = (typeof window !== "undefined" ? window.ConfigStudio : void 0) || globalThis.ConfigStudio;
    const editor = cs?.getEditor?.();
    const monaco = cs?.getMonaco?.();
    const model = editor?.getModel?.();
    const file = cs?.getActiveFile?.();
    if (!editor || !monaco || !model || !file || !isGlanceFile(file.path || file.name)) return;
    const refs = parseGlanceIncludes(model.getValue());
    if (refs.length === 0) {
      monaco.editor.setModelMarkers(model, "glance-include-linter", []);
      return;
    }
    let existingPaths = /* @__PURE__ */ new Set();
    try {
      const res = await cs.fs.batchRead({ patterns: ["widgets/*.yml", "widgets/*.yaml", "*.yml", "*.yaml"] });
      existingPaths = new Set(Object.keys(res?.files || {}).map((p) => p.replace(/\\/g, "/")));
    } catch (_) {
      return;
    }
    const markers = [];
    for (const r of refs) {
      const normalized = r.path.replace(/^\.\//, "");
      if (!existingPaths.has(normalized)) {
        markers.push({
          startLineNumber: r.line,
          startColumn: r.column,
          endLineNumber: r.line,
          endColumn: r.column + r.path.length,
          message: `Glance $include: \u0444\u0430\u0439\u043B '${r.path}' \u043D\u0435 \u043D\u0430\u0439\u0434\u0435\u043D \u0432 \u0440\u0430\u0431\u043E\u0447\u0435\u043C \u043A\u0430\u0442\u0430\u043B\u043E\u0433\u0435`,
          severity: monaco.MarkerSeverity ? monaco.MarkerSeverity.Warning : 4
        });
      }
    }
    monaco.editor.setModelMarkers(model, "glance-include-linter", markers);
  }
  function registerMonacoCapabilities(cs) {
    const monaco = cs?.getMonaco?.();
    if (!monaco) return;
    const defProvider = {
      provideDefinition: async (model, position) => {
        const lineText = model.getLineContent(position.lineNumber);
        const match = lineText.match(/\$include:\s*["']?([^"'\s#]+)["']?/);
        if (match && cs.openFile) {
          await cs.openFile(match[1].trim(), { line: 1, column: 1, highlight: true });
        }
        return null;
      }
    };
    try {
      monaco.languages.registerDefinitionProvider("yaml", defProvider);
    } catch (_) {
    }
    const editor = cs.getEditor?.();
    if (editor && typeof editor.addAction === "function") {
      editor.addAction({
        id: "glance-add-bookmark-alt-b",
        label: "Glance: \u0414\u043E\u0431\u0430\u0432\u0438\u0442\u044C \u0437\u0430\u043A\u043B\u0430\u0434\u043A\u0443 (Alt+B)",
        keybindings: [monaco.KeyMod.Alt | monaco.KeyCode.KeyB],
        run: () => openBookmarkModal()
      });
    }
  }
  async function extractSelectionToInclude() {
    const cs = (typeof window !== "undefined" ? window.ConfigStudio : void 0) || globalThis.ConfigStudio;
    const editor = cs?.getEditor?.();
    if (!editor) return;
    const selection = editor.getSelection?.();
    const model = editor.getModel?.();
    if (!selection || !model || selection.isEmpty()) {
      cs.showNotification?.("\u0412\u044B\u0434\u0435\u043B\u0438\u0442\u0435 YAML-\u0431\u043B\u043E\u043A \u0432\u0438\u0434\u0436\u0435\u0442\u0430 \u0434\u043B\u044F \u0432\u044B\u043D\u043E\u0441\u0430 \u0432 widgets/*.yml", "info");
      return;
    }
    const blockText = model.getValueInRange(selection);
    const promptMessage = "\u0418\u043C\u044F \u0444\u0430\u0439\u043B\u0430 \u0432\u0438\u0434\u0436\u0435\u0442\u0430 (\u0431\u0435\u0437 .yml):";
    const rawName = typeof cs.ui?.prompt === "function" ? await cs.ui.prompt({
      title: "\u0412\u044B\u043D\u0435\u0441\u0442\u0438 \u0432\u0438\u0434\u0436\u0435\u0442 \u0432 \u0444\u0430\u0439\u043B",
      label: promptMessage,
      defaultValue: "custom-widget",
      placeholder: "custom-widget",
      required: true,
      requiredMessage: "\u0412\u0432\u0435\u0434\u0438\u0442\u0435 \u0438\u043C\u044F \u0444\u0430\u0439\u043B\u0430",
      confirmText: "\u0412\u044B\u043D\u0435\u0441\u0442\u0438",
      cancelText: "\u041E\u0442\u043C\u0435\u043D\u0430",
      validate: (val) => /^[a-z0-9_-]+$/i.test(val.trim()) ? null : "\u0414\u043E\u043F\u0443\u0441\u0442\u0438\u043C\u044B \u0442\u043E\u043B\u044C\u043A\u043E \u043B\u0430\u0442\u0438\u043D\u0441\u043A\u0438\u0435 \u0431\u0443\u043A\u0432\u044B, \u0446\u0438\u0444\u0440\u044B, - \u0438 _"
    }) : window.prompt(promptMessage, "custom-widget");
    const name = rawName?.trim();
    if (!name) return;
    const safeName = name.toLowerCase().replace(/[^a-z0-9_-]/g, "-");
    const relPath = `widgets/${safeName}.yml`;
    await cs.createFile(relPath, blockText);
    const indentMatch = blockText.match(/^(\s*)/);
    const indent = indentMatch ? indentMatch[1] : "          ";
    editor.executeEdits("glance-extract", [{
      range: selection,
      text: `${indent}- $include: ${relPath}`
    }]);
    cs.showNotification?.(`\u0412\u0438\u0434\u0436\u0435\u0442 \u0432\u044B\u043D\u0435\u0441\u0435\u043D \u0432 ${relPath}`, "success");
  }
  function initializePlugin(_manifest) {
    const cs = (typeof window !== "undefined" ? window.ConfigStudio : void 0) || globalThis.ConfigStudio;
    if (!cs) {
      console.warn("[Glance Studio] ConfigStudio API not found.");
      return;
    }
    if (typeof cs.registerOutlineProvider === "function") {
      cs.registerOutlineProvider({ language: "yaml", parse: (c, f) => isGlanceFile(f) ? parseGlanceOutline(c, f) : [] });
    }
    cs.registerToolbarButton?.({
      id: `${_manifest?.id || PLUGIN_ID3}-action`,
      pluginId: _manifest?.id || PLUGIN_ID3,
      label: "Glance Studio",
      title: "Glance Dashboard & Smart Bookmarks Studio",
      icon: "layout-dashboard",
      options: [
        { id: "preview", label: "Glance Split Preview", isDefault: true, onClick: () => toggleGlanceSplitPreview() },
        { id: "widgets", label: "\u041A\u0430\u0442\u0430\u043B\u043E\u0433 Community Widgets (Diff)", onClick: () => openWidgetsModal() },
        { id: "bookmark", label: "\u0414\u043E\u0431\u0430\u0432\u0438\u0442\u044C \u0437\u0430\u043A\u043B\u0430\u0434\u043A\u0443 (Alt+B)", onClick: () => openBookmarkModal() },
        { id: "updater", label: "\u041E\u0431\u043D\u043E\u0432\u0438\u0442\u044C Glance (Baremetal/Docker)", onClick: () => openUpdaterModal() }
      ],
      onClick: () => toggleGlanceSplitPreview()
    });
    cs.registerContextMenu?.({
      id: "glance-add-bookmark-ctx",
      pluginId: PLUGIN_ID3,
      label: "\u{1F516} \u0414\u043E\u0431\u0430\u0432\u0438\u0442\u044C \u0437\u0430\u043A\u043B\u0430\u0434\u043A\u0443 \u0432 Glance (Alt+B)",
      group: "tools",
      shortcut: "Alt+B",
      onClick: () => openBookmarkModal()
    });
    cs.registerContextMenu?.({
      id: "glance-extract-include-ctx",
      pluginId: PLUGIN_ID3,
      label: "\u{1F9E9} \u0412\u044B\u043D\u0435\u0441\u0442\u0438 \u0432\u044B\u0434\u0435\u043B\u0435\u043D\u0438\u0435 \u0432 widgets/$include",
      group: "tools",
      fileMatches: [".yml", ".yaml"],
      onClick: () => extractSelectionToInclude()
    });
    if (typeof window !== "undefined" && !keydownBound) {
      keydownBound = true;
      window.addEventListener("keydown", (e) => {
        if (e.altKey && (e.key === "b" || e.key === "B" || e.code === "KeyB")) {
          e.preventDefault();
          openBookmarkModal();
        }
      });
    }
    cs.onFileSave?.((file) => {
      if (isGlanceFile(file?.path || file?.name)) {
        reloadGlancePreview();
        validateGlanceIncludes();
      }
    });
    cs.onFileOpen?.((file) => {
      if (isGlanceFile(file?.path || file?.name)) {
        setTimeout(validateGlanceIncludes, 150);
      }
    });
    registerMonacoCapabilities(cs);
    console.log("[Glance Studio v1.0.0] Loaded.");
  }
  if (typeof window !== "undefined") {
    initializePlugin();
  }
  return __toCommonJS(index_exports);
})();
