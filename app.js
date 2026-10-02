const GRAPHQL = 'https://platform.zone01.gr/api/graphql-engine/v1/graphql';
const AUTH = 'https://platform.zone01.gr/api/auth/signin';
const TOKEN_KEY = 'zone01_token';

let token = null;
let userId = null;

async function signin(identifier, password) {
  const bytes = new TextEncoder().encode(`${identifier}:${password}`);
  const credentials = btoa(Array.from(bytes, (byte) => String.fromCharCode(byte)).join(''));
  const response = await fetch(AUTH, {
    method: 'POST',
    headers: { Authorization: `Basic ${credentials}` },
  });

  if (response.status === 401 || response.status === 403) {
    throw new Error('Incorrect username/email or password.');
  }
  if (!response.ok) throw new Error(`Sign in failed (${response.status}). Please try again.`);

  return response.json();
}

async function handleLogin(event) {
  event.preventDefault();
  const identifier = document.getElementById('identifier').value.trim();
  const password = document.getElementById('password').value;
  const error = document.getElementById('error');
  const button = event.currentTarget.querySelector('button');
  error.textContent = '';

  if (!identifier || !password) {
    error.textContent = 'Fill in all fields.';
    return;
  }

  button.disabled = true;
  try {
    const sessionToken = await signin(identifier, password);
    extractUserId(sessionToken); // Validate before saving the session.
    localStorage.setItem(TOKEN_KEY, sessionToken);
    document.getElementById('password').value = '';
    window.location.replace('profile.html');
  } catch (err) {
    error.textContent = err instanceof TypeError ? 'Cannot connect to Zone01. Please try again.' : err.message;
  } finally {
    button.disabled = false;
  }
}

function extractUserId(sessionToken) {
  try {
    const parts = sessionToken.split('.');
    if (parts.length !== 3) throw new Error();

    const payload = parts[1].replace(/-/g, '+').replace(/_/g, '/');
    const padded = payload.padEnd(Math.ceil(payload.length / 4) * 4, '=');
    const bytes = Uint8Array.from(atob(padded), (character) => character.charCodeAt(0));
    const claims = JSON.parse(new TextDecoder().decode(bytes));
    const id = Number(claims['https://hasura.io/jwt/claims']?.['x-hasura-user-id'] || claims.sub || claims.id);

    if (!Number.isSafeInteger(id) || id <= 0) throw new Error();
    if (claims.exp != null && (!Number.isFinite(Number(claims.exp)) || Number(claims.exp) * 1000 <= Date.now())) {
      throw new Error();
    }
    return id;
  } catch {
    throw new Error('Invalid or expired session. Please sign in again.');
  }
}

function handleLogout() {
  localStorage.removeItem(TOKEN_KEY);
  token = null;
  userId = null;
  document.getElementById('content').hidden = true;
  window.location.replace('index.html');
}

async function query(graphql, variables = {}) {
  const response = await fetch(GRAPHQL, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ query: graphql, variables }),
  });

  if (response.status === 401 || response.status === 403) {
    handleLogout();
    throw new Error('Your session has expired. Please sign in again.');
  }
  if (!response.ok) throw new Error(`Could not load your data (${response.status}).`);

  const data = await response.json();
  if (data.errors?.length) {
    if (data.errors.some((error) => /jwt/i.test(`${error.message} ${error.extensions?.code}`))) {
      handleLogout();
    }
    throw new Error(data.errors.map((error) => error.message).join('; '));
  }
  if (!data.data) throw new Error('The API returned no data.');
  return data.data;
}

async function loadAllRows(graphql, table) {
  const rows = [];
  let after = 0;

  while (true) {
    const data = await query(graphql, { uid: userId, after });
    const page = data[table];
    if (!Array.isArray(page)) throw new Error('The API returned an unexpected response.');
    if (!page.length) return rows;

    for (const row of page) {
      if (!Number.isSafeInteger(row.id) || row.id <= after) {
        throw new Error('The API returned inconsistent pagination.');
      }
      after = row.id;
      rows.push(row);
    }
  }
}

