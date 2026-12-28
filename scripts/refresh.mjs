// 주간 갱신 CLI. 키 값은 어떤 출력에도 넣지 않는다.
// 사용: node scripts/refresh.mjs [--dry-run] [--fields=a,b] [--max-calls=N] [--snapshot=PATH] [--min-fields=N]
import { readFileSync, realpathSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { THRESHOLDS } from '../config/thresholds.mjs';
import { runRefresh } from '../src/server/refresh.mjs';
import { appendRefreshLog, DEFAULT_STORE_DIR } from '../src/server/store.mjs';

// 개발 트랙 키의 평일 한도(분당 30건)가 적용되는 기간. 그 뒤에는 기본 키 한도(분당 10건)로 돌아간다.
const DEV_TRACK_UNTIL_MS = Date.parse('2027-01-20T00:00:00+09:00');

const DEV_VARS_PATH = fileURLToPath(new URL('../.dev.vars', import.meta.url));

const REASONS = {
  no_completed_run: '측정이 끝난 주가 없다',
  no_new_week: '저장된 에디션보다 새로운 주가 없다',
  dry_run: '시험 실행이라 저장하지 않았다',
  fields_incomplete: '받지 못한 분야가 있다',
  wiki_check_incomplete: '문서 유무를 확인한 이름이 95%에 못 미친다',
  no_ready_name: '출처 도메인이 2개 이상인 빈 문서가 없다',
  stale_data: '오래된 응답이 섞였다',
  QUOTA_EXCEEDED: '한도를 모두 썼다',
  QUOTA_RESERVE: '남은 한도가 예비분 이하다',
  MAX_CALLS: '정해 둔 호출 상한에 닿았다',
  UNAUTHORIZED: '키가 인증되지 않았다',
  FORBIDDEN: '이 키로는 접근할 수 없다',
  TIMEOUT: '응답 시간이 초과됐다',
  NETWORK: '연결하지 못했다',
};

const EXIT_CODES = { updated: 0, unchanged: 0, skipped_sunday: 0, no_key: 2 };

// KEY=VALUE 줄만 읽어 env에 없는 값을 채운다.
export function loadDevVars(path = DEV_VARS_PATH, env = process.env) {
  let text;
  try {
    text = readFileSync(path, 'utf8');
  } catch (err) {
    if (err.code === 'ENOENT') return;
    throw err;
  }
  for (const line of text.split(/\r?\n/)) {
    const match = /^\s*([A-Za-z_]\w*)\s*=(.*)$/.exec(line);
    if (!match || env[match[1]] !== undefined) continue;
    env[match[1]] = match[2].trim().replace(/^(["'])(.*)\1$/, '$2');
  }
}

function positiveInt(name, value) {
  if (!/^[1-9]\d*$/.test(value ?? '')) throw new Error(`${name}에는 1 이상의 정수를 적는다`);
  return Number(value);
}

export function parseArgs(argv) {
  const options = {};
  for (const arg of argv) {
    const at = arg.indexOf('=');
    const name = at < 0 ? arg : arg.slice(0, at);
    const value = at < 0 ? undefined : arg.slice(at + 1);
    if (arg === '--dry-run') {
      options.dryRun = true;
    } else if (name === '--fields') {
      options.fieldKeys = [...new Set((value ?? '').split(',').map((k) => k.trim()).filter(Boolean))];
      if (options.fieldKeys.length === 0) throw new Error('--fields에는 분야 key를 쉼표로 나눠 적는다');
    } else if (name === '--max-calls') {
      options.maxCalls = positiveInt(name, value);
    } else if (name === '--snapshot') {
      if (!value) throw new Error('--snapshot에는 파일 경로를 적는다');
      options.snapshotPath = value;
    } else if (name === '--min-fields') {
      options.minFields = positiveInt(name, value);
      options.requireAllFields = false;
    } else {
      // 잘못 붙여 넣은 키가 화면에 남지 않도록 입력값은 되풀이하지 않는다.
      throw new Error('알 수 없는 옵션이 있다. --dry-run, --fields=, --max-calls=, --snapshot=, --min-fields= 만 쓸 수 있다');
    }
  }
  return options;
}

function describeReason(reason) {
  if (!reason) return '';
  if (reason.startsWith('missing_fields:')) return `응답에 없는 분야: ${reason.slice('missing_fields:'.length)}`;
  return reason.split(',').map((r) => REASONS[r] ?? r).join(', ');
}

export function summarize({ status, week_start: week, reason, calls, names, blank }) {
  const usage = `GenRank 호출 ${calls}건`;
  const counts = `이름 ${names}개, 빈 문서 ${blank}개`;
  const why = describeReason(reason);
  switch (status) {
    case 'no_key':
      return 'GENRANK_API_KEY가 설정되지 않았다. `.dev.vars`에 `GENRANK_API_KEY=...`를 넣거나 환경변수로 설정한 뒤 다시 실행한다. '
        + '지금은 예시 데이터로 화면이 열린다. (키 발급: https://www.genrank.com/api-key)';
    case 'skipped_sunday':
      return '일요일(KST)은 주간 측정일이라 GenRank API를 부르지 않는다. 월요일 09:00 KST 이후에 다시 실행한다.'
        + (calls > 0 ? ` 일요일이 되기 전까지 ${usage}.` : '');
    case 'updated':
      return `${week} 주 측정으로 갱신${why ? '할 수 있다' : '했다'}. ${counts}, ${usage}.${why ? ` ${why}.` : ''}`;
    case 'unchanged':
      return `바뀐 것이 없다. ${why}. ${week ? `최근 측정 주 ${week}, ` : ''}${usage}.`;
    case 'partial':
      return `${week} 주 측정을 게시하지 않았다. ${why}. ${counts}, ${usage}. 이전 에디션을 그대로 둔다.`;
    case 'quota_exhausted':
      return `한도 때문에 갱신을 멈췄다. ${why}. ${usage}. 이전 에디션을 그대로 둔다.`;
    default:
      return `갱신에 실패했다. ${why || '이유를 알 수 없다'}. ${usage}. 이전 에디션을 그대로 둔다.`;
  }
}

// 종료 코드를 돌려준다. 0 정상, 1 게시하지 못함 또는 잘못된 옵션, 2 키 없음.
export async function main({
  argv = process.argv.slice(2),
  env = process.env,
  devVarsPath = DEV_VARS_PATH,
  storeDir = DEFAULT_STORE_DIR,
  now = () => new Date(),
  print = console.log,
  refresh = runRefresh,
} = {}) {
  let options;
  try {
    options = parseArgs(argv);
  } catch (err) {
    print(err.message);
    return 1;
  }
  loadDevVars(devVarsPath, env);

  // 키가 없으면 요일과 상관없이 설정 방법부터 알린다.
  const apiKey = env.GENRANK_API_KEY?.trim();
  if (!apiKey) {
    print(summarize({ status: 'no_key' }));
    return EXIT_CODES.no_key;
  }

  // 개발 트랙 키는 평일 30건/분. 한도에 붙지 않도록 2초 간격으로 고르게 나눠 부른다.
  const perMinute = now().getTime() < DEV_TRACK_UNTIL_MS
    ? THRESHOLDS.RATE_LIMIT_DEV_PER_MIN
    : THRESHOLDS.RATE_LIMIT_DEFAULT_PER_MIN;
  const result = await refresh({ ...options, apiKey, storeDir, now, perMinute, pace: true });
  print(summarize(result));
  if (result.calls > 0 && !options.dryRun) {
    const { status, week_start, calls, reason } = result;
    try {
      appendRefreshLog({
        at: now().toISOString(), week_start, status, calls, code: reason, message: describeReason(reason) || null,
      }, { storeDir });
    } catch {
      print('갱신 기록을 저장하지 못했다.');
    }
  }
  return EXIT_CODES[result.status] ?? 1;
}

if (process.argv[1] && realpathSync(process.argv[1]) === fileURLToPath(import.meta.url)) {
  process.exitCode = await main();
}
