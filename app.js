import { signin, extractUserId, loadProfile, SessionError } from './api.js';
import { renderXPChart, renderDonutChart } from './charts.js';

const TOKEN_KEY = 'zone01_token';
let token = null;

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
  button.textContent = 'Signing in…';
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
    button.textContent = 'Sign In';
  }
}

function handleLogout() {
  token = null;
  document.getElementById('content').hidden = true;

  try {
    localStorage.removeItem(TOKEN_KEY);
  } catch {
    // Storage can be disabled; still return to the login page.
  }
  window.location.replace('index.html');
}

function sumAmounts(transactions) {
  return transactions.reduce((total, transaction) => total + Number(transaction.amount), 0);
}

function renderProfile({ user, level, tx, results }) {
  document.getElementById('userLogin').textContent = `${user.login}'s profile`;

  const details = [`ID ${user.id}`];
  if (user.campus) details.push(user.campus);
  if (user.createdAt) {
    const joined = new Date(user.createdAt).toLocaleDateString('en-GB', { timeZone: 'UTC' });
    details.push(`Joined ${joined}`);
  }
  document.getElementById('userDetails').textContent = details.join(' · ');
  document.getElementById('level').textContent = level == null ? '—' : Number(level).toLocaleString();

  const xpTx = tx.filter((transaction) => transaction.type === 'xp');
  const totalXP = sumAmounts(xpTx);
  document.getElementById('totalXP').textContent = totalXP.toLocaleString();

  const auditUp = sumAmounts(tx.filter((transaction) => transaction.type === 'up'));
  const auditDown = sumAmounts(tx.filter((transaction) => transaction.type === 'down'));
  document.getElementById('auditRatio').textContent = auditDown > 0 ? (auditUp / auditDown).toFixed(2) : '—';

  // Count every graded attempt; null grades are still pending.
  const graded = results.filter((result) => result.grade != null);
  const passed = graded.filter((result) => result.grade >= 1).length;
  document.getElementById('passRate').textContent = graded.length
    ? `${(passed / graded.length * 100).toFixed(1)}%`
    : '—';

  renderXPChart(xpTx);
  renderDonutChart(passed, graded.length - passed);

  const tbody = document.getElementById('resultsBody');
  tbody.replaceChildren();
  if (!results.length) {
    const row = document.createElement('tr');
    const cell = document.createElement('td');
    cell.colSpan = 5;
    cell.className = 'empty-state';
    cell.textContent = 'No results yet.';
    row.appendChild(cell);
    tbody.appendChild(row);
    return;
  }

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
    cells.forEach((value, index) => {
      const cell = document.createElement('td');
      if (index === 3) {
        const badge = document.createElement('span');
        badge.className = `status ${status.toLowerCase()}`;
        badge.textContent = value;
        cell.appendChild(badge);
      } else {
        cell.textContent = value;
      }
      row.appendChild(cell);
    });
    tbody.appendChild(row);
  }
}

async function initializeProfile() {
  const loading = document.getElementById('loading');
  const content = document.getElementById('content');
  loading.hidden = false;
  loading.textContent = 'Loading…';
  content.hidden = true;
  let userId;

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
    const data = await loadProfile(token, userId);
    if (!token) return;
    renderProfile(data);
    loading.hidden = true;
    content.hidden = false;
  } catch (error) {
    if (!token) return;
    if (error instanceof SessionError) {
      handleLogout();
      return;
    }
    loading.textContent = error instanceof TypeError ? 'Cannot connect to Zone01. Please try again.' : error.message;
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

// Recheck the session if the browser restores a cached profile with Back.
window.addEventListener('pageshow', (event) => {
  if (event.persisted && document.getElementById('logoutBtn')) initializeProfile();
});
