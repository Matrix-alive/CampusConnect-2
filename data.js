/**
 * CampusConnect — Supabase Data Service Layer
 * ---------------------------------------------------------------------------
 * Handles Authentication, PostgreSQL CRUD (RLS + least-privilege GRANTs),
 * private Storage uploads/downloads, profile avatars, and Realtime updates.
 *
 * Only the light/dark appearance preference (`cc_theme`) uses localStorage.
 * Passwords, sessions, and application data are managed strictly by Supabase.
 */

import {
  getSupabaseClient,
  getSupabaseHost,
  isSupabaseConfigured,
  supabase,
} from './src/lib/supabase.ts';

export { isSupabaseConfigured };

export const STORAGE_KEYS = Object.freeze({
  THEME: 'cc_theme',
});

export const STORAGE_BUCKETS = Object.freeze({
  RESOURCES: 'academic-resources',
  AVATARS: 'profile-avatars',
});

export const MAX_UPLOAD_BYTES = 25 * 1024 * 1024; // 25 MB per academic file
export const MAX_AVATAR_BYTES = 5 * 1024 * 1024; // 5 MB per profile picture
export const MIN_PASSWORD_LENGTH = 8;
export const DEFAULT_EXPIRATION_DAYS = 7;
export const MAX_EXPIRATION_DAYS = 30;
const DAY_MS = 24 * 60 * 60 * 1000;

export const ALLOWED_AVATAR_TYPES = Object.freeze([
  'image/png',
  'image/jpeg',
  'image/webp',
  'image/gif',
]);

export const ACCEPTED_FILE_TYPES = [
  '.pdf',
  '.doc',
  '.docx',
  '.ppt',
  '.pptx',
  '.xls',
  '.xlsx',
  '.txt',
  '.md',
  '.csv',
  '.rtf',
  '.png',
  '.jpg',
  '.jpeg',
  '.webp',
  '.gif',
  '.zip',
  '.py',
  '.js',
  '.ts',
  '.java',
  '.c',
  '.cpp',
  '.html',
  '.css',
  '.json',
  '.mp4',
  '.webm',
].join(',');

export const ALLOWED_RESOURCE_EXTENSIONS = Object.freeze(
  ACCEPTED_FILE_TYPES.split(',').map((ext) => ext.trim().toLowerCase()),
);

// Mirrors the allowed_mime_types list on the private `academic-resources` bucket.
export const ALLOWED_RESOURCE_MIME_TYPES = Object.freeze([
  'application/pdf',
  'application/msword',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  'application/vnd.ms-powerpoint',
  'application/vnd.openxmlformats-officedocument.presentationml.presentation',
  'application/vnd.ms-excel',
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  'application/rtf',
  'application/zip',
  'application/x-zip',
  'application/x-zip-compressed',
  'application/json',
  'application/xml',
  'application/javascript',
  'application/x-python-code',
  'application/x-yaml',
  'text/plain',
  'text/markdown',
  'text/csv',
  'text/html',
  'text/css',
  'text/xml',
  'text/javascript',
  'text/x-python',
  'text/x-c',
  'text/x-c++src',
  'text/x-java-source',
  'text/x-typescript',
  'image/png',
  'image/jpeg',
  'image/webp',
  'image/gif',
  'video/mp4',
  'video/webm',
  'application/octet-stream',
]);

const ALLOWED_RESOURCE_EXT_SET = new Set(ALLOWED_RESOURCE_EXTENSIONS);
const ALLOWED_RESOURCE_MIME_SET = new Set(ALLOWED_RESOURCE_MIME_TYPES);

export function validateResourceFile(file) {
  if (!file || typeof file.size !== 'number') {
    return { valid: false, error: 'Please select a valid file to upload.' };
  }
  if (file.size === 0) {
    return {
      valid: false,
      error: 'The selected file is empty. Choose a file with content to upload.',
    };
  }
  if (file.size > MAX_UPLOAD_BYTES) {
    return {
      valid: false,
      error: `This file is too large (${formatFileSize(file.size)}). Maximum allowed size is ${formatFileSize(MAX_UPLOAD_BYTES)}.`,
    };
  }

  const name = String(file.name || '').trim().toLowerCase();
  const dotIdx = name.lastIndexOf('.');
  const ext = dotIdx >= 0 ? name.slice(dotIdx) : '';
  const mime = String(file.type || '').trim().toLowerCase();

  if (!ext || !ALLOWED_RESOURCE_EXT_SET.has(ext)) {
    return {
      valid: false,
      error: `Unsupported file type${ext ? ` (${ext})` : ''}. Upload a PDF, Office document, TXT, MD, CSV, RTF, image (PNG/JPG/WEBP/GIF), code file, ZIP, MP4, or WebM file.`,
    };
  }

  if (mime && !ALLOWED_RESOURCE_MIME_SET.has(mime)) {
    return {
      valid: false,
      error: `Unsupported file format (${mime}). Upload a PDF, Office document, TXT, MD, CSV, RTF, image (PNG/JPG/WEBP/GIF), code file, ZIP, MP4, or WebM file.`,
    };
  }

  return { valid: true, error: '', mimeType: mime || 'application/octet-stream' };
}

const VALID_NOTICE_CATEGORIES = new Set(['Exam', 'Deadline', 'Event', 'Lab', 'General']);
const VALID_STUDY_MODES = new Set(['Online', 'Library', 'Campus', 'Group']);
const VALID_RESOURCE_TYPES = new Set(['PDF', 'Notes', 'Video', 'Link', 'Code']);

export const BRANCH_OPTIONS = Object.freeze([
  'CSE',
  'CSE (Data Science)',
  'CSE (AI & ML)',
  'IT',
  'ECE',
  'EE',
  'ME',
  'CE',
  'BCA',
  'Other',
]);

export const YEAR_OPTIONS = Object.freeze([
  '1st Year',
  '2nd Year',
  '3rd Year',
  '4th Year',
]);

export const SUBJECT_OPTIONS = Object.freeze([
  'Mathematics-I',
  'Physics',
  'Chemistry',
  'Basic Electronics',
  'Basic Electrical Engineering',
  'Programming in C',
  'Python Programming',
  'Data Structures & Algorithms',
  'Database Management Systems (DBMS)',
  'Operating Systems',
  'Computer Networks',
  'Web Development',
  'Engineering Drawing & Graphics',
  'Mechanical Workshop',
  'English / Humanities',
  'General / Other',
]);

const BRANCH_OPTION_SET = new Set(BRANCH_OPTIONS);
const YEAR_OPTION_SET = new Set(YEAR_OPTIONS);

export function formatBranchYear(branch, year, customBranch = '') {
  const cleanBranch =
    branch === 'Other' ? String(customBranch || '').trim() : String(branch || '').trim();
  const cleanYear = String(year || '').trim();
  if (!cleanBranch || !cleanYear) return '';
  return `${cleanBranch} / ${cleanYear}`;
}

export function parseBranchYear(branchYear) {
  const raw = String(branchYear || '').trim();
  if (!raw) return { branch: '', year: '', customBranch: '' };
  const parts = raw.split('/').map((part) => part.trim());
  if (parts.length !== 2) return { branch: '', year: '', customBranch: '' };
  const [rawBranch, rawYear] = parts;
  const isKnownBranch = BRANCH_OPTION_SET.has(rawBranch);
  return {
    branch: isKnownBranch ? rawBranch : rawBranch ? 'Other' : '',
    year: YEAR_OPTION_SET.has(rawYear) ? rawYear : '',
    customBranch: isKnownBranch ? '' : rawBranch,
  };
}

