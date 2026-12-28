// @ts-check
import { defineConfig } from "astro/config";

// 部署路径 base：
// - GitHub Pages 项目站点（默认）：/first-demo/ → https://h-smiling-m.github.io/first-demo/
// - Cloudflare（Workers Builds / Pages）等根域名平台：自动使用 "/"
//   （也可在平台设置环境变量 BASE_PATH=/ 手动覆盖）
const isRootHost =
  process.env.BASE_PATH === "/" ||
  process.env.WORKERS_CI === "1" ||
  process.env.CF_PAGES === "1";
const base = isRootHost ? "/" : process.env.BASE_PATH || "/first-demo/";

export default defineConfig({
  site: process.env.SITE_URL || "https://h-smiling-m.github.io",
  base,
});
