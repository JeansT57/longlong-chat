const $ = s => document.querySelector(s);
const esc = s => s.replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const fmtTime = ts => new Date(ts).toLocaleString('zh-CN', { month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit' });

// PWA：注册 service worker，添加到主屏幕后离线也能打开
if ('serviceWorker' in navigator) {
  window.addEventListener('load', () => navigator.serviceWorker.register('sw.js').catch(() => {}));
}

// ---- 运行模式 ----
// 有后端（本地 npm start）走 API；没有后端（GitHub Pages 静态版）自动切本地模式，
// 消息和朋友圈存 localStorage，龙龙离线回复并标注「离线模式」。
let localMode = false;

async function api(path, opts) {
  const resp = await fetch('api/' + path, opts);
  if (!resp.ok) throw new Error('api ' + resp.status);
  return resp.json();
}
const postJSON = body => ({
  method: 'POST', headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify(body),
});

// ---- 本地模式存储 ----
const LS_KEY = 'longlong-chat-db-v1';
function loadLocal() {
  try {
    const db = JSON.parse(localStorage.getItem(LS_KEY));
    if (db && Array.isArray(db.messages) && Array.isArray(db.moments)) return db;
  } catch { /* 坏数据就重置 */ }
  return {
    nextId: 2,
    messages: [{
      id: 1, from: 'muse', ts: Date.now(), read: true,
      text: '（离线模式）龙龙聊天装好啦。现在没连后端，我先陪你聊，消息都存在你手机里。',
    }],
    moments: [],
  };
}
function saveLocal(db) { localStorage.setItem(LS_KEY, JSON.stringify(db)); }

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

// 页签
$('#tab-chat').onclick = () => switchTab('chat');
$('#tab-moments').onclick = () => switchTab('moments');
function switchTab(t) {
  $('#tab-chat').classList.toggle('active', t === 'chat');
  $('#tab-moments').classList.toggle('active', t === 'moments');
  $('#view-chat').classList.toggle('hidden', t !== 'chat');
  $('#view-moments').classList.toggle('hidden', t !== 'moments');
  if (t === 'moments') loadMoments();
}

// 聊天
let lastSig = '';
function renderMessages(msgs) {
  const sig = msgs.length + ':' + (msgs[msgs.length - 1]?.read ? 1 : 0);
  if (sig === lastSig) return;
  lastSig = sig;
  const box = $('#messages');
  box.innerHTML = msgs.map((m, i) => {
    const me = m.from === 'jeans';
    let receipt = '';
    if (me && (i === msgs.length - 1 || msgs[i + 1]?.from === 'muse')) {
      receipt = `<div class="read-receipt">${m.read ? '已读' : '已送达'}</div>`;
    }
    return `<div class="row ${me ? 'me' : 'them'}"><div class="bubble">${esc(m.text)}</div></div>${receipt}`;
  }).join('');
  box.scrollTop = box.scrollHeight;
}
async function loadMessages() {
  if (localMode) return renderMessages(loadLocal().messages);
  try { renderMessages(await api('messages')); } catch { /* 轮询失败下次再试 */ }
}
$('#composer').onsubmit = async e => {
  e.preventDefault();
  const input = $('#input');
  const text = input.value.trim();
  if (!text) return;
  input.value = '';
  if (localMode) {
    const db = loadLocal();
    const msg = { id: db.nextId++, from: 'jeans', text, ts: Date.now(), read: false };
    db.messages.push(msg);
    saveLocal(db);
    lastSig = '';
    renderMessages(db.messages);
    $('#typing').classList.remove('hidden');
    // 龙龙看到了：标记已读，然后离线回复
    setTimeout(() => {
      const db2 = loadLocal();
      const mine = db2.messages.find(m => m.id === msg.id);
      if (mine) mine.read = true;
      db2.messages.push({ id: db2.nextId++, from: 'muse', text: offlineReply(text), ts: Date.now(), read: true });
      saveLocal(db2);
      lastSig = '';
      renderMessages(db2.messages);
      $('#typing').classList.add('hidden');
    }, 900);
    return;
  }
  await api('messages', postJSON({ text })).catch(() => {});
  lastSig = '';
  await loadMessages();
  $('#typing').classList.remove('hidden');
  setTimeout(() => $('#typing').classList.add('hidden'), 2500);
};

// 朋友圈
async function loadMoments() {
  let moments;
  if (localMode) {
    moments = [...loadLocal().moments].reverse();
  } else {
    try { moments = await api('moments'); } catch { return; }
  }
  $('#moments').innerHTML = moments.map(m => `
    <div class="moment">
      <div class="head">
        <div class="avatar ${m.from === 'jeans' ? 'j' : ''}">${m.from === 'jeans' ? 'J' : '龙'}</div>
        <div><div class="who">${m.from === 'jeans' ? 'Jeans' : '龙龙'}</div>
        <div class="when">${fmtTime(m.ts)}</div></div>
      </div>
      <div class="text">${esc(m.text)}</div>
      <div class="actions">
        <button onclick="likeMoment(${m.id})">${m.likes.includes('jeans') ? '❤️ 已赞' : '🤍 点赞'}</button>
      </div>
      ${m.likes.length ? `<div class="likes">❤️ ${m.likes.map(x => x === 'jeans' ? 'Jeans' : '龙龙').join('、')}</div>` : ''}
      <div class="comments">${m.comments.map(c =>
        `<div><b>${c.from === 'jeans' ? 'Jeans' : '龙龙'}：</b>${esc(c.text)}</div>`).join('')}
      </div>
      <form class="comment-form" onsubmit="commentMoment(event, ${m.id})">
        <input placeholder="评论…" autocomplete="off"><button>发送</button>
      </form>
    </div>`).join('') || '<p style="color:#999;text-align:center">还没有动态，发第一条吧</p>';
}
$('#moment-form').onsubmit = async e => {
  e.preventDefault();
  const text = $('#moment-input').value.trim();
  if (!text) return;
  $('#moment-input').value = '';
  if (localMode) {
    const db = loadLocal();
    const moment = { id: db.nextId++, from: 'jeans', text, ts: Date.now(), likes: [], comments: [] };
    db.moments.push(moment);
    saveLocal(db);
    loadMoments();
    // 龙龙看到朋友圈，点个赞
    setTimeout(() => {
      const db2 = loadLocal();
      const m = db2.moments.find(x => x.id === moment.id);
      if (m && !m.likes.includes('muse')) m.likes.push('muse');
      saveLocal(db2);
      loadMoments();
    }, 1200);
    return;
  }
  await api('moments', postJSON({ text })).catch(() => {});
  setTimeout(loadMoments, 1400);
  loadMoments();
};
async function likeMoment(id) {
  if (localMode) {
    const db = loadLocal();
    const m = db.moments.find(x => x.id === id);
    if (m) {
      const i = m.likes.indexOf('jeans');
      if (i >= 0) m.likes.splice(i, 1); else m.likes.push('jeans');
      saveLocal(db);
    }
  } else {
    await api(`moments/${id}/like`, { method: 'POST' }).catch(() => {});
  }
  loadMoments();
}
async function commentMoment(e, id) {
  e.preventDefault();
  const input = e.target.querySelector('input');
  const text = input.value.trim();
  if (!text) return;
  if (localMode) {
    const db = loadLocal();
    const m = db.moments.find(x => x.id === id);
    if (m) {
      m.comments.push({ from: 'jeans', text, ts: Date.now() });
      saveLocal(db);
    }
  } else {
    await api(`moments/${id}/comment`, postJSON({ text })).catch(() => {});
  }
  loadMoments();
}

// 启动：先探测后端，探测不到就切本地模式
(async () => {
  try {
    const s = await api('status');
    $('#status').textContent = s.aiConfigured ? '在线 · best friend' : '离线模式 · 未配置 AI';
  } catch {
    localMode = true;
    $('#status').textContent = '本地模式 · 离线回复';
    saveLocal(loadLocal()); // 首次打开把欢迎语落盘
  }
  loadMessages();
  setInterval(() => { if (!localMode) loadMessages(); }, 1500);
})();