/* --------------------------------------------------------------------------
 * Shared Utilities & Security Helpers
 * -------------------------------------------------------------------------- */

export function escapeHTML(value) {
  const str = value == null ? '' : String(value);
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function isValidHttpUrl(rawUrl) {
  if (typeof rawUrl !== 'string') return false;
  const trimmed = rawUrl.trim();
  if (!trimmed) return false;
  try {
    const parsed = new URL(trimmed);
    return parsed.protocol === 'http:' || parsed.protocol === 'https:';
  } catch {
    return false;
  }
}

export function getInitials(name) {
  if (!name || typeof name !== 'string') return 'ST';
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return 'ST';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
}

export function formatDateTime(isoString) {
  if (!isoString) return '';
  const date = new Date(isoString);
  if (Number.isNaN(date.getTime())) return '';
  return date.toLocaleString(undefined, {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  });
}

export function formatShortDate(dateStr) {
  if (!dateStr) return '';
  const parts = String(dateStr).split('-').map(Number);
  if (parts.length !== 3 || parts.some(Number.isNaN)) return String(dateStr);
  const date = new Date(parts[0], parts[1] - 1, parts[2]);
  return date.toLocaleDateString(undefined, {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  });
}

/**
 * Validates an expiration deadline ISO string against `now` (must be in the future)
 * and `createdAtIso` (cannot exceed MAX_EXPIRATION_DAYS from original creation).
 * Returns a beginner-friendly error message string, or '' when valid.
 */
export function validateExpirationDate(isoValue, createdAtIso = null) {
  if (!isoValue || typeof isoValue !== 'string' || !isoValue.trim()) {
    return 'Choose an expiration deadline.';
  }
  const expiresDate = new Date(isoValue);
  if (Number.isNaN(expiresDate.getTime())) {
    return 'Enter a valid expiration date and time.';
  }

  const nowMs = Date.now();
  if (expiresDate.getTime() <= nowMs) {
    return 'Expiration deadline must be in the future.';
  }

  let baseMs = nowMs;
  let isEditingExisting = false;
  if (createdAtIso) {
    const parsedCreated = new Date(createdAtIso).getTime();
    if (!Number.isNaN(parsedCreated)) {
      baseMs = parsedCreated;
      isEditingExisting = true;
    }
  }

  const maxMs = baseMs + MAX_EXPIRATION_DAYS * DAY_MS;
  if (expiresDate.getTime() > maxMs) {
    return isEditingExisting
      ? `Expiration deadline cannot be more than ${MAX_EXPIRATION_DAYS} days after the original creation date.`
      : `Expiration deadline cannot be more than ${MAX_EXPIRATION_DAYS} days from now.`;
  }

  return '';
}

export function formatFileSize(bytes) {
  const num = Number(bytes);
  if (!Number.isFinite(num) || num <= 0) return '0 B';
  if (num < 1024) return `${num} B`;
  if (num < 1024 * 1024) return `${(num / 1024).toFixed(1)} KB`;
  return `${(num / (1024 * 1024)).toFixed(1)} MB`;
}

export function detectResourceTypeFromFile(file) {
  const name = String(file?.name || '').toLowerCase();
  const mime = String(file?.type || '').toLowerCase();
  if (mime === 'application/pdf' || name.endsWith('.pdf')) return 'PDF';
  if (mime.startsWith('video/') || /\.(mp4|webm|mov|mkv)$/.test(name)) return 'Video';
  if (/\.(js|mjs|ts|tsx|jsx|py|java|c|cpp|h|cs|go|rs|html|css|json|sql|sh)$/.test(name)) {
    return 'Code';
  }
  return 'Notes';
}

function sanitizeStorageFileName(fileName) {
  const raw = String(fileName || 'file').trim();
  const base = raw.replace(/^.*[\\/]/, '');
  const cleaned = base
    .replace(/[^a-zA-Z0-9._-]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 120);
  return cleaned || 'file';
}

function createUuid() {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `${Date.now()}_${Math.random().toString(36).slice(2, 10)}`;
}

function isNetworkFetchError(error) {
  const msg = String(error?.message || error || '').toLowerCase();
  const code = String(error?.code || '');
  return (
    (!code || code === 'NETWORK_ERROR') &&
    (msg.includes('failed to fetch') ||
      msg.includes('networkerror') ||
      msg.includes('load failed') ||
      msg.includes('fetch failed') ||
      msg.includes('err_name_not_resolved') ||
      msg.includes('err_connection'))
  );
}

function createNetworkError(context = 'database') {
  const host = getSupabaseHost();
  const suffix = host ? ` (${host})` : '';
  const err = new Error(
    `Could not reach the ${context} server${suffix}. Check your internet connection, disable any ad blocker or VPN blocking supabase.co, hard-refresh the page, and try again.`,
  );
  err.code = 'NETWORK_ERROR';
  return err;
}

const EXISTING_ACCOUNT_MESSAGE =
  'An account with this email already exists. Try signing in, using Continue with Google, or resetting your password.';

function friendlyAuthError(error, fallback) {
  if (isNetworkFetchError(error)) {
    return createNetworkError('authentication');
  }
  const code = String(error?.code || '').toLowerCase();
  const msg = String(error?.message || '').toLowerCase();
  if (msg.includes('invalid login credentials')) {
    return new Error('Incorrect email or password. Please try again.');
  }
  if (msg.includes('email not confirmed')) {
    const err = new Error(
      'Please verify your email address before signing in. Check your inbox for the confirmation link.',
    );
    err.code = 'EMAIL_NOT_CONFIRMED';
    return err;
  }
  if (
    code === 'user_already_exists' ||
    msg.includes('already registered') ||
    msg.includes('already been registered')
  ) {
    const err = new Error(EXISTING_ACCOUNT_MESSAGE);
    err.code = 'USER_ALREADY_EXISTS';
    return err;
  }
  if (
    msg.includes('password should be at least') ||
    msg.includes('weak_password') ||
    msg.includes('password is too short')
  ) {
    return new Error(`Password must be at least ${MIN_PASSWORD_LENGTH} characters.`);
  }
  if (msg.includes('rate limit')) {
    return new Error('Too many attempts. Please wait a moment and try again.');
  }
  return new Error(error?.message || fallback);
}

function friendlyDbError(error, fallback) {
  if (isNetworkFetchError(error)) {
    return createNetworkError('database');
  }
  let message = error?.message || fallback;
  if (error?.code === 'PGRST205') {
    message =
      'Database tables are not set up yet. Run supabase/migrations/001_campusconnect_setup.sql in your Supabase SQL Editor.';
  } else if (error?.code === '23505') {
    const detail = String(error?.message || error?.details || '').toLowerCase();
    message = detail.includes('student_id')
      ? 'Another account is already using that Student ID.'
      : 'This record already exists.';
  } else if (error?.code === '42501') {
    const detail = String(error?.message || '').toLowerCase();
    message =
      detail.includes('permission denied for table') ||
      detail.includes('permission denied for schema')
        ? 'Database table permissions are not configured yet. Run supabase/migrations/001_campusconnect_setup.sql in your Supabase SQL Editor.'
        : 'You do not have permission to perform this action.';
  }
  const err = new Error(message);
  if (error?.code) err.code = error.code;
  return err;
}

function friendlyStorageError(error, fallback) {
  if (isNetworkFetchError(error)) {
    return createNetworkError('storage');
  }
  const msg = String(error?.message || '').toLowerCase();
  const status = String(error?.statusCode || error?.status || '');
  let message = error?.message || fallback;

  if (msg.includes('bucket not found') || msg.includes('nosuchbucket')) {
    message =
      'The academic-resources storage bucket is not set up yet. Check your Supabase Storage configuration.';
  } else if (
    msg.includes('exceeded') ||
    msg.includes('maximum allowed size') ||
    msg.includes('payload too large') ||
    status === '413'
  ) {
    message = `This file is too large. Maximum allowed size is ${formatFileSize(MAX_UPLOAD_BYTES)}.`;
  } else if (msg.includes('mime type') || msg.includes('is not supported')) {
    message =
      'This file type is not supported by storage. Upload a PDF, document, image, text/code file, ZIP, MP4, or WebM file.';
  } else if (
    msg.includes('row-level security') ||
    msg.includes('unauthorized') ||
    msg.includes('not authorized') ||
    msg.includes('permission denied') ||
    status === '403'
  ) {
    message =
      'You do not have permission to access this file. Please sign in again and retry.';
  } else if (msg.includes('object not found') || msg.includes('not found') || status === '404') {
    message = 'This file could not be found in storage. It may have been removed.';
  } else if (msg.includes('already exists')) {
    message = 'A file with this path already exists. Please try uploading again.';
  }

  const err = new Error(message);
  if (error?.statusCode || error?.status) err.status = error.statusCode || error.status;
  return err;
}

/* --------------------------------------------------------------------------
 * Theme Preferences (UI-only preference stored in localStorage)
 * -------------------------------------------------------------------------- */

export function resolveInitialTheme() {
  try {
    const saved = localStorage.getItem(STORAGE_KEYS.THEME);
    if (saved === 'light' || saved === 'dark') return saved;
  } catch {
    // Ignore storage access errors.
  }
  if (typeof window !== 'undefined' && window.matchMedia) {
    return window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
  }
  return 'light';
}

export function applyTheme(theme) {
  const normalized = theme === 'dark' ? 'dark' : 'light';
  document.documentElement.setAttribute('data-theme', normalized);
  return normalized;
}

export function setTheme(theme) {
  const normalized = applyTheme(theme);
  try {
    localStorage.setItem(STORAGE_KEYS.THEME, normalized);
  } catch {
    // Ignore storage quota errors for theme preference.
  }
  return normalized;
}

/* --------------------------------------------------------------------------
 * Internal Profile & Auth Helpers
 * -------------------------------------------------------------------------- */

let pendingAuthUserPromise = null;

async function getAuthenticatedUser() {
  const client = getSupabaseClient();
  if (!pendingAuthUserPromise) {
    pendingAuthUserPromise = client.auth.getUser().finally(() => {
      pendingAuthUserPromise = null;
    });
  }
  const { data, error } = await pendingAuthUserPromise;
  if (error) {
    if (isNetworkFetchError(error)) {
      throw createNetworkError('authentication');
    }
    const err = new Error('You must be signed in to continue.');
    err.status = 401;
    throw err;
  }
  if (!data?.user) {
    const err = new Error('You must be signed in to continue.');
    err.status = 401;
    throw err;
  }
  return data.user;
}

async function resolveSignedAvatarUrl(avatarPath) {
  if (!avatarPath || !supabase) return '';
  try {
    const { data, error } = await supabase.storage
      .from(STORAGE_BUCKETS.AVATARS)
      .createSignedUrl(avatarPath, 3600);
    if (error || !data?.signedUrl) return '';
    return data.signedUrl;
  } catch {
    return '';
  }
}

async function mapProfileToSession(profileRow, authUser) {
  const avatarPath = profileRow?.avatar_path || '';
  const avatarUrl = avatarPath ? await resolveSignedAvatarUrl(avatarPath) : '';
  const identities = Array.isArray(authUser?.identities) ? authUser.identities : [];
  const provider = String(authUser?.app_metadata?.provider || '').toLowerCase();
  const hasEmailIdentity = identities.some(
    (identity) => String(identity?.provider || '').toLowerCase() === 'email',
  );
  const hasOnlyGoogleIdentity =
    identities.length > 0 &&
    identities.every((identity) => String(identity?.provider || '').toLowerCase() === 'google');
  const isGoogleOnly = hasOnlyGoogleIdentity || (provider === 'google' && !hasEmailIdentity);

  return {
    userId: authUser.id,
    name:
      profileRow?.full_name ||
      authUser.user_metadata?.full_name ||
      authUser.email?.split('@')[0] ||
      'Student',
    email: authUser.email || profileRow?.email || '',
    branchYear: profileRow?.branch_year || authUser.user_metadata?.branch_year || '',
    studentId: profileRow?.student_id || authUser.user_metadata?.student_id || '',
    avatarPath,
    avatarUrl,
    role: profileRow?.role || 'student',
    isGoogleOnly,
  };
}

async function ensureProfileRow(authUser) {
  const client = getSupabaseClient();
  const profileColumns = 'id, full_name, email, branch_year, student_id, avatar_path, role';
  const { data: existing, error: fetchError } = await client
    .from('profiles')
    .select(profileColumns)
    .eq('id', authUser.id)
    .maybeSingle();

  if (fetchError) {
    console.error('[CampusConnect] Profile fetch failed:', {
      code: fetchError.code,
      host: getSupabaseHost(),
      message: fetchError.message,
    });
    throw friendlyDbError(fetchError, 'Could not load your student profile.');
  }
  if (existing) return existing;

  const fallbackName =
    String(authUser.user_metadata?.full_name || '').trim() ||
    String(authUser.email || '').split('@')[0] ||
    'Student';

  const basePayload = {
    id: authUser.id,
    full_name: fallbackName,
    email: String(authUser.email || '').trim().toLowerCase(),
    branch_year: String(authUser.user_metadata?.branch_year || '').trim(),
    student_id: String(authUser.user_metadata?.student_id || '').trim(),
  };

  const { data: created, error: insertError } = await client
    .from('profiles')
    .insert(basePayload)
    .select(profileColumns)
    .single();

  if (insertError) {
    if (insertError.code === '23505') {
      const { data: raced } = await client
        .from('profiles')
        .select(profileColumns)
        .eq('id', authUser.id)
        .maybeSingle();
      if (raced) return raced;

      const detail = String(insertError.message || insertError.details || '').toLowerCase();
      if (detail.includes('student_id') && basePayload.student_id) {
        const { data: retryCreated, error: retryError } = await client
          .from('profiles')
          .insert({ ...basePayload, student_id: '' })
          .select(profileColumns)
          .single();
        if (!retryError && retryCreated) return retryCreated;
      }
    }
    console.error('[CampusConnect] Profile insert failed:', {
      code: insertError.code,
      host: getSupabaseHost(),
      message: insertError.message,
    });
    throw friendlyDbError(insertError, 'Could not initialize your student profile.');
  }
  return created;
}

/* --------------------------------------------------------------------------
 * Supabase Auth & Profile Service
 * -------------------------------------------------------------------------- */

export function onAuthStateChange(callback) {
  if (!supabase) return () => {};
  const { data } = supabase.auth.onAuthStateChange((event, session) => {
    callback(event, session);
  });
  return () => {
    data?.subscription?.unsubscribe();
  };
}

export async function getActiveAuthSession() {
  if (!supabase) return null;
  const { data, error } = await supabase.auth.getSession();
  if (error || !data?.session) return null;
  return data.session;
}

export async function loadCurrentSession() {
  if (!supabase) return null;
  const { data, error } = await supabase.auth.getSession();
  if (error || !data?.session?.user) return null;

  // Validate cached session with Auth before querying Postgres so stale/revoked tokens redirect cleanly.
  let activeUser;
  try {
    activeUser = await getAuthenticatedUser();
  } catch (err) {
    if (err?.status === 401) return null;
    throw err;
  }

  const profile = await ensureProfileRow(activeUser);
  return mapProfileToSession(profile, activeUser);
}

const ALLOWED_EMAIL_DOMAINS = new Set([
  'gmail.com',
  'googlemail.com',
  'outlook.com',
  'hotmail.com',
  'live.com',
  'yahoo.com',
  'icloud.com',
  'me.com',
  'proton.me',
  'protonmail.com',
]);

const ALLOWED_ACADEMIC_SUFFIXES = ['.edu', '.edu.in', '.ac.in'];

function isAllowedEmailDomain(email) {
  const atIndex = email.lastIndexOf('@');
  if (atIndex <= 0 || atIndex !== email.indexOf('@') || atIndex === email.length - 1) {
    return false;
  }
  const domain = email.slice(atIndex + 1).toLowerCase();
  if (!domain || domain.startsWith('.') || domain.endsWith('.') || domain.includes('..')) {
    return false;
  }
  if (ALLOWED_EMAIL_DOMAINS.has(domain)) return true;
  return ALLOWED_ACADEMIC_SUFFIXES.some(
    (suffix) => domain.length > suffix.length && domain.endsWith(suffix),
  );
}

export async function registerUser({
  name,
  email,
  studentId = '',
  branchYear,
  password,
}) {
  const client = getSupabaseClient();
  const cleanName = String(name || '').trim();
  const cleanEmail = String(email || '').trim().toLowerCase();
  const cleanStudentId = String(studentId || '').trim();
  const cleanBranchYear = String(branchYear || '').trim();

  if (!cleanName || !cleanEmail || !cleanBranchYear || !password) {
    throw new Error('Please fill in all required account fields.');
  }
  if (!isAllowedEmailDomain(cleanEmail)) {
    const err = new Error(
      'Temporary or unsupported email addresses are not allowed. Please use your college email or a standard email provider (like Gmail or Outlook).',
    );
    err.code = 'EMAIL_DOMAIN_NOT_ALLOWED';
    throw err;
  }
  if (String(password).length < MIN_PASSWORD_LENGTH) {
    throw new Error(`Password must be at least ${MIN_PASSWORD_LENGTH} characters.`);
  }

  const redirectTo = `${window.location.origin}/index.html`;
  const { data, error } = await client.auth.signUp({
    email: cleanEmail,
    password,
    options: {
      emailRedirectTo: redirectTo,
      data: {
        full_name: cleanName,
        branch_year: cleanBranchYear,
        student_id: cleanStudentId,
      },
    },
  });

  if (error) {
    throw friendlyAuthError(error, 'Could not create your account.');
  }

  // Supabase returns a user with empty identities instead of an error when email confirmation
  // is enabled and the email already belongs to an existing account.
  if (
    data?.user &&
    Array.isArray(data.user.identities) &&
    data.user.identities.length === 0
  ) {
    const err = new Error(EXISTING_ACCOUNT_MESSAGE);
    err.code = 'USER_ALREADY_EXISTS';
    throw err;
  }

  if (!data?.session || !data?.user) {
    return {
      needsEmailVerification: true,
      email: cleanEmail,
      session: null,
    };
  }

  const profile = await ensureProfileRow(data.user);
  return {
    needsEmailVerification: false,
    email: cleanEmail,
    session: await mapProfileToSession(profile, data.user),
  };
}

export async function resendVerificationEmail(email) {
  const client = getSupabaseClient();
  const cleanEmail = String(email || '').trim().toLowerCase();
  if (!cleanEmail) throw new Error('Enter your email address first.');

  const { error } = await client.auth.resend({
    type: 'signup',
    email: cleanEmail,
    options: {
      emailRedirectTo: `${window.location.origin}/index.html`,
    },
  });
  if (error) {
    throw friendlyAuthError(error, 'Could not resend verification email.');
  }
  return true;
}

export async function loginUser({ email, password }) {
  const client = getSupabaseClient();
  const cleanEmail = String(email || '').trim().toLowerCase();
  if (!cleanEmail || !password) {
    throw new Error('Enter your college email and password.');
  }

  const { data, error } = await client.auth.signInWithPassword({
    email: cleanEmail,
    password,
  });

  if (error || !data?.user) {
    throw friendlyAuthError(error, 'Could not sign in. Check your credentials.');
  }

  try {
    const profile = await ensureProfileRow(data.user);
    return mapProfileToSession(profile, data.user);
  } catch (profileErr) {
    console.error('[CampusConnect] Sign-in succeeded but profile load failed:', {
      code: profileErr?.code,
      message: profileErr?.message,
    });
    const wrapped = new Error(
      profileErr?.message ||
        'Your credentials were verified, but your student profile could not be loaded.',
    );
    if (profileErr?.code) wrapped.code = profileErr.code;
    throw wrapped;
  }
}

export async function signInWithGoogle() {
  const client = getSupabaseClient();
  const { error } = await client.auth.signInWithOAuth({
    provider: 'google',
    options: {
      redirectTo: `${window.location.origin}/app.html`,
    },
  });

  if (error) {
    throw friendlyAuthError(error, 'Could not connect to Google sign-in. Please try again.');
  }
  return true;
}

export async function requestPasswordReset(email) {
  const client = getSupabaseClient();
  const cleanEmail = String(email || '').trim().toLowerCase();
  if (!cleanEmail) {
    throw new Error('Enter your college email address.');
  }

  const { error } = await client.auth.resetPasswordForEmail(cleanEmail, {
    redirectTo: `${window.location.origin}/index.html#recovery`,
  });
  if (error) {
    throw friendlyAuthError(error, 'Could not send password reset email.');
  }
  return true;
}

export async function updatePassword(newPassword) {
  const client = getSupabaseClient();
  if (!newPassword || String(newPassword).length < MIN_PASSWORD_LENGTH) {
    throw new Error(`Password must be at least ${MIN_PASSWORD_LENGTH} characters.`);
  }

  const { error } = await client.auth.updateUser({ password: newPassword });
  if (error) {
    throw friendlyAuthError(error, 'Could not update your password.');
  }
  return true;
}

export async function logoutUser() {
  if (!supabase) return true;
  const { error } = await supabase.auth.signOut();
  if (error) {
    throw friendlyAuthError(error, 'Could not sign out.');
  }
  return true;
}

export async function updateUserProfile({
  name,
  email,
  branchYear,
  studentId = '',
  avatarFile = null,
  removeAvatar = false,
}) {
  const client = getSupabaseClient();
  const authUser = await getAuthenticatedUser();
  const currentProfile = await ensureProfileRow(authUser);

  const cleanName = String(name || '').trim();
  const cleanEmail = String(email || '').trim().toLowerCase();
  const cleanBranchYear = String(branchYear || '').trim();
  const cleanStudentId = String(studentId || '').trim();

  if (cleanName.length < 2) {
    throw new Error('Enter your full name (at least 2 characters).');
  }
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
    throw new Error('Enter a valid email address.');
  }
  if (!cleanBranchYear) {
    throw new Error('Enter your branch and year.');
  }

  let nextAvatarPath = currentProfile.avatar_path || '';
  let uploadedAvatarPath = '';
  const previousAvatarPath = currentProfile.avatar_path || '';

  if (avatarFile) {
    if (!ALLOWED_AVATAR_TYPES.includes(avatarFile.type)) {
      throw new Error('Profile picture must be a PNG, JPG, WEBP, or GIF image.');
    }
    if (avatarFile.size === 0 || avatarFile.size > MAX_AVATAR_BYTES) {
      throw new Error(`Profile picture must be under ${formatFileSize(MAX_AVATAR_BYTES)}.`);
    }
  }

  // Initiate email change BEFORE mutating the profile row or avatar so failures leave DB/Storage untouched.
  let emailChangePending = false;
  const currentAuthEmail = String(authUser.email || '').toLowerCase();
  if (cleanEmail !== currentAuthEmail) {
    const { error: emailErr } = await client.auth.updateUser(
      { email: cleanEmail },
      { emailRedirectTo: `${window.location.origin}/app.html#profile` },
    );
    if (emailErr) {
      throw friendlyAuthError(emailErr, 'Could not start email address change. Your profile was not updated.');
    }
    emailChangePending = true;
  }

  if (avatarFile) {
    const avatarExtMap = {
      'image/png': 'png',
      'image/jpeg': 'jpg',
      'image/webp': 'webp',
      'image/gif': 'gif',
    };
    const ext = avatarExtMap[avatarFile.type] || 'png';
    uploadedAvatarPath = `${authUser.id}/avatar-${createUuid()}.${ext}`;
    const { error: uploadError } = await client.storage
      .from(STORAGE_BUCKETS.AVATARS)
      .upload(uploadedAvatarPath, avatarFile, {
        contentType: avatarFile.type,
        upsert: false,
      });

    if (uploadError) {
      if (isNetworkFetchError(uploadError)) {
        throw createNetworkError('storage');
      }
      throw new Error(uploadError.message || 'Could not upload profile picture.');
    }
    nextAvatarPath = uploadedAvatarPath;
  } else if (removeAvatar) {
    nextAvatarPath = '';
  }

  const { data: updatedProfile, error: updateError } = await client
    .from('profiles')
    .update({
      full_name: cleanName,
      branch_year: cleanBranchYear,
      student_id: cleanStudentId,
      avatar_path: nextAvatarPath,
    })
    .eq('id', authUser.id)
    .select('id, full_name, email, branch_year, student_id, avatar_path, role')
    .single();

  if (updateError) {
    if (uploadedAvatarPath) {
      await removeStorageObject(STORAGE_BUCKETS.AVATARS, uploadedAvatarPath, authUser.id);
    }
    throw friendlyDbError(updateError, 'Could not update your profile.');
  }

  if (
    (uploadedAvatarPath || removeAvatar) &&
    previousAvatarPath &&
    previousAvatarPath !== nextAvatarPath
  ) {
    await removeStorageObject(STORAGE_BUCKETS.AVATARS, previousAvatarPath, authUser.id);
  }

  return {
    user: await mapProfileToSession(updatedProfile, authUser),
    emailChangePending,
  };
}

