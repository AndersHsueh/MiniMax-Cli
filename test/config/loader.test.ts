import { describe, it, expect, beforeEach, afterEach, mock } from 'bun:test';
import { mkdtempSync, rmSync, writeFileSync, mkdirSync } from 'fs';
import { tmpdir } from 'os';
import { join } from 'path';
import { REGIONS } from '../../src/config/schema';
import type { GlobalFlags } from '../../src/types/flags';

const ENV_KEYS = [
  'MINIMAX_BASE_URL',
  'MINIMAX_REGION',
  'MINIMAX_OUTPUT',
  'MINIMAX_TIMEOUT',
  'MINIMAX_VERBOSE',
  'NO_COLOR',
] as const;

interface Harness {
  loadConfig: typeof import('../../src/config/loader').loadConfig;
  getStoredPath: () => string;
  writeConfig: (data: Record<string, unknown>) => void;
  cleanup: () => void;
}

function baseFlags(overrides: Partial<GlobalFlags> = {}): GlobalFlags {
  return {
    quiet: false,
    verbose: false,
    noColor: false,
    yes: false,
    dryRun: false,
    help: false,
    nonInteractive: false,
    async: false,
    ...overrides,
  };
}

function setupHarness(): Harness {
  const home = mkdtempSync(join(tmpdir(), 'mmx-loader-test-'));
  const configDir = join(home, '.mmx');
  mkdirSync(configDir, { recursive: true });
  const configPath = join(configDir, 'config.json');

  // loader.ts / auth/credentials.ts use static named imports of { getConfigPath,
  // ensureConfigDir, getCredentialsPath } from this module; the mock MUST export the
  // same shape or `import { ... } from '../config/paths'` fails at module-load.
  mock.module('../../src/config/paths', () => ({
    getConfigPath: () => configPath,
    getConfigDir: () => configDir,
    getCredentialsPath: () => join(configDir, 'credentials.json'),
    ensureConfigDir: async () => {
      mkdirSync(configDir, { recursive: true, mode: 0o700 });
    },
  }));

  // Defer import until after mock is set up
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const loader = require('../../src/config/loader') as typeof import('../../src/config/loader');
  const writeConfig = (data: Record<string, unknown>): void => {
    writeFileSync(configPath, JSON.stringify(data, null, 2));
  };

  return {
    loadConfig: loader.loadConfig,
    getStoredPath: () => configPath,
    writeConfig,
    cleanup: () => {
      rmSync(home, { recursive: true, force: true });
    },
  };
}

function clearEnv(): void {
  for (const key of ENV_KEYS) {
    delete process.env[key];
  }
}

describe('loadConfig precedence (flag > file > env > default)', () => {
  let harness: Harness;

  beforeEach(() => {
    clearEnv();
    harness = setupHarness();
  });

  afterEach(() => {
    harness.cleanup();
  });

  describe('baseUrl', () => {
    it('flag beats file', () => {
      harness.writeConfig({ base_url: 'https://from-file.test' });
      const config = harness.loadConfig(baseFlags({ baseUrl: 'https://from-flag.test' }));
      expect(config.baseUrl).toBe('https://from-flag.test');
    });

    it('file.base_url beats env', () => {
      process.env.MINIMAX_BASE_URL = 'https://from-env.test';
      harness.writeConfig({ base_url: 'https://from-file.test' });
      const config = harness.loadConfig(baseFlags());
      expect(config.baseUrl).toBe('https://from-file.test');
    });

    it('file.oauth.resource_url beats env', () => {
      process.env.MINIMAX_BASE_URL = 'https://from-env.test';
      harness.writeConfig({
        oauth: { resource_url: 'https://from-oauth.test' },
      });
      const config = harness.loadConfig(baseFlags());
      expect(config.baseUrl).toBe('https://from-oauth.test');
    });

    it('file.base_url beats file.oauth.resource_url', () => {
      harness.writeConfig({
        base_url: 'https://from-base-url.test',
        oauth: { resource_url: 'https://from-oauth.test' },
      });
      const config = harness.loadConfig(baseFlags());
      expect(config.baseUrl).toBe('https://from-base-url.test');
    });

    it('env beats default REGIONS[region]', () => {
      process.env.MINIMAX_BASE_URL = 'https://from-env.test';
      const config = harness.loadConfig(baseFlags({ region: 'global' }));
      expect(config.baseUrl).toBe('https://from-env.test');
    });

    it('falls back to REGIONS[region] when nothing else is set', () => {
      const config = harness.loadConfig(baseFlags({ region: 'cn' }));
      expect(config.baseUrl).toBe(REGIONS.cn);
    });
  });

  describe('region', () => {
    it('flag beats file', () => {
      harness.writeConfig({ region: 'cn' });
      const config = harness.loadConfig(baseFlags({ region: 'global' }));
      expect(config.region).toBe('global');
    });

    it('file beats env', () => {
      process.env.MINIMAX_REGION = 'cn';
      harness.writeConfig({ region: 'global' });
      const config = harness.loadConfig(baseFlags());
      expect(config.region).toBe('global');
    });

    it('env beats default when no flag or file', () => {
      process.env.MINIMAX_REGION = 'cn';
      const config = harness.loadConfig(baseFlags());
      expect(config.region).toBe('cn');
    });

    it('defaults to global when nothing else is set', () => {
      const config = harness.loadConfig(baseFlags());
      expect(config.region).toBe('global');
    });
  });

  describe('output', () => {
    it('flag beats file', () => {
      harness.writeConfig({ output: 'json' });
      const config = harness.loadConfig(baseFlags({ output: 'text' }));
      expect(config.output).toBe('text');
    });

    it('file beats env', () => {
      process.env.MINIMAX_OUTPUT = 'json';
      harness.writeConfig({ output: 'text' });
      const config = harness.loadConfig(baseFlags());
      expect(config.output).toBe('text');
    });

    it('env applies when no flag or file', () => {
      process.env.MINIMAX_OUTPUT = 'json';
      const config = harness.loadConfig(baseFlags());
      expect(config.output).toBe('json');
    });

    it('falls back to default when nothing else is set', () => {
      const config = harness.loadConfig(baseFlags());
      // In non-TTY test env, detectOutputFormat returns 'json' as default
      expect(['text', 'json']).toContain(config.output);
    });
  });

  describe('timeout', () => {
    it('flag beats file', () => {
      harness.writeConfig({ timeout: 100 });
      const config = harness.loadConfig(baseFlags({ timeout: 50 }));
      expect(config.timeout).toBe(50);
    });

    it('file beats env', () => {
      process.env.MINIMAX_TIMEOUT = '100';
      harness.writeConfig({ timeout: 200 });
      const config = harness.loadConfig(baseFlags());
      expect(config.timeout).toBe(200);
    });

    it('env is skipped when invalid (existing validation preserved)', () => {
      process.env.MINIMAX_TIMEOUT = 'not-a-number';
      const config = harness.loadConfig(baseFlags());
      expect(config.timeout).toBe(300);
    });

    it('defaults to 300 when nothing else is set', () => {
      const config = harness.loadConfig(baseFlags());
      expect(config.timeout).toBe(300);
    });
  });
});