async function loadProfile() {

  const userData = await query('{ user { id login } }');
  const user = userData.user.find((user) => user.id === userId);
  if (!user) throw new Error('Your user profile could not be found.');

  const [tx, results] = await Promise.all([
    loadAllRows(`
      query Transactions($uid: Int!, $after: Int!) {
        transaction(
          where: {userId: {_eq: $uid}, type: {_in: ["xp", "up", "down"]}, id: {_gt: $after}}
          order_by: {id: asc}
          limit: 200
        ) {
          id amount type createdAt
        }
      }
    `, 'transaction'),
    loadAllRows(`
      query Results($uid: Int!, $after: Int!) {
        result(
          where: {userId: {_eq: $uid}, id: {_gt: $after}}
          order_by: {id: asc}
          limit: 200
        ) {
          id grade createdAt path
          object { name type }
        }
      }
    `, 'result'),
  ]);

  results.sort((first, second) => Date.parse(second.createdAt) - Date.parse(first.createdAt) || second.id - first.id);
  return { user, tx, results };
}

function renderProfile({ user, tx, results }) {
  document.getElementById('userLogin').textContent = `${user.login}'s profile`;

  const xpTx = tx.filter((transaction) => transaction.type === 'xp');
  const totalXP = xpTx.reduce((sum, transaction) => sum + Number(transaction.amount), 0);
  document.getElementById('totalXP').textContent = totalXP.toLocaleString();

  const auditUp = tx.filter((transaction) => transaction.type === 'up')
    .reduce((sum, transaction) => sum + Number(transaction.amount), 0);
  const auditDown = tx.filter((transaction) => transaction.type === 'down')
    .reduce((sum, transaction) => sum + Number(transaction.amount), 0);
  document.getElementById('auditRatio').textContent = auditDown > 0 ? (auditUp / auditDown).toFixed(2) : '—';

  const graded = results.filter((result) => result.grade != null);
  const passed = graded.filter((result) => result.grade >= 1).length;
  document.getElementById('passRate').textContent = graded.length
    ? `${(passed / graded.length * 100).toFixed(1)}%`
    : '—';

  renderXPChart(xpTx);
  renderDonutChart(passed, graded.length - passed);

  const tbody = document.getElementById('resultsBody');
  tbody.replaceChildren();
  for (const result of results.slice(0, 20)) {
    const row = document.createElement('tr');
    const status = result.grade == null ? 'PENDING' : result.grade >= 1 ? 'PASS' : 'FAIL';
    const cells = [
      result.object?.name || result.path?.split('/').pop() || '—',
      result.object?.type || '—',
      result.grade == null ? '—' : `${(result.grade * 100).toFixed(1)}%`,
      status,
      new Date(result.createdAt).toLocaleDateString('en-GB', { timeZone: 'UTC' }),
    ];
    for (const value of cells) {
      const cell = document.createElement('td');
      cell.textContent = value;
      row.appendChild(cell);
    }
    tbody.appendChild(row);
  }
}

function renderXPChart(transactions) {
  const box = document.getElementById('xpChart');
  box.replaceChildren();
  if (!transactions.length) {
    box.textContent = 'No XP yet.';
    return;
  }

  const monthly = new Map();
  for (const transaction of transactions) {
    const month = new Date(transaction.createdAt).toISOString().slice(0, 7);
    monthly.set(month, (monthly.get(month) || 0) + Number(transaction.amount));
  }

  const months = [...monthly.keys()].sort();
  const date = new Date(`${months[0]}-01T00:00:00Z`);
  const lastMonth = new Date(`${months.at(-1)}-01T00:00:00Z`);
  const data = [];
  while (date <= lastMonth) {
    const month = date.toISOString().slice(0, 7);
    data.push({ month, amount: monthly.get(month) || 0 });
    date.setUTCMonth(date.getUTCMonth() + 1);
  }

  const width = Math.max(660, data.length * 60 + 65);
  const height = 260;
  const left = 55;
  const top = 15;
  const plotWidth = width - left - 15;
  const plotHeight = height - top - 55;
  const minimum = Math.min(0, ...data.map((month) => month.amount));
  const maximum = Math.max(1, ...data.map((month) => month.amount));
  const y = (amount) => top + (maximum - amount) / (maximum - minimum) * plotHeight;
  const columnWidth = plotWidth / data.length;
  const svg = svgEl('svg', { viewBox: `0 0 ${width} ${height}`, role: 'img', 'aria-label': 'XP earned per month' });
  svg.style.minWidth = `${width}px`;

  for (let tick = 0; tick <= 4; tick++) {
    const amount = minimum + (maximum - minimum) * tick / 4;
    svg.appendChild(svgEl('line', { x1: left, x2: width - 15, y1: y(amount), y2: y(amount), stroke: '#e2e8f0' }));
    svg.appendChild(svgEl('text', {
      x: left - 8, y: y(amount) + 4, 'text-anchor': 'end', 'font-size': 12, fill: '#64748b',
    }, Math.round(amount).toLocaleString()));
  }

  data.forEach(({ month, amount }, index) => {
    const x = left + columnWidth * index + 4;
    const label = new Date(`${month}-01T00:00:00Z`).toLocaleDateString('en-GB', {
      month: 'short', year: 'numeric', timeZone: 'UTC',
    });
    const description = `${label}: ${amount.toLocaleString()} XP`;
    const bar = svgEl('rect', {
      x, y: Math.min(y(0), y(amount)), width: columnWidth - 8,
      height: Math.abs(y(amount) - y(0)), rx: 3, fill: '#4f46e5',
      tabindex: 0, 'aria-label': description,
    });
    bar.appendChild(svgEl('title', {}, description));
    svg.appendChild(bar);
    svg.appendChild(svgEl('text', {
      x: x + (columnWidth - 8) / 2, y: top + plotHeight + 20,
      'text-anchor': 'middle', 'font-size': 12, fill: '#64748b',
      transform: `rotate(-30,${x + (columnWidth - 8) / 2},${top + plotHeight + 20})`,
    }, label));
  });
  box.appendChild(svg);
}

