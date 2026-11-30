import axios from 'axios';
import * as SecureStore from 'expo-secure-store';
import eventEmitter from "../utils/EventEmitter";
import { getSecureData } from '../helpers/storage';
import NetInfo from '@react-native-community/netinfo';
import {
  USER_VISIBLE_ERROR_TYPES,
  shouldShowError,
} from '../utils/ErrorConstants';
import {
  reportConnectionFailure,
  reportConnectionSuccess,
} from '../utils/connectionMonitor';

const shouldSkipConnectionMonitor = (url = '') =>
  /\/auth\/login(?:\/|\?|$)|\/checkDomain(?:\/|\?|$)|\/branches(?:\/|\?|$)/i.test(url);

const RETRY_DELAY = 200;
const MAX_RETRIES = 1;
const INITIAL_TIMEOUT = 5000;
// Order actions (accept, reject/refund, Zapio capture, cart edits) can take
// longer than a list read; timing them out early made the app report a
// failure for an action the server then completed.
const ACTION_TIMEOUT = 20000;

// Requests that only read data. Only these are retried automatically: every
// endpoint is a POST, and retrying an accept, refund or capture after a
// timeout could run it twice on the server.
const READ_ONLY_ENDPOINT =
  /\/(get[A-Z]\w*|branchStatus|deliveronStatus|languages|branches|checkDomain|checkOrderStatus|auth\/authorized)(?:[/?]|$)/;
const isReadOnlyRequest = (config) =>
  config?.method === 'get' || READ_ONLY_ENDPOINT.test(config?.url || '');

// The auth token, kept in memory so each request doesn't read the keystore.
// `undefined` = not loaded yet; `null` = signed out.
let authToken;
export const setAuthToken = (token) => {
  authToken = token || null;
};
const getAuthToken = async () => {
  if (authToken === undefined) {
    authToken = (await getSecureData('token')) || null;
  }
  return authToken;
};

const devLog = (...args) => {
  if (__DEV__) {
    console.log(...args);
  }
};

