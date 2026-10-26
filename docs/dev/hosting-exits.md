---
title: 托管出口指引（四类出口）
summary: 面向站长的部署出口指南——zip 手动上传、对象存储、托管平台、自托管四条路各写「前置条件 → 步骤 → 常见坑」，全部从 build-output.md 的产物事实出发，不发明未实现的开关
status: living
updated: 2026-10-26
sources:
  - docs/specs/build-output.md
  - docs/specs/skill-commands.md
  - docs/records/2026-10-20-gap-review.md
  - docs/dev/visual-restoration-plan.md
  - docs/dev/wave11-deploy-brief.md
---

# 托管出口指引（四类出口）

> 给站长（懂产品不懂代码）的部署指南。产品**不代部署、不要账号、不产生「已上线」状态**（gap-review §2.4 边界）——你的站点是一堆静态文件（构建产物 `dist/`），把它放到任何「能开静态网站」的地方就完成上线。四条路按「动手最少」排序，从上往下选。

## 0. 先知道产物长什么样

`psb build` 之后，项目里的 `dist/` 目录就是**整个网站**：

- `dist/<语言>/`——每种语言一个目录（如 `zh-CN/`、`en/`），里面是 `index.html`、各页面目录、图片等；**没有服务端程序、没有数据库**，放到任何静态托管都直接能开。
- 里面的链接是**相对链接**（或按 `project.json` 里 `site.basePath` 配置的站根绝对链接）——这正是四条出口都通用的原因。
- `dist/.preview/` 是预览产物（自己看用）、`dist/.staging/`、`dist/.trash/` 是工作目录——**上传时不用管**（见 ① 的 zip：`psb export` 只打包 `dist/` 现状，zip 里的 `build-index.json`、`site-manifest.json` 是给检查工具看的，多传不多事）。
- 「下一步上线」三句话（Studio 发布面板同款口径）：把输出目录上传到任意静态托管（对象存储 / 静态站点服务均可）；绑定自己的域名并配置 HTTPS 证书；用中国大陆节点要先完成 ICP 备案再对外访问。

---

## ① zip 手动上传（最普适，保底出口）

**前置条件**：已构建（`dist/` 存在）；有一个「能上传文件」的地方（网盘挂静态页、虚拟主机、对象存储、服务器均可）。

**步骤**：

1. 在项目目录执行 `psb export --out 站点.zip`——把 `dist/` 原样打包成 zip（不联网、不改项目文件；`dist/` 不存在会直接报 `dist-missing`，先 `psb build`）。
2. 把 zip 传到目标位置，**解压**。zip 里的内容 = `dist/` 的内容，解压出来的目录就是网站根目录。
3. 让目标位置「以解压目录为根开静态网站」（各家都叫「静态网站 / 网站根目录 / 默认文档」，默认文档就是目录里的 `index.html`，无需设置）。
4. 打开 `你的域名/<语言>/`（如 `https://example.com/zh-CN/`）验收——每种语言一个入口。

**常见坑**：

- **解压后多套了一层**：有些面板解压会带出 `站点/` 一层目录，把「网站根」指到有 `zh-CN/` 的那层，别指到 zip 名那层。
- **访问了根路径却是 404 或列表页**：`dist/` 根没有总首页（首页在各语言目录里），入口应是 `/<语言>/`；如果托管支持「默认文档路径」，把根重定向到 `/zh-CN/` 即可。
- **`--out` 的 zip 已存在会直接报错不覆盖**（设计如此）：换个文件名或删掉旧的再导。

## ② 对象存储静态托管（阿里云 OSS / 腾讯云 COS）

**前置条件**：有云账号并建好 Bucket（桶）；已构建或已导出 zip。

**步骤**（两家几乎一致，以 OSS 为例）：

1. Bucket 概览开「**静态页面**」（默认首页填 `index.html`；子目录首页按各家默认即可）。
2. 上传 `dist/` **里面的内容**（不是 `dist` 这层文件夹本身）：把 `zh-CN/`、`en/`、`build-index.json` 等原样传到桶根。用「上传文件夹」或 zip 导入功能都行。
3. （可选）绑定自定义域名 + 开 HTTPS 证书；之后用 `https://你的域名/zh-CN/` 访问。

