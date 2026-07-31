const GRAPHQL = 'https://platform.zone01.gr/api/graphql-engine/v1/graphql';
const AUTH = 'https://platform.zone01.gr/api/auth/signin';
const TOKEN_KEY = 'zone01_token';

let token = null;
let userId = null;

/* ---------- auth ---------- */

async function signin(identifier, password) {
  const res = await fetch(AUTH, {
    method: 'POST',
    headers: {
      Authorization: `Basic ${btoa(`${identifier}:${password}`)}`,
      'Content-Type': 'application/json',
    },
  });
  if (!res.ok) {
    const body = await res.json().catch(() => ({}));
    throw new Error(body.message || `Login failed (${res.status})`);
  }
  const text = await res.text();
  try {
    const json = JSON.parse(text);
    // server returns the JWT as a plain JSON string, not an object
    if (typeof json === 'string') return { token: json };
    return json;
  } catch {
    return { token: text };
  }
}

function handleLogin(e) {
  e.preventDefault();
  const id = document.getElementById('identifier').value.trim();
  const pw = document.getElementById('password').value.trim();
  const err = document.getElementById('error');
  err.textContent = '';

  if (!id || !pw) { err.textContent = 'Fill in all fields.'; return; }

  signin(id, pw)
    .then((data) => {
      token = data.token || data.access_token || data.jwt || null;
      if (!token) throw new Error('No token found in response.');

      localStorage.setItem(TOKEN_KEY, token);
      userId = extractUserId(token);
      if (!userId) throw new Error('Cannot extract user ID from token.');
      window.location.href = 'profile.html';
    })
    .catch((e) => { err.textContent = e.message; });
}

function extractUserId(t) {
  try {
    const payload = JSON.parse(atob(t.split('.')[1]));
    return payload['https://hasura.io/jwt/claims']?.['x-hasura-user-id']
      || payload.sub || payload.id || null;
  } catch { return null; }
}

function handleLogout() {
  localStorage.removeItem(TOKEN_KEY);
  window.location.href = 'index.html';
}

/* ---------- graphql ---------- */

async function query(q, vars = {}) {
  const res = await fetch(GRAPHQL, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ query: q, variables: vars }),
  });
  const data = await res.json();
  if (data.errors) throw new Error(data.errors.map((e) => e.message).join('; '));
  return data.data;
}

/* ---------- profile ---------- */

async function loadProfile() {
  const userData = await query('{ user { id login } }');
  const txData = await query(
    'query($uid:Int!){ transaction(where:{userId:{_eq:$uid}}){ amount type createdAt } }',
    { uid: +userId }
  );
  const resData = await query(
    'query($uid:Int!){ result(where:{userId:{_eq:$uid}},order_by:{createdAt:desc},limit:50){ id grade createdAt path object{ id name type } } }',
    { uid: +userId }
  );

  return {
    user: userData.user[0],
    tx: txData.transaction,
    results: resData.result,
  };
}

function renderProfile(data) {
  const { user, tx, results } = data;

  const xpTx = tx.filter((t) => t.type === 'xp');
  const totalXP = xpTx.reduce((s, t) => s + t.amount, 0);
  document.getElementById('totalXP').textContent = totalXP.toLocaleString();

  const auditXP = tx.filter((t) => t.type === 'audit').reduce((s, t) => s + t.amount, 0);
  const auditRatio = totalXP > 0 ? auditXP / totalXP : 0;
  document.getElementById('auditRatio').textContent = auditRatio.toFixed(2);

  const pass = results.filter((r) => r.grade > 0).length;
  const total = results.length;
  document.getElementById('passRate').textContent = total > 0 ? `${((pass / total) * 100).toFixed(1)}%` : '—';

  renderXPChart(xpTx);
  renderDonutChart(pass, total - pass);
  renderAuditBar(auditRatio);

  const tbody = document.getElementById('resultsBody');
  tbody.innerHTML = results.slice(0, 20).map((r) => `
    <tr>
      <td>${r.object?.name || r.path.split('/').pop() || '—'}</td>
      <td>${r.object?.type || '—'}</td>
      <td>${r.grade ? 'PASS' : 'FAIL'}</td>
      <td>${new Date(r.createdAt).toLocaleDateString()}</td>
    </tr>`).join('');
}

/* ---------- SVG graphs ---------- */

function renderXPChart(tx) {
  const box = document.getElementById('xpChart');
  box.innerHTML = '';

  const monthly = {};
  tx.forEach((t) => {
    const m = fmtMonth(t.createdAt);
    monthly[m] = (monthly[m] || 0) + t.amount;
  });
  const data = Object.entries(monthly).sort((a, b) => new Date(a[0]) - new Date(b[0]));
  if (!data.length) { box.innerHTML = '<p style="text-align:center;color:#64748b;padding:1rem">No data</p>'; return; }

  const W = 660, H = 240, pad = { t: 15, r: 15, b: 50, l: 50 };
  const cw = W - pad.l - pad.r, ch = H - pad.t - pad.b;
  const max = Math.max(...data.map(([, v]) => v));
  const bw = Math.max((cw / data.length) - 6, 10);

  const s = svgEl('svg', { viewBox: `0 0 ${W} ${H}` });

  for (let i = 0; i <= 4; i++) {
    const y = pad.t + (ch / 4) * i;
    s.appendChild(svgEl('line', { x1: pad.l, y1: y, x2: W - pad.r, y2: y, stroke: '#e2e8f0' }));
    const lbl = svgEl('text', { x: pad.l - 6, y: y + 4, 'text-anchor': 'end', 'font-size': 10, fill: '#94a3b8' });
    lbl.textContent = Math.round(max - (max / 4) * i);
    s.appendChild(lbl);
  }

  data.forEach(([month, val], i) => {
    const x = pad.l + (cw / data.length) * i + 3;
    const bh = max > 0 ? (val / max) * ch : 0;
    const rect = svgEl('rect', { x, y: pad.t + ch - bh, width: bw, height: bh, rx: 3, fill: '#4f46e5' });
    const tip = svgEl('title'); tip.textContent = `${month}: ${val.toLocaleString()} XP`; rect.appendChild(tip);
    s.appendChild(rect);

    const lbl = svgEl('text', { x: x + bw / 2, y: pad.t + ch + 16, 'text-anchor': 'middle', 'font-size': 9, fill: '#64748b', transform: `rotate(-30,${x + bw / 2},${pad.t + ch + 16})` });
    lbl.textContent = month;
    s.appendChild(lbl);
  });

  box.appendChild(s);
}