/* --------------------------------------------------------------------------
 * Notices CRUD
 * -------------------------------------------------------------------------- */

function mapNoticeRow(row) {
  return {
    id: row.id,
    title: row.title,
    category: row.category,
    dueDate: row.due_date || '',
    description: row.description,
    authorName: row.author_name,
    authorId: row.user_id,
    createdAt: row.created_at,
    expiresAt: row.expires_at || '',
  };
}

export async function getNotices() {
  const client = getSupabaseClient();
  await getAuthenticatedUser();
  const { data, error } = await client
    .from('notices')
    .select('id, user_id, author_name, title, category, due_date, description, created_at, expires_at')
    .gt('expires_at', new Date().toISOString())
    .order('created_at', { ascending: false });

  if (error) {
    throw friendlyDbError(error, 'Could not load notices.');
  }
  return Array.isArray(data) ? data.map(mapNoticeRow) : [];
}

export async function createNotice({
  title,
  category,
  dueDate = '',
  description,
  authorName = '',
  expiresAt = '',
}) {
  const client = getSupabaseClient();
  const authUser = await getAuthenticatedUser();
  const cleanTitle = String(title || '').trim();
  const cleanDesc = String(description || '').trim();
  const cleanCat = VALID_NOTICE_CATEGORIES.has(category) ? category : 'General';
  const cleanDue = String(dueDate || '').trim();
  const candidateExpires =
    String(expiresAt || '').trim() ||
    new Date(Date.now() + DEFAULT_EXPIRATION_DAYS * DAY_MS).toISOString();

  if (!cleanTitle || !cleanDesc) {
    throw new Error('Title and description are required.');
  }

  const expirationError = validateExpirationDate(candidateExpires);
  if (expirationError) {
    throw new Error(expirationError);
  }

  const profile = await ensureProfileRow(authUser);
  const { data, error } = await client
    .from('notices')
    .insert({
      user_id: authUser.id,
      author_name: String(authorName || profile.full_name || 'Student').trim(),
      title: cleanTitle,
      category: cleanCat,
      due_date: cleanDue || null,
      description: cleanDesc,
      expires_at: new Date(candidateExpires).toISOString(),
    })
    .select('id, user_id, author_name, title, category, due_date, description, created_at, expires_at')
    .single();

  if (error) {
    throw friendlyDbError(error, 'Could not post notice.');
  }
  return mapNoticeRow(data);
}

