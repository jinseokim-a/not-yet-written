// 측정 주 계산(KST), 오류별 처리, 분당 호출 제한.
import { THRESHOLDS } from '../../config/thresholds.mjs';
import { toISODateKST } from './text.mjs';

const HOUR_MS = 60 * 60 * 1000;
const DAY_MS = 24 * HOUR_MS;
const MINUTE_MS = 60 * 1000;

// UTC 기준 시·일·월·요일 자리. 분 자리는 배포 설정에서 앞에 붙인다. KST 평일 09:00~11:59에 해당한다.
export const WEEKDAYS_CRON = '0-2 * * MON-FRI';

export function kstParts(date) {
  const d = new Date(new Date(date).getTime() + 9 * HOUR_MS);
  return {
    y: d.getUTCFullYear(),
    m: d.getUTCMonth() + 1,
    d: d.getUTCDate(),
    hour: d.getUTCHours(),
    minute: d.getUTCMinutes(),
    second: d.getUTCSeconds(),
    weekday: d.getUTCDay(),
  };
}

export const kstDateString = toISODateKST;
export const isSundayKST = (date) => kstParts(date).weekday === 0;

export function isWeekdayKST(date) {
  const { weekday } = kstParts(date);
  return weekday >= 1 && weekday <= 5;
}

export function addDays(dateStr, n) {
  return new Date(Date.parse(`${dateStr}T00:00:00Z`) + n * DAY_MS).toISOString().slice(0, 10);
}

export const latestSundayKST = (date) => addDays(kstDateString(date), -kstParts(date).weekday);

export const nextMeasurementStart = (date) => new Date(`${addDays(latestSundayKST(date), 7)}T00:00:00+09:00`);

export const daysUntilNextMeasurement = (date) => (
  Math.ceil((nextMeasurementStart(date).getTime() - new Date(date).getTime()) / DAY_MS)
);

const TIMEOUT_MAX_RETRIES = 2;
const SERVER_ERROR_DELAYS = [MINUTE_MS, 5 * MINUTE_MS, 15 * MINUTE_MS];

const FINAL_ACTIONS = {
  200: 'ok',
  301: 'redirect',
  304: 'not_modified',
  400: 'code_error',
  401: 'abort',
  403: 'abort',
  404: 'skip',
  410: 'gone',
};

// status 0은 시간 초과다. attempt는 같은 요청이 실패한 횟수로, 첫 실패가 1이다.
export function decideErrorAction({ status, code, retryAfterSec, attempt = 1 }) {
  if (FINAL_ACTIONS[status]) return { action: FINAL_ACTIONS[status], delayMs: 0 };

  const retryAfterMs = retryAfterSec ? retryAfterSec * 1000 : null;
  if (status === 429 && code === 'QUOTA_EXCEEDED') {
    // 지정 시각을 모르면 null. 호출하는 쪽이 다음 평일 창으로 미룬다.
    return { action: 'quota_exhausted', delayMs: retryAfterMs };
  }

  const retry = (delayMs, max = THRESHOLDS.MAX_RETRIES) => (
    attempt > max ? { action: 'stop', delayMs: 0 } : { action: 'retry', delayMs }
  );
  if (status === 429) return retry(retryAfterMs ?? MINUTE_MS);
  if (status === 503) return retry(retryAfterMs ?? 5 * MINUTE_MS);
  if (status === 500) return retry(SERVER_ERROR_DELAYS[Math.min(Math.max(attempt - 1, 0), 2)]);
  if (status === 0) return retry(5000, TIMEOUT_MAX_RETRIES);
  return retry(MINUTE_MS);
}

// 60초 고정 창. noteRetryAfter를 부르면 그 시각까지 모든 호출을 막는다.
// pace가 true면 60초 동안 몰아 부르지 않고 perMinute 간격으로 고르게 나눠 부른다(서버 창 경계와 겹치지 않게).
export function createRateLimiter({
  perMinute = THRESHOLDS.RATE_LIMIT_DEFAULT_PER_MIN,
  now = () => Date.now(),
  pace = false,
} = {}) {
  const intervalMs = pace ? Math.ceil(MINUTE_MS / perMinute) : 0;
  let windowStart = now();
  let used = 0;
  let pausedUntil = 0;
  let nextAt = 0;

  const roll = () => {
    const t = now();
    if (t - windowStart >= MINUTE_MS) {
      windowStart = t;
      used = 0;
    }
    return t;
  };
  const remaining = () => {
    const t = roll();
    if (t < pausedUntil) return 0;
    return pace ? (t < nextAt ? 0 : perMinute) : perMinute - used;
  };

  return {
    remaining,
    take() {
      const t = roll();
      if (t < pausedUntil) return false;
      if (pace) {
        if (t < nextAt) return false;
        nextAt = t + intervalMs;
        used += 1;
        return true;
      }
      if (perMinute - used <= 0) return false;
      used += 1;
      return true;
    },
    noteRetryAfter(sec) {
      if (sec > 0) pausedUntil = Math.max(pausedUntil, now() + sec * 1000);
    },
    waitMs() {
      const t = roll();
      const forPause = Math.max(0, pausedUntil - t);
      if (pace) return Math.max(forPause, nextAt - t);
      const forWindow = used >= perMinute ? windowStart + MINUTE_MS - t : 0;
      return Math.max(forPause, forWindow);
    },
  };
}

export function quotaLow({ remaining, limit, ratio = THRESHOLDS.QUOTA_STOP_RATIO }) {
  if (!Number.isFinite(remaining) || !Number.isFinite(limit) || limit <= 0) return false;
  return remaining <= limit * ratio;
}
