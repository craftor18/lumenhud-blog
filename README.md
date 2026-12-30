# LumenHUD

科幻悬浮面板（HUD）风格的 **学习笔记 + 工作日志** 静态博客框架，基于 Astro。配套的本地管理应用 **LumenHUD Studio** 位于 `apps/studio/`。

> A sci-fi floating-panel (HUD) static blog framework for study notes and work logs, built with Astro. The companion local management app, **LumenHUD Studio**, lives in `apps/studio/`.

![首页截图](docs/screenshots/home.png)

## ✨ 特性 / Features

| | |
| --- | --- |
| 写作 | Markdown / MDX、Shiki 双主题代码高亮、KaTeX 数学公式、GFM 表格 / 任务列表 / 脚注、`<Callout>` 提示框 |
| 页面 | 首页、学习笔记、工作日志、归档、分类、标签、每日快报、访客地图、友链留言、随机一篇、关于、RSS、Sitemap |
| 搜索 | Pagefind 构建时生成索引，纯静态全文搜索 |
| 风格 | 原创的科幻悬浮面板 / HUD 界面：六种配色场景、数据粒子、开机动画、点击光环、导航光球、深浅色切换 |
| 配置 | 站点名、作者、域名、子路径等都集中在 `src/data/site.json` |
| 部署 | GitHub Pages 与 Vercel，纯静态输出 |

所有装饰图形（标志、头像、横幅、背景格阵、导航光球）都是本项目原创的 CSS / SVG 几何图形，不含任何第三方图片或角色素材。你可以换成**自己拥有或有权使用**的图片，方法见下文「自定义图片」。

## 🚀 快速开始 / Quick start

需要 Node.js 22.12 或更高版本。

```bash
npm ci
npm run dev      # 本地预览 http://localhost:4321
npm run build    # 类型检查 + 构建 + 生成搜索索引，输出到 dist/
npm run preview  # 预览构建结果
```

## ⚙️ 配置 / Configuration

集中配置文件：`src/data/site.json`

| 字段 | 含义 |
| --- | --- |
| `title` / `titleEn` | 站点名 / 英文副标题 |
| `author` | 作者（也可用 `src/data/profile.json` 的 `name`） |
| `url` | 正式站点地址，例如 `https://example.com`；构建时可用环境变量 `SITE_URL` 覆盖 |
| `basePath` | 子路径，默认 `/`；构建时可用环境变量 `BASE_PATH` 覆盖 |
| `subtitle` / `description` / `since` | 副标题、站点描述、建站日期 |
| `github` / `email` | 侧栏与页脚链接 |
| `hero` / `announcement` / `signals` | 首页横幅文字、公告栏、首页信号面板 |
| `theme` | 默认场景、开机动画、点击光环、粒子开关 |
| `scenes` | 每个场景可选的自定义头像 / 横幅图片路径（默认留空，使用原创几何图形） |
| `guideImage` | 左下角导航光球的自定义图片（默认留空） |
| `friends` | 友链与留言入口 |
| `visitorMap` | 访客地图说明与可选的第三方统计 ID |
| `nav` | 导航文字、显示与排序 |

头像与个人简介在 `src/data/profile.json`。

文章放在 `src/content/notes/`（学习笔记）和 `src/content/logs/`（工作日志），支持 `.md` 与 `.mdx`。仓库里附带 2 篇示例笔记和 1 篇示例日志，可以直接删除。

### 自定义图片 / Custom images

- 头像：把图片放进 `src/assets/avatar/`，并在 `src/data/profile.json` 的 `avatar` 填写路径。
- 场景横幅 / 场景头像 / 导航光球：把图片放进 `public/images/`，在 `site.json` 的 `scenes.<场景>.banner`、`scenes.<场景>.avatar`、`guideImage` 填写如 `/images/my-banner.jpg`。
- 请只使用你自己创作、已获授权或许可证允许使用的图片。

## 📄 GitHub Pages 部署

1. 把本仓库推送到你的 GitHub 账号。
2. 仓库 **Settings → Pages → Build and deployment → Source** 选择 **GitHub Actions**。
3. 推送到 `main` 后，`.github/workflows/deploy-pages.yml` 会自动构建并发布。
   - 项目站（仓库名不是 `<用户名>.github.io`）：自动使用 `/<仓库名>/` 作为子路径，地址为 `https://<用户名>.github.io/<仓库名>/`。
   - 用户站（仓库名为 `<用户名>.github.io`）：自动使用根路径 `/`。
4. 本地模拟子路径构建：

```bash
BASE_PATH=/lumenhud-blog/ SITE_URL=https://example.github.io npm run build
```

