// 렌더 테스트가 함께 쓰는 값과 도우미.
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const read = (path) => readFileSync(fileURLToPath(new URL(path, import.meta.url)), 'utf8');

export const SITE = 'http://localhost:8787';
export const NOW = new Date('2026-12-22T01:00:00Z'); // KST 2026-12-22(화) 10:00
export const readSnapshot = () => JSON.parse(read('../src/fixtures/snapshot.example.json'));
export const readClient = (file) => read(`../src/client/${file}`);
export const EMPTY_SNAPSHOT = {
  mode: 'fixture', schema_version: 1,
  edition: { week_start: '2026-12-20', previous_week: '2026-12-13' },
  meta: { genrank_refresh: {} }, categories: [], names: {}, questions: {}, new_name_ids: [], filled_name_ids: [],
};

const ENTITIES = { '&amp;': '&', '&lt;': '<', '&gt;': '>', '&quot;': '"', '&#39;': "'" };
export const unescape = (s) => String(s).replace(/&(?:amp|lt|gt|quot|#39);/g, (e) => ENTITIES[e]);
export const textOf = (html) => unescape(html.replace(/<script[\s\S]*?<\/script>/g, '').replace(/<[^>]+>/g, ' ')).replace(/\s+/g, ' ').trim();
// id가 붙은 JSON 데이터 섬을 읽는다.
export function jsonIsland(html, id) {
  const m = new RegExp(`<script id="${id}" type="application/json">([\\s\\S]*?)</script>`).exec(html);
  return m ? JSON.parse(m[1]) : null;
}

// 금지 디자인 문자열 목록.
export const NOT_ALLOWED_CSS = [
  'linear-gradient', 'radial-gradient', 'conic-gradient',
  'backdrop-filter', 'box-shadow', 'filter: blur',
];
