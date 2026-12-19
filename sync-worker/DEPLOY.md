# 坚果云 WebDAV 云同步部署说明（Cloudflare Worker 免费版）

由于浏览器安全策略（CORS），纯网页无法直接读写坚果云 WebDAV；使用一个免费的 Cloudflare Worker 做中转后，电脑关机、手机出门用流量也能实时同步词库、成绩、常错点与接口配置。

## 第一步：在坚果云准备目录与应用密码

1. 登录 [坚果云网页版](https://www.jianguoyun.com/)，在根目录新建文件夹 **`WordNote`**。
2. 进入 **账户信息 → 安全选项 → 第三方应用管理 → 添加应用**，名称填 `WordNoteSync`，记下生成的**应用密码**（不是登录密码）。
3. 你的 WebDAV 目标文件地址为：
   ```text
   https://dav.jianguoyun.com/dav/WordNote/wordnote-state.json
   ```

## 第二步：部署免费 Cloudflare Worker

1. 登录 [Cloudflare 控制台](https://dash.cloudflare.com/)（免费注册即可，无需绑卡）。
2. 进入 **Workers & Pages → Create → Create Worker**，取个名字（如 `wordnote-sync`），点击 **Deploy**。
3. 点击 **Edit code**，清空默认内容，完整粘贴本目录下的 [worker.js](./worker.js)，点击 **Deploy** 保存。
4. 进入该 Worker 的 **Settings → Variables and Secrets**，添加以下 4 个必填变量（密码类选 **Encrypt / Secret**）：
   | 变量名 | 示例值 | 说明 |
   | :--- | :--- | :--- |
   | `WEBDAV_URL` | `https://dav.jianguoyun.com/dav/WordNote/wordnote-state.json` | 坚果云目标 JSON 地址 |
   | `WEBDAV_USER` | `you@example.com` | 坚果云登录邮箱 |
   | `WEBDAV_PASS` | `aBcDeFgHiJkLmNoP` | 坚果云**应用密码** |
   | `SYNC_TOKEN` | 自己编一串长口令 | 防止外人调用你的同步代理 |
   | `ALLOWED_ORIGIN`（可选） | `https://yourname.github.io` | 固定来源域名更安全；本机/局域网多地址调试时先留空 |
5. 记下 Worker 分配的域名，例如 `https://wordnote-sync.你的子域.workers.dev`。

## 第三步：在电脑和手机的 WordNote 里填入

1. 打开 WordNote → **设置 → 云同步**。
2. 选择 **坚果云（经代理）**。
3. 填入：
   - **代理地址**：`https://wordnote-sync.你的子域.workers.dev`（无需加 `/state`，网页会自动拼接）
   - **同步口令**：与 Cloudflare 中 `SYNC_TOKEN` 一致的口令
4. 点 **保存同步配置** → **测试连接** → **立即同步**。

> **安全提示**：坚果云账号与应用密码只存在 Cloudflare Worker Secrets 里，不会落入浏览器。同步到你私有坚果云文件里的 JSON 会包含模型接口地址、模型名和 API Key（方便手机免重填）；`workerUrl` 和 `syncToken` 只保存在各自设备本地，不会写入云端文件。