export async function updateNoticeExpiration(id, expiresAt) {
  const client = getSupabaseClient();
  const authUser = await getAuthenticatedUser();

  const { data: existing, error: fetchError } = await client
    .from('notices')
    .select('id, created_at')
    .eq('id', id)
    .eq('user_id', authUser.id)
    .maybeSingle();

  if (fetchError) {
    throw friendlyDbError(fetchError, 'Could not verify this notice before updating its deadline.');
  }
  if (!existing) {
    throw new Error('This notice has already expired or could not be found.');
  }

  const expirationError = validateExpirationDate(expiresAt, existing.created_at);
  if (expirationError) {
    throw new Error(expirationError);
  }

  const { data, error } = await client
    .from('notices')
    .update({ expires_at: new Date(expiresAt).toISOString() })
    .eq('id', id)
    .eq('user_id', authUser.id)
    .select('id, user_id, author_name, title, category, due_date, description, created_at, expires_at')
    .single();

  if (error) {
    if (error.code === 'PGRST116') {
      throw new Error('This notice has already expired or cannot be updated.');
    }
    throw friendlyDbError(error, 'Could not update notice expiration deadline.');
  }
  return mapNoticeRow(data);
}

export async function deleteNotice(id) {
  const client = getSupabaseClient();
  const authUser = await getAuthenticatedUser();
  const { error } = await client
    .from('notices')
    .delete()
    .eq('id', id)
    .eq('user_id', authUser.id);

  if (error) {
    throw friendlyDbError(error, 'Could not delete notice.');
  }
  return true;
}

