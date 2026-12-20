import type { AccountDeleted, DeleteAccount, ProfilePatch } from '@disconnect/contracts';
import { ApiError } from '../../infrastructure/api/errors';
import {
  decodeIdentity,
  decodeProfileResponse,
  decodeProfileSavedResponse,
} from '../../infrastructure/api/decoders';
import type { AccountOperation } from '../../infrastructure/query/account-scope';

/** All private requests use the captured account scope and its cancellation signal. */
export function readIdentity({ api, signal }: AccountOperation) {
  return api.request('/v1/me', { signal, decode: decodeIdentity });
}
export function readProfile({ api, signal }: AccountOperation) {
  return api.request('/v1/profile', { signal, decode: decodeProfileResponse });
}
export function saveProfile(patch: ProfilePatch, { api, signal }: AccountOperation) {
  return api.request('/v1/profile', {
    method: 'PATCH',
    json: patch,
    signal,
    decode: (value, context) => {
      const response = decodeProfileSavedResponse(value, context);
      if (response.profile.revision !== patch.expected_revision + 1)
        throw new ApiError('invalid_response');
      return response;
    },
  });
}

/** An ambiguous transport result must never trigger local erasure or an automatic replay. */
export function deleteOwnAccount(appleCode: string | null, { api, signal }: AccountOperation) {
  const json: DeleteAccount = {
    confirmation: 'DELETE',
    ...(appleCode ? { apple_authorization_code: appleCode } : {}),
  };
  return api.request('/v1/account', {
    method: 'DELETE', json, signal,
    decode(value): AccountDeleted {
      if (!value || typeof value !== 'object' || !('deleted' in value) || value.deleted !== true ||
          !('apple_manual_revocation' in value) || typeof value.apple_manual_revocation !== 'boolean')
        throw new ApiError('invalid_response');
      return { deleted: true, apple_manual_revocation: value.apple_manual_revocation };
    },
  });
}
