# LumenHUD Studio

**LumenHUD Studio** 是 LumenHUD 配套的 Windows 本地写作与发布应用，基于 Tauri 2 和 Rust。学习笔记保存在 `src/content/notes/`，工作日志保存在 `src/content/logs/`。支持 Markdown 与富文本切换、模板、Markdown 导入、图片管理、三端同步检查和一键发布。发布前会合并远端更新，绝不强推。

![Markdown 分栏编辑](docs/screenshots/editor-markdown.png)
![富文本编辑](docs/screenshots/editor-rich.png)

## 首次使用

1. 将 LumenHUD 框架复制到你自己的 GitHub 仓库，使用 `main` 分支。
2. 安装 [Git for Windows](https://git-scm.com/download/win) 和 Microsoft Edge WebView2。
3. 打开 LumenHUD Studio。默认安装包不包含令牌，首次启动会显示设置向导。填写自己的仓库、站点、Vercel 项目和令牌，然后克隆仓库或选择已有目录。
4. 令牌只保存在 Windows 凭据管理器中（服务名 `dev.lumenhud.studio`）。

![首次启动设置向导](docs/screenshots/setup-wizard.png)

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

## 配置

在应用的「设置与凭据」页面修改，或关闭应用后编辑 `%APPDATA%\lumenhud-studio\settings.json`，参考 [settings.example.json](settings.example.json)。不要在配置文件中保存令牌。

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

## 构建与测试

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

## 高级选项：编译时嵌入令牌

默认构建不嵌入令牌。高级用户可在构建前显式设置 `LUMENHUD_EMBED_GITHUB_TOKEN` 和/或 `LUMENHUD_EMBED_VERCEL_TOKEN`；未设置或为空时生成空数组。

**风险：程序中的混淆不是加密，任何拿到程序的人都能提取令牌。带有令牌的安装包只能自己使用，绝不能分享、上传或公开发布。**

许可证：[MIT](../../LICENSE)。

---

## English

**LumenHUD Studio** is the local Windows writing and publishing app for LumenHUD, built with Tauri 2 and Rust. It manages study notes in `src/content/notes/` and work logs in `src/content/logs/`, with Markdown and rich-text editing, templates, Markdown import, image management, synchronization checks and publishing. It merges remote changes before publishing and never force-pushes.

### First launch

Create your own GitHub repository from this framework using the `main` branch. Install [Git for Windows](https://git-scm.com/download/win) and Microsoft Edge WebView2. Default builds contain no tokens. The first-launch wizard asks for your repository, site settings, Vercel project and tokens, then clones the repository or opens an existing local copy. Tokens are stored only in Windows Credential Manager (`dev.lumenhud.studio`).

**GitHub token:** Open [GitHub fine-grained tokens](https://github.com/settings/personal-access-tokens/new), choose a name, expiration and resource owner, and under **Repository access** select **Only select repositories** → your blog repository. Grant **Contents: Read and write** and **Actions: Read and write** (read-only Metadata is added automatically). Generate the token and paste it into the app.

**Vercel token:** Import your blog into Vercel. Open [Vercel Tokens](https://vercel.com/account/tokens), click **Create**, choose the account or team that owns the project, set an expiration and create the token. Copy it into the app. Find the Project ID and project name in the Vercel project's **Settings → General**. Leave the team ID empty for a personal account; otherwise find it in the team settings.

### Configuration

Use the app's Settings page, or close the app and edit `%APPDATA%\lumenhud-studio\settings.json`. See [settings.example.json](settings.example.json) for placeholders. Replace them with your own values. If your main site is hosted as a GitHub Pages project, include its sub-path in `site_url`. The app can import details from the blog's `src/data/site.json`; edit that file to change what appears on the website.

Frontmatter matches the root `src/content.config.ts` for both collections.

### Build and test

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

### Advanced option: embedding tokens

By default, no tokens are embedded. Unset or empty build variables produce empty arrays. You may explicitly set `LUMENHUD_EMBED_GITHUB_TOKEN` and/or `LUMENHUD_EMBED_VERCEL_TOKEN` before building. **Embedded tokens can be extracted from the binary; obfuscation is not encryption. Never share, upload or publish an installer that contains tokens.**

License: [MIT](../../LICENSE).