/* --------------------------------------------------------------------------
 * Study Partner Requests CRUD
 * -------------------------------------------------------------------------- */

function mapPartnerRow(row) {
  return {
    id: row.id,
    name: row.name,
    subject: row.subject,
    topic: row.topic,
    mode: row.mode,
    timeSlot: row.time_slot,
    contact: row.contact,
    note: row.note || '',
    creatorId: row.user_id,
    createdAt: row.created_at,
    expiresAt: row.expires_at || '',
  };
}

export async function getPartners() {
  const client = getSupabaseClient();
  await getAuthenticatedUser();
  const { data, error } = await client
    .from('study_partner_requests')
    .select('id, user_id, name, subject, topic, mode, time_slot, contact, note, created_at, expires_at')
    .gt('expires_at', new Date().toISOString())
    .order('created_at', { ascending: false });

  if (error) {
    throw friendlyDbError(error, 'Could not load study partner requests.');
  }
  return Array.isArray(data) ? data.map(mapPartnerRow) : [];
}

export async function createPartner({
  name = '',
  subject,
  topic,
  mode,
  timeSlot,
  contact,
  note = '',
  expiresAt = '',
}) {
  const client = getSupabaseClient();
  const authUser = await getAuthenticatedUser();
  const cleanMode = VALID_STUDY_MODES.has(mode) ? mode : 'Online';
  const candidateExpires =
    String(expiresAt || '').trim() ||
    new Date(Date.now() + DEFAULT_EXPIRATION_DAYS * DAY_MS).toISOString();

  const expirationError = validateExpirationDate(candidateExpires);
  if (expirationError) {
    throw new Error(expirationError);
  }

  const profile = await ensureProfileRow(authUser);

  const { data, error } = await client
    .from('study_partner_requests')
    .insert({
      user_id: authUser.id,
      name: String(name || profile.full_name || 'Student').trim(),
      subject: String(subject || '').trim(),
      topic: String(topic || '').trim(),
      mode: cleanMode,
      time_slot: String(timeSlot || '').trim(),
      contact: String(contact || '').trim(),
      note: String(note || '').trim(),
      expires_at: new Date(candidateExpires).toISOString(),
    })
    .select('id, user_id, name, subject, topic, mode, time_slot, contact, note, created_at, expires_at')
    .single();

  if (error) {
    throw friendlyDbError(error, 'Could not post study request.');
  }
  return mapPartnerRow(data);
}

