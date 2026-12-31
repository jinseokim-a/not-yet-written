#!/usr/bin/env node
// 배포/로컬 주소 스모크 테스트 (PRD 8.7). 서버를 띄운 채로 실행한다: node scripts/smoke.mjs http://localhost:8787
const rawBase = (process.argv[2] || process.env.SMOKE_URL || 'http://localhost:8787').replace(/\/+$/, '');
// Node fetch가 localhost를 IPv6(::1)로 먼저 찾는 환경을 피한다.
const base = rawBase.replace('://localhost', '://127.0.0.1');
const results = [];
const check = (name, ok, detail = '') => {
  results.push({ name, ok: Boolean(ok) });
  console.log(`${ok ? 'PASS' : 'FAIL'} ${name}${ok || !detail ? '' : ' — ' + detail}`);
};

async function main() {
  const home = await fetch(base + '/');
  const homeText = await home.text();
  check('홈 200', home.status === 200, String(home.status));
  check('홈에 출처: GenRank.com', homeText.includes('출처: GenRank.com'));
  check('홈에 주 측정', /주 측정/.test(homeText));
  check('홈에 noindex 없음', !homeText.includes('noindex'));
  check('홈 응답 헤더에 x-robots-tag 없음', !home.headers.get('x-robots-tag'));
  check('홈에 h1 하나', (homeText.match(/<h1\b/g) || []).length === 1);

  const robots = await fetch(base + '/robots.txt');
  const robotsText = await robots.text();
  check('robots.txt 200', robots.status === 200);
  check('robots.txt에 Disallow: / 없음', !/disallow:\s*\/\s*$/im.test(robotsText));

  const sitemap = await fetch(base + '/sitemap.xml');
  const sitemapText = await sitemap.text();
  check('sitemap.xml 200', sitemap.status === 200);
  check('sitemap에 /n/ 포함', sitemapText.includes('/n/'));

  const locs = [...sitemapText.matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => m[1]);
  const internal = locs.filter((u) => u.startsWith(base));
  let okCount = 0;
  for (const u of internal.slice(0, 40)) {
    const res = await fetch(u, { method: 'GET' });
    if (res.status === 200) okCount += 1;
    else console.log(`  FAIL ${res.status} ${u}`);
  }
  check(`sitemap 표본 ${Math.min(40, internal.length)}개 200`, okCount === Math.min(40, internal.length), `${okCount}`);

  const status = await fetch(base + '/status');
  check('/status 200', status.status === 200);
  const about = await fetch(base + '/about');
  check('/about 200', about.status === 200);
  const insights = await fetch(base + '/insights');
  check('/insights 200과 3가지 발견', insights.status === 200 && (await insights.text()).includes('이 데이터로만 알 수 있는 3가지'), String(insights.status));
  const report = await fetch(base + '/insights/report.svg');
  check('/insights/report.svg 200과 svg', report.status === 200 && (await report.text()).includes('<svg'), String(report.status));
  const insightsOg = await fetch(base + '/og/insights.svg');
  check('/og/insights.svg 200', insightsOg.status === 200, String(insightsOg.status));
  const missing = await fetch(base + '/no-such-page');
  check('없는 주소 404', missing.status === 404);

  const failed = results.filter((r) => !r.ok).length;
  console.log(`\n스모크: ${results.length - failed}/${results.length} 통과`);
  process.exit(failed ? 1 : 0);
}

main().catch((err) => { console.error('스모크 실패:', err.message); process.exit(1); });
