import { describe, expect, it } from 'vitest';
import { explainMetaSendError } from './meta-error-explain';
import { MetaApiError } from './meta-api';

describe('explainMetaSendError', () => {
  it('maps expired/invalid OAuth token (190) to invalid_access_token', () => {
    const err = new MetaApiError('Error validating access token', {
      code: 190,
      subcode: 463,
      type: 'OAuthException',
      httpStatus: 401,
    });
    expect(explainMetaSendError(err)).toMatchObject({
      code: 'invalid_access_token',
      status: 400,
    });
  });

  it('maps 131030 to recipient_not_allowed', () => {
    const err = new MetaApiError('Recipient phone number not in allowed list', {
      code: 131030,
      httpStatus: 400,
    });
    expect(explainMetaSendError(err)).toMatchObject({
      code: 'recipient_not_allowed',
      status: 400,
    });
  });

  it('maps 131047 to window_expired', () => {
    const err = new MetaApiError('Re-engagement message', {
      code: 131047,
      httpStatus: 400,
    });
    expect(explainMetaSendError(err)).toMatchObject({
      code: 'window_expired',
      status: 400,
    });
  });

  it('maps template errors (132001) to template_invalid', () => {
    const err = new MetaApiError('Template name does not exist in the translation', {
      code: 132001,
      httpStatus: 400,
    });
    expect(explainMetaSendError(err)).toMatchObject({
      code: 'template_invalid',
      status: 400,
    });
  });

  it('maps rate limit (130429) to 429 rate_limit', () => {
    const err = new MetaApiError('Throughput limit reached', {
      code: 130429,
      httpStatus: 429,
    });
    expect(explainMetaSendError(err)).toMatchObject({
      code: 'rate_limit',
      status: 429,
    });
  });

  it('maps TimeoutError to 504 meta_timeout', () => {
    const err = new DOMException('Request timed out', 'TimeoutError');
    expect(explainMetaSendError(err)).toMatchObject({
      code: 'meta_timeout',
      status: 504,
    });
  });
});
