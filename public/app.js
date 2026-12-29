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

// 离线模式的本地简单回复（与 server.js 一致，明确标注，不是真 Muse）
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
