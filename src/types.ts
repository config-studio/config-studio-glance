export interface ExecTarget {
  mode: 'local' | 'ssh' | 'agent';
  hostId?: string;
  agentUrl?: string;
  label: string;
}

export interface ExecOutput {
  exitCode: number;
  stdout: string;
  stderr: string;
  error?: string;
}

export interface GlanceIncludeRef {
  path: string;
  line: number;
  column: number;
}

export interface GlanceDiffLine {
  type: 'same' | 'add' | 'del';
  text: string;
}

export interface CommunityWidgetTemplate {
  id: string;
  name: string;
  category: string;
  description: string;
  yaml: string;
  secrets?: Array<{ envVar: string; label: string; placeholder: string }>;
  sourcePath?: string;
}

export interface DetectedBookmark {
  title: string;
  url: string;
  source: string;
  icon?: string;
}
