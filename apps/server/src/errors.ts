import type { ApiError } from '@awsome/shared';
import type { ContentfulStatusCode } from 'hono/utils/http-status';

interface AwsFailure {
  status: ContentfulStatusCode;
  error: Omit<ApiError, 'requestId'> & { requestId?: string };
}

const networkMessages: Record<string, string> = {
  ECONNREFUSED: 'The emulator is not running or is not reachable.',
  ECONNRESET: 'The emulator closed the connection before answering.',
  ENOTFOUND: 'The emulator host name could not be found.',
  EndpointNotAllowed: 'The emulator host name resolved to an address that is not allowed.',
};

/** Keeps the AWS code, message and request ID. Anything unrecognised is not repeated. */
export function normalizeAwsError(
  error: unknown,
  kind: 'read' | 'write',
  secrets: readonly string[],
): AwsFailure {
  if (!(error instanceof Error)) return unexpected();

  // The request was sent, so nobody can say whether a write took effect.
  const uncertain =
    kind === 'write' ? ' The change may still have happened. Refresh to check.' : '';

  if (error.name === 'AbortError' || error.name === 'TimeoutError') {
    return {
      status: 504,
      error: {
        code: 'Timeout',
        message: `The emulator did not answer in time.${uncertain}`,
        retryable: kind === 'read',
      },
    };
  }

  const networkCode = 'code' in error && typeof error.code === 'string' ? error.code : undefined;
  const networkMessage = networkCode && networkMessages[networkCode];
  if (networkMessage) {
    return {
      status: 502,
      error: {
        code: networkCode,
        message: networkMessage + (networkCode === 'ECONNRESET' ? uncertain : ''),
        retryable: kind === 'read' || networkCode === 'ECONNREFUSED',
      },
    };
  }

  const metadata = readMetadata(error);
  if (!metadata?.httpStatusCode) return unexpected();
  const { httpStatusCode, requestId } = metadata;
  return {
    // A redirect or server error from the emulator must not look like one of ours.
    status:
      httpStatusCode >= 400 && httpStatusCode < 500
        ? (httpStatusCode as ContentfulStatusCode)
        : 502,
    error: {
      // The SDK renames some codes: NoSuchEntity becomes NoSuchEntityException.
      code: 'Code' in error && typeof error.Code === 'string' ? error.Code : error.name,
      // HEAD answers have no body, so the SDK has no message to give.
      message:
        error.message === 'UnknownError'
          ? `The emulator answered HTTP ${httpStatusCode} without an explanation.`
          : redact(error.message, secrets),
      retryable: kind === 'read' && (httpStatusCode >= 500 || httpStatusCode === 429),
      ...(requestId && { requestId }),
    },
  };
}

function unexpected(): AwsFailure {
  return {
    status: 502,
    error: {
      code: 'UnexpectedResponse',
      message: 'The emulator gave an answer that could not be understood.',
      retryable: false,
    },
  };
}

function readMetadata(error: Error) {
  return '$metadata' in error
    ? (error.$metadata as { httpStatusCode?: number; requestId?: string } | undefined)
    : undefined;
}

// Short values such as "test" are skipped: they are not secret, and appear in ordinary words.
function redact(message: string, secrets: readonly string[]): string {
  return secrets
    .filter((secret) => secret.length >= 16)
    .reduce((text, secret) => text.replaceAll(secret, '[hidden]'), message);
}
