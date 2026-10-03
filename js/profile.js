import { renderXPChart, renderDonutChart, renderAuditChart, renderAuditRatioChart } from './charts.js';

const byId = (id) => document.getElementById(id);
const formatDate = (date) => date ? new Date(date).toLocaleDateString('en-GB', { timeZone: 'UTC' }) : '—';
const sum = (transactions, type) => transactions.reduce(
  (total, tx) => total + (tx.type === type ? Number(tx.amount) : 0), 0);
const activityName = (activity) => activity.object?.name || activity.path?.split('/').filter(Boolean).pop() || '—';

const sections = {
  personal: renderPersonal,
  progress: renderProgress,
  audits: renderAudits,
  activities: renderActivities,
  skills: renderSkills,
  results: renderResults,
  statistics: renderStatistics,
};

export function renderHeader({ user }) {
  setText({
    userLogin: `${user.login}'s profile`,
    userDetails: [`ID ${user.id}`, user.campus, user.createdAt && `Joined ${formatDate(user.createdAt)}`]
      .filter(Boolean).join(' · '),
  });
}

export function renderSection(id, profile) {
  sections[id](profile);
}

function renderPersonal({ user }) {
  setText({
    fullName: [user.firstName, user.lastName].filter(Boolean).join(' ') || '—',
    email: user.email || '—', campus: user.campus || '—', joined: formatDate(user.createdAt),
  });
}

function renderProgress({ level, transactions }) {
  setText({
    level: level == null ? '—' : Number(level).toLocaleString(),
    totalXP: sum(transactions, 'xp').toLocaleString(),
  });
}

function renderAudits({ transactions }) {
  const given = sum(transactions, 'up');
  const received = sum(transactions, 'down');
  const difference = given - received;
  setText({
    auditRatio: received > 0 ? (given / received).toFixed(2) : '—',
    auditGiven: `${given.toLocaleString()} XP`, auditReceived: `${received.toLocaleString()} XP`,
    auditBalance: !received ? 'No received audit XP yet.' : difference < 0
      ? `${(-difference).toLocaleString()} more audit XP needed to reach a ratio of 1.00.`
      : `${difference.toLocaleString()} audit XP above a ratio of 1.00.`,
  });
  renderAuditRatioChart(given, received);
}

function renderActivities({ transactions }) {
  const activities = new Map();
  for (const tx of transactions) {
    if (tx.type !== 'xp' || !tx.path) continue;
    const activity = activities.get(tx.path) || {
      name: activityName(tx), type: tx.object?.type || '—', path: tx.path, xp: 0,
    };
    activity.xp += Number(tx.amount);
    activities.set(tx.path, activity);
  }
  const sorted = [...activities.values()].sort((a, b) => b.xp - a.xp);
  setText({ activitySummary: `${sorted.length} activities with XP · Highest XP first` });
  const rows = sorted.map(({ name, type, xp, path }) => [name, type, xp.toLocaleString(), path]);
  renderTable('activitiesBody', rows, 4, 'No activity XP yet.');
}

function renderSkills({ transactions }) {
  const skills = new Map();
  for (const tx of transactions) {
    if (!tx.type.startsWith('skill_')) continue;
    skills.set(tx.type, Math.max(skills.get(tx.type) ?? -Infinity, Number(tx.amount)));
  }
  const sorted = [...skills.entries()].sort((a, b) => b[1] - a[1]);
  const rows = sorted.map(([type, amount]) => [
    type.replace(/^skill_/, '').replace(/[-_]/g, ' '), amount.toLocaleString(),
  ]);
  renderTable('skillsBody', rows, 2, 'No skills recorded yet.');
}

function resultCounts(results) {
  const graded = results.filter((result) => result.grade != null);
  const passed = graded.filter((result) => result.grade >= 1).length;
  return { passed, failed: graded.length - passed, pending: results.length - graded.length };
}

function renderResults({ results }) {
  const { passed, failed, pending } = resultCounts(results);
  const graded = passed + failed;
  setText({
    passRate: graded ? `${(passed / graded * 100).toFixed(1)}%` : '—',
    attemptSummary: `${passed} passed · ${failed} failed · ${pending} pending attempts`,
  });
  renderTable('resultsBody', results.slice(0, 20).map((result) => {
    const status = result.grade == null ? 'pending' : result.grade >= 1 ? 'pass' : 'fail';
    const badge = document.createElement('span');
    badge.className = `status ${status}`;
    badge.textContent = status.toUpperCase();
    return [activityName(result), result.object?.type || '—',
      result.grade == null ? '—' : `${(result.grade * 100).toFixed(1)}%`, badge, formatDate(result.createdAt)];
  }), 5, 'No results yet.');
}

function renderStatistics({ transactions, results }) {
  const { passed, failed } = resultCounts(results);
  renderXPChart(transactions.filter((tx) => tx.type === 'xp'));
  renderDonutChart(passed, failed);
  renderAuditChart(sum(transactions, 'up'), sum(transactions, 'down'));
}

function setText(values) {
  for (const [id, value] of Object.entries(values)) byId(id).textContent = value;
}

function renderTable(id, rows, columns, emptyMessage) {
  const body = byId(id);
  body.replaceChildren();
  for (const values of rows.length ? rows : [[emptyMessage]]) {
    const row = document.createElement('tr');
    for (const value of values) {
      const cell = document.createElement('td');
      if (typeof value === 'string') cell.textContent = value;
      else cell.appendChild(value);
      row.appendChild(cell);
    }
    if (!rows.length) {
      row.children[0].colSpan = columns;
      row.children[0].className = 'empty-state';
    }
    body.appendChild(row);
  }
}
