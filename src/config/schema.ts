export const REGIONS = {
  global: 'https://api.minimax.io',
  cn: 'https://api.minimaxi.com',
} as const;

export const DOCS_HOSTS = {
  global: 'https://platform.minimax.io',
  cn: 'https://platform.minimaxi.com',
} as const;

export type Region = keyof typeof REGIONS;

export interface ConfigFile {
  api_key?: string;
  region?: Region;
  base_url?: string;
  output?: 'text' | 'json';
  timeout?: number;
}

const VALID_REGIONS = new Set<string>(['global', 'cn']);
const VALID_OUTPUTS = new Set<string>(['text', 'json']);

function parseHttpUrl(v: unknown): string | undefined {
  return typeof v === 'string' && v.startsWith('http') ? v : undefined;
}

export function parseConfigFile(raw: unknown): ConfigFile {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return {};
  const obj = raw as Record<string, unknown>;
  const out: ConfigFile = {};

  if (typeof obj.api_key === 'string') out.api_key = obj.api_key;
  if (typeof obj.region === 'string' && VALID_REGIONS.has(obj.region)) out.region = obj.region as Region;

  // Promote oauth.resource_url to base_url so the loader sees one file source per tier.
  const baseUrl = parseHttpUrl(obj.base_url);
  if (baseUrl !== undefined) {
    out.base_url = baseUrl;
  } else {
    const oauth = obj.oauth;
    if (oauth && typeof oauth === 'object' && !Array.isArray(oauth)) {
      const oauthUrl = parseHttpUrl((oauth as Record<string, unknown>).resource_url);
      if (oauthUrl !== undefined) out.base_url = oauthUrl;
    }
  }

  if (typeof obj.output === 'string' && VALID_OUTPUTS.has(obj.output)) out.output = obj.output as ConfigFile['output'];
  if (typeof obj.timeout === 'number' && obj.timeout > 0) out.timeout = obj.timeout;

  return out;
}

export interface Config {
  apiKey?: string;
  fileApiKey?: string;
  fileRegion?: Region;
  configPath?: string;
  region: Region;
  baseUrl: string;
  output: 'text' | 'json';
  timeout: number;
  verbose: boolean;
  quiet: boolean;
  noColor: boolean;
  yes: boolean;
  dryRun: boolean;
  nonInteractive: boolean;
  async: boolean;
  needsRegionDetection?: boolean;
}
