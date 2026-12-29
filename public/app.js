const $ = s => document.querySelector(s);
const esc = s => s.replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const fmtTime = ts => new Date(ts).toLocaleString('zh-CN', { month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit' });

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

// 状态
fetch('/api/status').then(r => r.json()).then(s => {
  $('#status').textContent = s.aiConfigured ? '在线 · best friend' : '离线模式 · 未配置 AI';
});

// 聊天
let lastCount = 0;
async function loadMessages() {
  const msgs = await (await fetch('/api/messages')).json();
  if (msgs.length === lastCount) return;
  lastCount = msgs.length;
  const box = $('#messages');
  box.innerHTML = msgs.map((m, i) => {
    const me = m.from === 'jeans';
    let receipt = '';
    if (me && i === msgs.length - 1 || me && msgs[i + 1]?.from === 'muse') {
      receipt = `<div class="read-receipt">${m.read ? '已读' : '已送达'}</div>`;
    }
    return `<div class="row ${me ? 'me' : 'them'}"><div class="bubble">${esc(m.text)}</div></div>${receipt}`;
  }).join('');
  box.scrollTop = box.scrollHeight;
}
$('#composer').onsubmit = async e => {
  e.preventDefault();
  const input = $('#input');
  const text = input.value.trim();
  if (!text) return;
  input.value = '';
  await fetch('/api/messages', {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ text }),
  });
  lastCount = 0;
  await loadMessages();
  $('#typing').classList.remove('hidden');
  setTimeout(() => $('#typing').classList.add('hidden'), 2500);
};
loadMessages();
setInterval(loadMessages, 1500);

// 朋友圈
async function loadMoments() {
  const moments = await (await fetch('/api/moments')).json();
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
  await fetch('/api/moments', {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ text }),
  });
  setTimeout(loadMoments, 1400);
  loadMoments();
};
async function likeMoment(id) {
  await fetch(`/api/moments/${id}/like`, { method: 'POST' });
  loadMoments();
}
async function commentMoment(e, id) {
  e.preventDefault();
  const input = e.target.querySelector('input');
  const text = input.value.trim();
  if (!text) return;
  await fetch(`/api/moments/${id}/comment`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ text }),
  });
  loadMoments();
}
