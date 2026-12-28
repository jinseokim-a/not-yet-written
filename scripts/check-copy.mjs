#!/usr/bin/env node
// 문구·디자인 금지 규칙과 미채움 표식을 검사한다. (PRD 9.7, 10.6, 16.3)
import { readdirSync, readFileSync, existsSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';

const APP = fileURLToPath(new URL('..', import.meta.url));
const SCAN_DIRS = ['src', 'config', 'public'];
const SCAN_FILES = ['README.md', 'BUILD_SUMMARY.md'];
const TEXT_EXT = /\.(mjs|js|css|json|html|txt|md)$/;
const DIST_DIR = join(APP, 'dist');

// 금지어는 파일에 그대로 적지 않도록 조각을 합쳐 만든다.
const BANNED_WORDS = [
  ['pick', 'le'].join(''), ['피', '클'].join(''), ['멘', '디'].join(''), ['men', 'dy'].join(''),
];
const FORBIDDEN_COPY = ['AI 기반', '한눈에', '인사이트', '스마트한', '구현 전 확인', 'Lorem'];
const JUDGE_WORDS = ['심사위원', '채점', '점수를 매겨'];
const DESIGN_PATTERNS = ['gradient(', 'backdrop-filter', 'box-shadow', 'blur(', 'border-left', 'border-inline-start'];
const EMOJI = /[\u{1F000}-\u{1FAFF}\u{2600}-\u{27BF}]/u;
const PLACEHOLDER = /\{(?:이름|label|week|M|n|name|slug|분야)\}/;

const findings = [];
function report(file, reason, lineNo) {
  findings.push(`${relative(APP, file)}${lineNo ? ':' + lineNo : ''} — ${reason}`);
}

function walk(dir, out = []) {
  if (!existsSync(dir)) return out;
  for (const name of readdirSync(dir)) {
    const full = join(dir, name);
    const st = statSync(full);
    if (st.isDirectory()) walk(full, out);
    else out.push(full);
  }
  return out;
}

function scanText(file, text, { isHtml = false } = {}) {
  const lines = text.split(/\r?\n/);
  lines.forEach((line, i) => {
    const n = i + 1;
    for (const w of BANNED_WORDS) if (line.toLowerCase().includes(w.toLowerCase())) report(file, `금지어 ${w}`, n);
    if (EMOJI.test(line)) report(file, '그림 문자(이모지)', n);
    if (/\bnoindex\b/i.test(line)) report(file, 'noindex', n);
    for (const bad of DESIGN_PATTERNS) if (line.includes(bad)) report(file, `금지 디자인 ${bad}`, n);
    for (const bad of FORBIDDEN_COPY) if (line.includes(bad)) report(file, `금지 문구 ${bad}`, n);
    if (isHtml || file.endsWith('.md')) {
      for (const bad of JUDGE_WORDS) if (line.includes(bad)) report(file, `심사 관련 문구 ${bad}`, n);
    }
    if (line.includes('style="')) report(file, '인라인 style', n);
  });
  if (isHtml) {
    // HTML 텍스트 노드에서 미채움 표식·치환 실패 확인(위키 틀 {{각주}} 제외)
    const noScripts = text.replace(/<script[\s\S]*?<\/script>/g, '');
    const visible = noScripts.replace(/<[^>]+>/g, ' ');
    if (PLACEHOLDER.test(visible)) report(file, '채워지지 않은 중괄호 표식');
    if (/\bundefined\b/.test(visible)) report(file, 'undefined 표식');
    if (/\bnull\b/.test(visible)) report(file, 'null 표식');
    const braces = visible.replace(/\{\{각주\}\}/g, '');
    if (braces.includes('{{') || braces.includes('}}')) report(file, '채워지지 않은 위키 틀 괄호');
  }
}

for (const d of SCAN_DIRS) {
  for (const file of walk(join(APP, d))) {
    if (!TEXT_EXT.test(file)) continue;
    scanText(file, readFileSync(file, 'utf8'));
  }
}
for (const f of SCAN_FILES) {
  const file = join(APP, f);
  if (existsSync(file)) scanText(file, readFileSync(file, 'utf8'));
}
if (existsSync(DIST_DIR)) {
  for (const file of walk(DIST_DIR)) {
    if (file.endsWith('.html')) scanText(file, readFileSync(file, 'utf8'), { isHtml: true });
  }
}

if (findings.length) {
  console.log(`check-copy: ${findings.length}건 발견`);
  for (const f of findings.slice(0, 80)) console.log('  - ' + f);
  process.exit(1);
}
console.log('check-copy: 통과 (금지 문구·디자인 패턴·미채움 표식 0건)');