## ▲ Vercel 部署

1. 在 Vercel 新建项目并导入本仓库。`vercel.json` 已配置框架、构建命令、输出目录、缓存与安全响应头。
2. 构建命令 `npm run build`，输出目录 `dist`，安装命令 `npm ci`。
3. 在 `src/data/site.json` 把 `url` 改成你的 Vercel 地址或自定义域名（或在 Vercel 环境变量里设置 `SITE_URL`）。
4. 自定义域名：Vercel 项目 **Settings → Domains** 添加域名，再按 Vercel 给出的记录到你的 DNS 服务商处配置。
5. 自动部署二选一：
   - **推荐**：Vercel 项目连接 GitHub 仓库，每次 push 自动部署。
   - 或者使用 `.github/workflows/deploy-vercel.yml`：在 GitHub 仓库 Secrets 中设置 `VERCEL_TOKEN`、`VERCEL_ORG_ID`、`VERCEL_PROJECT_ID`。未设置时该工作流会跳过。

| 部署方式 | `basePath` / `BASE_PATH` | `url` / `SITE_URL` |
| --- | --- | --- |
| Vercel / 自定义域名 | 不设置（`/`） | 你的站点地址 |
| GitHub Pages 项目站 | 工作流自动设为 `/<仓库名>/` | `https://<用户名>.github.io` |
| GitHub Pages 用户站 | 工作流自动设为 `/` | `https://<用户名>.github.io` |

## 📡 每日快报（可选，默认关闭）

`.github/workflows/daily-digest.yml` 可以每天收集 10 条生物信息学公开条目（bioRxiv、Nature 的公开 RSS，不足时用 bioRxiv 公开 API 补足），整份替换 `src/data/daily-digest.json`。**默认不会定时运行。**

启用方法（二选一）：

1. 仓库 **Settings → Secrets and variables → Actions → Variables** 新建变量 `ENABLE_DAILY_DIGEST`，值为 `true`。之后每天的定时任务才会执行。
2. 在 **Actions** 页面选择该工作流，点 **Run workflow** 手动运行一次。

不启用时，`/daily/` 页面显示仓库里附带的示例数据。

## 🔗 Notion 同步（可选）

`scripts/notion-sync.mjs` 可以把 Notion 数据库里的文章同步为 Markdown。复制 `.env.example` 为 `.env`，填写 `NOTION_TOKEN` 与 `NOTION_DATABASE_ID`，然后运行 `npm run notion:sync`。未设置时会直接跳过。**不要提交 `.env`。**

## 🗂️ 目录结构 / Structure

```text
.
├── astro.config.mjs          Astro 配置（站点地址、base、Markdown 插件）
├── vercel.json               Vercel 构建与响应头
├── src/
│   ├── site.config.ts        读取并整理 site.json
│   ├── data/site.json        集中配置：站点名、作者、域名、子路径等
│   ├── data/profile.json     头像与个人简介
│   ├── data/daily-digest.json 每日快报数据（示例）
│   ├── content/notes/        学习笔记（Markdown / MDX）
│   ├── content/logs/         工作日志
│   ├── components/ layouts/ pages/ styles/ utils/
│   └── assets/avatar/        头像
├── public/                   图标、og 图等静态文件
├── scripts/                  每日快报收集、base 路径、校验脚本
├── .github/workflows/        Pages / Vercel 部署、每日快报（可选）
├── docs/screenshots/         截图
└── apps/studio/              LumenHUD Studio 本地管理应用
```

## 🖥️ 本地管理应用：LumenHUD Studio

**LumenHUD Studio** 是 LumenHUD 配套的 Windows 本地写作与发布应用，基于 Tauri 2 和 Rust。学习笔记保存在 `src/content/notes/`，工作日志保存在 `src/content/logs/`。支持 Markdown 与富文本切换、模板、Markdown 导入、图片管理、三端同步检查和一键发布。发布前会合并远端更新，绝不强推。

![Markdown 分栏编辑](apps/studio/docs/screenshots/editor-markdown.png)
![富文本编辑](apps/studio/docs/screenshots/editor-rich.png)

### 首次使用