**常见坑**：

- **上传成 `dist/zh-CN/…`**：多套一层 `dist`，访问路径全变——桶根应该直接能看到 `zh-CN/` 目录。
- **`basePath` 子路径**：如果这个站在你的域名下走子路径（如 `example.com/portfolio/`），要先在 `project.json` 的 `site.basePath` 填 `/portfolio` 再构建；**构建完再改是无效的**（链接是构建期生成的）。不挂子路径就不用管。
- **国内访问**：用大陆地域的桶需要域名备案；不想备案就走 ③/④ 或选境外地域（慢）。
- 私有桶直接外链打不开：静态网站要开「公有读」或走绑定的自定义域名。

## ③ 托管平台（Vercel / Netlify / GitHub Pages）

**前置条件**：能访问对应平台并有账号（国内访问这些平台可能不稳定，属预期）；已构建。

**步骤**：

1. **Vercel / Netlify**：最省事是「拖拽部署」——把 `dist/` **里面的内容**打包成 zip 拖到 New Project / Deploy manually 入口，直接发布。要长期跟项目走也可以连 Git 仓库、框架选「Other / 无」、输出目录填 `dist`（产物在本地构建好推上去，平台不再构建）。
2. **GitHub Pages**：把 `dist/` 里的内容推到一个仓库（或 `gh-pages` 分支），仓库 Settings → Pages 选该来源；默认入口 `https://用户名.github.io/仓库名/<语言>/`。
3. （可选）绑自定义域名 + 平台自带 HTTPS。

**常见坑**：

- **GitHub Pages 走子路径**（`/仓库名/`）：等价于 `basePath=/仓库名`——构建前在 `project.json` 的 `site.basePath` 填 `/仓库名`，否则站内链接会指向根路径而 404。Vercel/Netlify 默认给根域名，无此问题。
- **只上传了 `index.html` 一个文件**：页面、图片（`assets/`）都在 `dist/<语言>/` 下面，要整个 `dist/` 内容一起传。
- 平台自动构建（框架预设）不要选：本项目没有平台侧构建步骤，产物在本地 `dist/`，直接当静态内容部署即可。

## ④ 自托管（NAS / 自己的服务器）

**前置条件**：有一台能跑「静态文件服务」的机器（Nginx、Caddy、NAS 的 Web 服务、`python -m http.server` 都算）；已构建或已导出 zip。

**步骤**：

1. 把 `dist/` 的内容拷到服务器某目录（如 `/var/www/mysite`）；zip 上传后解压到该目录。
2. 静态服务把「根」指到该目录。Nginx 最小配置：
   ```nginx
   server {
     listen 80;
     server_name example.com;
     root /var/www/mysite;   # 这层目录里能看到 zh-CN/
     index index.html;
   }
   ```
   Caddy 更短：`example.com { root * /var/www/mysite; file_server }`。
3. 打开 `http://服务器/<语言>/` 验收；公网访问配域名 + HTTPS 证书。

**常见坑**：

- **`root` 指错层**：`root` 那层要能直接看到 `zh-CN/` 目录；指到 zip 名那层就 404。
- **子路径部署**：挂在 `example.com/blog/` 下 = `basePath=/blog`，同样**构建前**填 `project.json`；或者给该子路径单独一个 server 块当根。
- **目录列表能被翻**：有些默认配置会列出目录，静态服务里关掉 `autoindex`（Nginx）/ 用显式 file_server。

---

## 附：怎么选

| 场景 | 推荐 |
| --- | --- |
| 完全不想折腾、有一块网盘/虚拟主机 | ① zip |
| 国内访问优先、已有云账号 | ② OSS/COS（备案后） |
| 境外访问优先、想要免费 HTTPS | ③ Vercel/Netlify |
| 有 NAS / 服务器，一切自己来 | ④ 自托管 |

四条路的前提都只有两个：**构建产物是静态的**、**链接按相对或 basePath 生成**（build-output.md §8）——这就是「一个产物、多个出口」的全部秘密。平台 API 集成式的自动部署不在本指引范围（等真实用户反馈再排期）。
