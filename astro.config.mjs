// @ts-check
import { defineConfig } from "astro/config";

// 部署路径 base：
// - GitHub Pages 项目站点（默认）：/first-demo/ → https://h-smiling-m.github.io/first-demo/
// - 根域名平台（Cloudflare Pages / EdgeOne Pages / 自有域名等）：
//   在平台的环境变量里加 BASE_PATH=/ ，构建时会自动改成根路径。
const base = process.env.BASE_PATH || "/first-demo/";

export default defineConfig({
  site: process.env.SITE_URL || "https://h-smiling-m.github.io",
  base,
});
