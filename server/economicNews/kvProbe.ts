import type { EconomicNewsKvNamespaceLike } from './types';

export const ECONOMIC_NEWS_KV_PROBE_KEY = 'ECONOMIC_NEWS_KV_PROBE';
export const ECONOMIC_NEWS_KV_PROBE_TTL_SECONDS = 60;

export interface EconomicNewsKvProbeResult {
  ok: boolean;
  configured: boolean;
  bindingName: 'ECONOMIC_NEWS_KV';
  key: string;
  ttlSeconds: number;
  roundTripMs: number;
  checkedAt: string;
  steps: {
    write: boolean;
    read: boolean;
    verify: boolean;
    delete: boolean;
  };
  reason?: 'ECONOMIC_NEWS_KV_NOT_BOUND' | 'VALUE_MISMATCH' | 'KV_OPERATION_FAILED';
  error?: string;
}

/**
 * Isolated Edge-safe probe that verifies real Cloudflare KV read/write/delete
 * on a single temporary key (60s TTL) without touching any pedagogical data,
 * QUOTA_KV, DB_2I_KNOWLEDGE, or news collection records.
 */
export async function runEconomicNewsKvProbe(
  kv: EconomicNewsKvNamespaceLike | undefined,
): Promise<EconomicNewsKvProbeResult> {
  const checkedAt = new Date().toISOString();
  const startedAt = Date.now();
  const steps = { write: false, read: false, verify: false, delete: false };

  if (!kv) {
    return {
      ok: false,
      configured: false,
      bindingName: 'ECONOMIC_NEWS_KV',
      key: ECONOMIC_NEWS_KV_PROBE_KEY,
      ttlSeconds: ECONOMIC_NEWS_KV_PROBE_TTL_SECONDS,
      roundTripMs: 0,
      checkedAt,
      steps,
      reason: 'ECONOMIC_NEWS_KV_NOT_BOUND',
    };
  }

  const nonce = `${checkedAt}:${Math.random().toString(36).slice(2, 12)}`;
  const payload = JSON.stringify({ probe: true, nonce, checkedAt });

  try {
    await kv.put(ECONOMIC_NEWS_KV_PROBE_KEY, payload, {
      expirationTtl: ECONOMIC_NEWS_KV_PROBE_TTL_SECONDS,
    });
    steps.write = true;

    const readBack = await kv.get(ECONOMIC_NEWS_KV_PROBE_KEY);
    steps.read = readBack !== null;

    let matched = false;
    if (readBack !== null) {
      try {
        const parsed = JSON.parse(readBack) as { probe?: boolean; nonce?: string };
        matched = parsed.probe === true && parsed.nonce === nonce;
      } catch {
        matched = false;
      }
    }
    steps.verify = matched;

    if (kv.delete) {
      await kv.delete(ECONOMIC_NEWS_KV_PROBE_KEY);
      steps.delete = true;
    }

    if (!matched) {
      return {
        ok: false,
        configured: true,
        bindingName: 'ECONOMIC_NEWS_KV',
        key: ECONOMIC_NEWS_KV_PROBE_KEY,
        ttlSeconds: ECONOMIC_NEWS_KV_PROBE_TTL_SECONDS,
        roundTripMs: Date.now() - startedAt,
        checkedAt,
        steps,
        reason: 'VALUE_MISMATCH',
        error: 'La valeur relue dans ECONOMIC_NEWS_KV ne correspond pas au jeton écrit.',
      };
    }

    return {
      ok: true,
      configured: true,
      bindingName: 'ECONOMIC_NEWS_KV',
      key: ECONOMIC_NEWS_KV_PROBE_KEY,
      ttlSeconds: ECONOMIC_NEWS_KV_PROBE_TTL_SECONDS,
      roundTripMs: Date.now() - startedAt,
      checkedAt,
      steps,
    };
  } catch (err) {
    return {
      ok: false,
      configured: true,
      bindingName: 'ECONOMIC_NEWS_KV',
      key: ECONOMIC_NEWS_KV_PROBE_KEY,
      ttlSeconds: ECONOMIC_NEWS_KV_PROBE_TTL_SECONDS,
      roundTripMs: Date.now() - startedAt,
      checkedAt,
      steps,
      reason: 'KV_OPERATION_FAILED',
      error: err instanceof Error ? err.message : String(err),
    };
  }
}
