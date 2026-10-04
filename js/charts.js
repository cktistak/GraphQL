const monthFormatter = new Intl.DateTimeFormat('en-GB', {
  month: 'short', year: 'numeric', timeZone: 'UTC',
});

export function renderXPChart(transactions) {
  const box = chartContainer('xpChart', transactions.length, 'No XP yet.');
  if (!box) return;

  const monthly = new Map();
  for (const tx of transactions) {
    const month = new Date(tx.createdAt).toISOString().slice(0, 7);
    monthly.set(month, (monthly.get(month) || 0) + Number(tx.amount));
  }

  const months = [...monthly.keys()].sort();
  const date = new Date(`${months[0]}-01T00:00:00Z`);
  const last = months.at(-1);
  const data = [];
  while (date.toISOString().slice(0, 7) <= last) {
    const month = date.toISOString().slice(0, 7);
    data.push({ label: monthFormatter.format(date), amount: monthly.get(month) || 0 });
    date.setUTCMonth(date.getUTCMonth() + 1);
  }

  const width = Math.max(660, data.length * 60 + 65);
  const height = 260;
  const left = 55;
  const top = 15;
  const plotHeight = height - top - 55;
  const columnWidth = (width - left - 15) / data.length;
  const minimum = Math.min(0, ...data.map((item) => item.amount));
  const maximum = Math.max(1, ...data.map((item) => item.amount));
  const y = (amount) => top + (maximum - amount) / (maximum - minimum) * plotHeight;
  const svg = svgEl('svg', {
    viewBox: `0 0 ${width} ${height}`, role: 'img',
    'aria-label': 'XP earned per month', 'aria-describedby': 'xpValuesDescription',
  });
  svg.style.minWidth = `${width}px`;
  svg.appendChild(svgEl('desc', { id: 'xpValuesDescription' },
    data.map(({ label, amount }) => `${label}: ${amount.toLocaleString()} XP`).join('; ')
  ));

  for (let tick = 0; tick <= 4; tick++) {
    const amount = minimum + (maximum - minimum) * tick / 4;
    svg.appendChild(svgEl('line', {
      x1: left, x2: width - 15, y1: y(amount), y2: y(amount), stroke: 'var(--border)',
    }));
    drawText(svg, left - 8, y(amount) + 4, Math.round(amount).toLocaleString(), {
      'text-anchor': 'end',
    });
  }

  data.forEach(({ label, amount }, index) => {
    const x = left + columnWidth * index + 4;
    const center = x + (columnWidth - 8) / 2;
    const bar = svgEl('rect', {
      x, y: Math.min(y(0), y(amount)), width: columnWidth - 8,
      height: Math.abs(y(amount) - y(0)), rx: 3, fill: 'var(--accent)',
    });
    bar.appendChild(svgEl('title', {}, `${label}: ${amount.toLocaleString()} XP`));
    svg.appendChild(bar);
    drawText(svg, center, top + plotHeight + 20, label, {
      'text-anchor': 'middle',
      transform: `rotate(-30,${center},${top + plotHeight + 20})`,
    });
  });

  box.appendChild(svg);
}

export function renderDonutChart(passed, failed) {
  const total = passed + failed;
  const box = chartContainer('pfChart', total, 'No graded results yet.');
  if (!box) return;

  const svg = svgEl('svg', {
    viewBox: '0 0 360 220', role: 'img',
    'aria-label': `${passed} passed and ${failed} failed attempts`,
  });
  const circumference = 2 * Math.PI * 70;
  const passedLength = passed / total * circumference;
  svg.appendChild(svgEl('circle', {
    cx: 105, cy: 110, r: 70, fill: 'none', stroke: 'var(--danger)', 'stroke-width': 26,
  }));

  if (passed > 0) {
    svg.appendChild(svgEl('circle', {
      cx: 105, cy: 110, r: 70, fill: 'none', stroke: 'var(--success)', 'stroke-width': 26,
      'stroke-dasharray': `${passedLength} ${circumference - passedLength}`,
      transform: 'rotate(-90 105 110)',
    }));
  }

  drawText(svg, 105, 110, total, {
    'text-anchor': 'middle', 'font-size': 24, 'font-weight': 'bold', fill: 'var(--text)',
  });
  drawText(svg, 105, 132, 'Attempts', { 'text-anchor': 'middle', 'font-size': 14 });

  const legend = [
    { label: 'Pass', amount: passed, color: 'var(--success)' },
    { label: 'Fail', amount: failed, color: 'var(--danger)' },
  ];
  legend.forEach(({ label, amount, color }, index) => {
    const y = 87 + index * 30;
    svg.appendChild(svgEl('rect', { x: 200, y, width: 14, height: 14, rx: 2, fill: color }));
    drawText(svg, 222, y + 12, `${label}: ${amount}`, {
      'font-size': 14, fill: 'var(--text)',
    });
  });

  box.appendChild(svg);
}

export function renderAuditRatioChart(given, received) {
  const box = chartContainer('auditRatioChart', received, 'Ratio available once you receive audit XP.');
  if (!box) return;

  const ratio = given / received;
  const maximum = Math.max(2, Math.ceil(ratio));
  const x = (value) => 16 + value / maximum * 328;
  const color = ratio >= 1 ? 'var(--success)' : 'var(--danger)';
  const svg = svgEl('svg', {
    viewBox: '0 0 360 90', role: 'img',
    'aria-label': `Audit ratio ${ratio.toFixed(2)}. Balanced at 1.00. Scale 0 to ${maximum.toFixed(2)}.`,
  });

  svg.appendChild(svgEl('rect', {
    x: 16, y: 36, width: 328, height: 18, rx: 9, fill: 'var(--border)',
  }));
  svg.appendChild(svgEl('rect', {
    x: 16, y: 36, width: x(ratio) - 16, height: 18, rx: 9, fill: color,
  }));
  svg.appendChild(svgEl('line', {
    x1: x(1), x2: x(1), y1: 28, y2: 62, stroke: 'var(--text)', 'stroke-width': 2,
  }));
  svg.appendChild(svgEl('circle', { cx: x(ratio), cy: 45, r: 6, fill: 'var(--text)' }));
  drawText(svg, x(1) + 6, 20, '1.00 · Balanced', { 'font-size': 16 });
  drawText(svg, 16, 80, '0', { 'font-size': 16 });
  drawText(svg, 344, 80, maximum.toFixed(2), { 'text-anchor': 'end', 'font-size': 16 });

  box.appendChild(svg);
}

function chartContainer(id, hasData, emptyMessage) {
  const box = document.getElementById(id);
  box.replaceChildren();
  if (!hasData) box.textContent = emptyMessage;
  return hasData ? box : null;
}

function drawText(svg, x, y, text, attributes = {}) {
  svg.appendChild(svgEl('text', {
    x, y, 'font-size': 12, fill: 'var(--muted)', ...attributes,
  }, text));
}

function svgEl(tag, attributes = {}, text = '') {
  const element = document.createElementNS('http://www.w3.org/2000/svg', tag);
  for (const [name, value] of Object.entries(attributes)) element.setAttribute(name, value);
  element.textContent = text;
  return element;
}