export async function updatePartnerExpiration(id, expiresAt) {
  const client = getSupabaseClient();
  const authUser = await getAuthenticatedUser();

  const { data: existing, error: fetchError } = await client
    .from('study_partner_requests')
    .select('id, created_at')
    .eq('id', id)
    .eq('user_id', authUser.id)
    .maybeSingle();

  if (fetchError) {
    throw friendlyDbError(fetchError, 'Could not verify this study request before updating its deadline.');
  }
  if (!existing) {
    throw new Error('This study request has already expired or could not be found.');
  }

  const expirationError = validateExpirationDate(expiresAt, existing.created_at);
  if (expirationError) {
    throw new Error(expirationError);
  }

  const { data, error } = await client
    .from('study_partner_requests')
    .update({ expires_at: new Date(expiresAt).toISOString() })
    .eq('id', id)
    .eq('user_id', authUser.id)
    .select('id, user_id, name, subject, topic, mode, time_slot, contact, note, created_at, expires_at')
    .single();

  if (error) {
    if (error.code === 'PGRST116') {
      throw new Error('This study request has already expired or cannot be updated.');
    }
    throw friendlyDbError(error, 'Could not update study request expiration deadline.');
  }
  return mapPartnerRow(data);
}

export async function deletePartner(id) {
  const client = getSupabaseClient();
  const authUser = await getAuthenticatedUser();
  const { error } = await client
    .from('study_partner_requests')
    .delete()
    .eq('id', id)
    .eq('user_id', authUser.id);

  if (error) {
    throw friendlyDbError(error, 'Could not delete study request.');
  }
  return true;
}

/* --------------------------------------------------------------------------
 * Private File Storage (Supabase Storage: academic-resources)
 * -------------------------------------------------------------------------- */

export async function saveUploadedFile(file) {
  const client = getSupabaseClient();
  const authUser = await getAuthenticatedUser();

  const validation = validateResourceFile(file);
  if (!validation.valid) {
    throw new Error(validation.error);
  }

  const safeName = sanitizeStorageFileName(file.name);
  const storagePath = `${authUser.id}/${createUuid()}-${safeName}`;
  const mimeType = validation.mimeType;

  const { error } = await client.storage
    .from(STORAGE_BUCKETS.RESOURCES)
    .upload(storagePath, file, {
      contentType: mimeType,
      upsert: false,
    });

  if (error) {
    throw friendlyStorageError(error, 'Could not upload file to storage.');
  }

  return {
    storageBucket: STORAGE_BUCKETS.RESOURCES,
    storagePath,
    fileName: file.name || safeName,
    fileMimeType: mimeType,
    fileSize: file.size,
  };
}

export async function getUploadedFile(resource) {
  const client = getSupabaseClient();
  await getAuthenticatedUser();
  const bucket = resource?.storageBucket || STORAGE_BUCKETS.RESOURCES;
  if (bucket !== STORAGE_BUCKETS.RESOURCES) {
    throw new Error('Invalid storage bucket for academic resource.');
  }
  const path = resource?.storagePath || '';
  if (!path) return null;

  const { data, error } = await client.storage.from(bucket).download(path);
  if (error || !data) {
    throw friendlyStorageError(error, 'Could not download file from storage.');
  }

  return {
    blob: data,
    mimeType: resource?.fileMimeType || data.type || 'application/octet-stream',
    size: resource?.fileSize || data.size,
    fileName: resource?.fileName || 'resource',
  };
}

async function removeStorageObject(bucket, path, ownerId = '') {
  if (!bucket || !path || !supabase) return true;
  if (ownerId && !String(path).startsWith(`${ownerId}/`)) {
    console.warn('[CampusConnect] Skipped storage cleanup outside owner folder:', { bucket });
    return false;
  }
  try {
    const { error } = await supabase.storage.from(bucket).remove([path]);
    if (error) {
      console.warn('[CampusConnect] Storage cleanup failed:', {
        bucket,
        message: error.message,
      });
      return false;
    }
    return true;
  } catch (err) {
    console.warn('[CampusConnect] Storage cleanup error:', {
      bucket,
      message: err?.message,
    });
    return false;
  }
}

