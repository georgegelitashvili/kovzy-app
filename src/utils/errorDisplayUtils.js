import { USER_VISIBLE_ERROR_TYPES, TECHNICAL_ERROR_PATTERNS } from './ErrorConstants';

export function shouldShowErrorToUser(error) {
  if (!error) return false;
  if (!USER_VISIBLE_ERROR_TYPES.includes(error.type)) return false;
  if (TECHNICAL_ERROR_PATTERNS.some((pattern) => pattern.test(error.message || ''))) {
    return false;
  }
  return true;
}

// Error types without an errors.<TYPE> key of their own.
const TYPE_ALIASES = {
  UNKNOWN_ERROR: 'UNKNOWN',
  LOGIN_FAILED: 'LOGIN_ERROR',
  DELIVERON_NOT_INTEGRATED: null, // dv.needIntegration below
};

/**
 * Text for an error, always in the app's language: the translation for its
 * type. Raw messages (English from code, or the server's language) are never
 * shown; they stay in the logs.
 */
export function getErrorMessage(error, dictionary) {
  const type = error?.type;
  // The caller already passed a text from the dictionary (more specific than the type's).
  const message = typeof error?.message === 'string' ? error.message.trim() : '';
  if (message && dictionary && Object.values(dictionary).includes(message)) {
    return message;
  }
  if (type === 'DELIVERON_NOT_INTEGRATED' && dictionary?.['dv.needIntegration']) {
    return dictionary['dv.needIntegration'];
  }
  const key = `errors.${TYPE_ALIASES[type] || type}`;
  if (type && dictionary?.[key]) {
    return dictionary[key];
  }
  return dictionary?.['errors.USER_FRIENDLY'] || dictionary?.['errors.UNKNOWN'] || 'Something went wrong. Please try again later.';
}
