/**
 * Self-hosted Search Console reads Google with one service account, given as the JSON key file in
 * GOOGLE_SEARCH_CONSOLE_CREDENTIALS (raw JSON or base64 of it). Server only: the key must never
 * reach the browser, a response or a log.
 */

export interface SearchConsoleCredentials {
  clientEmail: string;
  privateKey: string;
}

export function getCredentialsEnv() {
  return process.env.GOOGLE_SEARCH_CONSOLE_CREDENTIALS?.trim() || '';
}

export function isSearchConsoleConfigured() {
  return !!getCredentialsEnv();
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

/**
 * Websites allowed to read Search Console, from GOOGLE_SEARCH_CONSOLE_WEBSITE_IDS (comma-separated
 * UUIDs). The service account can read every property shared with it, and any user may create a
 * website with any domain, so only listed websites are served. Unset or empty serves none.
 */
export function getAllowedWebsiteIds() {
  return new Set(
    (process.env.GOOGLE_SEARCH_CONSOLE_WEBSITE_IDS ?? '')
      .split(',')
      .map(id => id.trim().toLowerCase())
      .filter(id => UUID.test(id)),
  );
}

export function isWebsiteAllowed(websiteId: string) {
  return getAllowedWebsiteIds().has(websiteId.toLowerCase());
}

/** Whether the page and nav item show: credentials set and at least one website listed. */
export function isSearchConsoleEnabled() {
  return isSearchConsoleConfigured() && getAllowedWebsiteIds().size > 0;
}

function parseJson(value: string): Record<string, unknown> | null {
  try {
    const parsed = JSON.parse(value);

    return parsed && typeof parsed === 'object' ? parsed : null;
  } catch {
    return null;
  }
}

/** Returns null when the variable is unset or does not hold a usable service account key. */
export function parseCredentials(value: string): SearchConsoleCredentials | null {
  if (!value) {
    return null;
  }

  const data = value.startsWith('{')
    ? parseJson(value)
    : parseJson(Buffer.from(value, 'base64').toString('utf8'));

  const clientEmail = data?.client_email;
  const privateKey = data?.private_key;

  if (typeof clientEmail !== 'string' || typeof privateKey !== 'string') {
    return null;
  }

  if (!clientEmail.trim() || !privateKey.trim()) {
    return null;
  }

  return {
    clientEmail: clientEmail.trim(),
    // Keys pasted through some dashboards arrive with their line breaks escaped.
    privateKey: privateKey.replace(/\\n/g, '\n'),
  };
}
