/**
 * The ONE way the web app talks to the server.
 * - Same address as the server (/api), so the login cookie is first-party and httpOnly
 *   (JavaScript can't read it, so a malicious script can't steal it).
 * - Adds the anti-forgery header on every change.
 * - In demo mode, says which lab this is with the X-Lab header.
 */
let currentLab: string | null = null;
export const setCurrentLab = (slug: string | null) => { currentLab = slug; };

export class ApiError extends Error {
  constructor(public status: number, public code: string, public details?: unknown) {
    super(code);
  }
}

export async function api<T = unknown>(path: string, opts: { method?: string; body?: unknown } = {}): Promise<T> {
  const method = opts.method ?? 'GET';
  const headers: Record<string, string> = {};
  if (method !== 'GET') headers['X-Labdost'] = '1';
  if (opts.body !== undefined) headers['Content-Type'] = 'application/json';
  if (currentLab) headers['X-Lab'] = currentLab;

  const res = await fetch('/api' + path, {
    method, headers, credentials: 'same-origin',
    body: opts.body !== undefined ? JSON.stringify(opts.body) : undefined,
  });
  const text = await res.text();
  const data = text ? JSON.parse(text) : null;
  if (!res.ok) {
    const code = typeof data?.message === 'string' ? data.message : data?.message?.error ?? data?.error ?? `HTTP_${res.status}`;
    throw new ApiError(res.status, code, data);
  }
  return data as T;
}

/** Plain-language messages for the server's error codes. */
const MESSAGES: Record<string, string> = {
  INVALID_LOGIN: 'Wrong email or password.',
  INVALID_CODE: 'That code is not correct. Try the newest code in your app.',
  MFA_REQUIRED: 'Enter your 6-digit code to finish logging in.',
  LAB_NOT_FOUND: 'No lab found at this address.',
  SLUG_TAKEN: 'That web address is already taken. Try another.',
  SLUG_NOT_ALLOWED: 'That web address is not allowed. Use 3-30 lowercase letters, numbers or dashes.',
  EMAIL_TAKEN: 'A staff member with this email already exists.',
  BRANCH_CODE_TAKEN: 'A branch with this code already exists.',
  ROLE_NAME_TAKEN: 'A role with this name already exists.',
  USER_LIMIT_REACHED: 'Your plan’s staff limit is reached. Upgrade your plan to add more staff.',
  BRANCH_LIMIT_REACHED: 'Your plan’s branch limit is reached. Upgrade your plan to add more branches.',
  NO_ACTIVE_PLAN: 'Your lab has no active plan yet. Open Subscription to activate one.',
  MISSING_PERMISSION: 'Your role does not allow this.',
  ROLE_EXCEEDS_YOUR_PERMISSIONS: 'You can’t give powers that you don’t have yourself.',
  OWNER_ROLE_NOT_ASSIGNABLE: 'The Owner role can’t be given to other staff.',
  CANNOT_CHANGE_SELF: 'You can’t change your own access.',
  CANNOT_CHANGE_OWNER: 'The lab owner’s access can’t be changed.',
  OWNER_ROLE_LOCKED: 'The Owner role always has every permission.',
  PLAN_NOT_AVAILABLE: 'This plan is not available.',
  INVALID_MONTHS: 'This plan can’t be bought for that many months.',
  VALIDATION: 'Some fields are not filled in correctly.',
  CANNOT_CHANGE_OWN_ROLE: 'You can’t change your own role.',
  ALREADY_ENABLED: '2-step login is already on.',
  INVALID_PACKS: 'Choose between 1 and 100 packs.',
  ALREADY_REVIEWED: 'This payment was already checked.',
  NOT_PENDING: 'This payment was already checked.',
  NO_ACTIVE_TERM: 'This lab has no active plan to extend. Give it a plan first.',
  INVALID_DAYS: 'Days must be between 1 and 90.',
  INVALID_AMOUNT: 'Enter a whole number above 0.',
  REASON_REQUIRED: 'Write a reason (it goes into the lab’s history log).',
  LOGO_TOO_BIG: 'That logo is too big. Use an image under 300 KB.',
  LOGO_NOT_IMAGE: 'Use a PNG, JPG or WebP image (SVG isn’t allowed for safety).',
  UNKNOWN_BRANCH: 'One of the chosen centers no longer exists. Refresh the page.',
  UNKNOWN_ROLE: 'That role no longer exists. Refresh the page.',
};
export function messageOf(e: unknown): string {
  if (e instanceof ApiError) return MESSAGES[e.code] ?? `Something went wrong (${e.code}).`;
  return 'Could not reach the server. Check the internet connection.';
}

/** Money is stored in paisa: 150000 → "Rs 1,500". */
export const rupees = (paisa: number) => 'Rs ' + Math.round(paisa / 100).toLocaleString('en-PK');
export const shortDate = (d: string | Date | null | undefined) =>
  d ? new Date(d).toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' }) : '—';
export const dateTime = (d: string | Date) =>
  new Date(d).toLocaleString('en-GB', { day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' });
