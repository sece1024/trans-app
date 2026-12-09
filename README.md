# Trans App

一个用于在局域网内共享文本、图片和文件的应用程序。

## 功能特性

- 📁 **文件共享**：上传、下载、删除文件
- 🖼️ **图片共享**：上传、查看、下载、删除图片
- 📋 **剪贴板同步**：在不同设备间同步文本内容（SSE 实时推送，变更即时刷新）
- 🏷️ **剪贴板分类**：可为条目设置分类、按分类筛选，并自动建议 `torrent` / `Link`
- 🌐 **局域网访问**：支持局域网内多设备访问
- 🎨 **多主题切换**：支持亮色、暗色、森林、日落、海洋五种主题

## 技术栈

| 层 | 技术 |
|---|---|
| 前端 | React 19、React Router 7、Framer Motion、Vite |
| 后端 | Express.js、Multer、bun:sqlite、SSE 实时推送 |
| 打包 | Bun compile（内置交叉编译） |

## 项目结构

```
trans-app/
├── frontend/                  # React 前端
│   ├── test/                  # 前端测试（Vitest）
│   └── src/
│       ├── api/client.js      # 统一 fetch 封装
│       ├── pages/             # 页面组件（FileUpload、ImageUpload、SharedClipboard、NotFound）
│       ├── components/        # 通用组件（UploadZone、Toast、ThemePicker、ResourceGrid、CategoryField…）
│       ├── hooks/             # 列表逻辑（usePaginatedList 分页、useResourceList 资源列表）
│       ├── context/           # ToastContext
│       ├── styles/            # 按 @layer 组织的样式（tokens / base / components / animations）
│       └── utils/             # 动画、剪贴板分类/复制、时间格式、文件图标、磁盘空间检查等辅助函数
├── backend/                   # Express 后端
│   ├── scripts/               # 构建脚本（build.mjs，交叉编译）
│   ├── test/                  # 后端测试（bun:test）
│   └── src/
│       ├── index.js           # 入口，加载 dotenv 并启动服务
│       ├── app.js             # 构建 Express 应用（中间件、路由挂载、静态托管）
│       ├── routes/            # 路由层（crudRouter 工厂 + 文件/图片/剪贴板/系统路由）
│       ├── services/          # 业务逻辑（BaseService → FileService、ClipboardService）
│       ├── db/                # bun:sqlite 实例 + ContentItem 模型
│       ├── middleware/        # errorHandler、sanitizeFilename、rateLimiter、requireDiskSpace、originGuard
│       ├── config/            # multer 存储、logger、paths、limits（限额唯一真源）
│       └── utils/             # 编译模式检测（runtime.js）、网络信息、分页、磁盘空间等
├── request/                   # REST Client 测试文件（.rest）
├── deploy/                    # systemd 服务单元（树莓派 24/7 部署）
├── .github/                   # CI 工作流（workflows/ci.yml）+ copilot-instructions.md
├── README.md                  # 项目说明
├── AGENTS.md                  # AI 辅助开发指引
├── CONTRIBUTING.md            # 贡献指南
├── pnpm-workspace.yaml        # pnpm 工作区（统一前后端依赖与单一 lockfile）
└── package.json               # 根配置，concurrently 启动前后端
```

## 环境要求