function renderDonutChart(passed, failed) {
  const box = document.getElementById('pfChart');
  box.replaceChildren();
  const total = passed + failed;
  if (!total) {
    box.textContent = 'No graded results yet.';
    return;
  }

  const svg = svgEl('svg', { viewBox: '0 0 360 220', role: 'img', 'aria-label': `${passed} passed and ${failed} failed attempts` });
  const circumference = 2 * Math.PI * 70;
  const passedLength = passed / total * circumference;
  svg.appendChild(svgEl('circle', { cx: 105, cy: 110, r: 70, fill: 'none', stroke: '#ef4444', 'stroke-width': 26 }));
  if (passed > 0) {
    svg.appendChild(svgEl('circle', {
      cx: 105, cy: 110, r: 70, fill: 'none', stroke: '#22c55e', 'stroke-width': 26,
      'stroke-dasharray': `${passedLength} ${circumference - passedLength}`,
      transform: 'rotate(-90 105 110)',
    }));
  }
  svg.appendChild(svgEl('text', { x: 105, y: 110, 'text-anchor': 'middle', 'font-size': 24, 'font-weight': 'bold', fill: '#1e293b' }, total));
  svg.appendChild(svgEl('text', { x: 105, y: 132, 'text-anchor': 'middle', 'font-size': 14, fill: '#64748b' }, 'Attempts'));

  [{ label: 'Pass', amount: passed, color: '#22c55e' }, { label: 'Fail', amount: failed, color: '#ef4444' }]
    .forEach(({ label, amount, color }, index) => {
      const y = 87 + index * 30;
      svg.appendChild(svgEl('rect', { x: 200, y, width: 14, height: 14, rx: 2, fill: color }));
      svg.appendChild(svgEl('text', { x: 222, y: y + 12, 'font-size': 14, fill: '#475569' }, `${label}: ${amount}`));
    });
  box.appendChild(svg);
}

function svgEl(tag, attributes = {}, text = '') {
  const element = document.createElementNS('http://www.w3.org/2000/svg', tag);
  for (const [name, value] of Object.entries(attributes)) element.setAttribute(name, value);
  element.textContent = text;
  return element;
}


async function initializeProfile() {
  const loading = document.getElementById('loading');
  const content = document.getElementById('content');
  loading.hidden = false;
  loading.textContent = 'Loading…';
  content.hidden = true;

  try {
    token = localStorage.getItem(TOKEN_KEY);
    if (!token) {
      handleLogout();
      return;
    }
    userId = extractUserId(token);
  } catch {
    handleLogout();
    return;
  }

  try {
    const data = await loadProfile();
    if (!token) return;
    renderProfile(data);
    loading.hidden = true;
    content.hidden = false;
  } catch (error) {
    loading.textContent = error.message;
  }
}

document.addEventListener('DOMContentLoaded', () => {
  const loginForm = document.getElementById('loginForm');
  if (loginForm) {
    loginForm.addEventListener('submit', handleLogin);
    return;
  }

  document.getElementById('logoutBtn').addEventListener('click', handleLogout);
  initializeProfile();
});

window.addEventListener('pageshow', (event) => {
  if (event.persisted && document.getElementById('logoutBtn')) initializeProfile();
});
