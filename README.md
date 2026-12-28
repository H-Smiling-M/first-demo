# 星湖手记 · 个人博客

暗色星空主题（微光墨韵绘本风）的 Astro 纯静态博客，零后端。

**当前内容**：两篇《星湖来信》共创手记（这个故事由两个人完成）——霓的那篇已完稿，玲的那篇是占位；作品页站内直玩《星湖来信 · 划痕与潮汐》；关于页占位。

| 页面 | 状态 |
| --- | --- |
| `/` 首页 | 星空 Hero + 最近文章卡 + 作品入口卡（游戏封面） |
| `/blog/` 文章 | 2 篇：《在代码里接住一场未赴的海——《星湖来信》共创手记》（文 / 霓，已完稿）、《〈星湖来信〉创作手记 · 玲》（文 / 玲，占位） |
| `/works/` 作品 | 站内直玩《星湖来信 · 划痕与潮汐》（16:9 iframe + 全屏游玩 + 在线试玩） |
| `/about/` 关于 | 占位（空状态面板） |
| 404 | 暗色星空 404 |

## 本地预览

需要 Node 22+。

```sh
npm install
npm run dev        # 打开 http://localhost:4321
```

打包并预览成品（不带开发工具条）：

```sh
npm run build      # 生成 dist/
npm run preview
```

## 写文章

文章都在 `src/content/blog/`，Markdown 文件：

```md
---
title: "文章标题"
description: "一句话摘要（显示在列表和文章开头）"
pubDate: 2026-12-28
author: "霓"          # 可选，显示为「文 / 霓」
tags: ["星湖来信", "共创手记"]
draft: false
---

正文用 Markdown 写……
```

- **霓的手记**：`note-01-ni.md`（已完稿）
- **玲的手记**：`note-02-ling.md`（占位，把标题、摘要、正文换成你自己的即可；`author: "玲"`）
- 保存后首页、文章列表、文章页、上一篇 / 下一篇会自动更新；`draft: true` 不显示。

## 改成你自己的

| 想改什么 | 改哪里 |
| --- | --- |
| 站名、副标题、简介、昵称、导航、游戏在线链接 | `src/consts.ts` |
| 两篇共创手记 | `src/content/blog/note-01-ni.md`、`note-02-ling.md` |
| 关于页（现在是占位） | `src/pages/about.astro` |
| 作品页标题与介绍文案 | `src/pages/works.astro` |
| 首页 Hero 星空场景、作品入口卡文案 | `src/pages/index.astro` |
| 配色、字体、间距、动效 | `src/styles/global.css` |
| 游戏内容 | 改完游戏源目录后，把 `index.html`、`styles.css`、`js/`、`assets/art/`、`assets/bgm/` 重新拷进 `public/games/starlake/` 再构建（**不要**拷 `assets/raw*`、`tools/`、`*.md`） |

## 目录结构

```text
src/
  consts.ts              站点信息（站名 / 副标题 / 导航 / 游戏链接）
  content.config.ts      文章集合定义（含可选 author 字段）
  content/blog/
    note-01-ni.md        霓的共创手记（完稿）
    note-02-ling.md      玲的共创手记（占位）
  layouts/BaseLayout.astro
  components/            Header / Footer / PostCard
  pages/
    index.astro          首页（星空 Hero + 最近文章 + 作品入口卡）
    blog/index.astro     文章列表
    blog/[id].astro      文章详情
    works.astro          作品页（站内直玩游戏）
    about.astro          关于（占位）
    404.astro
  styles/global.css      全站样式（暗色星空 / 墨纸面板 / 古金细线 / 纸纹）
public/
  favicon.svg
  games/starlake/        《星湖来信》运行时（index.html、styles.css、js/、assets/art、assets/bgm）
```

## 上线到 GitHub Pages

仓库里已经放好自动部署工作流 `.github/workflows/deploy.yml`：推送到 `main` 分支后，GitHub Actions 会自动 `npm ci && npm run build` 并把 `dist/` 发布到 Pages。

### 1. 选仓库名

| 仓库名 | 访问地址 | astro.config.mjs |
| --- | --- | --- |
| `<你的用户名>.github.io`（推荐） | `https://<用户名>.github.io/` | 不用改 |
| 其他任意名字，如 `starlake-notes` | `https://<用户名>.github.io/<仓库名>/` | 取消注释 `site` 与 `base` 两行，填用户名与仓库名 |

站内链接、favicon、游戏 iframe、作品卡封面都已按 `base` 自动适配，只需改 `astro.config.mjs` 这两行。

### 2. 在 GitHub 建仓库

- 登录 github.com → 右上角 `+` → New repository
- Repository name 填上面的仓库名；选 **Public**（私有仓库开 Pages 需要付费计划）
- 不要勾选 Add README / .gitignore / License（保持空仓库）→ Create repository

### 3. 推送（在 `blog` 目录）

```sh
git config user.name "你的名字"
git config user.email "你的GitHub邮箱"
git commit -m "星湖手记：博客与《星湖来信》站内直玩"
git remote add origin https://github.com/<用户名>/<仓库名>.git
git push -u origin main
```

首次 push 会弹出浏览器让登录 GitHub，点授权即可。

### 4. 打开 Pages（只需一次）

仓库 → Settings → Pages → Build and deployment → Source 选 **GitHub Actions**。
之后每次 `git push` 到 `main`，Actions 会自动重新构建发布（约 1–2 分钟）。

### 常见问题

- **页面 404 / 样式丢失**：仓库名不是 `<用户名>.github.io` 却没改 `astro.config.mjs` 的 `site`/`base`。
- **Actions 报 `Get Pages site failed`**：Settings → Pages 的 Source 没选 GitHub Actions。
- **`node_modules/`、`dist/`、`.astro/`**：`.gitignore` 已忽略，不会提交；游戏运行时在 `public/games/starlake/` 会一起发布。
- **自定义域名**：Settings → Pages → Custom domain。