1. 将 LumenHUD 框架复制到你自己的 GitHub 仓库，使用 `main` 分支。
2. 安装 [Git for Windows](https://git-scm.com/download/win) 和 Microsoft Edge WebView2。
3. 打开 LumenHUD Studio。默认安装包不包含令牌，首次启动会显示设置向导。填写自己的仓库、站点、Vercel 项目和令牌，然后克隆仓库或选择已有目录。
4. 令牌只保存在 Windows 凭据管理器中（服务名 `dev.lumenhud.studio`）。

![首次启动设置向导](apps/studio/docs/screenshots/setup-wizard.png)

### 创建 GitHub 令牌

1. 打开 [GitHub Fine-grained tokens](https://github.com/settings/personal-access-tokens/new)。
2. 填写名称和有效期，选择博客所属的 Resource owner。
3. **Repository access** 选择 **Only select repositories**，只授权自己的博客仓库。
4. 将 **Contents** 和 **Actions** 设为 **Read and write**。Metadata 只读权限会自动添加。
5. 点击 **Generate token**，复制令牌并填入应用。令牌过期后重新创建。

### 创建 Vercel 令牌

1. 在 Vercel 导入你的博客仓库并创建项目。
2. 打开 [Vercel Tokens](https://vercel.com/account/tokens)，点击 **Create**。
3. 填写名称，**Scope** 选择博客项目所在的账户或团队（尽量选择最小范围），设置有效期并创建。
4. 复制令牌填入应用。在 Vercel 项目的 **Settings → General** 查看 Project ID 和项目名称。个人账户的团队 ID 留空；团队项目可在团队设置中查看 Team ID。

令牌泄露后，请立即在对应平台撤销并创建新令牌。

### 配置

在应用的「设置与凭据」页面修改，或关闭应用后编辑 `%APPDATA%\lumenhud-studio\settings.json`，参考 [settings.example.json](apps/studio/settings.example.json)。不要在配置文件中保存令牌。

| 配置项 | 默认值 |
| --- | --- |
| `repo_owner` / `repo_name` | `your-username` / `lumenhud-blog` |
| `clone_dir_name`（「文档」下的克隆目录） | `lumenhud-blog` |
| `site_title` / `site_url` | `LumenHUD` / `https://example.com` |
| `github_pages_url` | `https://your-username.github.io/lumenhud-blog` |
| `git_author_name` / `git_author_email` | `示例作者` / 空 |
| `vercel_project_id` / `vercel_project_name` | `prj_YOUR_PROJECT_ID` / `lumenhud-blog` |
| `vercel_team_id` | 空（个人账户） |

主站点若使用 GitHub Pages 项目站，请将 `site_url` 设置为包含子路径的完整地址。设置页可从本地博客的 `src/data/site.json` 读取站点信息；网站本身展示的内容仍由该文件决定。切换远程仓库时，请选择对应的本地克隆。

文章字段与根目录 `src/content.config.ts` 一致。两个集合都支持 `.md` 和 `.mdx`，以及 `title`、`description`、`pubDate`/`date`、`updatedDate`、`category`/`categories`、`tags`、`draft`、`pinned`、`sample`、`mood`、`hours`、`source`。日期支持 `YYYY-MM-DD` 和 ISO 8601 时间。

### 构建与测试

需要 Node.js 22.12+ 和稳定版 Rust。Windows 本机构建还需 Visual Studio C++ Build Tools 和 WebView2：

~~~powershell
cd apps/studio
npm ci
npm run tauri build -- --bundles nsis
~~~

Linux 交叉编译 Windows 版本，需先安装 LLVM/Clang 和 NSIS（makensis）：

~~~bash
rustup target add x86_64-pc-windows-msvc
cargo install --locked cargo-xwin
cd apps/studio
npm ci
cargo test -p blog-studio-core
npm test
npm run build:win
~~~

交叉编译的安装包位于 `target/x86_64-pc-windows-msvc/release/bundle/nsis/`，Windows 本机构建位于 `target/release/bundle/nsis/`。不要提交安装包。修改 `src-editor/` 后运行 `npm run build:editor`。

### 高级选项：编译时嵌入令牌

默认构建不嵌入令牌。高级用户可在构建前显式设置 `LUMENHUD_EMBED_GITHUB_TOKEN` 和/或 `LUMENHUD_EMBED_VERCEL_TOKEN`；未设置或为空时生成空数组。

**风险：程序中的混淆不是加密，任何拿到程序的人都能提取令牌。带有令牌的安装包只能自己使用，绝不能分享、上传或公开发布。**

## 📜 许可 / License

代码以 [MIT](LICENSE) 许可证发布。示例文章内容同样可以自由使用。

---

## English

**LumenHUD** is a static blog framework for study notes and work logs, built with Astro, Pagefind and KaTeX. Its interface is an original sci-fi floating-panel / HUD design. Every decorative graphic is original CSS/SVG geometry; no third-party artwork is included. You may replace them with images you own or are licensed to use.

### Quick start

Requires Node.js 22.12+.

```bash
npm ci
npm run dev
npm run build
```

### Configuration

Edit `src/data/site.json`: `title`, `author`, `url` (site address), `basePath` (sub-path, default `/`), navigation, theme and more. `SITE_URL` and `BASE_PATH` environment variables override `url` and `basePath` at build time. Avatar and bio live in `src/data/profile.json`. Posts go in `src/content/notes/` and `src/content/logs/`.

### Deploy to GitHub Pages

1. Push this repository to GitHub.
2. **Settings → Pages → Source**: choose **GitHub Actions**.
3. Push to `main`. `.github/workflows/deploy-pages.yml` builds and deploys. Project sites automatically use `/<repo>/` as the base path; a `<user>.github.io` repository uses `/`.

### Deploy to Vercel

1. Import the repository in Vercel (`vercel.json` is included). Build command `npm run build`, output `dist`.
2. Set `url` in `src/data/site.json` (or `SITE_URL`) to your domain.
3. Either connect the repository in Vercel (recommended), or use `.github/workflows/deploy-vercel.yml` with the secrets `VERCEL_TOKEN`, `VERCEL_ORG_ID` and `VERCEL_PROJECT_ID`.

### Daily digest (optional, off by default)

Set the repository Actions variable `ENABLE_DAILY_DIGEST=true` to let the scheduled workflow update `src/data/daily-digest.json` daily, or run the workflow manually from the Actions tab.

### LumenHUD Studio desktop app

**LumenHUD Studio** is the local Windows writing and publishing app for LumenHUD, built with Tauri 2 and Rust. It manages study notes in `src/content/notes/` and work logs in `src/content/logs/`, with Markdown and rich-text editing, templates, Markdown import, image management, synchronization checks and publishing. It merges remote changes before publishing and never force-pushes.

![LumenHUD Studio: Markdown editor](apps/studio/docs/screenshots/editor-markdown.png)

![LumenHUD Studio: rich-text editor](apps/studio/docs/screenshots/editor-rich.png)

#### First launch

Create your own GitHub repository from this framework using the `main` branch. Install [Git for Windows](https://git-scm.com/download/win) and Microsoft Edge WebView2. Default builds contain no tokens. The first-launch wizard asks for your repository, site settings, Vercel project and tokens, then clones the repository or opens an existing local copy. Tokens are stored only in Windows Credential Manager (`dev.lumenhud.studio`).

**GitHub token:** Open [GitHub fine-grained tokens](https://github.com/settings/personal-access-tokens/new), choose a name, expiration and resource owner, and under **Repository access** select **Only select repositories** → your blog repository. Grant **Contents: Read and write** and **Actions: Read and write** (read-only Metadata is added automatically). Generate the token and paste it into the app.

**Vercel token:** Import your blog into Vercel. Open [Vercel Tokens](https://vercel.com/account/tokens), click **Create**, choose the account or team that owns the project, set an expiration and create the token. Copy it into the app. Find the Project ID and project name in the Vercel project's **Settings → General**. Leave the team ID empty for a personal account; otherwise find it in the team settings.

#### Configuration

Use the app's Settings page, or close the app and edit `%APPDATA%\lumenhud-studio\settings.json`. See [settings.example.json](apps/studio/settings.example.json) for placeholders. Replace them with your own values. If your main site is hosted as a GitHub Pages project, include its sub-path in `site_url`. The app can import details from the blog's `src/data/site.json`; edit that file to change what appears on the website.

Frontmatter matches the root `src/content.config.ts` for both collections.

#### Build and test

Requires Node.js 22.12+ and stable Rust.

On Windows, with Visual Studio C++ Build Tools and WebView2:

~~~powershell
cd apps/studio
npm ci
npm run tauri build -- --bundles nsis
~~~

Cross-compiling from Linux requires LLVM/Clang and NSIS (`makensis`):

~~~bash
rustup target add x86_64-pc-windows-msvc
cargo install --locked cargo-xwin
cd apps/studio
npm ci
cargo test -p blog-studio-core
npm test
npm run build:win
~~~

Do not commit installers or build output. Run `npm run build:editor` after changing `src-editor/`.

#### Advanced option: embedding tokens

By default, no tokens are embedded. Unset or empty build variables produce empty arrays. You may explicitly set `LUMENHUD_EMBED_GITHUB_TOKEN` and/or `LUMENHUD_EMBED_VERCEL_TOKEN` before building. **Embedded tokens can be extracted from the binary; obfuscation is not encryption. Never share, upload or publish an installer that contains tokens.**

### License

[MIT](LICENSE)
