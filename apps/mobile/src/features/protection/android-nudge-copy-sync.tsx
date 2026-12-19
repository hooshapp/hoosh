import { useQuery } from '@tanstack/react-query';
import type { Personalization } from '@disconnect/contracts';
import { useEffect } from 'react';
import type { ActivityId } from '@/features/preferences/activity-model';
import { ApiError, isRecord } from '@/infrastructure/api/errors';
import type { AccountScope } from '@/infrastructure/query/account-scope';
import type { NativeOwner } from './native-owner-boundary';

function decodeNudgeCopy(value: unknown): string[] | null {
  if (value === null) return null;
  if (!isRecord(value)) throw new ApiError('invalid_response');
  const messages = [value.quarter, value.halfway, value.three_quarters];
  if (!messages.every((line): line is string => typeof line === 'string' && !!line.trim() &&
    Array.from(line).length <= 72 && !/[\x00-\x1f\x7f-\x9f\u2028\u2029]/u.test(line))) {
    throw new ApiError('invalid_response');
  }
  const lines = messages.map(line => line.trim());
  if (new Set(lines.map(line => line.toLowerCase())).size !== lines.length) throw new ApiError('invalid_response');
  return lines;
}

export function AndroidNudgeCopySync({ scope, native, activity, tone }: {
  scope: AccountScope;
  native: NativeOwner;
  activity: ActivityId;
  tone: Personalization['nudge_tone'];
}) {
  const queryKey = scope.key('android-nudge-copy', activity, tone);
  const { data: messages, dataUpdatedAt: fetchedAt } = useQuery({
    queryKey,
    queryFn: ({ signal }) => scope.read(({ api, signal }) => api.request(
      `/v1/recommendations/nudge-copy?activity=${encodeURIComponent(activity)}&tone=${encodeURIComponent(tone)}`,
      { signal, decode: decodeNudgeCopy },
    ), signal),
    enabled: () => scope.canRun(),
    staleTime: query => query.state.data ? 6 * 60 * 60_000 : 5 * 60_000,
    retry: false,
    retryOnMount: false,
    refetchOnWindowFocus: query => Date.now() - query.state.errorUpdatedAt >= 5 * 60_000,
    refetchOnReconnect: query => Date.now() - query.state.errorUpdatedAt >= 5 * 60_000,
  }, scope.client);

  useEffect(() => {
    const { owner, port } = native;
    if (!messages || !fetchedAt || !port.cacheGeneratedNudges) return;
    let current = true;
    const save = async () => {
      const token = await port.interventionOpen(owner);
      if (typeof token !== 'string') return;
      try {
        if (current && scope.isCurrent()) {
          await port.cacheGeneratedNudges?.(owner, token, activity, tone, messages, fetchedAt);
        }
      } finally {
        await port.interventionRelease(owner, token);
      }
    };
    void save().catch(() => undefined); // The overlay can always use its local wording.
    return () => { current = false; };
  }, [activity, fetchedAt, messages, native, scope, tone]);
  return null;
}
