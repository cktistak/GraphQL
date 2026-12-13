import { signin, loadProfile } from './api.js';
import { xpChart, passFailChart, auditChart } from './charts.js';

const TOKEN_KEY = 'zone01_token';
const byId = (id) => document.getElementById(id);
const formatDate = (date) => new Date(date).toLocaleDateString('en-GB', { timeZone: 'UTC' });
const nameOf = (item) => item.object?.name ?? item.path.split('/').pop();
const typeOf = (item) => item.object?.type ?? '—';
const statusOf = (grade) => (grade == null ? 'pending' : grade >= 1 ? 'pass' : 'fail');
const countStatus = (results, status) => results.filter((result) => statusOf(result.grade) === status).length;

// Session: the page shows the profile when a token is saved, and the login form otherwise.

async function start() {
  const token = localStorage.getItem(TOKEN_KEY);
  if (token) {
    try {
      renderProfile(await loadProfile(token));
      return show('profile');
    } catch {
      // The token expired or is invalid, or Zone01 could not be reached.
      localStorage.removeItem(TOKEN_KEY);
      byId('error').textContent = 'Could not load your profile. Please sign in again.';
    }
  }
  show('login');
}

async function login(event) {
  event.preventDefault();
  const button = event.target.querySelector('button');
  const error = byId('error');
  button.disabled = true;
  error.textContent = '';
  try {
    const token = await signin(byId('identifier').value.trim(), byId('password').value);
    localStorage.setItem(TOKEN_KEY, token);
    location.reload();
  } catch (err) {
    // fetch fails with a TypeError when the server cannot be reached.
    error.textContent = err instanceof TypeError ? 'Cannot connect to Zone01. Please try again.' : err.message;
    button.disabled = false;
  }
}

function logout() {
  localStorage.removeItem(TOKEN_KEY);
  location.reload();
}

function show(view) {
  for (const id of ['loading', 'login', 'profile']) byId(id).hidden = id !== view;
}

function selectTab(selected) {
  for (const tab of document.querySelectorAll('[data-tab]')) {
    tab.setAttribute('aria-current', tab === selected);
    byId(tab.dataset.tab).hidden = tab !== selected;
  }
}

// Profile sections, one function per tab.

function renderProfile({ user: [user], level: [level], totalXp, transaction: transactions, result: results }) {
  const xp = transactions.filter((tx) => tx.type === 'xp');
  renderPersonal(user);
  renderProgress(level?.amount, totalXp?.aggregate?.sum?.amount, xp);
  renderAudits(user);
  renderActivities(xp);
  renderSkills(transactions);
  renderResults(results);
  renderStatistics(xp, results);
}

function renderPersonal(user) {
  setText({
    userLogin: `${user.login}'s profile`,
    userId: `ID ${user.id}`,
    fullName: [user.firstName, user.lastName].join(' '),
    email: user.email,
    campus: user.campus,
    joined: formatDate(user.createdAt),
  });
}

function renderProgress(level, totalXp, xp) {
  const mainXp = xp.reduce((sum, tx) => sum + tx.amount, 0);
  setText({
    level: level ?? '—',
    totalXP: totalXp == null ? '—' : Number(totalXp).toLocaleString(),
    mainXP: mainXp.toLocaleString(),
  });
}

function renderAudits({ auditRatio, totalUp, totalDown }) {
  const ratio = auditRatio ?? 0;
  const difference = totalUp - totalDown;
  setText({
    auditRatio: ratio.toFixed(1),
    auditDone: `${totalUp.toLocaleString()} XP`,
    auditReceived: `${totalDown.toLocaleString()} XP`,
    auditBalance: difference < 0
      ? `${(-difference).toLocaleString()} more audit XP needed to reach a ratio of 1.00.`
      : `${difference.toLocaleString()} audit XP above a ratio of 1.00.`,
  });
  byId('auditChart').innerHTML = auditChart(ratio);
}

function renderActivities(xp) {
  // Group by path: activities can share a name, but not a path.
  const activities = new Map();
  for (const tx of xp) {
    if (!activities.has(tx.path)) activities.set(tx.path, { name: nameOf(tx), type: typeOf(tx), path: tx.path, xp: 0 });
    activities.get(tx.path).xp += tx.amount;
  }
  const sorted = [...activities.values()].sort((a, b) => b.xp - a.xp);
  byId('activityCount').textContent = `${sorted.length} activities with XP`;
  fillTable('activitiesBody', sorted.map((a) => [a.name, a.type, a.xp.toLocaleString(), a.path]));
}

function renderSkills(transactions) {
  // A skill is recorded again each time it grows, so its highest amount is the current one.
  const skills = new Map();
  for (const { type, amount } of transactions) {
    if (type.startsWith('skill_')) skills.set(type, Math.max(skills.get(type) ?? 0, amount));
  }
  const sorted = [...skills].sort((a, b) => b[1] - a[1]);
  fillTable('skillsBody', sorted.map(([type, amount]) => [type.slice('skill_'.length).replace(/[-_]/g, ' '), amount]));
}

function renderResults(results) {
  const passed = countStatus(results, 'pass');
  const failed = countStatus(results, 'fail');
  setText({
    passRate: passed + failed ? `${(passed / (passed + failed) * 100).toFixed(1)}%` : '—',
    attemptSummary: `${passed} passed · ${failed} failed · ${countStatus(results, 'pending')} pending attempts`,
  });
  fillTable('resultsBody', results.slice(0, 20).map((result) => {
    const badge = document.createElement('span');
    badge.className = `status ${statusOf(result.grade)}`;
    badge.textContent = statusOf(result.grade);
    const grade = result.grade == null ? '—' : `${(result.grade * 100).toFixed(1)}%`;
    return [nameOf(result), typeOf(result), grade, badge, formatDate(result.createdAt)];
  }));
}

function renderStatistics(xp, results) {
  const passed = countStatus(results, 'pass');
  const failed = countStatus(results, 'fail');
  if (xp.length) byId('xpChart').innerHTML = xpChart(xp);
  if (passed + failed) byId('passFailChart').innerHTML = passFailChart(passed, failed);
}

function setText(values) {
  for (const [id, value] of Object.entries(values)) byId(id).textContent = value;
}

// Replaces the table's "nothing yet" row, if there is anything to show.
function fillTable(id, rows) {
  const body = byId(id);
  if (rows.length) body.replaceChildren();
  for (const values of rows) {
    const row = body.insertRow();
    for (const value of values) row.insertCell().append(value);
  }
}

byId('loginForm').addEventListener('submit', login);
byId('logout').addEventListener('click', logout);
for (const tab of document.querySelectorAll('[data-tab]')) tab.addEventListener('click', () => selectTab(tab));
start();