/* --------------------------------------------------------------------------
 * Academic Resources & Favourites CRUD
 * -------------------------------------------------------------------------- */

function mapResourceRow(row, favSet) {
  return {
    id: row.id,
    title: row.title,
    subject: row.subject,
    type: row.type,
    sourceType: row.source_type,
    url: row.url || '',
    storageBucket: row.storage_bucket || '',
    storagePath: row.storage_path || '',
    fileId: row.storage_path || '',
    fileName: row.file_name || '',
    fileMimeType: row.file_mime_type || '',
    fileSize: Number(row.file_size || 0),
    description: row.description || '',
    isFavorite: favSet.has(row.id),
    authorName: row.author_name,
    authorId: row.user_id,
    createdAt: row.created_at,
  };
}

export async function getResources() {
  const client = getSupabaseClient();
  const authUser = await getAuthenticatedUser();

  const [resResult, favResult] = await Promise.all([
    client
      .from('resources')
      .select(
        'id, user_id, author_name, title, subject, type, source_type, url, storage_bucket, storage_path, file_name, file_mime_type, file_size, description, created_at',
      )
      .order('created_at', { ascending: false }),
    client
      .from('resource_favorites')
      .select('resource_id')
      .eq('user_id', authUser.id),
  ]);

  if (resResult.error) {
    throw friendlyDbError(resResult.error, 'Could not load resources.');
  }
  if (favResult.error) {
    throw friendlyDbError(favResult.error, 'Could not load favourites.');
  }

  const favSet = new Set((favResult.data || []).map((f) => f.resource_id));
  return (resResult.data || []).map((row) => mapResourceRow(row, favSet));
}

export async function createResource({
  title,
  subject,
  type,
  sourceType = 'link',
  url = '',
  file = null,
  description = '',
  authorName = '',
}) {
  const client = getSupabaseClient();
  const authUser = await getAuthenticatedUser();
  const isFileUpload = sourceType === 'file' || Boolean(file);
  const cleanType = VALID_RESOURCE_TYPES.has(type)
    ? type
    : isFileUpload
      ? 'Notes'
      : 'Link';

  let fileMeta = null;
  let cleanUrl = '';

  if (isFileUpload) {
    fileMeta = await saveUploadedFile(file);
  } else {
    cleanUrl = String(url || '').trim();
    if (!isValidHttpUrl(cleanUrl)) {
      throw new Error('Resource URL must start with http:// or https://');
    }
  }

  try {
    const profile = await ensureProfileRow(authUser);
    const { data, error } = await client
      .from('resources')
      .insert({
        user_id: authUser.id,
        author_name: String(authorName || profile.full_name || 'Student').trim(),
        title: String(title || '').trim(),
        subject: String(subject || '').trim(),
        type: cleanType,
        source_type: isFileUpload ? 'file' : 'link',
        url: cleanUrl,
        storage_bucket: fileMeta ? fileMeta.storageBucket : '',
        storage_path: fileMeta ? fileMeta.storagePath : '',
        file_name: fileMeta ? fileMeta.fileName : '',
        file_mime_type: fileMeta ? fileMeta.fileMimeType : '',
        file_size: fileMeta ? fileMeta.fileSize : 0,
        description: String(description || '').trim(),
      })
      .select(
        'id, user_id, author_name, title, subject, type, source_type, url, storage_bucket, storage_path, file_name, file_mime_type, file_size, description, created_at',
      )
      .single();

    if (error) {
      throw friendlyDbError(error, 'Could not share resource.');
    }
    return mapResourceRow(data, new Set());
  } catch (err) {
    if (fileMeta?.storagePath) {
      await removeStorageObject(fileMeta.storageBucket, fileMeta.storagePath, authUser.id);
    }
    throw err;
  }
}

export async function toggleFavorite(resourceId) {
  const client = getSupabaseClient();
  const authUser = await getAuthenticatedUser();

  const { data: existing, error: fetchError } = await client
    .from('resource_favorites')
    .select('id')
    .eq('user_id', authUser.id)
    .eq('resource_id', resourceId)
    .maybeSingle();

  if (fetchError) {
    throw friendlyDbError(fetchError, 'Could not update favourite.');
  }

  if (existing) {
    const { error: delErr } = await client
      .from('resource_favorites')
      .delete()
      .eq('user_id', authUser.id)
      .eq('resource_id', resourceId);
    if (delErr) {
      throw friendlyDbError(delErr, 'Could not remove favourite.');
    }
    return { id: resourceId, isFavorite: false };
  }

  const { error: insErr } = await client
    .from('resource_favorites')
    .insert({ user_id: authUser.id, resource_id: resourceId });
  if (insErr) {
    throw friendlyDbError(insErr, 'Could not save favourite.');
  }
  return { id: resourceId, isFavorite: true };
}

export async function deleteResource(id) {
  const client = getSupabaseClient();
  const authUser = await getAuthenticatedUser();

  const { data: target, error: fetchErr } = await client
    .from('resources')
    .select('id, storage_bucket, storage_path')
    .eq('id', id)
    .eq('user_id', authUser.id)
    .maybeSingle();

  if (fetchErr) {
    throw friendlyDbError(fetchErr, 'Could not delete resource.');
  }
  if (!target) {
    throw new Error('Resource not found or you do not have permission to delete it.');
  }

  const { error: delErr } = await client
    .from('resources')
    .delete()
    .eq('id', id)
    .eq('user_id', authUser.id);
  if (delErr) {
    throw friendlyDbError(delErr, 'Could not delete resource.');
  }

  if (target.storage_path) {
    await removeStorageObject(
      target.storage_bucket || STORAGE_BUCKETS.RESOURCES,
      target.storage_path,
      authUser.id,
    );
  }
  return true;
}

/* --------------------------------------------------------------------------
 * Data Management (Deletes signed-in user's own posts & uploaded files)
 * -------------------------------------------------------------------------- */

export async function clearAllData() {
  const client = getSupabaseClient();
  const authUser = await getAuthenticatedUser();

  const { data: myResources, error: listError } = await client
    .from('resources')
    .select('storage_bucket, storage_path')
    .eq('user_id', authUser.id);

  if (listError) {
    throw friendlyDbError(listError, 'Could not inspect your shared resources before clearing data.');
  }

  // Delete database rows FIRST so a database error never destroys uploaded Storage files.
  const favRes = await client.from('resource_favorites').delete().eq('user_id', authUser.id);
  if (favRes.error) {
    throw friendlyDbError(favRes.error, 'Could not clear your favourites.');
  }

  const resRes = await client.from('resources').delete().eq('user_id', authUser.id);
  if (resRes.error) {
    throw friendlyDbError(resRes.error, 'Could not clear your resources.');
  }

  const [ptrRes, ntcRes] = await Promise.all([
    client.from('study_partner_requests').delete().eq('user_id', authUser.id),
    client.from('notices').delete().eq('user_id', authUser.id),
  ]);

  const firstError = ptrRes.error || ntcRes.error;
  if (firstError) {
    throw friendlyDbError(firstError, 'Could not clear all of your data.');
  }

  // Clean up owner-folder Storage files only AFTER database rows were successfully deleted.
  const pathsByBucket = new Map();
  for (const row of myResources || []) {
    const path = String(row?.storage_path || '');
    if (!path || !path.startsWith(`${authUser.id}/`)) continue;
    const bucket = row?.storage_bucket || STORAGE_BUCKETS.RESOURCES;
    if (!pathsByBucket.has(bucket)) pathsByBucket.set(bucket, []);
    pathsByBucket.get(bucket).push(path);
  }

  let storageCleanupFailed = false;
  for (const [bucket, paths] of pathsByBucket.entries()) {
    try {
      const { error: removeError } = await client.storage.from(bucket).remove(paths);
      if (removeError) {
        storageCleanupFailed = true;
        console.warn('[CampusConnect] Storage cleanup warning after clearAllData:', {
          bucket,
          count: paths.length,
          message: removeError.message,
        });
      }
    } catch (err) {
      storageCleanupFailed = true;
      console.warn('[CampusConnect] Storage cleanup error after clearAllData:', {
        bucket,
        count: paths.length,
        message: err?.message,
      });
    }
  }

  return { cleared: true, storageCleanupFailed };
}