// Enhanced domain validation
const isValidDomain = (url) => {
  try {
    const urlObj = new URL(url);
    const domain = urlObj.hostname;

    // Basic domain format validation
    const domainRegex = /^[a-zA-Z0-9]([a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?(\.[a-zA-Z0-9]([a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?)*$/;

    // Check for obvious invalid patterns
    const invalidPatterns = [
      /\s/,           // Contains whitespace
      /\.\./,         // Double dots
      /^-/,           // Starts with hyphen
      /-$/,           // Ends with hyphen
      /^\.|\.$/,
      /[^a-zA-Z0-9.-]/ // Invalid characters
    ];

    return domainRegex.test(domain) && !invalidPatterns.some(pattern => pattern.test(domain));
  } catch {
    return false;
  }
};

// Enhanced error detection function
const detectSpecificError = async (error, url) => {
  devLog('=== DETAILED ERROR ANALYSIS ===');
  devLog('Error object keys:', Object.keys(error));
  devLog('Error message:', error.message);
  devLog('Error code:', error.code);
  devLog('Error cause:', error.cause);
  devLog('Error errno:', error.errno);
  devLog('Error syscall:', error.syscall);
  devLog('Error hostname:', error.hostname);
  devLog('Error stack (first 500 chars):', error.stack?.substring(0, 500));
  devLog('Config URL:', error.config?.url);

  const errorInfo = {
    type: 'NETWORK_ERROR',
    isSpecific: false,
    details: null
  };

  // 1. Pre-validate domain format
  if (url && !isValidDomain(url)) {
    devLog('❌ Invalid domain format detected');
    return {
      type: 'INVALID_DOMAIN',
      isSpecific: true,
      details: 'Domain format is invalid'
    };
  }

  // 2. Check ALL error properties for DNS/domain clues
  const errorMessage = (error.message || '').toLowerCase();
  const errorStack = (error.stack || '').toLowerCase();
  const errorCode = error.code;
  const errorCause = error.cause ? JSON.stringify(error.cause).toLowerCase() : '';
  const errorSyscall = (error.syscall || '').toLowerCase();
  const errorHostname = error.hostname || '';

  devLog('Checking error patterns in:', {
    message: errorMessage,
    stack: errorStack.substring(0, 200),
    cause: errorCause,
    syscall: errorSyscall,
    hostname: errorHostname
  });

  // Enhanced DNS-related error patterns
  const dnsPatterns = [
    /enotfound/,
    /eai_again/,
    /eai_nodata/,
    /eai_noname/,
    /dns.*error/,
    /dns.*fail/,
    /domain.*not.*found/,
    /could not resolve/,
    /name resolution/,
    /getaddrinfo.*failed/,
    /getaddrinfo.*enotfound/,
    /nodename nor servname/,
    /unknown host/,
    /host.*not.*found/,
    /hostname.*not.*found/,
    /server.*not.*found/,
    /resolve.*fail/,
    /lookup.*fail/,
    /nxdomain/
  ];

  // Check all error sources for DNS patterns
  const allErrorText = `${errorMessage} ${errorStack} ${errorCause} ${errorSyscall}`;
  const isDnsError = dnsPatterns.some(pattern => pattern.test(allErrorText));

  if (isDnsError) {
    devLog('🔍 DNS error pattern matched:', dnsPatterns.find(p => p.test(allErrorText)));
    return {
      type: 'INVALID_DOMAIN',
      isSpecific: true,
      details: 'DNS resolution failed - domain may not exist'
    };
  }

  // 3. Check for specific syscalls that indicate DNS issues
  if (errorSyscall === 'getaddrinfo') {
    devLog('🔍 getaddrinfo syscall detected - likely DNS issue');
    return {
      type: 'INVALID_DOMAIN',
      isSpecific: true,
      details: 'DNS lookup failed'
    };
  }

  // 4. Connection refused vs timeout differentiation
  const connectionRefusedPatterns = [
    /econnrefused/,
    /connection refused/,
    /connect.*refused/
  ];

  if (connectionRefusedPatterns.some(pattern => pattern.test(allErrorText))) {
    devLog('🔍 Connection refused pattern matched');
    return {
      type: 'CONNECTION_REFUSED',
      isSpecific: true,
      details: 'Server refused connection - service may be down'
    };
  }

  // 5. SSL/TLS certificate errors
  const sslPatterns = [
    /certificate/,
    /ssl.*error/,
    /tls.*error/,
    /cert.*invalid/,
    /security.*error/,
    /handshake.*fail/,
    /unable to verify/
  ];

  if (sslPatterns.some(pattern => pattern.test(allErrorText))) {
    devLog('🔍 SSL error pattern matched');
    return {
      type: 'SSL_ERROR',
      isSpecific: true,
      details: 'SSL/TLS certificate error'
    };
  }

  // 6. Timeout specific detection
  const timeoutPatterns = [
    /timeout/,
    /timed.*out/,
    /etimedout/
  ];

  if (errorCode === 'ECONNABORTED' || timeoutPatterns.some(pattern => pattern.test(allErrorText))) {
    devLog('🔍 Timeout pattern matched');
    return {
      type: 'REQUEST_TIMEOUT',
      isSpecific: true,
      details: 'Request timed out'
    };
  }

  // 7. Check network connectivity
  try {
    const netInfo = await NetInfo.fetch();
    devLog('Network info:', netInfo);
    if (!netInfo.isConnected || !netInfo.isInternetReachable) {
      devLog('🔍 No internet connection detected');
      return {
        type: 'NO_INTERNET',
        isSpecific: true,
        details: 'No internet connection available'
      };
    }
  } catch (netError) {
    devLog('NetInfo check failed:', netError);
  }

  // 8. Guess "invalid domain" from the host name, only while the merchant is
  // typing a shop address (domain check, branches, login). For a shop that
  // already works, a network error means the server or network is down, and
  // calling it an invalid domain sent merchants the wrong way.
  if (url && errorCode === 'ERR_NETWORK' && shouldSkipConnectionMonitor(url)) {
    try {
      const urlObj = new URL(url);
      const domain = urlObj.hostname;

      devLog('🔍 Analyzing domain:', domain);

      // Check if it's a localhost or development domain that should work
      const developmentPatterns = [
        /^localhost$/,
        /^127\.0\.0\.1$/,
        /^192\.168\.\d+\.\d+$/,
        /^10\.\d+\.\d+\.\d+$/,
        /\.local$/,
        /ngrok\.io$/,
        /\.ngrok\.io$/
      ];

      const isDevelopmentDomain = developmentPatterns.some(pattern => pattern.test(domain));

      if (isDevelopmentDomain) {
        devLog('🏠 Development domain detected, likely connection issue rather than invalid domain');
        return {
          type: 'CONNECTION_REFUSED',
          isSpecific: true,
          details: 'Development server may be down'
        };
      }

      // Check for suspicious domain patterns that are likely invalid
      const suspiciousPatterns = [
        /^tst\./,           // "tst" subdomain (test domain that might not exist)
        /^test\./,          // "test" subdomain
        /^staging\./,       // staging might not be accessible
        /^dev\./,           // dev subdomain
        /\.test$/,          // .test TLD (reserved for testing)
        /\.example$/,       // .example TLD (reserved)
        /\.invalid$/,       // .invalid TLD (reserved)
        /\.fake$/           // .fake domains
      ];

      const isSuspiciousDomain = suspiciousPatterns.some(pattern => pattern.test(domain));

      if (isSuspiciousDomain) {
        devLog('⚠️ Suspicious domain pattern detected, likely invalid:', domain);
        return {
          type: 'INVALID_DOMAIN',
          isSpecific: true,
          details: 'Domain appears to be a test/development domain that may not exist'
        };
      }

      // For production domains, since we have internet connectivity, 
      // ERR_NETWORK is most likely an invalid domain
      if (domain.includes('.com') || domain.includes('.org') || domain.includes('.net') ||
        domain.includes('.io') || domain.includes('.co')) {
        devLog('🌐 Production domain with ERR_NETWORK likely means invalid domain');
        return {
          type: 'INVALID_DOMAIN',
          isSpecific: true,
          details: 'Domain may not exist or be unreachable'
        };
      }

    } catch (urlError) {
      devLog('❌ URL parsing failed:', urlError);
    }
  }

  devLog('❓ Could not determine specific error type');
  return errorInfo;
};

// Remove the DNS test function since it's causing issues

const axiosInstance = axios.create({
  timeout: INITIAL_TIMEOUT,
  headers: {
    'Content-Type': 'application/json',
    'Accept': 'application/json'
  }
});

// Only a definite "offline" blocks a request. NetInfo reports `null` while it
// is still checking reachability (every app start), which is not offline.
const checkInternetConnection = async () => {
  const netInfo = await NetInfo.fetch();
  return netInfo.isConnected !== false && netInfo.isInternetReachable !== false;
};

const handleApiError = async (error, dictionary) => {
  let errorType = 'UNKNOWN';
  let errorMessage = '';
  let statusCode = error.response?.status;
  let showToUser = false;

  devLog('Raw error:', error);

  // Use enhanced error detection for network errors
  if (!error.response && error.code === 'ERR_NETWORK') {
    const specificError = await detectSpecificError(error, error.config?.url);

    errorType = specificError.type;
    showToUser = USER_VISIBLE_ERROR_TYPES.includes(errorType);

    // Set appropriate error messages
    switch (errorType) {
      case 'INVALID_DOMAIN':
        errorMessage = dictionary?.['errors.INVALID_DOMAIN'] || 'Invalid domain entered. Please try again.';
        break;
      case 'CONNECTION_REFUSED':
        errorMessage = dictionary?.['errors.CONNECTION_REFUSED'] || 'Unable to connect to the server. Please check the domain and try again.';
        break;
      case 'SSL_ERROR':
        errorMessage = dictionary?.['errors.SSL_ERROR'] || 'Secure connection failed. Please check the domain and try again.';
        break;
      case 'REQUEST_TIMEOUT':
        errorMessage = dictionary?.['errors.REQUEST_TIMEOUT'] || 'The request timed out. Please try again.';
        break;
      case 'NO_INTERNET':
        errorMessage = dictionary?.['errors.NO_INTERNET'] || 'No internet connection. Please check your network and try again.';
        break;
      default:
        errorMessage = dictionary?.['errors.NETWORK_ERROR'] || 'Network connection problem';
    }

    devLog(`Enhanced error detection: ${errorType} - ${specificError.details || 'No additional details'}`);
  }
  // Handle timeout errors specifically
  else if (!error.response && error.code === 'ECONNABORTED') {
    errorType = 'REQUEST_TIMEOUT';
    errorMessage = dictionary?.['errors.REQUEST_TIMEOUT'] || 'The request timed out. Please try again.';
    showToUser = true;
  }
  // Handle response errors
  else if (error.response) {
    const responseData = error.response?.data;
    const apiError = responseData?.error;

    // New API error format: { error: { message, code, status } }
    // Also support string code: { error: "DELIVERON_NOT_INTEGRATED", ... }
    if (apiError && typeof apiError === 'object') {
      const rawMessage = apiError.message;
      if (typeof rawMessage === 'string') {
        errorMessage = rawMessage;
      } else if (rawMessage && typeof rawMessage === 'object') {
        // Legacy validation payloads put MessageBag under error.message
        errorMessage = Object.values(rawMessage)
          .flat()
          .filter((item) => typeof item === 'string' && item.trim())
          .join('\n') || 'Validation error';
      } else if (apiError.errors && typeof apiError.errors === 'object') {
        errorMessage = Object.values(apiError.errors)
          .flat()
          .filter((item) => typeof item === 'string' && item.trim())
          .join('\n') || 'Validation error';
      } else {
        errorMessage = '';
      }
      errorType = apiError.code || (statusCode === 422 ? 'VALIDATION_ERROR' : 'API_ERROR');
      if (typeof apiError.status === 'number' && apiError.status > 0) {
        statusCode = apiError.status;
      }

      if ([404, 422, 503].includes(statusCode)) {
        showToUser = true;
      }
    } else if (typeof apiError === 'string') {
      errorType = apiError;
      errorMessage = responseData?.message || apiError;
      if ([404, 422, 503].includes(statusCode)) {
        showToUser = true;
      }
    } else {
      // Fallback to status code mapping for old format
      switch (statusCode) {
        case 400:
          errorType = 'BAD_REQUEST';
          break;
        case 401:
          errorType = 'UNAUTHORIZED';
          break;
        case 403:
          errorType = 'FORBIDDEN';
          break;
        case 404:
          errorType = 'NOT_FOUND';
          showToUser = true;
          break;
        case 422:
          errorType = 'VALIDATION_ERROR';
          showToUser = true;
          break;
        case 500:
          errorType = 'SERVER_ERROR';
          break;
        case 502:
          errorType = error.config?.url?.includes('ngrok') ? 'NGROK_ERROR' : 'BAD_GATEWAY';
          break;
        case 503:
          errorType = 'SERVICE_UNAVAILABLE';
          showToUser = true;
          break;
        default:
          errorType = 'UNKNOWN_ERROR';
      }
    }
  }

  // Use translated message if available and not already set
  if (!errorMessage) {
    const translatedMessage = dictionary?.[`errors.${errorType}`];
    errorMessage = translatedMessage || error.message || 'Unknown error';
  }

  // Double-check if this error should be shown
  showToUser = shouldShowError(errorType, errorMessage);

  // Always log all errors for debugging
  console.error('API Error (will' + (showToUser ? '' : ' not') + ' be shown to user):', {
    type: errorType,
    message: errorMessage,
    statusCode,
    url: error.config?.url,
    response: error.response?.data
  });

  // Callers and AuthProvider/screen ErrorDisplay handle user-facing UI.
  // Avoid emitting showToast here to prevent duplicate toasts with local error handlers.

  return {
    type: errorType,
    message: errorMessage,
    statusCode,
    originalError: error,
    data: error.response?.data ?? null,
    code:
      (typeof error.response?.data?.error === 'string'
        ? error.response.data.error
        : error.response?.data?.error?.code) || errorType,
    showToUser
  };
};

// Request interceptor
axiosInstance.interceptors.request.use(
  async (config) => {
    try {
      if (!isReadOnlyRequest(config) && (!config.timeout || config.timeout === INITIAL_TIMEOUT)) {
        config.timeout = ACTION_TIMEOUT;
      }

      // Pre-validate domain before making request
      if (config.url && !isValidDomain(config.url)) {
        const customError = new Error('Invalid domain format');
        customError.code = 'INVALID_DOMAIN';
        customError.config = config;
        throw customError;
      }

      const isConnected = await checkInternetConnection();
      if (!isConnected) {
        const customError = new Error('No internet connection');
        customError.code = 'ERR_NETWORK';
        throw customError;
      }

      const token = await getAuthToken();
      if (token) {
        config.headers.Authorization = `Bearer ${token}`;
      }
      return config;
    } catch (error) {
      console.error('Error in request interceptor:', error);
      let dictionary = null;
      try {
        const languageContext = global.languageContext;
        if (languageContext) {
          dictionary = languageContext.dictionary;
        }
      } catch (e) { }
      const formattedError = await handleApiError(error, dictionary);
      if (!shouldSkipConnectionMonitor(config?.url)) {
        reportConnectionFailure(formattedError, { url: config?.url });
      }
      return Promise.reject(formattedError);
    }
  },
  async (error) => {
    console.error('Request interceptor error:', error);
    let dictionary = null;
    try {
      const languageContext = global.languageContext;
      if (languageContext) {
        dictionary = languageContext.dictionary;
      }
    } catch (e) { }
    const formattedError = await handleApiError(error, dictionary);
    reportConnectionFailure(formattedError);
    return Promise.reject(formattedError);
  }
);

// Response interceptor
axiosInstance.interceptors.response.use(
  (response) => {
    if (!shouldSkipConnectionMonitor(response.config?.url)) {
      reportConnectionSuccess();
    }

    return response;
  },
  async (error) => {
    if (global.isLoggedOut) {
      return Promise.reject({ type: 'LOGGED_OUT_SUPPRESS', message: '', showToUser: false });
    }

    const originalRequest = error.config;
    let dictionary = null;
    try {
      const languageContext = global.languageContext;
      if (languageContext) {
        dictionary = languageContext.dictionary;
      }
    } catch (e) {
      console.warn('Could not access language context:', e);
    }

    if (error.response?.status === 401) {
      // Skip interceptor handling for login endpoints - let the login function handle it
      if (originalRequest.url && originalRequest.url.includes('/auth/login')) {
        devLog('[API Interceptor] Skipping 401 handling for login endpoint, letting login function handle it');
        return Promise.reject(error);
      }
      
      // Check errorMsg for session expired vs invalid credentials (supports new error format)
      const errorMsg = error.response?.data?.error?.message || error.response?.error?.message || "";
      
      // If errorMsg contains 'სესია' or 'session' and does NOT contain 'match', 'credentials', 'user', treat as session expired
      if (
        typeof errorMsg === 'string' &&
        (errorMsg.toLowerCase().includes('სესია') || errorMsg.toLowerCase().includes('session')) &&
        !/(match|credentials|user|password|auth|პაროლ|მომხმარებ)/i.test(errorMsg)
      ) {
        try {
          setAuthToken(null);
          await SecureStore.deleteItemAsync('token');
          await SecureStore.deleteItemAsync('user');
          await SecureStore.deleteItemAsync('credentials');
          eventEmitter.emit('sessionExpired');
        } catch (e) {
          console.error('Error clearing auth data:', e);
        }
      }
      return Promise.reject(await handleApiError(error, dictionary));
    }

    // Retry transient failures of read-only requests only (see READ_ONLY_ENDPOINT).
    if (originalRequest &&
      isReadOnlyRequest(originalRequest) &&
      (!error.response || error.response.status >= 500 ||
        error.code === 'ECONNABORTED' || error.message?.includes('Network Error')) &&
      error.code !== 'INVALID_DOMAIN') { // Don't retry invalid domains

      originalRequest._retry = (originalRequest._retry || 0) + 1;

      if (originalRequest._retry <= MAX_RETRIES) {
        devLog(`Retrying request (${originalRequest._retry}/${MAX_RETRIES})...`);

        const isConnected = await checkInternetConnection();
        if (!isConnected) {
          devLog('No internet connection, waiting before retry...');
          await new Promise(resolve => setTimeout(resolve, RETRY_DELAY * 2));
        }

        const delay = RETRY_DELAY * Math.pow(2, originalRequest._retry - 1);
        await new Promise(resolve => setTimeout(resolve, delay));

        originalRequest.timeout = INITIAL_TIMEOUT * Math.pow(1.5, originalRequest._retry);

        return axiosInstance(originalRequest);
      }
    }

    const formattedError = await handleApiError(error, dictionary);

    if (!shouldSkipConnectionMonitor(originalRequest?.url || error.config?.url)) {
      reportConnectionFailure(formattedError, {
        url: originalRequest?.url || error.config?.url,
      });
    }

    return Promise.reject(formattedError);
  }
);

export default axiosInstance;