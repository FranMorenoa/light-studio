# Studio 本机服务（B 树写这里）

这是 `127.0.0.1` 上的轻量 Node 服务，负责把内核能力暴露为 HTTP + SSE（`ARCHITECTURE.md` §11.1/§11.2）。

第一波的约定：

- **只写 `src/server/**`**：`main.tsx` / `vite.config.mjs` / `index.html` / 根 `package.json` 由脚手架提交钉住，B 树不改。
- 路由、载荷、错误码、SSE 事件形状以 [`docs/architecture/studio-http.md`](../../../../docs/architecture/studio-http.md) 为准。
- 安全三条必须都实现：只 bind `127.0.0.1`、一次性 token（写 `.studio/session.json`）、校验 `Origin`/`Sec-Fetch-Site`；写操作只接受 `POST` + JSON。
- 服务层**不实现业务规则**：读写项目走 `project-io`，检查走 `checks`/`validation`，构建走 `skill-cli` 的进程内函数（`ai`/`build` 的编排可抽出复用）。
- 重活（构建、哈希）不进请求线程：用 `worker_threads` 或队列 + SSE 进度（`{ taskId, phase, done, total }`）。
- 单测：`tests/unit/studio/server/**`，用内存/临时目录跑，不依赖真实端口（用 `listen(0)` 拿随机端口）。
