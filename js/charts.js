// Each function returns SVG markup. Only numbers and labels built here are
// inserted into it, so it is safe to assign to innerHTML.

const monthOf = (date) => new Date(date).toISOString().slice(0, 7); // "YYYY-MM", in UTC
const monthName = new Intl.DateTimeFormat('en-GB', { month: 'short', year: 'numeric', timeZone: 'UTC' });

// Bar chart of XP per month. The transactions are sorted oldest first.
export function xpChart(transactions) {
  const totals = {};
  for (const { createdAt, amount } of transactions) {
    const month = monthOf(createdAt);
    totals[month] = (totals[month] ?? 0) + amount;
  }

  // One bar for every month from the first to the last, including months without XP.
  const months = [];
  const date = new Date(monthOf(transactions[0].createdAt));
  const last = monthOf(transactions.at(-1).createdAt);
  while (monthOf(date) <= last) {
    months.push({ label: monthName.format(date), xp: totals[monthOf(date)] ?? 0 });
    date.setUTCMonth(date.getUTCMonth() + 1);
  }

  // Plot area: x from 55 to width - 15, y from 15 (most XP) down to 205 (no XP).
  const width = Math.max(660, months.length * 60 + 70);
  const barWidth = (width - 70) / months.length;
  const max = Math.max(1, ...months.map((month) => month.xp));
  const y = (xp) => 205 - xp / max * 190;

  const grid = [0, 0.25, 0.5, 0.75, 1].map((fraction) => {
    const xp = fraction * max;
    return `
      <line x1="55" x2="${width - 15}" y1="${y(xp)}" y2="${y(xp)}" stroke="var(--border)"/>
      <text x="47" y="${y(xp) + 4}" text-anchor="end">${Math.round(xp).toLocaleString()}</text>`;
  });
  const bars = months.map(({ label, xp }, index) => {
    const x = 55 + index * barWidth;
    const center = x + barWidth / 2;
    return `
      <rect x="${x + 4}" y="${y(xp)}" width="${barWidth - 8}" height="${205 - y(xp)}" rx="3" fill="var(--accent)">
        <title>${label}: ${xp.toLocaleString()} XP</title>
      </rect>
      <text x="${center}" y="225" text-anchor="middle" transform="rotate(-30 ${center} 225)">${label}</text>`;
  });

  return `
    <svg viewBox="0 0 ${width} 260" style="min-width: ${width}px" role="img" aria-label="XP earned per month"
      fill="var(--muted)" font-size="12">${grid.join('')}${bars.join('')}
    </svg>`;
}

// Donut chart: the green arc is the share of passed attempts, the red ring behind it the rest.
export function passFailChart(passed, failed) {
  const circumference = 2 * Math.PI * 70;
  const passedLength = passed / (passed + failed) * circumference;
  return `
    <svg viewBox="0 0 360 220" role="img" aria-label="${passed} passed and ${failed} failed attempts"
      fill="var(--text)" font-size="14">
      <circle cx="105" cy="110" r="70" fill="none" stroke="var(--danger)" stroke-width="26"/>
      <circle cx="105" cy="110" r="70" fill="none" stroke="var(--success)" stroke-width="26"
        stroke-dasharray="${passedLength} ${circumference}" transform="rotate(-90 105 110)"/>
      <text x="105" y="110" text-anchor="middle" font-size="24" font-weight="bold">${passed + failed}</text>
      <text x="105" y="132" text-anchor="middle" fill="var(--muted)">Attempts</text>
      <rect x="200" y="87" width="14" height="14" rx="2" fill="var(--success)"/>
      <text x="222" y="99">Pass: ${passed}</text>
      <rect x="200" y="117" width="14" height="14" rx="2" fill="var(--danger)"/>
      <text x="222" y="129">Fail: ${failed}</text>
    </svg>`;
}

// Bar from 0 to the audit ratio, with a marker at 1.00 (as much audit XP done as received).
export function auditChart(ratio) {
  const max = Math.max(2, Math.ceil(ratio));
  const x = (value) => 16 + value / max * 328;
  return `
    <svg viewBox="0 0 360 90" role="img" aria-label="Audit ratio ${ratio.toFixed(1)}, balanced at 1.00"
      fill="var(--muted)" font-size="16">
      <rect x="16" y="36" width="328" height="18" rx="9" fill="var(--border)"/>
      <rect x="16" y="36" width="${x(ratio) - 16}" height="18" rx="9" fill="${ratio >= 1 ? 'var(--success)' : 'var(--danger)'}"/>
      <line x1="${x(1)}" x2="${x(1)}" y1="28" y2="62" stroke="var(--text)" stroke-width="2"/>
      <circle cx="${x(ratio)}" cy="45" r="6" fill="var(--text)"/>
      <text x="${x(1) + 6}" y="20">1.00 · Balanced</text>
      <text x="16" y="80">0</text>
      <text x="344" y="80" text-anchor="end">${max.toFixed(2)}</text>
    </svg>`;
}
