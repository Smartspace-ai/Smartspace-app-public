import { ErrorCode, errorCodeInfo } from '@smartspace/api-client';
import { describe, expect, it } from 'vitest';

import {
  getMessageErrorDetail,
  getMessageErrorText,
  getRetryStatusText,
  mapMessageErrorDtoToModel,
  parseRetryStatus,
} from '@smartspace/chat-ui';

import { preserveErrorCodes, rawErrorCode } from '../service';

// Pins the error/status contract with the backend LLM reliability work:
// errors carry a stable machine-readable category (errorCode, e.g.
// "llm.rate_limit") alongside the numeric HTTP code, and the retry loop
// emits a structured status payload during backoff waits.

describe('getMessageErrorText', () => {
  it('prefers the machine-readable error code over the HTTP code', () => {
    const text = getMessageErrorText({
      code: 400,
      errorCode: 'llm.context_window',
    });
    expect(text).toContain('too long for the model');
  });

  it.each([
    ['llm.rate_limit', 'too many requests'],
    ['llm.timeout', 'took too long'],
    ['llm.transient_connection', 'interrupted'],
    ['llm.upstream_error', 'provider had a problem'],
    ['llm.auth', "isn't authorised"],
    ['llm.auth_failed', "isn't authorised"],
    ['llm.unsupported_tools', "can't use tools"],
    ['llm.not_found', 'could not be found'],
    ['llm.invalid_request', 'rejected'],
    ['llm.content_policy', 'content filter'],
    ['llm.schema_validation', 'invalid response'],
    ['llm.unsupported_modality', "can't read images"],
  ])('has a specific message for %s', (errorCode, fragment) => {
    expect(getMessageErrorText({ code: 500, errorCode })).toContain(fragment);
  });

  // A secret's failure arrives as a 404 or 400. Without these the 404 reads as
  // "the model or deployment could not be found".
  it.each([
    ['secret.user_value_not_set', 404, "Your own key for this isn't set"],
    ['secret.run_has_no_user', 400, 'needs a signed-in user'],
    ['secret.user_mismatch', 403, "credential couldn't be loaded"],
    ['secret.run_required', 400, "credential couldn't be loaded"],
    ['secret.not_found', 404, "secret this flow uses doesn't exist"],
    ['MS404', 404, "secret this flow uses doesn't exist"],
    ['connector.user_value_not_set', 404, 'Your connections'],
    ['connector.sign_in_required', 404, "aren't signed in"],
    ['connector.run_has_no_user', 400, 'needs a signed-in user'],
  ])('has a specific message for %s', (errorCode, code, fragment) => {
    const text = getMessageErrorText({ code, errorCode });
    expect(text).toContain(fragment);
    expect(text).not.toContain('model');
  });

  it('falls back to the HTTP code when the error code is unknown', () => {
    const text = getMessageErrorText({
      code: 429,
      errorCode: 'llm.something_new',
    });
    expect(text).toContain('too many requests');
  });

  it('reads a provider error by its HTTP code', () => {
    const text = getMessageErrorText({
      code: 502,
      errorCode: 'llm.provider_error',
    });
    expect(text).toContain('provider had a problem');
  });

  it.each([404, 403, 503])(
    'does not blame the model for an unknown non-model code at %s',
    (code) => {
      const text = getMessageErrorText({ code, errorCode: 'file.not_found' });
      expect(text).toContain('unexpected error');
      expect(text).not.toContain('model');
    }
  );

  it.each([
    ['embeddings.model_not_found', 404, 'could not be found'],
    ['ai_api.unavailable', 503, 'interrupted'],
    ['ai_api.stream_broken', 503, 'interrupted'],
  ])('keeps the model wording for %s', (errorCode, code, fragment) => {
    expect(getMessageErrorText({ code, errorCode })).toContain(fragment);
  });

  // From the API's published list, not the text map. At 418 the status table
  // has no row, so a code without its own text shows the generic one.
  // llm.provider_error reads by its HTTP status (tested above).
  it.each(
    Object.values(ErrorCode).filter(
      (code) =>
        /^(llm|embeddings)\./.test(code) && code !== 'llm.provider_error'
    )
  )('has text of its own for published code %s', (errorCode) => {
    expect(getMessageErrorText({ code: 418, errorCode })).not.toContain(
      'unexpected error'
    );
  });

  // A stored message from before llm.provider_error; its llm. prefix would
  // otherwise let the status table speak for it.
  it('reads a stored llm.unknown as the generic error', () => {
    expect(
      getMessageErrorText({ code: 503, errorCode: 'llm.unknown' })
    ).toContain('unexpected error');
  });

  it('maps bare HTTP codes for older messages (back-compat)', () => {
    expect(getMessageErrorText(429)).toContain('too many requests');
    expect(getMessageErrorText({ code: 503 })).toContain('interrupted');
    expect(getMessageErrorText({ code: 418 })).toContain('unexpected error');
  });
});

