export function renderXPChart(transactions) {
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
    svg.appendChild(svgEl('line', { x1: left, x2: width - 15, y1: y(amount), y2: y(amount), stroke: 'var(--border)' }));
    svg.appendChild(svgEl('text', {
      x: left - 8, y: y(amount) + 4, 'text-anchor': 'end', 'font-size': 12, fill: 'var(--muted)',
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
      height: Math.abs(y(amount) - y(0)), rx: 3, fill: 'var(--accent)',
      tabindex: 0, 'aria-label': description,
    });
    bar.appendChild(svgEl('title', {}, description));
    svg.appendChild(bar);
    svg.appendChild(svgEl('text', {
      x: x + (columnWidth - 8) / 2, y: top + plotHeight + 20,
      'text-anchor': 'middle', 'font-size': 12, fill: 'var(--muted)',
      transform: `rotate(-30,${x + (columnWidth - 8) / 2},${top + plotHeight + 20})`,
    }, label));
  });
  box.appendChild(svg);
}

export function renderDonutChart(passed, failed) {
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
  svg.appendChild(svgEl('circle', { cx: 105, cy: 110, r: 70, fill: 'none', stroke: 'var(--danger)', 'stroke-width': 26 }));
  if (passed > 0) {
    svg.appendChild(svgEl('circle', {
      cx: 105, cy: 110, r: 70, fill: 'none', stroke: 'var(--success)', 'stroke-width': 26,
      'stroke-dasharray': `${passedLength} ${circumference - passedLength}`,
      transform: 'rotate(-90 105 110)',
    }));
  }
  svg.appendChild(svgEl('text', { x: 105, y: 110, 'text-anchor': 'middle', 'font-size': 24, 'font-weight': 'bold', fill: 'var(--text)' }, total));
  svg.appendChild(svgEl('text', { x: 105, y: 132, 'text-anchor': 'middle', 'font-size': 14, fill: 'var(--muted)' }, 'Attempts'));

  [{ label: 'Pass', amount: passed, color: 'var(--success)' }, { label: 'Fail', amount: failed, color: 'var(--danger)' }]
    .forEach(({ label, amount, color }, index) => {
      const y = 87 + index * 30;
      svg.appendChild(svgEl('rect', { x: 200, y, width: 14, height: 14, rx: 2, fill: color }));
      svg.appendChild(svgEl('text', { x: 222, y: y + 12, 'font-size': 14, fill: 'var(--text)' }, `${label}: ${amount}`));
    });
  box.appendChild(svg);
}

export function renderAuditChart(given, received) {
  const box = document.getElementById('auditChart');
  box.replaceChildren();
  if (!given && !received) {
    box.textContent = 'No audit XP yet.';
    return;
  }

  const maximum = Math.max(given, received, 1);
  const svg = svgEl('svg', {
    viewBox: '0 0 640 160', role: 'img',
    'aria-label': `Audit XP: ${given.toLocaleString()} done, ${received.toLocaleString()} received`,
  });
  svg.style.minWidth = '640px';
  [{ label: 'Done', amount: given, color: 'var(--success)' },
    { label: 'Received', amount: received, color: 'var(--accent)' }].forEach(({ label, amount, color }, index) => {
    const y = 30 + index * 65;
    svg.appendChild(svgEl('text', {
      x: 100, y: y + 20, 'text-anchor': 'end', 'font-size': 14, fill: 'var(--text)',
    }, label));
    svg.appendChild(svgEl('rect', { x: 110, y, width: 350, height: 30, rx: 4, fill: 'var(--border)' }));
    const bar = svgEl('rect', { x: 110, y, width: amount / maximum * 350, height: 30, rx: 4, fill: color });
    bar.appendChild(svgEl('title', {}, `${label}: ${amount.toLocaleString()} XP`));
    svg.appendChild(bar);
    svg.appendChild(svgEl('text', {
      x: 625, y: y + 20, 'text-anchor': 'end', 'font-size': 14, fill: 'var(--text)',
    }, `${amount.toLocaleString()} XP`));
  });
  box.appendChild(svg);
}

function svgEl(tag, attributes = {}, text = '') {
  const element = document.createElementNS('http://www.w3.org/2000/svg', tag);
  for (const [name, value] of Object.entries(attributes)) element.setAttribute(name, value);
  element.textContent = text;
  return element;
}
