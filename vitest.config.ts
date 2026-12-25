import { configDefaults, defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    exclude: [...configDefaults.exclude, "**/dist/**", "**/.next/**"],
    globalSetup: ["apps/api/src/db/global-setup.test-helper.ts"],
  },
});
