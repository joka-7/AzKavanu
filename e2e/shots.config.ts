import { defineConfig, devices } from '@playwright/test';
export default defineConfig({ testDir: '.', retries: 0, reporter: 'list', use: { baseURL: 'http://localhost:4173', serviceWorkers: 'block' }, projects: [{ name: 'phone', use: { ...devices['Pixel 5'] } }] });