/**
 * Recursively lists and removes all files owned by `userId` under `${userId}/`
 * inside a private Storage bucket. Empty folders are safely ignored.
 */
async function removeAllUserFilesInBucket(client, bucket, userId) {
  const ownerPrefix = `${userId}/`;
  const pageSize = 100;
  const collectedPaths = [];
  const pendingFolders = [userId];

  while (pendingFolders.length > 0) {
    const folder = pendingFolders.pop();
    let offset = 0;

    while (true) {
      const { data: items, error: listError } = await client.storage
        .from(bucket)
        .list(folder, { limit: pageSize, offset });

      if (listError) {
        const msg = String(listError.message || '').toLowerCase();
        const status = String(listError.statusCode || listError.status || '');
        if (msg.includes('object not found') || status === '404') {
          break;
        }
        if (msg.includes('bucket not found') || msg.includes('nosuchbucket')) {
          throw new Error(
            `The "${bucket}" storage bucket could not be found. Check your Supabase Storage configuration before deleting your account.`,
          );
        }
        throw friendlyStorageError(
          listError,
          `Could not inspect your uploaded files in "${bucket}".`,
        );
      }

      if (!Array.isArray(items) || items.length === 0) {
        break;
      }

      for (const item of items) {
        const name = String(item?.name || '');
        if (!name || name === '.' || name === '..') continue;
        const fullPath = `${folder}/${name}`;

        if (item.id === null) {
          // Placeholder entry representing a nested subfolder inside userId/
          pendingFolders.push(fullPath);
        } else if (fullPath.startsWith(ownerPrefix)) {
          collectedPaths.push(fullPath);
        }
      }

      if (items.length < pageSize) {
        break;
      }
      offset += items.length;
    }
  }

  if (collectedPaths.length === 0) {
    return 0;
  }

  const batchSize = 100;
  for (let i = 0; i < collectedPaths.length; i += batchSize) {
    const batch = collectedPaths.slice(i, i + batchSize);
    const { error: removeError } = await client.storage.from(bucket).remove(batch);
    if (removeError) {
      throw friendlyStorageError(
        removeError,
        `Could not remove your uploaded files from "${bucket}".`,
      );
    }
  }

  return collectedPaths.length;
}

/**
 * Permanently deletes the signed-in student's account:
 * 1. Removes all files under `${user.id}/` from private Storage buckets BEFORE
 *    account deletion (while RLS ownership checks are still valid).
 * 2. Calls the server-side `public.delete_my_account()` SECURITY DEFINER RPC.
 * 3. Signs out locally and clears session/auth storage (preserving `cc_theme`).
 */
export async function deleteMyAccount() {
  const client = getSupabaseClient();
  const authUser = await getAuthenticatedUser();

  // 1. Clean up private Storage files while auth.uid() is still valid.
  await removeAllUserFilesInBucket(client, STORAGE_BUCKETS.RESOURCES, authUser.id);
  await removeAllUserFilesInBucket(client, STORAGE_BUCKETS.AVATARS, authUser.id);

  // 2. Delete the auth.users row via the trusted SECURITY DEFINER RPC.
  const { error: rpcError } = await client.rpc('delete_my_account');
  if (rpcError) {
    if (isNetworkFetchError(rpcError)) {
      throw createNetworkError('database');
    }
    const code = String(rpcError.code || '');
    const msg = String(rpcError.message || '').toLowerCase();
    if (code === '42883' || msg.includes('could not find the function')) {
      throw new Error(
        'Account deletion is not available right now because the delete_my_account database function was not found.',
      );
    }
    if (code === '42501' || msg.includes('permission denied')) {
      throw new Error(
        'You do not have permission to delete this account. Please sign in again and retry.',
      );
    }
    throw new Error(
      rpcError.message || 'Could not delete your account. Please try again in a moment.',
    );
  }

  // 3. Sign out locally (ignore errors if session was already invalidated by deletion).
  try {
    await client.auth.signOut({ scope: 'local' });
  } catch {
    // Continue clearing client state even if local sign-out throws.
  }

  // 4. Clear any leftover auth/session storage while preserving theme preference.
  try {
    if (typeof window !== 'undefined') {
      if (window.sessionStorage) {
        window.sessionStorage.clear();
      }
      if (window.localStorage) {
        const supabaseHost = getSupabaseHost();
        const projectRef = supabaseHost ? supabaseHost.split('.')[0] : '';
        const keysToRemove = [];
        for (let i = 0; i < window.localStorage.length; i += 1) {
          const key = window.localStorage.key(i);
          if (!key || key === STORAGE_KEYS.THEME) continue;
          if (
            key.startsWith('sb-') &&
            (!projectRef || key.includes(projectRef) || key.endsWith('-auth-token'))
          ) {
            keysToRemove.push(key);
          }
        }
        for (const key of keysToRemove) {
          window.localStorage.removeItem(key);
        }
      }
    }
  } catch {
    // Storage access errors should not block redirect after account deletion.
  }

  return true;
}

/* --------------------------------------------------------------------------
 * Supabase Realtime Subscriptions (Live Campus Feeds)
 * -------------------------------------------------------------------------- */

let activeRealtimeChannel = null;

export function subscribeToCampusUpdates({
  onNoticesChange,
  onPartnersChange,
  onResourcesChange,
}) {
  if (!supabase) return () => {};

  if (activeRealtimeChannel) {
    supabase.removeChannel(activeRealtimeChannel);
    activeRealtimeChannel = null;
  }

  const channel = supabase
    .channel('campusconnect-live')
    .on(
      'postgres_changes',
      { event: '*', schema: 'public', table: 'notices' },
      () => {
        if (typeof onNoticesChange === 'function') onNoticesChange();
      },
    )
    .on(
      'postgres_changes',
      { event: '*', schema: 'public', table: 'study_partner_requests' },
      () => {
        if (typeof onPartnersChange === 'function') onPartnersChange();
      },
    )
    .on(
      'postgres_changes',
      { event: '*', schema: 'public', table: 'resources' },
      () => {
        if (typeof onResourcesChange === 'function') onResourcesChange();
      },
    )
    .subscribe();

  activeRealtimeChannel = channel;

  return () => {
    if (activeRealtimeChannel === channel) {
      activeRealtimeChannel = null;
    }
    supabase.removeChannel(channel);
  };
}
