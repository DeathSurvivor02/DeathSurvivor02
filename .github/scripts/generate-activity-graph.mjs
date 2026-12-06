import fs from 'node:fs';
import path from 'node:path';

const username = process.env.GITHUB_USER || 'DeathSurvivor02';
const token = process.env.GITHUB_TOKEN;

if (!token) {
  console.error('GITHUB_TOKEN is required.');
  process.exit(1);
}

const query = `
  query($login: String!) {
    user(login: $login) {
      contributionsCollection {
        contributionCalendar {
          weeks {
            contributionDays {
              date
              contributionCount
            }
          }
        }
      }
    }
  }
`;

const res = await fetch('https://api.github.com/graphql', {
  method: 'POST',
  headers: {
    Authorization: `Bearer ${token}`,
    'Content-Type': 'application/json',
    'User-Agent': 'activity-graph-generator',
  },
  body: JSON.stringify({ query, variables: { login: username } }),
});

if (!res.ok) {
  console.error(`GitHub GraphQL error: ${res.status} ${await res.text()}`);
  process.exit(1);
}

const json = await res.json();
if (json.errors) {
  console.error('GraphQL errors:', JSON.stringify(json.errors));
  process.exit(1);
}

const weeks = json.data.user.contributionsCollection.contributionCalendar.weeks;
const allDays = weeks.flatMap((w) => w.contributionDays);
const days = allDays.slice(-31);

const width = 880;
const height = 290;
const padLeft = 56;
const padRight = 28;
const padTop = 64;
const padBottom = 46;
const plotW = width - padLeft - padRight;
const plotH = height - padTop - padBottom;

const maxRaw = Math.max(1, ...days.map((d) => d.contributionCount));
const yMax = Math.max(4, Math.ceil(maxRaw / 2) * 2);
const total = days.reduce((sum, d) => sum + d.contributionCount, 0);

const points = days.map((d, i) => {
  const x = padLeft + (i / Math.max(1, days.length - 1)) * plotW;
  const y = padTop + plotH - (d.contributionCount / yMax) * plotH;
  return { x: Number(x.toFixed(1)), y: Number(y.toFixed(1)), ...d };
});

function buildSmoothPath(pts) {
  if (pts.length === 0) return '';
  if (pts.length === 1) return `M ${pts[0].x} ${pts[0].y}`;
  let d = `M ${pts[0].x} ${pts[0].y}`;
  for (let i = 0; i < pts.length - 1; i++) {
    const p0 = pts[i];
    const p1 = pts[i + 1];
    const cx = Number(((p0.x + p1.x) / 2).toFixed(1));
    d += ` C ${cx} ${p0.y}, ${cx} ${p1.y}, ${p1.x} ${p1.y}`;
  }
  return d;
}

const linePath = buildSmoothPath(points);
const baseY = padTop + plotH;
const areaPath = `${linePath} L ${points[points.length - 1].x} ${baseY} L ${points[0].x} ${baseY} Z`;

const yTicks = 4;
const gridLines = [];
for (let t = 0; t <= yTicks; t++) {
  const val = Math.round((yMax * t) / yTicks);
  const y = Number((padTop + plotH - (t / yTicks) * plotH).toFixed(1));
  gridLines.push(
    `<line x1="${padLeft}" y1="${y}" x2="${width - padRight}" y2="${y}" stroke="#1e222d" stroke-width="1" />`,
    `<text x="${padLeft - 10}" y="${y + 4}" text-anchor="end" fill="#94a3b8" font-size="11" font-family="Segoe UI, Ubuntu, sans-serif">${val}</text>`
  );
}

const xLabels = points
  .filter((_, idx) => idx % 5 === 0 || idx === points.length - 1)
  .map((p) => {
    const label = p.date.slice(5).replace('-', '/');
    return `<text x="${p.x}" y="${height - 16}" text-anchor="middle" fill="#94a3b8" font-size="11" font-family="Segoe UI, Ubuntu, sans-serif">${label}</text>`;
  });

const dots = points.map(
  (p) =>
    `<circle cx="${p.x}" cy="${p.y}" r="${p.contributionCount > 0 ? 3.5 : 2}" fill="#fb7185" stroke="#0c0e13" stroke-width="1.2"><title>${p.date}: ${p.contributionCount} contributions</title></circle>`
);

const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${width} ${height}" width="100%" role="img" aria-label="${username} Contribution Activity Graph">
  <defs>
    <linearGradient id="areaGrad" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0%" stop-color="#2563eb" stop-opacity="0.45" />
      <stop offset="100%" stop-color="#2563eb" stop-opacity="0.02" />
    </linearGradient>
  </defs>
  <rect width="${width}" height="${height}" rx="10" fill="#0c0e13" />
  <text x="${padLeft}" y="30" fill="#60a5fa" font-size="18" font-weight="600" font-family="Segoe UI, Ubuntu, sans-serif">${username}'s Contribution Graph</text>
  <text x="${width - padRight}" y="30" text-anchor="end" fill="#94a3b8" font-size="12" font-family="Segoe UI, Ubuntu, sans-serif">Last 31 Days: ${total} contributions</text>
  ${gridLines.join('\n  ')}
  <path d="${areaPath}" fill="url(#areaGrad)" />
  <path d="${linePath}" fill="none" stroke="#60a5fa" stroke-width="2.5" stroke-linecap="round" />
  ${dots.join('\n  ')}
  ${xLabels.join('\n  ')}
</svg>
`;

const outDir = path.join(process.cwd(), 'assets');
fs.mkdirSync(outDir, { recursive: true });
fs.writeFileSync(path.join(outDir, 'activity-graph.svg'), svg, 'utf8');
console.log(`Generated assets/activity-graph.svg (${total} contributions over ${days.length} days).`);
