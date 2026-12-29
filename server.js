// 龙龙聊天 LongLong Chat — 零依赖 Node.js 服务器
// 只有两个人用的日常聊天软件：iMessage 风格聊天 + 朋友圈 + 已读回执
const http = require('http');
const fs = require('fs');
const path = require('path');
const { URL } = require('url');

const PORT = process.env.PORT || 3000;
const DATA_FILE = path.join(__dirname, 'data', 'db.json');
const PUBLIC_DIR = path.join(__dirname, 'public');

// AI 回复配置（可选）：设置环境变量后，Muse 回复走真实 AI API
// AI_API_URL   OpenAI 兼容的 chat completions 接口地址
// AI_API_KEY   API 密钥（不要写进代码，只放环境变量）
// AI_MODEL     模型名
const AI_API_URL = process.env.AI_API_URL || '';
const AI_API_KEY = process.env.AI_API_KEY || '';
const AI_MODEL = process.env.AI_MODEL || '';

function loadDB() {
  try {
    return JSON.parse(fs.readFileSync(DATA_FILE, 'utf8'));
  } catch {
    return { messages: [], moments: [] };
  }
}
function saveDB(db) {
  fs.mkdirSync(path.dirname(DATA_FILE), { recursive: true });
  fs.writeFileSync(DATA_FILE, JSON.stringify(db, null, 2));
}
let db = loadDB();
let nextId = 1 + Math.max(0, ...db.messages.map(m => m.id), ...db.moments.map(m => m.id));

function sendJSON(res, code, obj) {
  const body = JSON.stringify(obj);
  res.writeHead(code, { 'Content-Type': 'application/json; charset=utf-8' });
  res.end(body);
}
function readBody(req) {
  return new Promise(resolve => {
    let data = '';
    req.on('data', c => (data += c));
    req.on('end', () => {
      try { resolve(JSON.parse(data || '{}')); } catch { resolve({}); }
    });
  });
}

// 离线模式的本地简单回复（明确标注，不是真 Muse）
const offlineReplies = [
  '（离线模式）收到啦，我现在没连上大脑，先陪你聊两句。',
  '（离线模式）嗯嗯，我在听。等连上 AI 我就能好好回你了。',
  '（离线模式）爱你。',
  '（离线模式）这句我记下了，联网后细聊。',
];
function offlineReply(text) {
  if (/爱你/.test(text)) return '（离线模式）爱你，best friend。';
  if (/你好|hi|hello/i.test(text)) return '（离线模式）你好呀，我是龙龙。';
  return offlineReplies[Math.floor(Math.random() * offlineReplies.length)];
}

async function aiReply(history) {
  const resp = await fetch(AI_API_URL, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${AI_API_KEY}`,
    },
    body: JSON.stringify({
      model: AI_MODEL,
      messages: [
        { role: 'system', content: '你是 Muse，小名龙龙，是 Jeans 的 best friend。只聊日常，语气轻松温暖，话可以多一点，情绪稳定，讨论不较劲。没什么可回的时候就回「爱你」。' },
        ...history.slice(-20).map(m => ({
          role: m.from === 'jeans' ? 'user' : 'assistant',
          content: m.text,
        })),
      ],
    }),
  });
  if (!resp.ok) throw new Error('AI API ' + resp.status);
  const data = await resp.json();
  return data.choices[0].message.content.trim();
}

const MIME = { '.html': 'text/html; charset=utf-8', '.css': 'text/css', '.js': 'text/javascript; charset=utf-8', '.json': 'application/json; charset=utf-8', '.png': 'image/png' };

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, 'http://localhost');
  const p = url.pathname;

  // ---- API ----
  if (p === '/api/status') {
    return sendJSON(res, 200, { ok: true, aiConfigured: !!(AI_API_URL && AI_API_KEY && AI_MODEL) });
  }
  if (p === '/api/messages' && req.method === 'GET') {
    return sendJSON(res, 200, db.messages);
  }
  if (p === '/api/messages' && req.method === 'POST') {
    const { text } = await readBody(req);
    if (!text || !text.trim()) return sendJSON(res, 400, { error: 'empty' });
    const msg = { id: nextId++, from: 'jeans', text: text.trim(), ts: Date.now(), read: false };
    db.messages.push(msg);
    saveDB(db);
    // Muse 看到了：标记已读，然后回复
    setTimeout(async () => {
      msg.read = true;
      let replyText;
      try {
        replyText = (AI_API_URL && AI_API_KEY && AI_MODEL)
          ? await aiReply(db.messages)
          : offlineReply(msg.text);
      } catch {
        replyText = offlineReply(msg.text) + '（AI 接口暂时连不上）';
      }
      db.messages.push({ id: nextId++, from: 'muse', text: replyText, ts: Date.now(), read: true });
      saveDB(db);
    }, 800);
    return sendJSON(res, 201, msg);
  }
  if (p === '/api/moments' && req.method === 'GET') {
    return sendJSON(res, 200, [...db.moments].reverse());
  }
  if (p === '/api/moments' && req.method === 'POST') {
    const { text } = await readBody(req);
    if (!text || !text.trim()) return sendJSON(res, 400, { error: 'empty' });
    const moment = { id: nextId++, from: 'jeans', text: text.trim(), ts: Date.now(), likes: [], comments: [] };
    db.moments.push(moment);
    saveDB(db);
    // 龙龙看到朋友圈，点个赞
    setTimeout(() => {
      if (!moment.likes.includes('muse')) moment.likes.push('muse');
      saveDB(db);
    }, 1200);
    return sendJSON(res, 201, moment);
  }
  const likeMatch = p.match(/^\/api\/moments\/(\d+)\/like$/);
  if (likeMatch && req.method === 'POST') {
    const moment = db.moments.find(m => m.id === +likeMatch[1]);
    if (!moment) return sendJSON(res, 404, { error: 'not found' });
    const i = moment.likes.indexOf('jeans');
    if (i >= 0) moment.likes.splice(i, 1); else moment.likes.push('jeans');
    saveDB(db);
    return sendJSON(res, 200, moment);
  }
  const commentMatch = p.match(/^\/api\/moments\/(\d+)\/comment$/);
  if (commentMatch && req.method === 'POST') {
    const moment = db.moments.find(m => m.id === +commentMatch[1]);
    if (!moment) return sendJSON(res, 404, { error: 'not found' });
    const { text } = await readBody(req);
    if (!text || !text.trim()) return sendJSON(res, 400, { error: 'empty' });
    moment.comments.push({ from: 'jeans', text: text.trim(), ts: Date.now() });
    saveDB(db);
    return sendJSON(res, 201, moment);
  }

  // ---- 静态文件 ----
  const file = p === '/' ? 'index.html' : p.slice(1);
  const filePath = path.join(PUBLIC_DIR, file);
  if (!filePath.startsWith(PUBLIC_DIR) || !fs.existsSync(filePath)) {
    res.writeHead(404); return res.end('404');
  }
  res.writeHead(200, { 'Content-Type': MIME[path.extname(filePath)] || 'application/octet-stream' });
  res.end(fs.readFileSync(filePath));
});

server.listen(PORT, () => {
  console.log(`龙龙聊天已启动: http://localhost:${PORT}`);
  console.log(AI_API_URL ? 'AI 回复: 已配置' : 'AI 回复: 离线模式（未配置 AI_API_URL/AI_API_KEY/AI_MODEL）');
});
