import { defineConfig } from 'astro/config';

const site = process.env.SITE_URL || process.env.URL || 'https://prismarift.com';

export default defineConfig({
  site,
  trailingSlash: 'always',
});