describe('getMessageErrorDetail', () => {
  it('pulls the nested provider message + param out of an embedded JSON error', () => {
    const detail = getMessageErrorDetail({
      code: 400,
      errorCode: 'llm.invalid_request',
      message:
        'litellm.BadRequestError: AzureException BadRequestError - {"error": {"message": "Invalid schema for response_format \'response\': \'json_schema\' is not valid under any of the given schemas.", "type": "invalid_request_error", "param": "text.format.schema", "code": "invalid_json_schema"}}',
    });
    expect(detail).toContain('Invalid schema for response_format');
    expect(detail).toContain('param: text.format.schema');
  });

  it('falls back to the raw message when it is not JSON-embedded', () => {
    const detail = getMessageErrorDetail({
      code: 500,
      message: 'connection reset by peer',
    });
    expect(detail).toBe('connection reset by peer');
  });

  it('returns null when there is no message to extract from — nothing to disclose beyond the friendly copy', () => {
    expect(
      getMessageErrorDetail({ code: 429, errorCode: 'llm.rate_limit' })
    ).toBeNull();
  });

  it('returns null for bare HTTP codes (back-compat)', () => {
    expect(getMessageErrorDetail(429)).toBeNull();
  });
});

describe('parseRetryStatus', () => {
  it('parses the backend retry payload (snake_case, as emitted by ai-api)', () => {
    const status = parseRetryStatus({
      type: 'retry',
      attempt: 1,
      max_attempts: 3,
      delay_seconds: 7.5,
      error_code: 'llm.rate_limit',
    });
    expect(status).toEqual({
      type: 'retry',
      attempt: 1,
      maxAttempts: 3,
      delaySeconds: 7.5,
      errorCode: 'llm.rate_limit',
    });
  });

  it('parses camelCase and JSON-string payloads', () => {
    const camel = parseRetryStatus({
      type: 'retry',
      attempt: 2,
      maxAttempts: 3,
    });
    expect(camel?.attempt).toBe(2);

    const fromString = parseRetryStatus(
      JSON.stringify({ type: 'retry', attempt: 1, max_attempts: 3 })
    );
    expect(fromString?.maxAttempts).toBe(3);
  });

  it('returns null for plain-string statuses and unknown shapes', () => {
    expect(parseRetryStatus('Searching documents…')).toBeNull();
    expect(parseRetryStatus(null)).toBeNull();
    expect(parseRetryStatus({ type: 'retry' })).toBeNull(); // missing counts
    expect(parseRetryStatus({ type: 'other', attempt: 1 })).toBeNull();
  });
});

describe('getRetryStatusText', () => {
  it('describes the retry in progress with reason and wait', () => {
    const text = getRetryStatusText({
      type: 'retry',
      attempt: 1,
      maxAttempts: 3,
      delaySeconds: 8,
      errorCode: 'llm.rate_limit',
    });
    expect(text).toContain('the model is busy');
    expect(text).toContain('attempt 2 of 3');
    expect(text).toContain('~8s');
  });

  it('stays readable without optional fields', () => {
    const text = getRetryStatusText({
      type: 'retry',
      attempt: 2,
      maxAttempts: 3,
    });
    expect(text).toContain('attempt 3 of 3');
    expect(text).not.toContain('~');
  });

  // The model codes the API publishes as retryable should match the ones the
  // AI API's retry loop retries, so each can arrive on a retry status.
  it.each(
    Object.entries(errorCodeInfo)
      .filter(([code, info]) => code.startsWith('llm.') && info?.retryable)
      .map(([code]) => code)
  )('gives a reason for retryable code %s', (errorCode) => {
    const text = getRetryStatusText({
      type: 'retry',
      attempt: 1,
      maxAttempts: 3,
      errorCode,
    });
    expect(text).toContain('Hit a snag — ');
  });
});

describe('mapMessageErrorDtoToModel', () => {
  it('coalesces snake_case error_code into errorCode', () => {
    const model = mapMessageErrorDtoToModel({
      code: 503,
      error_code: 'llm.transient_connection',
    } as never);
    expect(model.errorCode).toBe('llm.transient_connection');
    expect('error_code' in model).toBe(false);
  });

  it('keeps errors without any code working (back-compat)', () => {
    const model = mapMessageErrorDtoToModel({ code: 500 } as never);
    expect(model.errorCode).toBeUndefined();
    expect(model.code).toBe(500);
  });

  it('keeps the trace id', () => {
    const model = mapMessageErrorDtoToModel({
      code: 503,
      traceId: '0af7651916cd43dd8448eb211c80319c',
    } as never);
    expect(model.traceId).toBe('0af7651916cd43dd8448eb211c80319c');
  });
});

describe('preserveErrorCodes', () => {
  // The generated api-client zod schema strips unknown fields — these
  // helpers re-attach the machine-readable category from the raw payload.
  it('copies errorCode from raw errors onto the parsed DTO by index', () => {
    const raw = {
      errors: [
        { code: 503, error_code: 'llm.transient_connection' },
        { code: 429, errorCode: 'llm.rate_limit' },
      ],
    };
    const parsed = { errors: [{ code: 503 }, { code: 429 }] };
    preserveErrorCodes(raw, parsed);
    expect(parsed.errors).toEqual([
      { code: 503, errorCode: 'llm.transient_connection' },
      { code: 429, errorCode: 'llm.rate_limit' },
    ]);
  });

  it('is a no-op without raw errors or parsed errors', () => {
    const parsed = { errors: [{ code: 500 }] };
    preserveErrorCodes({}, parsed);
    expect(parsed.errors).toEqual([{ code: 500 }]);
    expect(preserveErrorCodes(null, { errors: null }).errors).toBeNull();
  });

  it('rawErrorCode accepts both spellings and rejects non-strings', () => {
    expect(rawErrorCode({ error_code: 'llm.timeout' })).toBe('llm.timeout');
    expect(rawErrorCode({ errorCode: 'llm.auth' })).toBe('llm.auth');
    expect(rawErrorCode({ errorCode: 42 })).toBeUndefined();
    expect(rawErrorCode('nope')).toBeUndefined();
  });
});
