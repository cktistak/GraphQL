import { signin, extractUserId, loadProfile, SessionError } from './api.js';
import { renderXPChart, renderDonutChart } from './charts.js';

const TOKEN_KEY = 'zone01_token';
let token = null;
let profileData = null;
let loadingProfile = false;
const renderedTabs = new Set();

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
  profileData = null;
  renderedTabs.clear();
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
  profileData = { user, level, tx, results };
  renderedTabs.clear();
  document.getElementById('userLogin').textContent = `${user.login}'s profile`;

  const details = [`ID ${user.id}`];
  if (user.campus) details.push(user.campus);
  if (user.createdAt) {
    const joined = new Date(user.createdAt).toLocaleDateString('en-GB', { timeZone: 'UTC' });
    details.push(`Joined ${joined}`);
  }
  document.getElementById('userDetails').textContent = details.join(' · ');
  document.getElementById('fullName').textContent = [user.firstName, user.lastName].filter(Boolean).join(' ') || '—';
  document.getElementById('email').textContent = user.email || '—';
  document.getElementById('campus').textContent = user.campus || '—';
  document.getElementById('joined').textContent = user.createdAt
    ? new Date(user.createdAt).toLocaleDateString('en-GB', { timeZone: 'UTC' }) : '—';
  document.getElementById('level').textContent = level == null ? '—' : Number(level).toLocaleString();

  const xpTx = tx.filter((transaction) => transaction.type === 'xp');
  const totalXP = sumAmounts(xpTx);
  document.getElementById('totalXP').textContent = totalXP.toLocaleString();

  const auditUp = sumAmounts(tx.filter((transaction) => transaction.type === 'up'));
  const auditDown = sumAmounts(tx.filter((transaction) => transaction.type === 'down'));
  document.getElementById('auditRatio').textContent = auditDown > 0 ? (auditUp / auditDown).toFixed(2) : '—';
  document.getElementById('auditGiven').textContent = `${auditUp.toLocaleString()} XP`;
  document.getElementById('auditReceived').textContent = `${auditDown.toLocaleString()} XP`;
  document.getElementById('auditBalance').textContent = !auditDown
    ? 'No received audit XP yet.'
    : auditUp < auditDown
      ? `${(auditDown - auditUp).toLocaleString()} more audit XP needed to reach a ratio of 1.00.`
      : `${(auditUp - auditDown).toLocaleString()} audit XP above a ratio of 1.00.`;

  // Count every graded attempt; null grades are still pending.
  const graded = results.filter((result) => result.grade != null);
  const passed = graded.filter((result) => result.grade >= 1).length;
  document.getElementById('passRate').textContent = graded.length
    ? `${(passed / graded.length * 100).toFixed(1)}%`
    : '—';

  document.getElementById('attemptSummary').textContent =
    `${passed} passed · ${graded.length - passed} failed · ${results.length - graded.length} pending attempts`;

  activateTab(document.querySelector('[role="tab"][aria-selected="true"]'));
}

function activateTab(selectedTab) {
  for (const tab of document.querySelectorAll('[role="tab"]')) {
    const selected = tab === selectedTab;
    tab.setAttribute('aria-selected', selected);
    tab.tabIndex = selected ? 0 : -1;
    document.getElementById(tab.getAttribute('aria-controls')).hidden = !selected;
  }
  renderSection(selectedTab.getAttribute('aria-controls'));
}

function initializeTabs() {
  const tabs = [...document.querySelectorAll('[role="tab"]')];
  tabs.forEach((tab, index) => {
    tab.addEventListener('click', () => activateTab(tab));
    tab.addEventListener('keydown', (event) => {
      const next = { ArrowRight: (index + 1) % tabs.length, ArrowLeft: (index + tabs.length - 1) % tabs.length,
        Home: 0, End: tabs.length - 1 }[event.key];
      if (next == null) return;
      event.preventDefault();
      activateTab(tabs[next]);
      tabs[next].focus();
    });
  });
}

function renderSection(id) {
  if (!profileData || renderedTabs.has(id)) return;
  const { tx, results } = profileData;
  if (id === 'progress') renderXPChart(tx.filter((transaction) => transaction.type === 'xp'));
  if (id === 'activities') renderActivities(tx.filter((transaction) => transaction.type === 'xp'));
  if (id === 'skills') renderSkills(tx);
  if (id === 'results') {
    const graded = results.filter((result) => result.grade != null);
    const passed = graded.filter((result) => result.grade >= 1).length;
    renderDonutChart(passed, graded.length - passed);
    renderResults(results);
  }
  renderedTabs.add(id);
}

