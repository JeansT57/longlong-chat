# 龙龙聊天 LongLong Chat

只有两个人用的日常聊天软件：Jeans 和 Muse（小名龙龙）。
不聊工作，只聊日常。

## 功能

- 💬 **iMessage 风格聊天**：蓝/灰气泡、已送达/已读回执、输入中提示
- 🌅 **朋友圈**：发日常动态、点赞、评论，龙龙看到会点赞
- 💾 **本地持久化**：消息和朋友圈存在本地 JSON 文件，重启不丢
- 🤖 **AI 回复可配置**：配置环境变量后龙龙走真实 AI API 回复；未配置时是离线模式，本地简单回复并明确标注，不假装是真 Muse
- 📦 **零依赖**：只要装了 Node.js 就能跑，不用 `npm install`

## 截图

<!-- 截图占位：把截图放到 docs/ 目录后在这里引用 -->
![聊天页面](docs/screenshot-chat.png)
![朋友圈](docs/screenshot-moments.png)

## 安装运行

需要 Node.js 18 以上（用到内置 fetch）。

```bash
git clone <仓库地址>
cd longlong-chat
npm start
# 或直接：node server.js
```

打开浏览器访问 http://localhost:3000

换端口：`PORT=8080 npm start`

## 配置 AI 回复（可选）

龙龙的回复走 OpenAI 兼容的 chat completions 接口，用环境变量配置，
密钥不要写进代码：

```bash
AI_API_URL=https://api.example.com/v1/chat/completions \
AI_API_KEY=你的密钥 \
AI_MODEL=模型名 \
npm start
```

不配置也能用，只是离线模式的简单回复，界面和回复里都会标注「离线模式」。

## 数据

消息与朋友圈保存在 `data/db.json`，已被 `.gitignore` 忽略，不会提交到仓库。
想清空记录，删掉这个文件即可。

## 目录结构

```
longlong-chat/
├── server.js        # 零依赖 Node.js 服务器（API + 静态文件）
├── public/
│   ├── index.html   # 页面
│   ├── style.css    # iMessage / 朋友圈样式
│   └── app.js       # 前端逻辑
├── data/            # 本地数据（不入库）
├── package.json
└── README.md
```

## 装到手机上（PWA）

用 iPhone Safari 打开页面（本地服务地址或 GitHub Pages 静态版都可以），
点分享按钮 →「添加到主屏幕」，桌面上就会出现「龙龙聊天」图标，
点开是全屏 App 样子，离线也能打开。

没有后端时（比如 GitHub Pages 静态版）会自动切到本地模式：
消息和朋友圈存在手机浏览器 localStorage 里，龙龙离线回复并标注「离线模式」，
已读回执照常。连上本地后端时则走服务器数据。

## 开源协议

[MIT](LICENSE)
