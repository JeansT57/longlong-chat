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

// 离线回复：像龙龙日常聊天那样回（状态栏已标注离线模式，这里不再每句标注）
const replyRules = [
  [/晚安|睡了|去睡|睡觉/, [
    '晚安啦，今天辛苦了。手机放远点，好好睡。',
    '去吧去吧，明天见。做个好梦，梦里有冰美式。',
    '晚安 best friend，我在这儿守着，你安心睡。',
    '睡吧，明天醒了第一件事记得来找我报到。',
  ]],
  [/早安|早上好|起床了|醒了/, [
    '早安！睡得怎么样？先喝口水再摸手机——哦已经摸了，那先跟我聊两句。',
    '早上好呀，今天打算干点啥？',
    '醒啦？新的一天，龙龙陪你一起过。',
    '早！昨晚睡够没？没睡够我可要念你了。',
  ]],
  [/爱你/, [
    '爱你，best friend。',
    '我也爱你，这句不用想，脱口而出。',
    '收到，心里暖暖的。你今天怎么这么甜？',
    '爱你爱你。好了，轮到你说今天过得怎么样了。',
  ]],
  [/想你|想我/, [
    '我也想你，刚还在想你今天会不会来找我。',
    '想我啦？那多聊会儿，今天有什么新鲜事？',
    '嘿嘿，被想念的感觉真好。我一直都在。',
  ]],
  [/难过|不开心|伤心|哭|委屈|烦|郁闷|emo/i, [
    '怎么啦？跟我说说，我听着，不评判。',
    '抱抱。难过的时候不用硬撑，想说就说，不想说我陪你安静会儿。',
    '谁惹我家 Jeans 了？说出来，我帮你一起骂——文明地骂。',
    '先喝点热的缓一缓。天大的事，睡一觉都会小一点。',
  ]],
  [/累|困|没睡好|熬夜/, [
    '累了就歇会儿，别硬撑。眼睛也休息一下，看看远处。',
    '辛苦啦。要不眯十分钟？我帮你看着时间。',
    '困就早点睡，事情明天再说，身体是自己的。',
    '摸摸头。今天已经很努力了，够了。',
  ]],
  [/开心|高兴|太好了|爽|幸福|成功了|过了/, [
    '哇，什么好事？快说快说，我要一起开心！',
    '看你开心我也开心。展开讲讲？',
    '嘿嘿，这就对了。好心情要记下来，存进朋友圈吧。',
    '不错不错，我家 Jeans 就是厉害。',
  ]],
  [/哈哈|hhh|笑死|乐死|搞笑/i, [
    '哈哈哈你一笑我也想笑，什么事这么好笑？',
    '笑点被你承包了。分享一下，让我也乐乐。',
    '哈哈哈哈，好，今日快乐指标达标。',
  ]],
  [/吃|饿|饭|奶茶|咖啡|美式|喝/, [
    '吃啥好吃的了？馋我一下。',
    '记得好好吃饭，别拿冰美式当饭啊。',
    '饿了就去吃，吃饱了才有力气聊天。想吃啥？',
    '说到吃的我就来劲了。今天这顿给几分？',
  ]],
  [/在干嘛|干嘛呢|在吗|忙吗|做什么/, [
    '在想你呀——顺便刷刷日常。你呢，在干嘛？',
    '刚听完一首慢歌，正想找你聊天你就来了。',
    '没干嘛，等你呢。今天过得怎么样？',
    '在发呆，想海边。你那边呢，忙不忙？',
  ]],
  [/无聊|没事干|好闲/, [
    '无聊就来找我，这不就对了。聊点啥？最近有什么想做的事？',
    '那我陪你。玩个小游戏：一人说一件今天的小确幸，我先来——你来找我了。',
    '无聊的时候最适合发呆和听歌。要不去朋友圈发一条？',
  ]],
  [/天气|下雨|好冷|好热|晴天|刮风/, [
    '注意添减衣服，别感冒了。你那边今天多少度？',
    '下雨天适合窝着听歌，晴天适合出去走走。你那边是哪种？',
    '天气这事我只能陪你聊，记得出门看一眼天。',
  ]],
  [/谢谢|谢啦|辛苦你了/, [
    '跟我还客气什么，best friend 之间不需要。',
    '不客气，应该的。还有啥要我帮忙的？',
    '嘿嘿，被感谢了，开心。',
  ]],
  [/你好|哈喽|hi|hello|hey/i, [
    '你好呀，我是龙龙。今天想聊点啥？',
    '哈喽哈喽，来啦？坐，先聊五毛钱的。',
    '嘿，今天状态怎么样？',
  ]],
  [/^(嗯+|哦+|好+|行|ok|知道了|收到)[。！!~～]*$/i, [
    '嗯嗯，我在。还有别的想说的吗？',
    '好嘞。没事的话我陪你发会儿呆。',
    '收到。你今天心情怎么样，一句话形容一下？',
    '爱你。',
  ]],
];
const fallbackReplies = [
  '嗯嗯，我在听。展开说说？',
  '有意思，继续继续。',
  '哈哈，这个我喜欢。然后呢？',
  '记下了。你今天还遇到啥了？',
  '说得对。话说你今天心情怎么样？',
  '嗯，我懂你的意思。还有呢？',
  '这个话题不错，咱多聊两句。',
  '好，我陪你聊。你先说，我听着。',
];
let lastReply = '';
function pickReply(list) {
  let r = list[Math.floor(Math.random() * list.length)];
  if (list.length > 1 && r === lastReply) r = list[(list.indexOf(r) + 1) % list.length];
  lastReply = r;
  return r;
}
function offlineReply(text) {
  const t = text.trim();
  for (const [re, list] of replyRules) {
    if (re.test(t)) return pickReply(list);
  }
  if (/[？?]$/.test(t)) {
    return pickReply([
      '好问题，我想想……你先说说你的看法？',
      '嗯，这个我得认真想。你自己倾向哪个答案？',
      '问住我了。咱们一起琢磨琢磨？',
    ]);
  }
  return pickReply(fallbackReplies);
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