function renderResults(results) {
  renderTable('resultsBody', results.slice(0, 20).map((result) => {
    const status = result.grade == null ? 'PENDING' : result.grade >= 1 ? 'PASS' : 'FAIL';
    const badge = document.createElement('span');
    badge.className = `status ${status.toLowerCase()}`;
    badge.textContent = status;
    return [
      result.object?.name || result.path?.split('/').pop() || '—',
      result.object?.type || '—',
      result.grade == null ? '—' : `${(result.grade * 100).toFixed(1)}%`,
      badge,
      new Date(result.createdAt).toLocaleDateString('en-GB', { timeZone: 'UTC' }),
    ];
  }), 5, 'No results yet.');
}

function renderActivities(transactions) {
  const activities = new Map();
  for (const transaction of transactions) {
    if (!transaction.path) continue;
    const activity = activities.get(transaction.path) || {
      name: transaction.object?.name || transaction.path.split('/').filter(Boolean).pop(),
      type: transaction.object?.type || '—', path: transaction.path, xp: 0,
    };
    activity.xp += Number(transaction.amount);
    activities.set(transaction.path, activity);
  }
  const sorted = [...activities.values()].sort((first, second) => second.xp - first.xp);
  document.getElementById('activitySummary').textContent = `${sorted.length} activities with XP · Highest XP first`;
  renderTable('activitiesBody', sorted.map((activity) => [
    activity.name, activity.type, activity.xp.toLocaleString(), activity.path,
  ]), 4, 'No activity XP yet.');
}

function renderSkills(transactions) {
  const skills = new Map();
  for (const transaction of transactions) {
    if (!transaction.type.startsWith('skill_')) continue;
    skills.set(transaction.type, Math.max(skills.get(transaction.type) ?? -Infinity, Number(transaction.amount)));
  }
  const sorted = [...skills.entries()].sort((first, second) => second[1] - first[1]);
  renderTable('skillsBody', sorted.map(([type, amount]) => [
    type.slice('skill_'.length).replace(/[-_]/g, ' '), amount.toLocaleString(),
  ]), 2, 'No skills recorded yet.');
}

function renderTable(id, rows, columns, emptyMessage) {
  const body = document.getElementById(id);
  body.replaceChildren();
  if (!rows.length) {
    const cell = document.createElement('td');
    cell.colSpan = columns;
    cell.className = 'empty-state';
    cell.textContent = emptyMessage;
    const row = document.createElement('tr');
    row.appendChild(cell);
    body.appendChild(row);
    return;
  }
  for (const values of rows) {
    const row = document.createElement('tr');
    for (const value of values) {
      const cell = document.createElement('td');
      if (typeof value === 'object') cell.appendChild(value);
      else cell.textContent = value;
      row.appendChild(cell);
    }
    body.appendChild(row);
  }
}

async function initializeProfile() {
  if (loadingProfile) return;
  loadingProfile = true;
  const loading = document.getElementById('loading');
  const message = document.getElementById('loadingMessage');
  const retry = document.getElementById('retryBtn');
  const content = document.getElementById('content');
  const main = document.getElementById('profileMain');
  loading.hidden = false;
  message.textContent = 'Loading your profile and learning history…';
  retry.hidden = true;
  main.setAttribute('aria-busy', 'true');
  content.hidden = true;

  try {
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
    message.textContent = error instanceof TypeError ? 'Cannot connect to Zone01. Please try again.' : error.message;
    retry.hidden = false;
  } finally {
    loadingProfile = false;
    main.setAttribute('aria-busy', 'false');
  }
}

document.addEventListener('DOMContentLoaded', () => {
  const loginForm = document.getElementById('loginForm');
  if (loginForm) {
    loginForm.addEventListener('submit', handleLogin);
    return;
  }

  document.getElementById('logoutBtn').addEventListener('click', handleLogout);
  document.getElementById('retryBtn').addEventListener('click', initializeProfile);
  initializeTabs();
  initializeProfile();
});

// Recheck the session if the browser restores a cached profile with Back.
window.addEventListener('pageshow', (event) => {
  if (event.persisted && document.getElementById('logoutBtn')) initializeProfile();
});
