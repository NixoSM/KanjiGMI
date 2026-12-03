import { defineConfig } from 'vitest/config';
import { cloudflareTest, readD1Migrations } from '@cloudflare/vitest-pool-workers';

export default defineConfig(async () => {
  const migrations = await readD1Migrations('migrations');
  return {
    plugins: [
      cloudflareTest({
        wrangler: { configPath: './wrangler.toml' },
        miniflare: { bindings: { TEST_MIGRATIONS: migrations, SALT: 'test-salt' } },
      }),
    ],
    test: { include: ['tests/worker/**/*.test.ts'], setupFiles: ['tests/worker/setup.ts'] },
  };
});