- **Bun**（后端运行时 + 打包工具，[安装指南](https://bun.sh)）
- **Node.js >= 22.13.1**（前端 Vite 构建）
- **pnpm**（不使用 npm / yarn / npx）

## 快速开始

```bash
# 安装依赖（pnpm workspace，根目录一次装完前后端）
pnpm install

# 启动开发服务器（前端 5173 + 后端 5001）
pnpm start
```

前端通过 Vite dev server 将 `/api` 请求代理到后端（`frontend/vite.config.js` 中的 `server.proxy`）。

## 常用命令

| 命令 | 说明 |
|------|------|
| `pnpm start` | 同时启动前后端 |
| `cd backend && pnpm run dev` | 仅启动后端（bun --watch 热重载） |
| `cd frontend && pnpm run dev` | 仅启动前端（Vite dev server，/api 代理到 5001；`pnpm start` 同义） |
| `cd backend && pnpm run style:check` | 检查后端代码格式 |
| `cd backend && pnpm run style:format` | 自动修复格式 |
| `cd backend && pnpm test` | 后端测试（bun:test） |
| `cd frontend && pnpm test` | 前端测试（Vitest） |
| `cd frontend && pnpm run lint` | 前端 ESLint |
| `cd frontend && pnpm run typecheck` | 前端 TypeScript checkJs 类型检查 |
| `cd frontend && pnpm run build` | 构建前端到 `frontend/build/` |
| `cd backend && pnpm run build` | Bun 交叉编译到 `backend/dist/`（自动先构建前端） |

## 生产部署

```bash
cd frontend && pnpm run build
cd backend && bun src/index.js
```

Express 会自动托管 `frontend/build/` 中的静态文件，所有未匹配路由回退到 `index.html`（SPA）。

## 构建独立二进制

使用 [Bun compile](https://bun.sh/docs/bundler/executables) 打包为独立可执行程序，支持交叉编译。

```bash
cd backend && pnpm run build
```

后端构建脚本会**自动先构建前端**（`pnpm run build`），无需手动分步执行。若已手动构建前端、想跳过自动构建，可加 `--skip-frontend`：

```bash
cd backend && bun scripts/build.mjs --skip-frontend
```

首次交叉编译需要目标平台的 Bun 运行时。构建脚本会自行下载并缓存它（默认先试 `registry.npmjs.org`，网络不稳定时自动回退 `registry.npmmirror.com`）。也可以手动指定 tarball 地址：

```bash
BUN_COMPILE_TARGET_TARBALL_URL=https://your-mirror/bun-linux-aarch64-1.4.3.tgz pnpm run build
```

缓存位于系统临时目录的 `transapp-bun-targets/<bun-version>/`，后续构建会直接复用。

产物：

```
backend/dist/
├── darwin-arm64/
│   ├── trans              # macOS arm64 可执行文件
│   └── public/            # 前端静态文件
└── linux-arm64/
    ├── trans              # Linux arm64 可执行文件（树莓派）
    └── public/            # 前端静态文件
```

运行（macOS）：`cd backend/dist/darwin-arm64 && ./trans`
部署到树莓派：将 `linux-arm64/` 目录整个复制到树莓派，然后 `cd linux-arm64 && ./trans`

## 树莓派 24/7 部署

```bash
# 1. 拷贝产物（二进制 + public/ 前端静态文件）
sudo mkdir -p /opt/transapp
sudo cp -r backend/dist/linux-arm64/* /opt/transapp/

# 2. 安装 systemd 服务（自动重启、journald 日志）
sudo cp deploy/transapp.service /etc/systemd/system/
sudo systemctl daemon-reload
sudo systemctl enable --now transapp

# 3. 查看状态与日志
systemctl status transapp
journalctl -u transapp -f
```

要点：
- `WorkingDirectory=/opt/transapp` 决定运行时数据（`data/` 目录）的落盘位置，代码默认按 `process.cwd()/data/` 存储（可用 `DATA_DIR` 环境变量覆盖）。
- 日志走 journald，自动轮转，不写 SD 卡文件。
- `Restart=always` 保证崩溃自动拉起，适合 24 小时运行。

## 环境变量

在 `backend/.env` 中配置：

| 变量 | 默认值 | 说明 |
|------|--------|------|
| `PORT` | `5001` | HTTP 服务端口 |
| `DATA_DIR` | `process.cwd()/data` | 运行时数据根目录（数据库 + 上传文件）；相对路径按启动目录解析 |
| `MAX_CLIPBOARD_HISTORY` | `50` | 剪贴板历史保留条数（超出后自动删除最早的记录），取值 `1`–`1000`；非法值告警并回退默认值。前端通过 `/api/server-info` 获取实际值 |

## 数据存储

运行时数据默认在 `process.cwd()/data/`。从 `backend/` 目录启动时即 `backend/data/`，从编译产物目录启动时即二进制旁的 `data/`（可用 `DATA_DIR` 环境变量覆盖，不提交到 Git）：

```
data/
├── database.sqlite        # SQLite 数据库
└── uploads/
    ├── files/             # 上传的文件
    └── images/            # 上传的图片
```

## API 接口

列表接口（`GET /api/files`、`GET /api/images`、`GET /api/clipboard`）支持 `?limit=&cursor=` 分页参数（cursor 为上一页最后一项的 name/rowid，单页默认 50、上限 100），返回 `{ items, total, hasMore, nextCursor }`。

### 文件

| 方法 | 路径 | 说明 |
|------|------|------|
| POST | `/api/files/upload` | 上传文件（无固定大小上限，仅受磁盘剩余空间限制） |
| GET | `/api/files` | 文件列表（分页） |
| GET | `/api/files/:filename` | 获取文件内容（内联返回） |
| GET | `/api/download/:filename` | 下载文件 |
| DELETE | `/api/files` | 批量删除（body: `{ filenames: [...] }`） |
| DELETE | `/api/files/:filename` | 删除文件 |

### 图片

| 方法 | 路径 | 说明 |
|------|------|------|
| POST | `/api/images/upload` | 上传图片（无固定大小上限，仅限图片 MIME；大小只受磁盘剩余空间限制） |
| GET | `/api/images` | 图片列表（分页） |
| GET | `/api/images/:filename` | 获取图片 |
| GET | `/api/images/download/:filename` | 下载图片 |
| DELETE | `/api/images/:filename` | 删除图片 |

### 剪贴板

| 方法 | 路径 | 说明 |
|------|------|------|
| POST | `/api/clipboard` | 保存文本 `{ text, deviceInfo, category? }` |
| GET | `/api/clipboard` | 剪贴板历史（分页；`?category=` 按分类精确筛选，空值 = 未分类） |
| GET | `/api/clipboard/categories` | 分类汇总 `{ categories, uncategorized, total }` |
| PATCH | `/api/clipboard/:contentId` | 设置/清除分类（`category: null` 或空串清除，字段必传） |
| DELETE | `/api/clipboard/:contentId` | 删除条目 |
| GET | `/api/clipboard/events` | SSE 订阅剪贴板变更事件（最多 64 个连接，超出返回 503） |

### 系统

| 方法 | 路径 | 说明 |
|------|------|------|
| GET | `/api/server-info` | 服务器信息（IP、端口等） |
| GET | `/api/disk-space` | 上传目录所在文件系统的剩余空间（`{ availableBytes }`，上传前预检用） |

## 安全说明

- 本项目面向**可信局域网**，没有账号体系；不要把端口直接暴露到公网。
- 写接口（POST/PUT/PATCH/DELETE）有按 IP 限流，并校验 `Origin`：只接受 localhost、回环地址与私有网段的精确主机名（`localhost.evil.com` 这类前缀域名会被拒绝）。
- 上传文件的内联响应带 `CSP: sandbox` 与 `X-Content-Type-Options: nosniff`，避免上传的 HTML/SVG 在同源下执行脚本。

## 手动测试

`request/` 目录包含 REST Client（`.rest`）文件，可用于手动测试所有 API 端点。在 VS Code 中安装 REST Client 插件后可直接发送请求。

## 许可证

ISC
