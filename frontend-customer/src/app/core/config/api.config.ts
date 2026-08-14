const LOCAL_API_BASE_URL = 'http://localhost:5000/api/v1';
const PRODUCTION_API_BASE_URL = 'https://api.fast-price.com/api/v1';

const LOCAL_HOSTNAMES = new Set(['localhost', '127.0.0.1']);

function isLocalRuntime(): boolean {
  if (typeof globalThis === 'undefined' || !('location' in globalThis)) {
    return false;
  }

  const hostname = globalThis.location?.hostname || '';
  return LOCAL_HOSTNAMES.has(hostname);
}

export const API_BASE_URL = isLocalRuntime()
  ? LOCAL_API_BASE_URL
  : PRODUCTION_API_BASE_URL;