function renderDonutChart(pass, fail) {
  const box = document.getElementById('pfChart');
  box.innerHTML = '';
  const total = pass + fail;
  if (!total) { box.innerHTML = '<p style="text-align:center;color:#64748b;padding:1rem">No data</p>'; return; }

  const W = 280, H = 200, cx = 110, cy = 90, R = 70, r = 45;
  const s = svgEl('svg', { viewBox: `0 0 ${W} ${H}` });
  const colors = ['#22c55e', '#ef4444'];
  const labels = ['Pass', 'Fail'];
  const vals = [pass, fail];

  let angle = -Math.PI / 2;
  vals.forEach((v, i) => {
    const sweep = (v / total) * 2 * Math.PI;
    const end = angle + sweep;
    const x1 = cx + R * Math.cos(angle), y1 = cy + R * Math.sin(angle);
    const x2 = cx + R * Math.cos(end), y2 = cy + R * Math.sin(end);
    const large = sweep > Math.PI ? 1 : 0;
    const d = `M${cx},${cy} L${x1},${y1} A${R},${R} 0 ${large} 1 ${x2},${y2} Z`;
    const path = svgEl('path', { d, fill: colors[i], stroke: '#fff', 'stroke-width': 2 });
    const tip = svgEl('title'); tip.textContent = `${labels[i]}: ${v}`; path.appendChild(tip);
    s.appendChild(path);
    angle = end;
  });

  const ct = svgEl('text', { x: cx, y: cy - 4, 'text-anchor': 'middle', 'font-size': 20, 'font-weight': 'bold', fill: '#1e293b' });
  ct.textContent = total;
  s.appendChild(ct);

  labels.forEach((l, i) => {
    const lx = 160, ly = 75 + i * 22;
    s.appendChild(svgEl('rect', { x: lx, y: ly, width: 12, height: 12, rx: 2, fill: colors[i] }));
    const txt = svgEl('text', { x: lx + 18, y: ly + 10, 'font-size': 12, fill: '#475569' });
    txt.textContent = `${l}: ${vals[i]}`;
    s.appendChild(txt);
  });

  box.appendChild(s);
}

function renderAuditBar(ratio) {
  const box = document.getElementById('auditChart');
  box.innerHTML = '';
  const v = Math.min(ratio, 1);
  const W = 660, H = 40;
  const s = svgEl('svg', { viewBox: `0 0 ${W} ${H}` });

  s.appendChild(svgEl('rect', { x: 10, y: 5, width: W - 20, height: 30, rx: 15, fill: '#e2e8f0' }));
  const fw = Math.max((v / 1) * (W - 20), 0);
  const color = v >= 0.5 ? '#22c55e' : v >= 0.25 ? '#f59e0b' : '#ef4444';
  s.appendChild(svgEl('rect', { x: 10, y: 5, width: fw, height: 30, rx: 15, fill: color }));

  const txt = svgEl('text', { x: W / 2, y: 26, 'text-anchor': 'middle', 'font-size': 13, 'font-weight': 'bold', fill: '#fff' });
  txt.textContent = `${(v * 100).toFixed(1)}%`;
  s.appendChild(txt);

  box.appendChild(s);
}

/* ---------- helpers ---------- */

function svgEl(tag, attrs) {
  const el = document.createElementNS('http://www.w3.org/2000/svg', tag);
  for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, v);
  return el;
}

function fmtMonth(d) {
  const m = ['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'];
  const dt = new Date(d);
  return `${m[dt.getUTCMonth()]} ${dt.getUTCFullYear()}`;
}

/* ---------- init ---------- */

document.addEventListener('DOMContentLoaded', () => {
  const isLogin = window.location.pathname.endsWith('index.html');

  if (isLogin) {
    document.getElementById('loginForm').addEventListener('submit', handleLogin);
  } else {
    document.getElementById('logoutBtn').addEventListener('click', handleLogout);

    token = localStorage.getItem(TOKEN_KEY);
    if (!token) { window.location.href = 'index.html'; return; }
    userId = extractUserId(token);
    if (!userId) { window.location.href = 'index.html'; return; }

    document.getElementById('loading').hidden = false;
    document.getElementById('content').hidden = true;

    loadProfile()
      .then((data) => {
        document.getElementById('loading').hidden = true;
        document.getElementById('content').hidden = false;
        renderProfile(data);
      })
      .catch((e) => {
        document.getElementById('loading').innerHTML = `<p style="color:#dc2626;text-align:center">${e.message}</p>`;
      });
  }
});