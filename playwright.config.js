// Automatic tests. Run with: npm test
// Each test runs twice: in Chromium (like Chrome) and WebKit (like Safari).

import { defineConfig, devices } from "@playwright/test";

export default defineConfig({
  testDir: "tests",
  // Guides (wizards) are turned off for tests, except where a test turns
  // them on to test the guides themselves.
  use: { baseURL: "http://localhost:5199", storageState: "tests/fixtures/storage.json" },
  projects: [
    { name: "chromium", use: { ...devices["Desktop Chrome"] } },
    { name: "webkit", use: { ...devices["Desktop Safari"] } },
  ],
  webServer: [
    {
      command: "npx vite --port 5199 --strictPort --bypass-lock",
      url: "http://localhost:5199",
      reuseExistingServer: true,
    },
    // The built app (npm run build), for the offline test: the service
    // worker only runs in the built app.
    {
      command: "npx vite build --logLevel error && npx vite preview --port 5198 --strictPort",
      url: "http://localhost:5198",
      reuseExistingServer: true,
    },
  ],
});
