import { describe, it, expect, beforeEach, afterAll, afterEach, mock } from 'bun:test';
import { join } from 'path';
import { tmpdir, homedir } from 'os';

// Mock the paths module before loading the loader. The mock keeps the full
// 4-export shape because auth/credentials.ts statically imports
// {getCredentialsPath, ensureConfigDir} from this same module, and removing
// them would break bun's named-import validation at module-load time.
const realPaths = {
  getConfigDir: () => join(homedir(), CONFIG_DIR_NAME),
  getConfigPath: () => join(homedir(), CONFIG_DIR_NAME, 'config.json'),
  getCredentialsPath: () => join(homedir(), CONFIG_DIR_NAME, 'credentials.json'),
  ensureConfigDir: async () => {},
};
const CONFIG_DIR_NAME = '.mmx';
const testDir = join(tmpdir(), `mmx-baseurl-test-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`);
const configPath: string = join(testDir, '.mmx', 'config.json');
const configDir: string = join(testDir, '.mmx');

mock.module('../../src/config/paths', () => ({
  getConfigPath: () => configPath,
  getConfigDir: () => configDir,
  getCredentialsPath: () => `${configDir}/credentials.json`,
  ensureConfigDir: async () => {},
}));

const { loadConfig } = await import('../../src/config/loader');
const { mkdirSync, writeFileSync, rmSync } = await import('fs');

const baseFlags = {
  quiet: false,
  verbose: false,
  noColor: true,
  yes: false,
  dryRun: false,
  help: false,
  nonInteractive: true,
  async: false,
} as const;

function writeConfig(body: object | null): void {
  mkdirSync(configDir, { recursive: true });
  if (body === null) return;
  writeFileSync(configPath, JSON.stringify(body));
}

beforeEach(() => {
  delete process.env.MINIMAX_BASE_URL;
  delete process.env.MINIMAX_REGION;
});

afterEach(() => {
  if (testDir) {
    rmSync(testDir, { recursive: true, force: true });
  }
  delete process.env.MINIMAX_BASE_URL;
  delete process.env.MINIMAX_REGION;
});

// Restore the real paths module so subsequent test files (e.g. auth/credentials)
// are not affected by our mock.
afterAll(() => {
  mock.module('../../src/config/paths', () => realPaths);
});

describe('loadConfig — baseUrl source chain', () => {
  it('1. uses file.base_url when set, with no flag or env', () => {
    writeConfig({ base_url: 'https://api.from-file.example' });
    const cfg = loadConfig({ ...baseFlags });
    expect(cfg.baseUrl).toBe('https://api.from-file.example');
  });

  it('2. falls back to REGIONS.global when nothing is set', () => {
    writeConfig({});
    const cfg = loadConfig({ ...baseFlags });
    expect(cfg.baseUrl).toBe('https://api.minimax.io');
  });

  it('3. falls back to REGIONS[region] when region is set in config file', () => {
    writeConfig({ region: 'cn' });
    const cfg = loadConfig({ ...baseFlags });
    expect(cfg.baseUrl).toBe('https://api.minimaxi.com');
  });

  it('4. ignores MINIMAX_BASE_URL env even when file.base_url is missing', () => {
    writeConfig({});
    process.env.MINIMAX_BASE_URL = 'https://api.from-env.example';
    const cfg = loadConfig({ ...baseFlags });
    expect(cfg.baseUrl).toBe('https://api.minimax.io');
  });

  it('5. file.base_url wins over MINIMAX_BASE_URL env', () => {
    writeConfig({ base_url: 'https://api.from-file.example' });
    process.env.MINIMAX_BASE_URL = 'https://api.from-env.example';
    const cfg = loadConfig({ ...baseFlags });
    expect(cfg.baseUrl).toBe('https://api.from-file.example');
  });

  it('6. falls back to REGIONS[region] when region is set via env', () => {
    writeConfig({});
    process.env.MINIMAX_REGION = 'cn';
    const cfg = loadConfig({ ...baseFlags });
    expect(cfg.baseUrl).toBe('https://api.minimaxi.com');
  });

  it('7. ignores malformed file.base_url (not starting with http) and falls back to regions', () => {
    writeConfig({ base_url: 'not-a-url' });
    const cfg = loadConfig({ ...baseFlags });
    expect(cfg.baseUrl).toBe('https://api.minimax.io');
  });
});
