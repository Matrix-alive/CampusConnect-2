/**
 * CampusConnect — Main Application Controller (Vanilla ES6+)
 * Handles routing, rendering, live search, filtering, modals, confirmations,
 * clipboard actions, validation, theme syncing, and toast notifications.
 */

import * as pdfjsLib from 'pdfjs-dist';
import pdfWorkerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url';
import {
  ACCEPTED_FILE_TYPES,
  ALLOWED_AVATAR_TYPES,
  applyTheme,
  BRANCH_OPTIONS,
  clearAllData,
  createNotice,
  createPartner,
  createResource,
  DEFAULT_EXPIRATION_DAYS,
  deleteMyAccount,
  deleteNotice,
  deletePartner,
  deleteResource,
  detectResourceTypeFromFile,
  escapeHTML,
  formatBranchYear,
  formatDateTime,
  formatFileSize,
  formatShortDate,
  getInitials,
  getNotices,
  getPartners,
  getResources,
  getUploadedFile,
  isSupabaseConfigured,
  isValidHttpUrl,
  loadCurrentSession,
  logoutUser,
  MAX_AVATAR_BYTES,
  MAX_EXPIRATION_DAYS,
  MAX_UPLOAD_BYTES,
  onAuthStateChange,
  parseBranchYear,
  resolveInitialTheme,
  setTheme,
  SUBJECT_OPTIONS,
  subscribeToCampusUpdates,
  toggleFavorite,
  updateNoticeExpiration,
  updatePartnerExpiration,
  updateUserProfile,
  validateExpirationDate,
  validateResourceFile,
  YEAR_OPTIONS,
} from './data.js';

pdfjsLib.GlobalWorkerOptions.workerSrc = pdfWorkerUrl;

/* --------------------------------------------------------------------------
 * Constants & Icons (inline crisp Lucide-style SVGs)
 * -------------------------------------------------------------------------- */
const NOTICE_CATEGORIES = ['All', 'Exam', 'Deadline', 'Event', 'Lab', 'General'];
const RESOURCE_TYPES = ['All', 'PDF', 'Notes', 'Video', 'Link', 'Code'];
const STUDY_MODES = ['Online', 'Library', 'Campus', 'Group'];
const VALID_VIEWS = new Set(['dashboard', 'notices', 'partners', 'resources', 'favourites', 'profile']);
const ITEMS_PER_PAGE = 6;
const PENDING_SHARE_KEY = 'cc_pending_share';
const SHARE_TYPE_META = Object.freeze({
  notice: { view: 'notices', listKey: 'notices', attr: 'data-notice-id' },
  partner: { view: 'partners', listKey: 'partners', attr: 'data-partner-id' },
  resource: { view: 'resources', listKey: 'resources', attr: 'data-resource-id' },
});
const SAFE_SHARE_ID_RE = /^[a-zA-Z0-9_-]{1,128}$/;

const ICONS = {
  plus: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 5v14M5 12h14"/></svg>`,
  trash: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 6h18M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6M8 6V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"/></svg>`,
  copy: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect width="14" height="14" x="8" y="8" rx="2"/><path d="M4 16c-1.1 0-2-.9-2-2V4c0-1.1.9-2 2-2h10c1.1 0 2 .9 2 2"/></svg>`,
  external: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6"/><polyline points="15 3 21 3 21 9"/><line x1="10" x2="21" y1="14" y2="3"/></svg>`,
  bookmark: (filled) =>
    `<svg viewBox="0 0 24 24" fill="${filled ? 'currentColor' : 'none'}" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m19 21-7-4-7 4V5a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2v16z"/></svg>`,
  close: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M18 6 6 18M6 6l12 12"/></svg>`,
  notice: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><polyline points="14 2 14 8 20 8"/><line x1="16" x2="8" y1="13" y2="13"/><line x1="16" x2="8" y1="17" y2="17"/></svg>`,
  partners: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M22 21v-2a4 4 0 0 0-3-3.87"/><path d="M16 3.13a4 4 0 0 1 0 7.75"/></svg>`,
  resource: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 19.5v-15A2.5 2.5 0 0 1 6.5 2H20v20H6.5a2.5 2.5 0 0 1 0-5H20"/></svg>`,
  search: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="11" cy="11" r="8"/><path d="m21 21-4.3-4.3"/></svg>`,
  sun: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.93 4.93l1.41 1.41M17.66 17.66l1.41 1.41M2 12h2M20 12h2M6.34 17.66l-1.41 1.41M19.07 4.93l-1.41 1.41"/></svg>`,
  moon: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 3a6 6 0 0 0 9 9 9 9 0 1 1-9-9Z"/></svg>`,
  check: `<svg class="toast-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M20 6 9 17l-5-5"/></svg>`,
  info: `<svg class="toast-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="10"/><path d="M12 16v-4M12 8h.01"/></svg>`,
  alert: `<svg class="toast-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m21.73 18-8-14a2 2 0 0 0-3.48 0l-8 14A2 2 0 0 0 4 21h16a2 2 0 0 0 1.73-3Z"/><path d="M12 9v4M12 17h.01"/></svg>`,
  upload: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="17 8 12 3 7 8"/><line x1="12" x2="12" y1="3" y2="15"/></svg>`,
  download: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="7 10 12 15 17 10"/><line x1="12" x2="12" y1="15" y2="3"/></svg>`,
  eye: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M2 12s3-7 10-7 10 7 10 7-3 7-10 7-10-7-10-7Z"/><circle cx="12" cy="12" r="3"/></svg>`,
  file: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M15 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V7Z"/><path d="M14 2v4a2 2 0 0 0 2 2h4"/></svg>`,
  edit: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 20h9"/><path d="M16.5 3.5a2.12 2.12 0 0 1 3 3L7 19l-4 1 1-4Z"/></svg>`,
  share: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="18" cy="5" r="3"/><circle cx="6" cy="12" r="3"/><circle cx="18" cy="19" r="3"/><line x1="8.59" x2="15.42" y1="13.51" y2="17.49"/><line x1="15.41" x2="8.59" y1="6.51" y2="10.49"/></svg>`,
};

/* --------------------------------------------------------------------------
 * Application State
 * -------------------------------------------------------------------------- */
const state = {
  session: null,
  activeView: getInitialViewFromHash(),
  lastNonSearchView: getInitialViewFromHash(),
  theme: applyTheme(resolveInitialTheme()),
  notices: [],
  partners: [],
  resources: [],
  filters: {
    noticeCategory: 'All',
    partnerSubject: 'All',
    resourceSubject: 'All',
    resourceType: 'All',
  },
  searchQuery: '',
  sidebarCollapsed: false,
  profileEditing: false,
  pendingAvatarFile: null,
  pendingAvatarPreviewUrl: '',
  pendingAvatarRemove: false,
  pages: {
    notices: 1,
    partners: 1,
    resources: 1,
  },
  expandedDescriptions: new Set(),
};
const pendingFavoriteToggles = new Set();

function getInitialViewFromHash() {
  const hash = window.location.hash.replace(/^#/, '').toLowerCase();
  return VALID_VIEWS.has(hash) ? hash : 'dashboard';
}

/* --------------------------------------------------------------------------
 * DOM References
 * -------------------------------------------------------------------------- */
const mainContent = document.getElementById('main-content');
const modalRoot = document.getElementById('modal-root');
const toastRegion = document.getElementById('toast-region');
const sidebar = document.getElementById('sidebar');
const sidebarToggleBtn = document.getElementById('sidebar-toggle-btn');
const globalSearchInput = document.getElementById('global-search-input');
const globalSearchClear = document.getElementById('global-search-clear');
const headerThemeToggle = document.getElementById('header-theme-toggle');
const headerIconSun = document.getElementById('header-icon-sun');
const headerIconMoon = document.getElementById('header-icon-moon');
const headerUserInitials = document.getElementById('header-user-initials');
const headerUserName = document.getElementById('header-user-name');
const logoutBtn = document.getElementById('logout-btn');

/* --------------------------------------------------------------------------
 * Toast Notifications
 * -------------------------------------------------------------------------- */
function showToast(message, type = 'info') {
  const toast = document.createElement('div');
  toast.className = `toast is-${type}`;
  const icon = type === 'success' ? ICONS.check : type === 'error' ? ICONS.alert : ICONS.info;
  toast.innerHTML = `${icon}<span>${escapeHTML(message)}</span>`;
  toastRegion.appendChild(toast);

  setTimeout(() => {
    toast.classList.add('is-leaving');
    setTimeout(() => toast.remove(), 180);
  }, 3200);
}

/* --------------------------------------------------------------------------
 * Theme Sync
 * -------------------------------------------------------------------------- */
function syncThemeUI(theme) {
  state.theme = theme;
  const isDark = theme === 'dark';
  headerIconSun.classList.toggle('hidden', !isDark);
  headerIconMoon.classList.toggle('hidden', isDark);
  const label = isDark ? 'Switch to light mode' : 'Switch to dark mode';
  headerThemeToggle.setAttribute('aria-label', label);
  headerThemeToggle.setAttribute('title', label);

  document.querySelectorAll('[data-theme-choice]').forEach((btn) => {
    btn.setAttribute('aria-pressed', String(btn.dataset.themeChoice === theme));
  });
}

function handleToggleTheme(nextTheme) {
  const target = nextTheme || (state.theme === 'dark' ? 'light' : 'dark');
  const applied = setTheme(target);
  syncThemeUI(applied);
}

/* --------------------------------------------------------------------------
 * Safe Search Highlighting (XSS-Safe)
 * -------------------------------------------------------------------------- */
function escapeRegExp(str) {
  return str.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function highlightText(rawText, query) {
  const text = rawText == null ? '' : String(rawText);
  const q = String(query || '').trim();
  if (!q) return escapeHTML(text);

  const regex = new RegExp(`(${escapeRegExp(q)})`, 'gi');
  const parts = text.split(regex);
  return parts
    .map((part, idx) => (idx % 2 === 1 ? `<mark class="search-hit">${escapeHTML(part)}</mark>` : escapeHTML(part)))
    .join('');
}

/* --------------------------------------------------------------------------
 * Clipboard Copy Helper
 * -------------------------------------------------------------------------- */
async function copyToClipboard(text) {
  if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
    await navigator.clipboard.writeText(text);
    return;
  }
  const textarea = document.createElement('textarea');
  textarea.value = text;
  textarea.style.position = 'fixed';
  textarea.style.opacity = '0';
  document.body.appendChild(textarea);
  textarea.select();
  const ok = document.execCommand('copy');
  textarea.remove();
  if (!ok) throw new Error('Copy failed');
}

/* --------------------------------------------------------------------------
 * Deep-Link Sharing Helpers
 * -------------------------------------------------------------------------- */
function sanitizeShareTarget(rawType, rawId) {
  const type = String(rawType || '').trim().toLowerCase();
  const id = String(rawId || '').trim();
  if (!Object.prototype.hasOwnProperty.call(SHARE_TYPE_META, type)) return null;
  if (!SAFE_SHARE_ID_RE.test(id)) return null;
  return { type, id };
}

function getShareTargetFromUrl() {
  try {
    const params = new URLSearchParams(window.location.search);
    return sanitizeShareTarget(params.get('type'), params.get('id'));
  } catch {
    return null;
  }
}

function savePendingShare(target) {
  const safe = sanitizeShareTarget(target?.type, target?.id);
  if (!safe) return;
  try {
    sessionStorage.setItem(PENDING_SHARE_KEY, JSON.stringify(safe));
  } catch {
    // Ignore storage access errors.
  }
}

function loadPendingShare() {
  try {
    const raw = sessionStorage.getItem(PENDING_SHARE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    return sanitizeShareTarget(parsed?.type, parsed?.id);
  } catch {
    return null;
  }
}

function clearPendingShare() {
  try {
    sessionStorage.removeItem(PENDING_SHARE_KEY);
  } catch {
    // Ignore storage access errors.
  }
}

function consumePendingShare() {
  const target = loadPendingShare();
  clearPendingShare();
  return target;
}

function scrubShareQueryParams() {
  try {
    const url = new URL(window.location.href);
    if (url.searchParams.has('type') || url.searchParams.has('id')) {
      url.searchParams.delete('type');
      url.searchParams.delete('id');
      window.history.replaceState(
        {},
        document.title,
        `${url.pathname}${url.search}${url.hash}`,
      );
    }
  } catch {
    // Ignore URL history errors.
  }
}

function getShareDetails(shareType, itemId) {
  const safeTarget = sanitizeShareTarget(shareType, itemId);
  if (!safeTarget) return null;

  let item = null;
  let title = 'CampusConnect';
  let text = 'Check this out on CampusConnect';

  if (safeTarget.type === 'notice') {
    item = state.notices.find((n) => String(n.id) === safeTarget.id);
    if (item) {
      title = `${item.title} — CampusConnect Notice`;
      text = `Notice: ${item.title}`;
    }
  } else if (safeTarget.type === 'partner') {
    item = state.partners.find((p) => String(p.id) === safeTarget.id);
    if (item) {
      title = `${item.topic} — Study Partner Request`;
      text = `Study partner (${item.subject}): ${item.topic}`;
    }
  } else if (safeTarget.type === 'resource') {
    item = state.resources.find((r) => String(r.id) === safeTarget.id);
    if (item) {
      title = `${item.title} — CampusConnect Resource`;
      text = `Resource (${item.subject}): ${item.title}`;
    }
  }

  if (!item) return null;

  const url = `${window.location.origin}/app.html?type=${encodeURIComponent(safeTarget.type)}&id=${encodeURIComponent(safeTarget.id)}`;
  return { title, text, url };
}

function renderShareButton(shareType, itemId) {
  return `
    <button
      type="button"
      class="card-share-btn"
      data-action="share-item"
      data-share-type="${escapeHTML(shareType)}"
      data-id="${escapeHTML(itemId)}"
      aria-label="Share link"
      title="Share link"
    >
      ${ICONS.share}
      <span>Share</span>
    </button>
  `;
}

function navigateToSharedItem(rawTarget) {
  const target = sanitizeShareTarget(rawTarget?.type, rawTarget?.id);
  if (!target) {
    render();
    return false;
  }

  const meta = SHARE_TYPE_META[target.type];
  const items =
    target.type === 'notice'
      ? state.notices
      : target.type === 'partner'
        ? state.partners
        : state.resources;
  const itemIndex = items.findIndex((entry) => String(entry.id) === target.id);

  if (itemIndex === -1) {
    scrubShareQueryParams();
    render();
    showToast('This shared item is no longer available.', 'info');
    return false;
  }

  // Clear search and tab filters so the shared item is guaranteed visible
  if (state.searchQuery) {
    state.searchQuery = '';
    globalSearchInput.value = '';
    globalSearchClear.classList.add('hidden');
  }
  if (target.type === 'notice') {
    state.filters.noticeCategory = 'All';
  } else if (target.type === 'partner') {
    state.filters.partnerSubject = 'All';
  } else if (target.type === 'resource') {
    state.filters.resourceSubject = 'All';
    state.filters.resourceType = 'All';
  }

  state.pages[meta.listKey] = Math.floor(itemIndex / ITEMS_PER_PAGE) + 1;
  state.activeView = meta.view;
  state.lastNonSearchView = meta.view;

  try {
    window.history.replaceState({}, document.title, `${window.location.pathname}#${meta.view}`);
  } catch {
    // Ignore history API errors.
  }

  render();

  const cardEl = Array.from(mainContent.querySelectorAll(`[${meta.attr}]`)).find(
    (el) => el.getAttribute(meta.attr) === target.id,
  );
  if (cardEl) {
    window.requestAnimationFrame(() => {
      cardEl.scrollIntoView({ behavior: 'smooth', block: 'center' });
      cardEl.classList.remove('is-shared-highlight');
      void cardEl.offsetWidth;
      cardEl.classList.add('is-shared-highlight');
      window.setTimeout(() => {
        if (cardEl.isConnected) {
          cardEl.classList.remove('is-shared-highlight');
        }
      }, 2800);
    });
  }
  return true;
}

/* --------------------------------------------------------------------------
 * Header, User Badge & Nav Counts
 * -------------------------------------------------------------------------- */
function clearPendingAvatarState() {
  if (state.pendingAvatarPreviewUrl) {
    URL.revokeObjectURL(state.pendingAvatarPreviewUrl);
    state.pendingAvatarPreviewUrl = '';
  }
  state.pendingAvatarFile = null;
  state.pendingAvatarRemove = false;
}

function syncUserChrome() {
  const name = state.session.name || 'Student';
  headerUserName.textContent = name;
  if (state.session.avatarUrl) {
    headerUserInitials.innerHTML = `<img src="${escapeHTML(state.session.avatarUrl)}" alt="${escapeHTML(name)}" class="avatar-img" />`;
  } else {
    headerUserInitials.textContent = getInitials(name);
  }
}

function syncNavState() {
  const favCount = state.resources.filter((r) => r.isFavorite).length;
  const noticesEl = document.getElementById('nav-count-notices');
  const partnersEl = document.getElementById('nav-count-partners');
  const resourcesEl = document.getElementById('nav-count-resources');
  const favEl = document.getElementById('nav-count-favourites');
  if (noticesEl) noticesEl.textContent = String(state.notices.length);
  if (partnersEl) partnersEl.textContent = String(state.partners.length);
  if (resourcesEl) resourcesEl.textContent = String(state.resources.length);
  if (favEl) favEl.textContent = String(favCount);

  const currentNav = state.activeView === 'search' ? '' : state.activeView;
  document.querySelectorAll('[data-nav]').forEach((el) => {
    if (el.tagName === 'BUTTON') {
      if (el.dataset.nav === currentNav) {
        el.setAttribute('aria-current', 'page');
      } else {
        el.removeAttribute('aria-current');
      }
    }
  });

  const viewTitles = {
    dashboard: 'Dashboard',
    notices: 'Notices',
    partners: 'Study Partners',
    resources: 'Resources',
    favourites: 'Favourites',
    profile: 'Profile',
    search: 'Search Results',
  };
  document.title = `CampusConnect — ${viewTitles[state.activeView] || 'Dashboard'}`;
}

/* --------------------------------------------------------------------------
 * Reusable UI Builders
 * -------------------------------------------------------------------------- */
function getGreetingPrefix() {
  const hour = new Date().getHours();
  if (hour < 12) return 'Good morning';
  if (hour < 18) return 'Good afternoon';
  return 'Good evening';
}

function getFirstName(fullName) {
  const parts = String(fullName || 'Student').trim().split(/\s+/);
  return parts[0] || 'Student';
}

function renderEmptyState({ icon, title, description, ctaLabel, ctaAction, compact = false }) {
  const ctaHtml = ctaLabel
    ? `<button type="button" class="btn btn-primary btn-sm" data-action="${escapeHTML(ctaAction)}">${escapeHTML(ctaLabel)}</button>`
    : '';
  return `
    <div class="empty-state ${compact ? 'empty-state-compact' : ''}">
      <div class="empty-icon">${icon}</div>
      <h3 class="empty-title">${escapeHTML(title)}</h3>
      <p class="empty-desc">${escapeHTML(description)}</p>
      ${ctaHtml}
    </div>
  `;
}

function toLocalDateTimeInputValue(dateOrIso) {
  const date = dateOrIso instanceof Date ? dateOrIso : new Date(dateOrIso);
  if (Number.isNaN(date.getTime())) return '';
  const pad = (n) => String(n).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

function getExpirationBounds(createdAtIso = null) {
  const nowMs = Date.now();
  const minMs = Math.ceil((nowMs + 60 * 1000) / 60000) * 60000;
  const parsedCreated = createdAtIso ? new Date(createdAtIso).getTime() : NaN;
  const baseMs = Number.isNaN(parsedCreated) ? nowMs : parsedCreated;
  const maxMs = Math.floor((baseMs + MAX_EXPIRATION_DAYS * 24 * 60 * 60 * 1000) / 60000) * 60000;
  const defaultMs = Math.min(
    Math.floor((nowMs + DEFAULT_EXPIRATION_DAYS * 24 * 60 * 60 * 1000) / 60000) * 60000,
    maxMs,
  );
  return {
    minIso: new Date(minMs).toISOString(),
    maxIso: new Date(maxMs).toISOString(),
    minInput: toLocalDateTimeInputValue(new Date(minMs)),
    maxInput: toLocalDateTimeInputValue(new Date(maxMs)),
    defaultInput: toLocalDateTimeInputValue(new Date(defaultMs)),
    maxReached: maxMs <= minMs,
  };
}

function isPostUnexpired(post, nowMs = Date.now()) {
  if (!post?.expiresAt) return true;
  const expiresMs = Date.parse(post.expiresAt);
  return Number.isNaN(expiresMs) || expiresMs > nowMs;
}

function isProfileComplete(profile) {
  if (!profile) return false;
  const fullName = String(profile.fullName ?? profile.name ?? '').trim();
  const branchYear = String(profile.branchYear || '').trim();
  return fullName.length >= 2 && branchYear.length > 0;
}

function renderCollapsibleBody(text, key, highlightQuery = '') {
  if (!text) return '';
  const isExpanded = state.expandedDescriptions.has(key);
  const safeContent = highlightQuery
    ? highlightText(text, highlightQuery)
    : escapeHTML(text);
  return `
    <div class="item-desc-wrap" data-desc-key="${escapeHTML(key)}">
      <p class="item-card-body ${isExpanded ? 'is-expanded' : 'is-clamped'}">${safeContent}</p>
      <button
        type="button"
        class="desc-toggle-btn ${isExpanded ? '' : 'hidden'}"
        data-action="toggle-description"
        data-desc-key="${escapeHTML(key)}"
        aria-expanded="${isExpanded}"
      >${isExpanded ? 'Show less' : 'Read more'}</button>
    </div>
  `;
}

function syncCollapsibleDescriptions() {
  const wraps = mainContent.querySelectorAll('.item-desc-wrap');
  wraps.forEach((wrap) => {
    const key = wrap.dataset.descKey || '';
    const body = wrap.querySelector('.item-card-body');
    const btn = wrap.querySelector('.desc-toggle-btn');
    if (!body || !btn) return;
    if (state.expandedDescriptions.has(key)) {
      body.classList.remove('is-clamped');
      body.classList.add('is-expanded');
      btn.classList.remove('hidden');
      btn.textContent = 'Show less';
      btn.setAttribute('aria-expanded', 'true');
    } else {
      body.classList.add('is-clamped');
      body.classList.remove('is-expanded');
      const isOverflowing = body.scrollHeight > body.clientHeight + 1;
      btn.classList.toggle('hidden', !isOverflowing);
      btn.textContent = 'Read more';
      btn.setAttribute('aria-expanded', 'false');
    }
  });
}

function paginateItems(items, listKey) {
  const total = items.length;
  const totalPages = Math.max(1, Math.ceil(total / ITEMS_PER_PAGE));
  const currentPage = Math.min(Math.max(1, state.pages[listKey] || 1), totalPages);
  state.pages[listKey] = currentPage;
  const start = (currentPage - 1) * ITEMS_PER_PAGE;
  return {
    items: items.slice(start, start + ITEMS_PER_PAGE),
    currentPage,
    totalPages,
    total,
  };
}

function buildPageNumbers(currentPage, totalPages) {
  if (totalPages <= 5) {
    return Array.from({ length: totalPages }, (_, i) => i + 1);
  }
  const pages = [1];
  const windowStart = Math.max(2, currentPage - 1);
  const windowEnd = Math.min(totalPages - 1, currentPage + 1);
  if (windowStart > 2) pages.push('…');
  for (let p = windowStart; p <= windowEnd; p += 1) {
    pages.push(p);
  }
  if (windowEnd < totalPages - 1) pages.push('…');
  pages.push(totalPages);
  return pages;
}

function renderPagination(listKey, currentPage, totalPages) {
  if (totalPages <= 1) return '';
  const safeListKey = escapeHTML(listKey);
  const pageButtons = buildPageNumbers(currentPage, totalPages)
    .map((entry) => {
      if (entry === '…') {
        return `<span class="pagination-ellipsis" aria-hidden="true">&hellip;</span>`;
      }
      const isCurrent = entry === currentPage;
      return `<button
        type="button"
        class="pagination-page-btn tabular${isCurrent ? ' is-active' : ''}"
        data-page-list="${safeListKey}"
        data-page="${entry}"
        aria-label="Page ${entry}"
        ${isCurrent ? 'aria-current="page"' : ''}
      >${entry}</button>`;
    })
    .join('');

  return `
    <nav class="pagination-bar" aria-label="Pagination">
      <button
        type="button"
        class="pagination-btn"
        data-page-list="${safeListKey}"
        data-page="${currentPage - 1}"
        ${currentPage <= 1 ? 'disabled' : ''}
      >Previous</button>
      <div class="pagination-pages">${pageButtons}</div>
      <span class="pagination-summary tabular" aria-live="polite">Page ${currentPage} of ${totalPages}</span>
      <button
        type="button"
        class="pagination-btn"
        data-page-list="${safeListKey}"
        data-page="${currentPage + 1}"
        ${currentPage >= totalPages ? 'disabled' : ''}
      >Next</button>
    </nav>
  `;
}

function renderNoticeCard(notice, highlightQuery = '') {
  const deadlineMeta = notice.dueDate
    ? `<span class="meta-sep" aria-hidden="true">·</span><span class="meta-warning tabular">Due ${escapeHTML(formatShortDate(notice.dueDate))}</span>`
    : '';
  const expiryMeta = notice.expiresAt
    ? `<span class="meta-sep" aria-hidden="true">·</span><span class="meta-expiry tabular">Expires ${escapeHTML(formatDateTime(notice.expiresAt))}</span>`
    : '';
  const ownerActions =
    notice.authorId === state.session.userId
      ? `<div class="item-card-actions">
           <button
             type="button"
             class="icon-btn icon-btn-plain"
             data-action="edit-notice-expiration"
             data-id="${escapeHTML(notice.id)}"
             aria-label="Edit deadline"
             title="Edit deadline"
           >
             ${ICONS.edit}
           </button>
           <button
             type="button"
             class="icon-btn icon-btn-plain icon-btn-danger"
             data-action="delete-notice"
             data-id="${escapeHTML(notice.id)}"
             aria-label="Delete notice"
             title="Delete notice"
           >
             ${ICONS.trash}
           </button>
         </div>`
      : '';

  return `
    <article class="item-card" data-notice-id="${escapeHTML(notice.id)}">
      <div class="item-card-top">
        <div class="item-card-heading">
          <h3 class="item-card-title">${highlightText(notice.title, highlightQuery)}</h3>
          <div class="meta-line" style="margin-top: 4px;">
            <span class="meta-strong">${highlightText(notice.category, highlightQuery)}</span>
            <span class="meta-sep" aria-hidden="true">·</span>
            <span class="tabular">${escapeHTML(formatDateTime(notice.createdAt))}</span>
            ${deadlineMeta}
          </div>
        </div>
        ${ownerActions}
      </div>
      ${renderCollapsibleBody(notice.description, `notice:${notice.id}`, highlightQuery)}
      <div class="item-card-footer">
        <span class="meta-line">Posted by <strong>${escapeHTML(notice.authorName || 'Student')}</strong>${expiryMeta}</span>
        <div class="item-footer-actions">
          ${renderShareButton('notice', notice.id)}
        </div>
      </div>
    </article>
  `;
}

function renderPartnerCard(partner, highlightQuery = '') {
  const isCreator = partner.creatorId === state.session.userId;
  const ownerActions = isCreator
    ? `<div class="item-card-actions">
         <button
           type="button"
           class="icon-btn icon-btn-plain"
           data-action="edit-partner-expiration"
           data-id="${escapeHTML(partner.id)}"
           aria-label="Edit deadline"
           title="Edit deadline"
         >${ICONS.edit}</button>
         <button
           type="button"
           class="icon-btn icon-btn-plain icon-btn-danger"
           data-action="delete-partner"
           data-id="${escapeHTML(partner.id)}"
           aria-label="Delete study request"
           title="Delete study request"
         >${ICONS.trash}</button>
       </div>`
    : '';

  const expiryMeta = partner.expiresAt
    ? `<span class="meta-sep" aria-hidden="true">·</span><span class="meta-expiry tabular">Expires ${escapeHTML(formatDateTime(partner.expiresAt))}</span>`
    : '';

  const noteHtml = renderCollapsibleBody(partner.note, `partner:${partner.id}`);

  return `
    <article class="item-card" data-partner-id="${escapeHTML(partner.id)}">
      <div class="item-card-top">
        <div class="item-card-heading">
          <h3 class="item-card-title">${highlightText(partner.topic, highlightQuery)}</h3>
          <div class="meta-line" style="margin-top: 4px;">
            <span class="meta-strong">${highlightText(partner.subject, highlightQuery)}</span>
            <span class="meta-sep" aria-hidden="true">·</span>
            <span>${highlightText(partner.mode, highlightQuery)}</span>
          </div>
        </div>
        ${ownerActions}
      </div>

      ${noteHtml}

      <div class="item-details-list">
        <div class="detail-item">
          <span class="detail-label">Student</span>
          <span class="detail-value">${highlightText(partner.name, highlightQuery)}</span>
        </div>
        <div class="detail-item">
          <span class="detail-label">Preferred Time</span>
          <span class="detail-value tabular">${highlightText(partner.timeSlot, highlightQuery)}</span>
        </div>
        <div class="detail-item" style="grid-column: 1 / -1;">
          <span class="detail-label">Contact</span>
          <span class="detail-value mono">${escapeHTML(partner.contact)}</span>
        </div>
      </div>

      <div class="item-card-footer">
        <span class="meta-line tabular">${escapeHTML(formatDateTime(partner.createdAt))}${expiryMeta}</span>
        <div class="item-footer-actions">
          ${renderShareButton('partner', partner.id)}
          <button
            type="button"
            class="btn btn-secondary btn-sm"
            data-action="copy-contact"
            data-contact="${escapeHTML(partner.contact)}"
          >
            ${ICONS.copy}
            <span>Copy Contact</span>
          </button>
        </div>
      </div>
    </article>
  `;
}

function renderResourceCard(resource, highlightQuery = '') {
  const isFile = resource.sourceType === 'file' || Boolean(resource.fileId);
  const safeUrl = !isFile && isValidHttpUrl(resource.url) ? resource.url : '#';
  const descHtml = renderCollapsibleBody(resource.description, `resource:${resource.id}`);
  const isFav = Boolean(resource.isFavorite);
  const sizeMeta = isFile && resource.fileSize
    ? `<span class="meta-sep" aria-hidden="true">·</span><span class="tabular">${escapeHTML(formatFileSize(resource.fileSize))}</span>`
    : '';
  const fileLineHtml = isFile && resource.fileName
    ? `<div class="resource-file-meta">${ICONS.file}<span class="resource-file-name mono">${highlightText(resource.fileName, highlightQuery)}</span></div>`
    : '';
  const footerActionHtml = isFile
    ? `<div class="resource-file-actions">
         <button type="button" class="resource-action-btn" data-action="preview-resource" data-id="${escapeHTML(resource.id)}">
           ${ICONS.eye}<span>Preview</span>
         </button>
         <button type="button" class="resource-action-btn" data-action="download-resource" data-id="${escapeHTML(resource.id)}">
           ${ICONS.download}<span>Download</span>
         </button>
       </div>`
    : safeUrl !== '#'
      ? `<a href="${escapeHTML(safeUrl)}" class="resource-link" target="_blank" rel="noopener noreferrer">
           <span>Open Resource</span>
           ${ICONS.external}
         </a>`
      : `<span class="meta-line">Invalid link</span>`;

  return `
    <article class="item-card" data-resource-id="${escapeHTML(resource.id)}">
      <div class="item-card-top">
        <div class="item-card-heading">
          <h3 class="item-card-title">${highlightText(resource.title, highlightQuery)}</h3>
          <div class="meta-line" style="margin-top: 4px;">
            <span class="meta-strong">${highlightText(resource.subject, highlightQuery)}</span>
            <span class="meta-sep" aria-hidden="true">·</span>
            <span>${highlightText(resource.type, highlightQuery)}</span>
            ${sizeMeta}
            <span class="meta-sep" aria-hidden="true">·</span>
            <span class="tabular">${escapeHTML(formatDateTime(resource.createdAt))}</span>
          </div>
        </div>
        <div class="card-actions">
          <button
            type="button"
            class="icon-btn icon-btn-plain icon-btn-fav"
            data-action="toggle-favorite"
            data-id="${escapeHTML(resource.id)}"
            aria-pressed="${isFav}"
            aria-label="${isFav ? 'Remove from favourites' : 'Save to favourites'}"
            title="${isFav ? 'Remove from favourites' : 'Save to favourites'}"
          >
            ${ICONS.bookmark(isFav)}
          </button>
          ${
            resource.authorId === state.session.userId
              ? `<button
                   type="button"
                   class="icon-btn icon-btn-plain icon-btn-danger"
                   data-action="delete-resource"
                   data-id="${escapeHTML(resource.id)}"
                   aria-label="Delete resource"
                   title="Delete resource"
                 >
                   ${ICONS.trash}
                 </button>`
              : ''
          }
        </div>
      </div>

      ${fileLineHtml}
      ${descHtml}

      <div class="item-card-footer">
        <span class="meta-line">Shared by <strong>${escapeHTML(resource.authorName || 'Student')}</strong></span>
        <div class="item-footer-actions">
          ${renderShareButton('resource', resource.id)}
          ${footerActionHtml}
        </div>
      </div>
    </article>
  `;
}

/* --------------------------------------------------------------------------
 * View Renderers
 * -------------------------------------------------------------------------- */
function renderDashboardView() {
  const favCount = state.resources.filter((r) => r.isFavorite).length;
  const recentNotices = state.notices.slice(0, 3);
  const recentResources = state.resources.slice(0, 3);
  const firstName = getFirstName(state.session.name);

  return `
    <section class="view-section" aria-labelledby="dashboard-heading">
      <div class="welcome-banner">
        <div class="welcome-copy">
          <h1 id="dashboard-heading" class="welcome-greeting">${escapeHTML(getGreetingPrefix())}, ${escapeHTML(firstName)}</h1>
          <p class="welcome-meta">
            ${escapeHTML(state.session.branchYear || 'Student')}
            ${state.session.studentId ? ` · <span class="mono">${escapeHTML(state.session.studentId)}</span>` : ''}
          </p>
        </div>

        <div class="quick-actions">
          <button type="button" class="btn btn-primary" data-action="open-notice-modal">
            ${ICONS.plus}<span>Post Notice</span>
          </button>
          <button type="button" class="btn btn-secondary" data-action="open-partner-modal">
            ${ICONS.plus}<span>Find Partner</span>
          </button>
          <button type="button" class="btn btn-secondary" data-action="open-resource-modal">
            ${ICONS.plus}<span>Share Resource</span>
          </button>
        </div>
      </div>

      <div class="stats-grid" aria-label="Campus overview metrics">
        <button type="button" class="stat-card" data-nav="notices">
          <span class="stat-label">Total Notices</span>
          <span class="stat-value">${state.notices.length}</span>
          <span class="stat-note">Campus announcements</span>
        </button>

        <button type="button" class="stat-card" data-nav="partners">
          <span class="stat-label">Study Requests</span>
          <span class="stat-value">${state.partners.length}</span>
          <span class="stat-note">Open partner posts</span>
        </button>

        <button type="button" class="stat-card" data-nav="resources">
          <span class="stat-label">Shared Resources</span>
          <span class="stat-value">${state.resources.length}</span>
          <span class="stat-note">Notes, links & files</span>
        </button>

        <button type="button" class="stat-card" data-nav="favourites">
          <span class="stat-label">Saved Favourites</span>
          <span class="stat-value">${favCount}</span>
          <span class="stat-note">Bookmarked items</span>
        </button>
      </div>

      <div class="dashboard-grid">
        <div>
          <div class="panel-header">
            <h2 class="panel-title">Recent Notices</h2>
            <button type="button" class="panel-link" data-nav="notices">View all</button>
          </div>
          ${
            recentNotices.length
              ? `<div class="preview-list">${recentNotices.map((n) => renderNoticeCard(n)).join('')}</div>`
              : renderEmptyState({
                  icon: ICONS.notice,
                  title: 'No notices posted yet',
                  description: 'Share exam schedules, lab updates, or deadline reminders with your peers.',
                  ctaLabel: '+ Post First Notice',
                  ctaAction: 'open-notice-modal',
                  compact: true,
                })
          }
        </div>

        <div>
          <div class="panel-header">
            <h2 class="panel-title">Recent Resources</h2>
            <button type="button" class="panel-link" data-nav="resources">View all</button>
          </div>
          ${
            recentResources.length
              ? `<div class="preview-list">${recentResources.map((r) => renderResourceCard(r)).join('')}</div>`
              : renderEmptyState({
                  icon: ICONS.resource,
                  title: 'No resources shared yet',
                  description: 'Upload links to lecture PDFs, revision notes, videos, or code repositories.',
                  ctaLabel: '+ Share First Resource',
                  ctaAction: 'open-resource-modal',
                  compact: true,
                })
          }
        </div>
      </div>
    </section>
  `;
}

function renderNoticesView() {
  const activeCat = state.filters.noticeCategory;
  const filtered =
    activeCat === 'All'
      ? state.notices
      : state.notices.filter((n) => n.category === activeCat);

  const pillsHtml = NOTICE_CATEGORIES.map(
    (cat) => `
      <button
        type="button"
        class="filter-pill"
        data-filter-notice="${escapeHTML(cat)}"
        aria-pressed="${cat === activeCat}"
      >${escapeHTML(cat)}</button>
    `
  ).join('');

  let contentHtml;
  if (state.notices.length === 0) {
    contentHtml = renderEmptyState({
      icon: ICONS.notice,
      title: 'The notice board is empty',
      description: 'Post the first announcement for exams, deadlines, labs, or campus events.',
      ctaLabel: '+ Post First Notice',
      ctaAction: 'open-notice-modal',
    });
  } else if (filtered.length === 0) {
    contentHtml = renderEmptyState({
      icon: ICONS.search,
      title: `No ${activeCat} notices found`,
      description: 'Try another category or clear your filter to see all campus notices.',
      ctaLabel: 'Show All Notices',
      ctaAction: 'reset-notice-filter',
    });
  } else {
    const page = paginateItems(filtered, 'notices');
    contentHtml = `
      <div class="card-stack">${page.items.map((n) => renderNoticeCard(n)).join('')}</div>
      ${renderPagination('notices', page.currentPage, page.totalPages)}
    `;
  }

  return `
    <section class="view-section" aria-labelledby="notices-heading">
      <div class="page-header">
        <div class="page-title-group">
          <h1 id="notices-heading" class="page-title">Notice Board</h1>
          <p class="page-subtitle">Stay on top of exams, deadlines, lab changes, and campus events.</p>
        </div>
        <div class="page-actions">
          <button type="button" class="btn btn-primary" data-action="open-notice-modal">
            ${ICONS.plus}<span>Post Notice</span>
          </button>
        </div>
      </div>

      <div class="toolbar">
        <div class="filter-group" role="group" aria-label="Filter notices by category">
          ${pillsHtml}
        </div>
        <span class="result-count">${filtered.length} ${filtered.length === 1 ? 'notice' : 'notices'}</span>
      </div>

      ${contentHtml}
    </section>
  `;
}

function buildSubjectFilterOptions(items) {
  const known = new Set(SUBJECT_OPTIONS);
  const legacySubjects = Array.from(
    new Set(
      items
        .map((item) => String(item?.subject || '').trim())
        .filter((subj) => subj && !known.has(subj)),
    ),
  ).sort((a, b) => a.localeCompare(b));
  return [...SUBJECT_OPTIONS, ...legacySubjects];
}

function renderPartnersView() {
  const subjects = buildSubjectFilterOptions(state.partners);
  if (state.filters.partnerSubject !== 'All' && !subjects.includes(state.filters.partnerSubject)) {
    state.filters.partnerSubject = 'All';
    state.pages.partners = 1;
  }
  const activeSubject = state.filters.partnerSubject;
  const filtered =
    activeSubject === 'All'
      ? state.partners
      : state.partners.filter((p) => p.subject === activeSubject);

  const optionsHtml = [
    `<option value="All" ${activeSubject === 'All' ? 'selected' : ''}>All Subjects</option>`,
    ...subjects.map(
      (subj) => `<option value="${escapeHTML(subj)}" ${activeSubject === subj ? 'selected' : ''}>${escapeHTML(subj)}</option>`
    ),
  ].join('');

  let contentHtml;
  if (state.partners.length === 0) {
    contentHtml = renderEmptyState({
      icon: ICONS.partners,
      title: 'No study partner requests yet',
      description: 'Post a subject, topic, and preferred time slot to connect with classmates.',
      ctaLabel: '+ Post First Request',
      ctaAction: 'open-partner-modal',
    });
  } else if (filtered.length === 0) {
    contentHtml = renderEmptyState({
      icon: ICONS.search,
      title: 'No matching study requests',
      description: 'Reset the subject filter to view all open requests.',
      ctaLabel: 'Show All Subjects',
      ctaAction: 'reset-partner-filter',
    });
  } else {
    const page = paginateItems(filtered, 'partners');
    contentHtml = `
      <div class="card-grid">${page.items.map((p) => renderPartnerCard(p)).join('')}</div>
      ${renderPagination('partners', page.currentPage, page.totalPages)}
    `;
  }

  return `
    <section class="view-section" aria-labelledby="partners-heading">
      <div class="page-header">
        <div class="page-title-group">
          <h1 id="partners-heading" class="page-title">Study Partners</h1>
          <p class="page-subtitle">Find classmates preparing for the same topics and exam slots.</p>
        </div>
        <div class="page-actions">
          <button type="button" class="btn btn-primary" data-action="open-partner-modal">
            ${ICONS.plus}<span>Post Study Request</span>
          </button>
        </div>
      </div>

      <div class="toolbar">
        <div class="toolbar-selects">
          <label for="partner-subject-filter" class="sr-only">Filter by subject</label>
          <select id="partner-subject-filter" class="select">
            ${optionsHtml}
          </select>
        </div>
        <span class="result-count">${filtered.length} ${filtered.length === 1 ? 'request' : 'requests'}</span>
      </div>

      ${contentHtml}
    </section>
  `;
}

function renderResourcesView() {
  const subjects = buildSubjectFilterOptions(state.resources);
  if (state.filters.resourceSubject !== 'All' && !subjects.includes(state.filters.resourceSubject)) {
    state.filters.resourceSubject = 'All';
    state.pages.resources = 1;
  }

  const activeSubject = state.filters.resourceSubject;
  const activeType = state.filters.resourceType;

  const filtered = state.resources.filter((r) => {
    const matchSubject = activeSubject === 'All' || r.subject === activeSubject;
    const matchType = activeType === 'All' || r.type === activeType;
    return matchSubject && matchType;
  });

  const subjectOptions = [
    `<option value="All" ${activeSubject === 'All' ? 'selected' : ''}>All Subjects</option>`,
    ...subjects.map(
      (subj) => `<option value="${escapeHTML(subj)}" ${activeSubject === subj ? 'selected' : ''}>${escapeHTML(subj)}</option>`
    ),
  ].join('');

  const typePills = RESOURCE_TYPES.map(
    (type) => `
      <button
        type="button"
        class="filter-pill"
        data-filter-resource-type="${escapeHTML(type)}"
        aria-pressed="${type === activeType}"
      >${escapeHTML(type)}</button>
    `
  ).join('');

  let contentHtml;
  if (state.resources.length === 0) {
    contentHtml = renderEmptyState({
      icon: ICONS.resource,
      title: 'No resources shared yet',
      description: 'Share curated notes, PDFs, recorded lectures, reference links, or code repos.',
      ctaLabel: '+ Share First Resource',
      ctaAction: 'open-resource-modal',
    });
  } else if (filtered.length === 0) {
    contentHtml = renderEmptyState({
      icon: ICONS.search,
      title: 'No resources match those filters',
      description: 'Clear your subject or resource type filter to view all shared materials.',
      ctaLabel: 'Reset Filters',
      ctaAction: 'reset-resource-filter',
    });
  } else {
    const page = paginateItems(filtered, 'resources');
    contentHtml = `
      <div class="card-grid">${page.items.map((r) => renderResourceCard(r)).join('')}</div>
      ${renderPagination('resources', page.currentPage, page.totalPages)}
    `;
  }

  return `
    <section class="view-section" aria-labelledby="resources-heading">
      <div class="page-header">
        <div class="page-title-group">
          <h1 id="resources-heading" class="page-title">Resources</h1>
          <p class="page-subtitle">Upload PDFs and notes files, or share study links with your peers.</p>
        </div>
        <div class="page-actions">
          <button type="button" class="btn btn-primary" data-action="open-resource-modal">
            ${ICONS.plus}<span>Share Resource</span>
          </button>
        </div>
      </div>

      <div class="toolbar">
        <div class="filter-group" role="group" aria-label="Filter resources by type">
          ${typePills}
        </div>
        <div class="toolbar-selects">
          <label for="resource-subject-filter" class="sr-only">Filter resources by subject</label>
          <select id="resource-subject-filter" class="select">
            ${subjectOptions}
          </select>
          <span class="result-count">${filtered.length} ${filtered.length === 1 ? 'item' : 'items'}</span>
        </div>
      </div>

      ${contentHtml}
    </section>
  `;
}

function renderFavouritesView() {
  const favourites = state.resources.filter((r) => r.isFavorite);
  const contentHtml = favourites.length
    ? `<div class="card-grid">${favourites.map((r) => renderResourceCard(r)).join('')}</div>`
    : renderEmptyState({
        icon: ICONS.bookmark(false),
        title: 'No favourites saved yet',
        description: 'Bookmark helpful notes, PDFs, or videos on the Resources page to keep them right here.',
        ctaLabel: 'Browse Resources',
        ctaAction: 'go-resources',
      });

  return `
    <section class="view-section" aria-labelledby="favourites-heading">
      <div class="page-header">
        <div class="page-title-group">
          <h1 id="favourites-heading" class="page-title">Favourites</h1>
          <p class="page-subtitle">Quick access to every resource you have bookmarked.</p>
        </div>
        <span class="result-count">${favourites.length} saved</span>
      </div>

      ${contentHtml}
    </section>
  `;
}

function renderSearchResultsView() {
  const query = state.searchQuery.trim();
  const qLower = query.toLowerCase();

  const matchingNotices = state.notices.filter(
    (n) =>
      n.title.toLowerCase().includes(qLower) ||
      n.description.toLowerCase().includes(qLower) ||
      n.category.toLowerCase().includes(qLower)
  );

  const matchingPartners = state.partners.filter(
    (p) =>
      (p.subject && p.subject.toLowerCase().includes(qLower)) ||
      (p.topic && p.topic.toLowerCase().includes(qLower)) ||
      (p.mode && p.mode.toLowerCase().includes(qLower)) ||
      (p.timeSlot && p.timeSlot.toLowerCase().includes(qLower)) ||
      (p.name && p.name.toLowerCase().includes(qLower))
  );

  const matchingResources = state.resources.filter(
    (r) =>
      r.title.toLowerCase().includes(qLower) ||
      r.subject.toLowerCase().includes(qLower) ||
      r.type.toLowerCase().includes(qLower) ||
      (r.fileName && r.fileName.toLowerCase().includes(qLower))
  );

  const totalMatches = matchingNotices.length + matchingPartners.length + matchingResources.length;

  let bodyHtml;
  if (totalMatches === 0) {
    bodyHtml = renderEmptyState({
      icon: ICONS.search,
      title: `No results for "${query}"`,
      description: 'Try a different keyword across notices, study partner requests, or shared resources.',
      ctaLabel: 'Clear Search',
      ctaAction: 'clear-search',
    });
  } else {
    const noticesSection = matchingNotices.length
      ? `<div>
           <div class="search-group-header">
             <h2 class="panel-title">Matching Notices</h2>
             <span class="result-count">${matchingNotices.length}</span>
           </div>
           <div class="card-stack">${matchingNotices.map((n) => renderNoticeCard(n, query)).join('')}</div>
         </div>`
      : '';

    const partnersSection = matchingPartners.length
      ? `<div>
           <div class="search-group-header">
             <h2 class="panel-title">Matching Study Partners</h2>
             <span class="result-count">${matchingPartners.length}</span>
           </div>
           <div class="card-grid">${matchingPartners.map((p) => renderPartnerCard(p, query)).join('')}</div>
         </div>`
      : '';

    const resourcesSection = matchingResources.length
      ? `<div>
           <div class="search-group-header">
             <h2 class="panel-title">Matching Resources</h2>
             <span class="result-count">${matchingResources.length}</span>
           </div>
           <div class="card-grid">${matchingResources.map((r) => renderResourceCard(r, query)).join('')}</div>
         </div>`
      : '';

    bodyHtml = `<div class="search-groups">${noticesSection}${partnersSection}${resourcesSection}</div>`;
  }

  return `
    <section class="view-section" aria-labelledby="search-heading">
      <div class="page-header">
        <div class="page-title-group">
          <h1 id="search-heading" class="page-title">Search results for "${escapeHTML(query)}"</h1>
          <p class="page-subtitle tabular">${totalMatches} ${totalMatches === 1 ? 'match' : 'matches'} across notices, study partners, and resources.</p>
        </div>
        <div class="page-actions">
          <button type="button" class="btn btn-secondary btn-sm" data-action="clear-search">Clear Search</button>
        </div>
      </div>

      ${bodyHtml}
    </section>
  `;
}

function renderProfileView() {
  const s = state.session;
  const isEditing = Boolean(state.profileEditing);
  const parsedBranchYear = parseBranchYear(s.branchYear);

  const activeAvatarSrc = state.pendingAvatarRemove
    ? ''
    : state.pendingAvatarPreviewUrl || s.avatarUrl || '';
  const avatarInnerHtml = activeAvatarSrc
    ? `<img src="${escapeHTML(activeAvatarSrc)}" alt="${escapeHTML(s.name)}" class="avatar-img" />`
    : escapeHTML(getInitials(s.name));

  const profileBodyHtml = isEditing
    ? `
      <form id="profile-form" class="form-stack" novalidate>
        <div id="profile-form-alert" class="form-alert" role="alert"></div>

        <div class="avatar-upload-row">
          <div class="profile-avatar-lg">${avatarInnerHtml}</div>
          <div class="avatar-upload-controls">
            <p class="field-label" style="margin-bottom: 4px;">Profile Picture <span class="field-optional">Optional</span></p>
            <div class="avatar-upload-btns">
              <label class="btn btn-secondary btn-sm" for="profile-avatar-input" style="cursor: pointer;">
                ${ICONS.upload}<span>${activeAvatarSrc ? 'Change Photo' : 'Upload Photo'}</span>
              </label>
              <input
                id="profile-avatar-input"
                type="file"
                accept="image/png,image/jpeg,image/webp,image/gif"
                class="sr-only"
              />
              ${
                activeAvatarSrc
                  ? `<button type="button" class="btn btn-ghost btn-sm" data-action="remove-avatar">Remove</button>`
                  : ''
              }
            </div>
            <span class="field-hint">PNG, JPG, WEBP, or GIF · Max ${escapeHTML(formatFileSize(MAX_AVATAR_BYTES))}</span>
            <span id="profile-avatar-error" class="field-error" role="alert"></span>
          </div>
        </div>

        <div class="form-grid-2">
          <div class="field">
            <label class="field-label" for="profile-name">Full Name</label>
            <input id="profile-name" type="text" class="input" value="${escapeHTML(s.name)}" required />
            <span id="profile-name-error" class="field-error" role="alert"></span>
          </div>

          <div class="field">
            <label class="field-label" for="profile-email">College Email</label>
            <input
              id="profile-email"
              type="email"
              class="input"
              value="${escapeHTML(s.email)}"
              ${s.isGoogleOnly ? 'readonly aria-readonly="true"' : 'required'}
            />
            ${
              s.isGoogleOnly
                ? '<span class="field-hint">Managed by your Google account.</span>'
                : '<span id="profile-email-error" class="field-error" role="alert"></span>'
            }
          </div>
        </div>

        <div class="form-grid-2">
          <div class="field">
            <label class="field-label" for="profile-branch">Branch / Department</label>
            <select id="profile-branch" class="select" required>
              <option value="" disabled ${parsedBranchYear.branch ? '' : 'selected'}>Select branch / department</option>
              ${BRANCH_OPTIONS.map(
                (branch) =>
                  `<option value="${escapeHTML(branch)}" ${parsedBranchYear.branch === branch ? 'selected' : ''}>${escapeHTML(branch)}</option>`,
              ).join('')}
            </select>
            <span id="profile-branch-error" class="field-error" role="alert"></span>
          </div>

          <div class="field">
            <label class="field-label" for="profile-year">B.Tech / Study Year</label>
            <select id="profile-year" class="select" required>
              <option value="" disabled ${parsedBranchYear.year ? '' : 'selected'}>Select year</option>
              ${YEAR_OPTIONS.map(
                (year) =>
                  `<option value="${escapeHTML(year)}" ${parsedBranchYear.year === year ? 'selected' : ''}>${escapeHTML(year)}</option>`,
              ).join('')}
            </select>
            <span id="profile-year-error" class="field-error" role="alert"></span>
          </div>
        </div>

        <div id="profile-branch-other-group" class="field ${parsedBranchYear.branch === 'Other' ? '' : 'hidden'}">
          <label class="field-label" for="profile-branch-other">Specify Your Branch / Stream</label>
          <input
            id="profile-branch-other"
            type="text"
            class="input"
            maxlength="60"
            value="${escapeHTML(parsedBranchYear.customBranch || '')}"
            placeholder="e.g. Biotechnology, Chemical Engineering"
            ${parsedBranchYear.branch === 'Other' ? 'required' : ''}
          />
          <span id="profile-branch-other-error" class="field-error" role="alert"></span>
        </div>
        ${
          s.branchYear && !parsedBranchYear.year
            ? `<p class="field-hint" style="margin-top: -6px;">Previously saved as "${escapeHTML(s.branchYear)}". Confirm your branch and study year above to standardize your profile.</p>`
            : ''
        }

        <div class="field">
          <label class="field-label" for="profile-student-id">
            <span>Student ID / School ID</span>
            <span class="field-optional">Optional</span>
          </label>
          <input id="profile-student-id" type="text" class="input" value="${escapeHTML(s.studentId || '')}" placeholder="e.g. CS2026-014" />
        </div>

        <div class="profile-form-actions">
          <button type="submit" id="profile-save-btn" class="btn btn-primary btn-sm">Save Changes</button>
          <button type="button" class="btn btn-secondary btn-sm" data-action="cancel-edit-profile">Cancel</button>
        </div>
      </form>
    `
    : `
      <dl class="profile-details-grid">
        <div class="profile-detail-item">
          <dt class="profile-detail-label">Full Name</dt>
          <dd class="profile-detail-value">${escapeHTML(s.name)}</dd>
        </div>

        <div class="profile-detail-item">
          <dt class="profile-detail-label">College Email</dt>
          <dd class="profile-detail-value">${escapeHTML(s.email)}</dd>
        </div>

        <div class="profile-detail-item">
          <dt class="profile-detail-label">Branch / Year</dt>
          <dd class="profile-detail-value ${s.branchYear ? '' : 'is-muted'}">${escapeHTML(s.branchYear || 'Not added')}</dd>
        </div>

        <div class="profile-detail-item">
          <dt class="profile-detail-label">Student ID</dt>
          <dd class="profile-detail-value ${s.studentId ? 'mono' : 'is-muted'}">${escapeHTML(s.studentId || 'Not added')}</dd>
        </div>
      </dl>
    `;

  return `
    <section class="view-section" aria-labelledby="profile-heading">
      <div class="page-header">
        <div class="page-title-group">
          <h1 id="profile-heading" class="page-title">Profile & Settings</h1>
          <p class="page-subtitle">Manage your student details, appearance preference, and account data.</p>
        </div>
      </div>

      <div class="settings-stack">
        <!-- Profile Details -->
        <div class="settings-card">
          <div class="settings-card-header">
            <div class="profile-identity">
              <div class="profile-avatar-lg">${avatarInnerHtml}</div>
              <div>
                <h2 class="settings-card-title">${escapeHTML(s.name)}</h2>
                <p class="settings-card-desc">${escapeHTML(s.email)}${s.branchYear ? ` · ${escapeHTML(s.branchYear)}` : ''}</p>
              </div>
            </div>
            ${
              isEditing
                ? ''
                : `<button type="button" class="btn btn-secondary btn-sm" data-action="edit-profile">
                     ${ICONS.edit}<span>Edit Profile</span>
                   </button>`
            }
          </div>

          ${profileBodyHtml}
        </div>

        <!-- Appearance -->
        <div class="settings-card">
          <div class="setting-row">
            <div>
              <h2 class="settings-card-title">Appearance</h2>
              <p class="settings-card-desc">Switch between light and dark theme. Defaults to your system preference.</p>
            </div>
            <div class="segmented-control" role="group" aria-label="Theme selection">
              <button type="button" class="segmented-btn" data-theme-choice="light" aria-pressed="${state.theme === 'light'}">
                ${ICONS.sun}<span>Light</span>
              </button>
              <button type="button" class="segmented-btn" data-theme-choice="dark" aria-pressed="${state.theme === 'dark'}">
                ${ICONS.moon}<span>Dark</span>
              </button>
            </div>
          </div>
        </div>

        <!-- Data Management -->
        <div class="settings-card">
          <div class="setting-row">
            <div>
              <h2 class="settings-card-title">Data Management</h2>
              <p class="settings-card-desc">Remove notices, study requests, and shared resources you posted to start fresh.</p>
            </div>
            <button type="button" class="btn btn-danger-outline" data-action="confirm-clear-data">
              Clear My Data
            </button>
          </div>
        </div>

        <!-- Delete Account -->
        <div class="settings-card settings-card-danger">
          <div class="setting-row">
            <div>
              <h2 class="settings-card-title settings-card-title-danger">Delete Account</h2>
              <p class="settings-card-desc">Permanently delete your CampusConnect account, profile, posts, and uploaded files. This cannot be undone.</p>
            </div>
            <button type="button" class="btn btn-danger-outline" data-action="confirm-delete-account">
              Delete Account
            </button>
          </div>
        </div>
      </div>
    </section>
  `;
}

/* --------------------------------------------------------------------------
 * Main Render & Navigation
 * -------------------------------------------------------------------------- */
function render() {
  syncUserChrome();
  syncNavState();

  let html;
  switch (state.activeView) {
    case 'notices':
      html = renderNoticesView();
      break;
    case 'partners':
      html = renderPartnersView();
      break;
    case 'resources':
      html = renderResourcesView();
      break;
    case 'favourites':
      html = renderFavouritesView();
      break;
    case 'profile':
      html = renderProfileView();
      break;
    case 'search':
      html = renderSearchResultsView();
      break;
    case 'dashboard':
    default:
      html = renderDashboardView();
      break;
  }

  mainContent.innerHTML = html;
  syncCollapsibleDescriptions();
  bindViewForms();
}

function navigateTo(view, { updateHash = true } = {}) {
  if (!VALID_VIEWS.has(view)) return;

  // Exiting search clears the search bar cleanly.
  if (state.searchQuery) {
    state.searchQuery = '';
    globalSearchInput.value = '';
    globalSearchClear.classList.add('hidden');
  }

  if (view !== 'profile') {
    state.profileEditing = false;
    clearPendingAvatarState();
  }

  state.activeView = view;
  state.lastNonSearchView = view;

  if (updateHash && window.location.hash !== `#${view}`) {
    window.history.pushState(null, '', `#${view}`);
  }

  render();
  window.scrollTo({ top: 0, behavior: 'auto' });
}

function clearSearch() {
  state.searchQuery = '';
  globalSearchInput.value = '';
  globalSearchClear.classList.add('hidden');
  state.activeView = state.lastNonSearchView || 'dashboard';
  render();
  globalSearchInput.focus();
}

/* --------------------------------------------------------------------------
 * Modal System & Forms
 * -------------------------------------------------------------------------- */
let lastFocusedBeforeModal = null;
let activePreviewObjectUrl = null;
let activePdfDoc = null;
let activePdfRenderTask = null;

function cleanupActivePreviewResources() {
  if (activePdfRenderTask) {
    try {
      activePdfRenderTask.cancel();
    } catch {
      // Ignore cancellation errors.
    }
    activePdfRenderTask = null;
  }
  if (activePdfDoc) {
    try {
      activePdfDoc.destroy();
    } catch {
      // Ignore destroy errors.
    }
    activePdfDoc = null;
  }
  if (activePreviewObjectUrl) {
    URL.revokeObjectURL(activePreviewObjectUrl);
    activePreviewObjectUrl = null;
  }
}

let isModalCloseLocked = false;

function closeModal(force = false) {
  if (isModalCloseLocked && !force) return;
  isModalCloseLocked = false;
  cleanupActivePreviewResources();
  modalRoot.innerHTML = '';
  document.body.style.overflow = '';
  if (lastFocusedBeforeModal && typeof lastFocusedBeforeModal.focus === 'function') {
    lastFocusedBeforeModal.focus();
    lastFocusedBeforeModal = null;
  }
}

function openModal({
  title,
  bodyHtml,
  footerHtml,
  size = 'md',
  dismissible = true,
  dialogClass = '',
  backdropClass = '',
  footerClass = '',
  onMount,
}) {
  cleanupActivePreviewResources();
  lastFocusedBeforeModal = document.activeElement;
  isModalCloseLocked = !dismissible;
  const sizeClass = size === 'sm' ? 'modal-sm' : size === 'lg' ? 'modal-lg' : '';
  const closeBtnHtml = dismissible
    ? `<button type="button" class="icon-btn icon-btn-plain" data-close-modal aria-label="Close dialog">
         ${ICONS.close}
       </button>`
    : '';
  modalRoot.innerHTML = `
    <div class="modal-backdrop ${backdropClass}" id="active-modal-backdrop" role="presentation">
      <div class="modal-dialog ${sizeClass} ${dialogClass}" role="dialog" aria-modal="true" aria-labelledby="modal-dialog-title">
        <div class="modal-header">
          <h2 id="modal-dialog-title" class="modal-title">${escapeHTML(title)}</h2>
          ${closeBtnHtml}
        </div>
        <div class="modal-body">${bodyHtml}</div>
        ${footerHtml ? `<div class="modal-footer ${footerClass}">${footerHtml}</div>` : ''}
      </div>
    </div>
  `;
  document.body.style.overflow = 'hidden';

  const backdrop = document.getElementById('active-modal-backdrop');
  if (dismissible) {
    backdrop.addEventListener('click', (e) => {
      if (e.target === backdrop) closeModal();
    });
    modalRoot.querySelectorAll('[data-close-modal]').forEach((btn) => {
      btn.addEventListener('click', () => closeModal());
    });
  }

  if (typeof onMount === 'function') {
    onMount(modalRoot);
  }

  const firstFocus = modalRoot.querySelector('input:not([readonly]), select, textarea, button.btn-danger, button.btn-primary');
  if (firstFocus) firstFocus.focus();
}

function openCompleteProfileModal() {
  if (!state.session || isProfileComplete(state.session)) return;

  // Avoid wiping in-progress input if the mandatory modal is already open.
  const existingForm = document.getElementById('complete-profile-form');
  if (existingForm) {
    const firstEmpty = existingForm.querySelector('#onboard-name, #onboard-branch, #onboard-year');
    firstEmpty?.focus();
    return;
  }

  const s = state.session;
  const parsedBranchYear = parseBranchYear(s.branchYear);
  const initialName = String(s.fullName ?? s.name ?? '').trim();
  let isSaving = false;

  openModal({
    title: 'Complete Your Profile',
    size: 'sm',
    dismissible: false,
    backdropClass: 'modal-backdrop-mandatory',
    dialogClass: 'modal-mandatory',
    footerClass: 'modal-footer-onboarding',
    bodyHtml: `
      <form id="complete-profile-form" class="form-stack" novalidate>
        <p class="onboarding-intro">
          Please finish setting up your student details before using CampusConnect.
        </p>

        <div id="onboard-form-alert" class="form-alert" role="alert"></div>

        <div class="field">
          <label class="field-label" for="onboard-name">Full Name</label>
          <input
            id="onboard-name"
            type="text"
            class="input"
            value="${escapeHTML(initialName)}"
            placeholder="Enter your full name"
            autocomplete="name"
            required
          />
          <span id="onboard-name-error" class="field-error" role="alert"></span>
        </div>

        <div class="field">
          <label class="field-label" for="onboard-branch">Branch / Department</label>
          <select id="onboard-branch" class="select" required>
            <option value="" disabled ${parsedBranchYear.branch ? '' : 'selected'}>Select branch / department</option>
            ${BRANCH_OPTIONS.map(
              (branch) =>
                `<option value="${escapeHTML(branch)}" ${parsedBranchYear.branch === branch ? 'selected' : ''}>${escapeHTML(branch)}</option>`,
            ).join('')}
          </select>
          <span id="onboard-branch-error" class="field-error" role="alert"></span>
        </div>

        <div id="onboard-branch-other-group" class="field ${parsedBranchYear.branch === 'Other' ? '' : 'hidden'}">
          <label class="field-label" for="onboard-branch-other">Specify Your Branch / Stream</label>
          <input
            id="onboard-branch-other"
            type="text"
            class="input"
            maxlength="60"
            value="${escapeHTML(parsedBranchYear.customBranch || '')}"
            placeholder="e.g. Biotechnology, Chemical Engineering"
            ${parsedBranchYear.branch === 'Other' ? 'required' : ''}
          />
          <span id="onboard-branch-other-error" class="field-error" role="alert"></span>
        </div>

        <div class="field">
          <label class="field-label" for="onboard-year">B.Tech / Study Year</label>
          <select id="onboard-year" class="select" required>
            <option value="" disabled ${parsedBranchYear.year ? '' : 'selected'}>Select year</option>
            ${YEAR_OPTIONS.map(
              (year) =>
                `<option value="${escapeHTML(year)}" ${parsedBranchYear.year === year ? 'selected' : ''}>${escapeHTML(year)}</option>`,
            ).join('')}
          </select>
          <span id="onboard-year-error" class="field-error" role="alert"></span>
        </div>

        <div class="field">
          <label class="field-label" for="onboard-student-id">
            <span>Student ID / School ID</span>
            <span class="field-optional">Optional</span>
          </label>
          <input
            id="onboard-student-id"
            type="text"
            class="input"
            value="${escapeHTML(s.studentId || '')}"
            placeholder="e.g. CS2026-014"
          />
          <span class="field-hint">Optional. Helps classmates identify your roll number or batch.</span>
        </div>
      </form>
    `,
    footerHtml: `
      <button type="submit" form="complete-profile-form" id="onboard-save-btn" class="btn btn-primary btn-block">
        Save &amp; Continue
      </button>
      <button type="button" id="onboard-signout-btn" class="onboarding-signout-btn">
        Sign Out
      </button>
    `,
    onMount: (root) => {
      const form = root.querySelector('#complete-profile-form');
      const alertEl = root.querySelector('#onboard-form-alert');
      const nameInput = root.querySelector('#onboard-name');
      const branchSelect = root.querySelector('#onboard-branch');
      const branchOtherGroup = root.querySelector('#onboard-branch-other-group');
      const branchOtherInput = root.querySelector('#onboard-branch-other');
      const yearSelect = root.querySelector('#onboard-year');
      const studentIdInput = root.querySelector('#onboard-student-id');
      const saveBtn = root.querySelector('#onboard-save-btn');
      const signOutBtn = root.querySelector('#onboard-signout-btn');

      const setAlert = (message) => {
        if (!message) {
          alertEl.textContent = '';
          alertEl.classList.remove('is-visible');
          return;
        }
        alertEl.textContent = message;
        alertEl.classList.add('is-visible');
      };

      const setBusy = (busy) => {
        isSaving = busy;
        nameInput.disabled = busy;
        branchSelect.disabled = busy;
        branchOtherInput.disabled = busy;
        yearSelect.disabled = busy;
        studentIdInput.disabled = busy;
        saveBtn.disabled = busy;
        signOutBtn.disabled = busy;
        saveBtn.textContent = busy ? 'Saving...' : 'Save & Continue';
      };

      branchSelect.addEventListener('change', () => {
        const isOther = branchSelect.value === 'Other';
        branchOtherGroup.classList.toggle('hidden', !isOther);
        branchOtherInput.required = isOther;
        if (!isOther) {
          branchOtherInput.value = '';
          branchOtherInput.classList.remove('is-invalid');
          branchOtherInput.removeAttribute('aria-invalid');
          const errEl = root.querySelector('#onboard-branch-other-error');
          if (errEl) {
            errEl.textContent = '';
            errEl.classList.remove('is-visible');
          }
        } else {
          branchOtherInput.focus();
        }
      });

      form.querySelectorAll('.input, .select').forEach((input) => {
        const clearInvalid = () => {
          setAlert('');
          if (input.classList.contains('is-invalid')) {
            input.classList.remove('is-invalid');
            input.removeAttribute('aria-invalid');
            const errEl = root.querySelector(`#${input.id}-error`);
            if (errEl) {
              errEl.textContent = '';
              errEl.classList.remove('is-visible');
            }
          }
        };
        input.addEventListener('input', clearInvalid);
        input.addEventListener('change', clearInvalid);
      });

      signOutBtn.addEventListener('click', async () => {
        if (isSaving) return;
        signOutBtn.disabled = true;
        saveBtn.disabled = true;
        signOutBtn.textContent = 'Signing out...';
        unsubscribeRealtime();
        unsubscribeAuth();
        clearPendingShare();
        try {
          await logoutUser();
        } catch {
          // Redirect even if sign-out network request fails.
        }
        window.location.href = './index.html?signedOut=1';
      });

      form.addEventListener('submit', async (e) => {
        e.preventDefault();
        if (isSaving) return;
        clearModalErrors(form);
        setAlert('');

        const name = nameInput.value.trim();
        const branch = branchSelect.value;
        const customBranch = branchOtherInput.value.trim();
        const year = yearSelect.value;
        const studentId = studentIdInput.value.trim();
        const branchYear = formatBranchYear(branch, year, customBranch);

        let valid = true;
        if (name.length < 2) {
          setModalFieldError('onboard-name', 'onboard-name-error', 'Enter your full name (at least 2 characters).');
          valid = false;
        }
        if (!branch) {
          setModalFieldError('onboard-branch', 'onboard-branch-error', 'Select your branch or department.');
          valid = false;
        } else if (branch === 'Other') {
          if (customBranch.length < 2) {
            setModalFieldError(
              'onboard-branch-other',
              'onboard-branch-other-error',
              'Enter your branch or stream (at least 2 characters).',
            );
            valid = false;
          } else if (customBranch.includes('/')) {
            setModalFieldError(
              'onboard-branch-other',
              'onboard-branch-other-error',
              'Avoid using "/" in your branch or stream name.',
            );
            valid = false;
          }
        }
        if (!year) {
          setModalFieldError('onboard-year', 'onboard-year-error', 'Select your study year.');
          valid = false;
        }
        if (!valid) return;

        setBusy(true);
        try {
          const result = await updateUserProfile({
            name,
            email: state.session.email,
            branchYear,
            studentId,
          });
          state.session = result.user;
          closeModal(true);
          const pendingShare = consumePendingShare();
          if (pendingShare) {
            navigateToSharedItem(pendingShare);
          } else {
            render();
          }
          showToast('Profile completed! Welcome to CampusConnect.', 'success');
        } catch (err) {
          const message = err?.message || 'Could not save your profile. Please try again.';
          setBusy(false);
          setAlert(message);
          showToast(message, 'error');
        }
      });
    },
  });
}

function openConfirmModal({ title, message, confirmLabel = 'Delete', onConfirm }) {
  let isBusy = false;

  openModal({
    title,
    size: 'sm',
    bodyHtml: `<p style="color: var(--text-secondary); font-size: 0.9375rem;">${escapeHTML(message)}</p>`,
    footerHtml: `
      <button type="button" class="btn btn-secondary btn-sm" id="confirm-modal-cancel" data-close-modal>Cancel</button>
      <button type="button" class="btn btn-danger btn-sm" id="confirm-modal-submit">${escapeHTML(confirmLabel)}</button>
    `,
    onMount: (root) => {
      const submitBtn = root.querySelector('#confirm-modal-submit');
      const cancelBtn = root.querySelector('#confirm-modal-cancel');
      const closeBtns = root.querySelectorAll('[data-close-modal]');

      const setBusy = (busy) => {
        isBusy = busy;
        isModalCloseLocked = busy;
        submitBtn.disabled = busy;
        if (cancelBtn) cancelBtn.disabled = busy;
        closeBtns.forEach((el) => {
          el.disabled = busy;
        });
      };

      submitBtn.addEventListener('click', async () => {
        if (isBusy) return;
        setBusy(true);
        try {
          await onConfirm();
          closeModal(true);
        } catch (err) {
          setBusy(false);
          showToast(err.message || 'Action failed.', 'error');
        }
      });
    },
  });
}

function openDeleteAccountModal() {
  let isDeleting = false;

  openModal({
    title: 'Delete Account',
    size: 'sm',
    bodyHtml: `
      <div class="danger-warning-box" role="alert">
        <p class="danger-warning-title">This action is permanent and cannot be undone.</p>
        <p class="danger-warning-text">Deleting your account will permanently remove:</p>
        <ul class="danger-warning-list">
          <li>Your CampusConnect account and sign-in access</li>
          <li>Your profile details and avatar image</li>
          <li>Your posted notices, study requests, and favourites</li>
          <li>Your shared resources and uploaded files (including other students' bookmarks to them)</li>
        </ul>
      </div>
      <div class="field" style="margin-top: 16px;">
        <label class="field-label" for="delete-account-confirm-input">
          Type <strong>DELETE</strong> to confirm
        </label>
        <input
          type="text"
          id="delete-account-confirm-input"
          class="input"
          placeholder="DELETE"
          autocomplete="off"
          autocapitalize="characters"
          spellcheck="false"
        />
      </div>
      <div class="form-alert" id="delete-account-error" role="alert" style="margin-top: 12px;"></div>
    `,
    footerHtml: `
      <button type="button" class="btn btn-secondary btn-sm" id="delete-account-cancel" data-close-modal>Cancel</button>
      <button type="button" class="btn btn-danger btn-sm" id="delete-account-submit" disabled>Confirm Delete Account</button>
    `,
    onMount: (root) => {
      const input = root.querySelector('#delete-account-confirm-input');
      const errorEl = root.querySelector('#delete-account-error');
      const cancelBtn = root.querySelector('#delete-account-cancel');
      const submitBtn = root.querySelector('#delete-account-submit');
      const closeBtns = root.querySelectorAll('[data-close-modal]');

      const syncConfirmEnabled = () => {
        if (isDeleting) return;
        submitBtn.disabled = input.value.trim() !== 'DELETE';
      };

      const setError = (message) => {
        if (!message) {
          errorEl.textContent = '';
          errorEl.classList.remove('is-visible');
          return;
        }
        errorEl.textContent = message;
        errorEl.classList.add('is-visible');
      };

      const setBusy = (busy) => {
        isDeleting = busy;
        isModalCloseLocked = busy;
        input.disabled = busy;
        if (cancelBtn) cancelBtn.disabled = busy;
        closeBtns.forEach((btn) => {
          btn.disabled = busy;
        });
        if (busy) {
          submitBtn.disabled = true;
          submitBtn.textContent = 'Deleting...';
        } else {
          submitBtn.textContent = 'Confirm Delete Account';
          syncConfirmEnabled();
        }
      };

      const handleDelete = async () => {
        if (isDeleting || input.value.trim() !== 'DELETE') return;
        setError('');
        setBusy(true);

        try {
          await deleteMyAccount();
          isModalCloseLocked = false;
          unsubscribeRealtime();
          unsubscribeAuth();
          clearPendingAvatarState();
          window.location.replace('./index.html');
        } catch (err) {
          const message =
            err?.message || 'Could not delete your account. Please try again.';
          setBusy(false);
          setError(message);
          showToast(message, 'error');
        }
      };

      input.addEventListener('input', () => {
        setError('');
        syncConfirmEnabled();
      });

      input.addEventListener('keydown', (e) => {
        if (e.key === 'Enter') {
          e.preventDefault();
          handleDelete();
        }
      });

      submitBtn.addEventListener('click', handleDelete);
    },
  });
}

function setModalFieldError(inputId, errorId, message) {
  const input = document.getElementById(inputId);
  const error = document.getElementById(errorId);
  if (input) {
    input.classList.add('is-invalid');
    input.setAttribute('aria-invalid', 'true');
  }
  if (error) {
    error.textContent = message;
    error.classList.add('is-visible');
  }
}

function clearModalErrors(form) {
  form.querySelectorAll('.field-error').forEach((el) => {
    el.textContent = '';
    el.classList.remove('is-visible');
  });
  form.querySelectorAll('.is-invalid').forEach((el) => {
    el.classList.remove('is-invalid');
    el.removeAttribute('aria-invalid');
  });
}

function openPostNoticeModal() {
  if (!isProfileComplete(state.session)) {
    openCompleteProfileModal();
    return;
  }
  const categories = NOTICE_CATEGORIES.filter((c) => c !== 'All');
  const bounds = getExpirationBounds();
  let isSubmitting = false;

  openModal({
    title: 'Post Notice',
    bodyHtml: `
      <form id="notice-modal-form" class="form-stack" novalidate>
        <div class="field">
          <label class="field-label" for="notice-title">Title</label>
          <input id="notice-title" type="text" class="input" placeholder="e.g. Data Structures Lab Rescheduled" required />
          <span id="notice-title-error" class="field-error" role="alert"></span>
        </div>

        <div class="form-grid-2">
          <div class="field">
            <label class="field-label" for="notice-category">Category</label>
            <select id="notice-category" class="select">
              ${categories.map((c) => `<option value="${escapeHTML(c)}">${escapeHTML(c)}</option>`).join('')}
            </select>
          </div>

          <div class="field">
            <label class="field-label" for="notice-due">
              <span>Date / Deadline</span>
              <span class="field-optional">Optional</span>
            </label>
            <input id="notice-due" type="date" class="input" />
          </div>
        </div>

        <div class="field">
          <label class="field-label" for="notice-expires">Expires At</label>
          <input
            id="notice-expires"
            type="datetime-local"
            class="input"
            value="${escapeHTML(bounds.defaultInput)}"
            min="${escapeHTML(bounds.minInput)}"
            max="${escapeHTML(bounds.maxInput)}"
            required
          />
          <span class="field-hint">Required. Default ${DEFAULT_EXPIRATION_DAYS} days. Max ${MAX_EXPIRATION_DAYS} days from creation.</span>
          <span id="notice-expires-error" class="field-error" role="alert"></span>
        </div>

        <div class="field">
          <label class="field-label" for="notice-description">Description</label>
          <textarea id="notice-description" class="textarea" placeholder="Share clear details, room numbers, or submission notes." required></textarea>
          <span id="notice-description-error" class="field-error" role="alert"></span>
        </div>

        <div class="field">
          <label class="field-label" for="notice-author">Posted By</label>
          <input id="notice-author" type="text" class="input" value="${escapeHTML(state.session.name)}" readonly />
        </div>
      </form>
    `,
    footerHtml: `
      <button type="button" class="btn btn-secondary btn-sm" id="notice-modal-cancel" data-close-modal>Cancel</button>
      <button type="submit" form="notice-modal-form" class="btn btn-primary btn-sm" id="notice-modal-submit">Publish Notice</button>
    `,
    onMount: (root) => {
      const form = root.querySelector('#notice-modal-form');
      const submitBtn = root.querySelector('#notice-modal-submit');
      const cancelBtn = root.querySelector('#notice-modal-cancel');

      form.addEventListener('submit', async (e) => {
        e.preventDefault();
        if (isSubmitting) return;
        clearModalErrors(form);

        const title = root.querySelector('#notice-title').value.trim();
        const category = root.querySelector('#notice-category').value;
        const dueDate = root.querySelector('#notice-due').value;
        const expiresLocal = root.querySelector('#notice-expires').value;
        const description = root.querySelector('#notice-description').value.trim();

        let valid = true;
        if (!title) {
          setModalFieldError('notice-title', 'notice-title-error', 'Enter a notice title.');
          valid = false;
        }
        if (!description) {
          setModalFieldError('notice-description', 'notice-description-error', 'Add a short description.');
          valid = false;
        }

        let expiresAtIso = '';
        if (!expiresLocal) {
          setModalFieldError('notice-expires', 'notice-expires-error', 'Choose an expiration deadline.');
          valid = false;
        } else {
          const parsed = new Date(expiresLocal);
          if (Number.isNaN(parsed.getTime())) {
            setModalFieldError('notice-expires', 'notice-expires-error', 'Enter a valid expiration date and time.');
            valid = false;
          } else {
            expiresAtIso = parsed.toISOString();
            const expErr = validateExpirationDate(expiresAtIso);
            if (expErr) {
              setModalFieldError('notice-expires', 'notice-expires-error', expErr);
              valid = false;
            }
          }
        }
        if (!valid) return;

        isSubmitting = true;
        submitBtn.disabled = true;
        cancelBtn.disabled = true;
        submitBtn.textContent = 'Publishing...';

        try {
          await createNotice({
            title,
            category,
            dueDate,
            description,
            authorName: state.session.name,
            expiresAt: expiresAtIso,
          });
          state.notices = await getNotices();
          state.pages.notices = 1;
          closeModal();
          render();
          showToast('Notice posted successfully.', 'success');
        } catch (err) {
          const message = err.message || 'Could not post notice.';
          if (message.toLowerCase().includes('expir')) {
            setModalFieldError('notice-expires', 'notice-expires-error', message);
          }
          showToast(message, 'error');
          isSubmitting = false;
          submitBtn.disabled = false;
          cancelBtn.disabled = false;
          submitBtn.textContent = 'Publish Notice';
        }
      });
    },
  });
}

function openPostPartnerModal() {
  if (!isProfileComplete(state.session)) {
    openCompleteProfileModal();
    return;
  }
  const bounds = getExpirationBounds();
  let isSubmitting = false;

  openModal({
    title: 'Post Study Request',
    bodyHtml: `
      <form id="partner-modal-form" class="form-stack" novalidate>
        <div class="field">
          <label class="field-label" for="partner-name">Name</label>
          <input id="partner-name" type="text" class="input" value="${escapeHTML(state.session.name)}" readonly />
        </div>

        <div class="field">
          <div class="form-grid-2">
            <div class="field">
              <label class="field-label" for="partner-subject">Subject</label>
              <select id="partner-subject" class="select" required>
                <option value="" disabled selected>Select subject</option>
                ${SUBJECT_OPTIONS.map((subj) => `<option value="${escapeHTML(subj)}">${escapeHTML(subj)}</option>`).join('')}
              </select>
              <span id="partner-subject-error" class="field-error" role="alert"></span>
            </div>

            <div class="field">
              <label class="field-label" for="partner-mode">Preferred Mode</label>
              <select id="partner-mode" class="select">
                ${STUDY_MODES.map((m) => `<option value="${escapeHTML(m)}">${escapeHTML(m)}</option>`).join('')}
              </select>
            </div>
          </div>

          <div id="partner-subject-custom-wrap" class="field hidden" style="margin-top: 10px;">
            <label class="field-label" for="partner-subject-custom">Custom Subject Name</label>
            <input
              id="partner-subject-custom"
              type="text"
              class="input"
              maxlength="80"
              placeholder="Enter subject name"
            />
            <span id="partner-subject-custom-error" class="field-error" role="alert"></span>
          </div>
        </div>

        <div class="field">
          <label class="field-label" for="partner-topic">Topic</label>
          <input id="partner-topic" type="text" class="input" placeholder="e.g. Eigenvalues & practice problems" required />
          <span id="partner-topic-error" class="field-error" role="alert"></span>
        </div>

        <div class="form-grid-2">
          <div class="field">
            <label class="field-label" for="partner-timeslot">Preferred Time / Slot</label>
            <input id="partner-timeslot" type="text" class="input" placeholder="e.g. Tue/Thu 5–7 PM" required />
            <span id="partner-timeslot-error" class="field-error" role="alert"></span>
          </div>

          <div class="field">
            <label class="field-label" for="partner-contact">Contact Info</label>
            <input id="partner-contact" type="text" class="input" value="${escapeHTML(state.session.email)}" placeholder="Email or handle" required />
            <span id="partner-contact-error" class="field-error" role="alert"></span>
          </div>
        </div>

        <div class="field">
          <label class="field-label" for="partner-expires">Expires At</label>
          <input
            id="partner-expires"
            type="datetime-local"
            class="input"
            value="${escapeHTML(bounds.defaultInput)}"
            min="${escapeHTML(bounds.minInput)}"
            max="${escapeHTML(bounds.maxInput)}"
            required
          />
          <span class="field-hint">Required. Default ${DEFAULT_EXPIRATION_DAYS} days. Max ${MAX_EXPIRATION_DAYS} days from creation.</span>
          <span id="partner-expires-error" class="field-error" role="alert"></span>
        </div>

        <div class="field">
          <label class="field-label" for="partner-note">
            <span>Short Note</span>
            <span class="field-optional">Optional</span>
          </label>
          <textarea id="partner-note" class="textarea" placeholder="Share goals, exam date, or group size preference."></textarea>
        </div>
      </form>
    `,
    footerHtml: `
      <button type="button" class="btn btn-secondary btn-sm" id="partner-modal-cancel" data-close-modal>Cancel</button>
      <button type="submit" form="partner-modal-form" class="btn btn-primary btn-sm" id="partner-modal-submit">Post Request</button>
    `,
    onMount: (root) => {
      const form = root.querySelector('#partner-modal-form');
      const subjectSelect = root.querySelector('#partner-subject');
      const customSubjectWrap = root.querySelector('#partner-subject-custom-wrap');
      const customSubjectInput = root.querySelector('#partner-subject-custom');
      const submitBtn = root.querySelector('#partner-modal-submit');
      const cancelBtn = root.querySelector('#partner-modal-cancel');

      const syncPartnerCustomSubject = (focusInput = false) => {
        const isOther =
          subjectSelect.value === 'General / Other' || subjectSelect.value === 'Other';
        customSubjectWrap.classList.toggle('hidden', !isOther);
        customSubjectInput.required = isOther;
        if (!isOther) {
          customSubjectInput.value = '';
          customSubjectInput.classList.remove('is-invalid');
          customSubjectInput.removeAttribute('aria-invalid');
          const errEl = root.querySelector('#partner-subject-custom-error');
          if (errEl) {
            errEl.textContent = '';
            errEl.classList.remove('is-visible');
          }
        } else if (focusInput) {
          customSubjectInput.focus();
        }
      };

      subjectSelect.addEventListener('change', () => {
        subjectSelect.classList.remove('is-invalid');
        subjectSelect.removeAttribute('aria-invalid');
        const errEl = root.querySelector('#partner-subject-error');
        if (errEl) {
          errEl.textContent = '';
          errEl.classList.remove('is-visible');
        }
        syncPartnerCustomSubject(true);
      });

      customSubjectInput.addEventListener('input', () => {
        customSubjectInput.classList.remove('is-invalid');
        customSubjectInput.removeAttribute('aria-invalid');
        const errEl = root.querySelector('#partner-subject-custom-error');
        if (errEl) {
          errEl.textContent = '';
          errEl.classList.remove('is-visible');
        }
      });

      form.addEventListener('submit', async (e) => {
        e.preventDefault();
        if (isSubmitting) return;
        clearModalErrors(form);

        const selectedSubject = subjectSelect.value.trim();
        const isOtherSubject =
          selectedSubject === 'General / Other' || selectedSubject === 'Other';
        const customSubject = customSubjectInput.value.trim();
        const subject = isOtherSubject ? customSubject : selectedSubject;
        const mode = root.querySelector('#partner-mode').value;
        const topic = root.querySelector('#partner-topic').value.trim();
        const timeSlot = root.querySelector('#partner-timeslot').value.trim();
        const contact = root.querySelector('#partner-contact').value.trim();
        const expiresLocal = root.querySelector('#partner-expires').value;
        const note = root.querySelector('#partner-note').value.trim();

        let valid = true;
        if (!selectedSubject) {
          setModalFieldError('partner-subject', 'partner-subject-error', 'Select a subject.');
          valid = false;
        } else if (isOtherSubject && customSubject.length < 2) {
          setModalFieldError(
            'partner-subject-custom',
            'partner-subject-custom-error',
            'Enter a subject name (at least 2 characters).',
          );
          valid = false;
        }
        if (!topic) {
          setModalFieldError('partner-topic', 'partner-topic-error', 'Enter the topic to study.');
          valid = false;
        }
        if (!timeSlot) {
          setModalFieldError('partner-timeslot', 'partner-timeslot-error', 'Enter a preferred time slot.');
          valid = false;
        }
        if (!contact) {
          setModalFieldError('partner-contact', 'partner-contact-error', 'Provide an email or handle.');
          valid = false;
        }

        let expiresAtIso = '';
        if (!expiresLocal) {
          setModalFieldError('partner-expires', 'partner-expires-error', 'Choose an expiration deadline.');
          valid = false;
        } else {
          const parsed = new Date(expiresLocal);
          if (Number.isNaN(parsed.getTime())) {
            setModalFieldError('partner-expires', 'partner-expires-error', 'Enter a valid expiration date and time.');
            valid = false;
          } else {
            expiresAtIso = parsed.toISOString();
            const expErr = validateExpirationDate(expiresAtIso);
            if (expErr) {
              setModalFieldError('partner-expires', 'partner-expires-error', expErr);
              valid = false;
            }
          }
        }
        if (!valid) return;

        isSubmitting = true;
        submitBtn.disabled = true;
        cancelBtn.disabled = true;
        submitBtn.textContent = 'Posting...';

        try {
          await createPartner({
            name: state.session.name,
            subject,
            topic,
            mode,
            timeSlot,
            contact,
            note,
            expiresAt: expiresAtIso,
          });
          state.partners = await getPartners();
          state.pages.partners = 1;
          closeModal();
          render();
          showToast('Study request posted.', 'success');
        } catch (err) {
          const message = err.message || 'Could not post study request.';
          if (message.toLowerCase().includes('expir')) {
            setModalFieldError('partner-expires', 'partner-expires-error', message);
          }
          showToast(message, 'error');
          isSubmitting = false;
          submitBtn.disabled = false;
          cancelBtn.disabled = false;
          submitBtn.textContent = 'Post Request';
        }
      });
    },
  });
}

function openEditExpirationModal({ kind, item }) {
  if (!item) return;
  const isNotice = kind === 'notice';
  const label = isNotice ? item.title : item.topic;
  const bounds = getExpirationBounds(item.createdAt);
  const currentLocal = toLocalDateTimeInputValue(item.expiresAt);
  let isSaving = false;

  openModal({
    title: isNotice ? 'Edit Notice Deadline' : 'Edit Study Request Deadline',
    size: 'sm',
    bodyHtml: `
      <form id="edit-expiration-form" class="form-stack" novalidate>
        <p style="color: var(--text-secondary); font-size: 0.9rem;">
          Update when <strong>${escapeHTML(label)}</strong> expires and disappears from campus listings.
        </p>

        <div class="field">
          <label class="field-label" for="edit-expires-input">Expires At</label>
          <input
            id="edit-expires-input"
            type="datetime-local"
            class="input"
            value="${escapeHTML(currentLocal)}"
            min="${escapeHTML(bounds.minInput)}"
            max="${escapeHTML(bounds.maxInput)}"
            ${bounds.maxReached ? 'disabled' : ''}
            required
          />
          <span class="field-hint">
            ${
              bounds.maxReached
                ? `This post has reached its ${MAX_EXPIRATION_DAYS}-day limit and can no longer be extended.`
                : `Must be in the future. Max allowed: ${escapeHTML(formatDateTime(bounds.maxIso))} (${MAX_EXPIRATION_DAYS} days from creation).`
            }
          </span>
          <span id="edit-expires-error" class="field-error" role="alert"></span>
        </div>

        <div class="form-alert" id="edit-expiration-alert" role="alert"></div>
      </form>
    `,
    footerHtml: `
      <button type="button" class="btn btn-secondary btn-sm" id="edit-expires-cancel" data-close-modal>Cancel</button>
      <button type="submit" form="edit-expiration-form" class="btn btn-primary btn-sm" id="edit-expires-submit" ${bounds.maxReached ? 'disabled' : ''}>Save Deadline</button>
    `,
    onMount: (root) => {
      const form = root.querySelector('#edit-expiration-form');
      const input = root.querySelector('#edit-expires-input');
      const alertEl = root.querySelector('#edit-expiration-alert');
      const cancelBtn = root.querySelector('#edit-expires-cancel');
      const submitBtn = root.querySelector('#edit-expires-submit');

      const setAlert = (msg) => {
        if (!msg) {
          alertEl.textContent = '';
          alertEl.classList.remove('is-visible');
          return;
        }
        alertEl.textContent = msg;
        alertEl.classList.add('is-visible');
      };

      form.addEventListener('submit', async (e) => {
        e.preventDefault();
        if (isSaving || bounds.maxReached) return;
        clearModalErrors(form);
        setAlert('');

        const localValue = input.value;
        if (!localValue) {
          setModalFieldError('edit-expires-input', 'edit-expires-error', 'Choose an expiration deadline.');
          return;
        }
        const parsed = new Date(localValue);
        if (Number.isNaN(parsed.getTime())) {
          setModalFieldError('edit-expires-input', 'edit-expires-error', 'Enter a valid expiration date and time.');
          return;
        }
        const isoValue = parsed.toISOString();
        const expErr = validateExpirationDate(isoValue, item.createdAt);
        if (expErr) {
          setModalFieldError('edit-expires-input', 'edit-expires-error', expErr);
          return;
        }

        isSaving = true;
        input.disabled = true;
        cancelBtn.disabled = true;
        submitBtn.disabled = true;
        submitBtn.textContent = 'Saving...';

        try {
          if (isNotice) {
            await updateNoticeExpiration(item.id, isoValue);
            state.notices = await getNotices();
          } else {
            await updatePartnerExpiration(item.id, isoValue);
            state.partners = await getPartners();
          }
          closeModal();
          render();
          showToast('Expiration deadline updated.', 'success');
        } catch (err) {
          const message = err?.message || 'Could not update expiration deadline.';
          setAlert(message);
          showToast(message, 'error');
          isSaving = false;
          input.disabled = false;
          cancelBtn.disabled = false;
          submitBtn.disabled = false;
          submitBtn.textContent = 'Save Deadline';
        }
      });
    },
  });
}

function openShareResourceModal() {
  if (!isProfileComplete(state.session)) {
    openCompleteProfileModal();
    return;
  }
  const types = RESOURCE_TYPES.filter((t) => t !== 'All');
  let sourceType = 'file';
  let selectedFile = null;

  openModal({
    title: 'Share Resource',
    bodyHtml: `
      <form id="resource-modal-form" class="form-stack" novalidate>
        <div class="source-switcher" role="group" aria-label="Resource source type">
          <button type="button" id="src-btn-file" class="source-switcher-btn" aria-pressed="true">
            ${ICONS.upload}<span>Upload File</span>
          </button>
          <button type="button" id="src-btn-link" class="source-switcher-btn" aria-pressed="false">
            ${ICONS.external}<span>External Link</span>
          </button>
        </div>

        <div id="resource-file-group" class="field">
          <label class="field-label" for="resource-file-input">Notes or Study File</label>
          <div id="file-dropzone" class="file-dropzone">
            <input
              id="resource-file-input"
              type="file"
              class="file-dropzone-input"
              accept="${escapeHTML(ACCEPTED_FILE_TYPES)}"
              aria-describedby="file-dropzone-hint"
            />
            <span class="file-dropzone-icon">${ICONS.upload}</span>
            <p class="file-dropzone-title">Drop a file here or <span>browse</span></p>
            <p id="file-dropzone-hint" class="file-dropzone-hint">
              PDF, DOC/DOCX, PPT/PPTX, TXT, MD, CSV, images, code, or ZIP · Max ${escapeHTML(formatFileSize(MAX_UPLOAD_BYTES))}
            </p>
          </div>
          <div id="file-selected-row" class="file-selected-row hidden">
            <div class="file-selected-meta">
              ${ICONS.file}
              <div style="min-width: 0;">
                <p id="file-selected-name" class="file-selected-name"></p>
                <p id="file-selected-size" class="file-selected-size tabular"></p>
              </div>
            </div>
            <button type="button" id="file-remove-btn" class="btn btn-ghost btn-sm">Remove</button>
          </div>
          <span id="resource-file-error" class="field-error" role="alert"></span>
        </div>

        <div id="resource-url-group" class="field hidden">
          <label class="field-label" for="resource-url">URL</label>
          <input id="resource-url" type="url" class="input" placeholder="https://example.edu/notes.pdf" />
          <span class="field-hint">Must start with http:// or https://</span>
          <span id="resource-url-error" class="field-error" role="alert"></span>
        </div>

        <div class="field">
          <label class="field-label" for="resource-title">Title</label>
          <input id="resource-title" type="text" class="input" placeholder="e.g. DBMS Normalization Summary PDF" required />
          <span id="resource-title-error" class="field-error" role="alert"></span>
        </div>

        <div class="field">
          <div class="form-grid-2">
            <div class="field">
              <label class="field-label" for="resource-subject">Subject</label>
              <select id="resource-subject" class="select" required>
                <option value="" disabled selected>Select subject</option>
                ${SUBJECT_OPTIONS.map((subj) => `<option value="${escapeHTML(subj)}">${escapeHTML(subj)}</option>`).join('')}
              </select>
              <span id="resource-subject-error" class="field-error" role="alert"></span>
            </div>

            <div class="field">
              <label class="field-label" for="resource-type">Resource Type</label>
              <select id="resource-type" class="select">
                ${types.map((t) => `<option value="${escapeHTML(t)}">${escapeHTML(t)}</option>`).join('')}
              </select>
            </div>
          </div>

          <div id="resource-subject-custom-wrap" class="field hidden" style="margin-top: 10px;">
            <label class="field-label" for="resource-subject-custom">Custom Subject Name</label>
            <input
              id="resource-subject-custom"
              type="text"
              class="input"
              maxlength="80"
              placeholder="Enter subject name"
            />
            <span id="resource-subject-custom-error" class="field-error" role="alert"></span>
          </div>
        </div>

        <div class="field">
          <label class="field-label" for="resource-description">
            <span>Description</span>
            <span class="field-optional">Optional</span>
          </label>
          <textarea id="resource-description" class="textarea" placeholder="What does this resource cover?"></textarea>
        </div>
      </form>
    `,
    footerHtml: `
      <button type="button" class="btn btn-secondary btn-sm" data-close-modal>Cancel</button>
      <button type="submit" form="resource-modal-form" id="resource-submit-btn" class="btn btn-primary btn-sm">Upload & Share</button>
    `,
    onMount: (root) => {
      const form = root.querySelector('#resource-modal-form');
      const srcBtnFile = root.querySelector('#src-btn-file');
      const srcBtnLink = root.querySelector('#src-btn-link');
      const fileGroup = root.querySelector('#resource-file-group');
      const urlGroup = root.querySelector('#resource-url-group');
      const dropzone = root.querySelector('#file-dropzone');
      const fileInput = root.querySelector('#resource-file-input');
      const selectedRow = root.querySelector('#file-selected-row');
      const selectedName = root.querySelector('#file-selected-name');
      const selectedSize = root.querySelector('#file-selected-size');
      const removeFileBtn = root.querySelector('#file-remove-btn');
      const titleInput = root.querySelector('#resource-title');
      const subjectSelect = root.querySelector('#resource-subject');
      const customSubjectWrap = root.querySelector('#resource-subject-custom-wrap');
      const customSubjectInput = root.querySelector('#resource-subject-custom');
      const typeSelect = root.querySelector('#resource-type');
      const submitBtn = root.querySelector('#resource-submit-btn');
      let isSubmitting = false;

      const syncResourceCustomSubject = (focusInput = false) => {
        const isOther =
          subjectSelect.value === 'General / Other' || subjectSelect.value === 'Other';
        customSubjectWrap.classList.toggle('hidden', !isOther);
        customSubjectInput.required = isOther;
        if (!isOther) {
          customSubjectInput.value = '';
          customSubjectInput.classList.remove('is-invalid');
          customSubjectInput.removeAttribute('aria-invalid');
          const errEl = root.querySelector('#resource-subject-custom-error');
          if (errEl) {
            errEl.textContent = '';
            errEl.classList.remove('is-visible');
          }
        } else if (focusInput) {
          customSubjectInput.focus();
        }
      };

      subjectSelect.addEventListener('change', () => {
        subjectSelect.classList.remove('is-invalid');
        subjectSelect.removeAttribute('aria-invalid');
        const errEl = root.querySelector('#resource-subject-error');
        if (errEl) {
          errEl.textContent = '';
          errEl.classList.remove('is-visible');
        }
        syncResourceCustomSubject(true);
      });

      customSubjectInput.addEventListener('input', () => {
        customSubjectInput.classList.remove('is-invalid');
        customSubjectInput.removeAttribute('aria-invalid');
        const errEl = root.querySelector('#resource-subject-custom-error');
        if (errEl) {
          errEl.textContent = '';
          errEl.classList.remove('is-visible');
        }
      });

      function setUploadControlsDisabled(disabled) {
        submitBtn.disabled = disabled;
        srcBtnFile.disabled = disabled;
        srcBtnLink.disabled = disabled;
        removeFileBtn.disabled = disabled;
        fileInput.disabled = disabled;
        form.setAttribute('aria-busy', String(disabled));
      }

      function setSourceMode(mode) {
        if (isSubmitting) return;
        sourceType = mode;
        const isFileMode = mode === 'file';
        srcBtnFile.setAttribute('aria-pressed', String(isFileMode));
        srcBtnLink.setAttribute('aria-pressed', String(!isFileMode));
        fileGroup.classList.toggle('hidden', !isFileMode);
        urlGroup.classList.toggle('hidden', isFileMode);
        submitBtn.textContent = isFileMode ? 'Upload & Share' : 'Share Resource';
        clearModalErrors(form);
        dropzone.classList.remove('is-invalid');
      }

      function clearSelectedFile() {
        selectedFile = null;
        fileInput.value = '';
        selectedRow.classList.add('hidden');
        selectedName.textContent = '';
        selectedSize.textContent = '';
        dropzone.classList.remove('hidden', 'is-invalid');
      }

      function handleFileChoice(file) {
        if (isSubmitting) return;
        const fileErr = root.querySelector('#resource-file-error');
        fileErr.textContent = '';
        fileErr.classList.remove('is-visible');
        dropzone.classList.remove('is-invalid');

        if (!file) {
          clearSelectedFile();
          return;
        }

        const validation = validateResourceFile(file);
        if (!validation.valid) {
          // Clear any previously selected valid file so an invalid choice never submits the old file.
          clearSelectedFile();
          fileErr.textContent = validation.error;
          fileErr.classList.add('is-visible');
          dropzone.classList.add('is-invalid');
          return;
        }

        selectedFile = file;
        selectedName.textContent = file.name;
        selectedSize.textContent = formatFileSize(file.size);
        dropzone.classList.add('hidden');
        selectedRow.classList.remove('hidden');

        // Auto-suggest resource type and title if not already filled.
        const detected = detectResourceTypeFromFile(file);
        if (types.includes(detected)) {
          typeSelect.value = detected;
        }
        if (!titleInput.value.trim()) {
          titleInput.value = file.name.replace(/\.[^.]+$/, '').replace(/[_-]+/g, ' ').trim();
        }
      }

      srcBtnFile.addEventListener('click', () => setSourceMode('file'));
      srcBtnLink.addEventListener('click', () => setSourceMode('link'));
      removeFileBtn.addEventListener('click', () => {
        if (!isSubmitting) clearSelectedFile();
      });
      fileInput.addEventListener('change', (e) => handleFileChoice(e.target.files?.[0] || null));

      ['dragenter', 'dragover'].forEach((evtName) => {
        dropzone.addEventListener(evtName, (e) => {
          e.preventDefault();
          if (!isSubmitting) dropzone.classList.add('is-dragover');
        });
      });
      ['dragleave', 'drop'].forEach((evtName) => {
        dropzone.addEventListener(evtName, (e) => {
          e.preventDefault();
          dropzone.classList.remove('is-dragover');
        });
      });
      dropzone.addEventListener('drop', (e) => {
        if (isSubmitting) return;
        const droppedFile = e.dataTransfer?.files?.[0] || null;
        if (droppedFile) handleFileChoice(droppedFile);
      });

      form.addEventListener('submit', async (e) => {
        e.preventDefault();
        if (isSubmitting) return;
        clearModalErrors(form);
        dropzone.classList.remove('is-invalid');

        const title = titleInput.value.trim();
        const selectedSubject = subjectSelect.value.trim();
        const isOtherSubject =
          selectedSubject === 'General / Other' || selectedSubject === 'Other';
        const customSubject = customSubjectInput.value.trim();
        const subject = isOtherSubject ? customSubject : selectedSubject;
        const type = typeSelect.value;
        const url = root.querySelector('#resource-url').value.trim();
        const description = root.querySelector('#resource-description').value.trim();

        let valid = true;
        if (sourceType === 'file') {
          if (!selectedFile) {
            setModalFieldError('file-dropzone', 'resource-file-error', 'Select a supported file (up to 25 MB) to upload.');
            valid = false;
          } else {
            const validation = validateResourceFile(selectedFile);
            if (!validation.valid) {
              clearSelectedFile();
              setModalFieldError('file-dropzone', 'resource-file-error', validation.error);
              valid = false;
            }
          }
        } else if (!isValidHttpUrl(url)) {
          setModalFieldError(
            'resource-url',
            'resource-url-error',
            'Enter a valid URL starting with http:// or https://'
          );
          valid = false;
        }
        if (!title) {
          setModalFieldError('resource-title', 'resource-title-error', 'Enter a resource title.');
          valid = false;
        }
        if (!selectedSubject) {
          setModalFieldError('resource-subject', 'resource-subject-error', 'Select a subject.');
          valid = false;
        } else if (isOtherSubject && customSubject.length < 2) {
          setModalFieldError(
            'resource-subject-custom',
            'resource-subject-custom-error',
            'Enter a subject name (at least 2 characters).',
          );
          valid = false;
        }
        if (!valid) return;

        isSubmitting = true;
        setUploadControlsDisabled(true);
        submitBtn.textContent = sourceType === 'file' ? 'Uploading...' : 'Sharing...';

        try {
          await createResource({
            title,
            subject,
            type,
            sourceType,
            url,
            file: selectedFile,
            description,
            authorName: state.session.name,
          });
          state.resources = await getResources();
          state.pages.resources = 1;
          closeModal();
          render();
          showToast(
            sourceType === 'file' ? 'File uploaded and shared.' : 'Resource shared successfully.',
            'success'
          );
        } catch (err) {
          isSubmitting = false;
          showToast(err.message || 'Could not share resource. Please try again.', 'error');
          setUploadControlsDisabled(false);
          submitBtn.textContent = sourceType === 'file' ? 'Upload & Share' : 'Share Resource';
        }
      });
    },
  });
}

const IMAGE_EXTENSIONS_RE = /\.(png|jpe?g|webp|gif)$/i;
const VIDEO_EXTENSIONS_RE = /\.(mp4|webm)$/i;
const MAX_TEXT_PREVIEW_BYTES = 200 * 1024; // 200 KB slice read before decoding

function isImagePreviewable(record, fileName) {
  const mime = String(record?.mimeType || '').toLowerCase();
  return mime.startsWith('image/') || IMAGE_EXTENSIONS_RE.test(String(fileName || ''));
}

function isVideoPreviewable(record, fileName) {
  const mime = String(record?.mimeType || '').toLowerCase();
  const name = String(fileName || '');
  return mime === 'video/mp4' || mime === 'video/webm' || VIDEO_EXTENSIONS_RE.test(name);
}

function isTextPreviewable(record, fileName) {
  const mime = String(record.mimeType || '').toLowerCase();
  const name = String(fileName || '').toLowerCase();
  if (mime.startsWith('text/') || mime === 'application/json') return true;
  return /\.(txt|md|csv|json|js|mjs|ts|tsx|jsx|py|java|c|cpp|h|cs|go|rs|html|css|sql|sh|xml|yml|yaml)$/.test(name);
}

function triggerBlobDownload(blob, fileName) {
  if (!blob) {
    throw new Error('This file is no longer available to download.');
  }
  const blobUrl = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = blobUrl;
  link.download = fileName || 'resource';
  document.body.appendChild(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(blobUrl), 1000);
}

function setActionButtonBusy(btn, busyLabel) {
  if (!btn) return () => {};
  const originalHtml = btn.innerHTML;
  btn.disabled = true;
  btn.setAttribute('aria-busy', 'true');
  const labelSpan = btn.querySelector('span');
  if (labelSpan) {
    labelSpan.textContent = busyLabel;
  } else {
    btn.textContent = busyLabel;
  }
  return () => {
    btn.disabled = false;
    btn.removeAttribute('aria-busy');
    btn.innerHTML = originalHtml;
  };
}

async function downloadResourceFile(resourceId, triggerBtn = null) {
  if (triggerBtn?.disabled) return;
  const resource = state.resources.find((r) => r.id === resourceId);
  if (!resource || !resource.storagePath) {
    showToast('File not found.', 'error');
    return;
  }
  const restoreBtn = setActionButtonBusy(triggerBtn, 'Downloading...');
  try {
    const record = await getUploadedFile(resource);
    if (!record || !record.blob) {
      showToast('This file is no longer available.', 'error');
      return;
    }
    const downloadName = resource.fileName || record.fileName || 'resource';
    triggerBlobDownload(record.blob, downloadName);
    showToast(`Downloading ${downloadName}...`, 'success');
  } catch (err) {
    showToast(err.message || 'Could not download file. Please try again.', 'error');
  } finally {
    restoreBtn();
  }
}

async function openPreviewResourceModal(resourceId, triggerBtn = null) {
  if (triggerBtn?.disabled) return;
  const resource = state.resources.find((r) => r.id === resourceId);
  if (!resource || !resource.storagePath) {
    showToast('File not found.', 'error');
    return;
  }
  const restoreBtn = setActionButtonBusy(triggerBtn, 'Loading...');
  try {
    const record = await getUploadedFile(resource);
    if (!record || !record.blob) {
      showToast('This file is no longer available.', 'error');
      return;
    }
    const fileName = resource.fileName || record.fileName || resource.title;
    const mime = String(record.mimeType || '').toLowerCase();
    const isPdf = mime === 'application/pdf' || fileName.toLowerCase().endsWith('.pdf');
    const isImage = !isPdf && isImagePreviewable(record, fileName);
    const isVideo = !isPdf && !isImage && isVideoPreviewable(record, fileName);
    const isText = !isPdf && !isImage && !isVideo && isTextPreviewable(record, fileName);
    let bodyHtml = '';
    let newPreviewUrl = null;

    if (isPdf) {
      // Render via PDF.js onto <canvas> so Chrome iframe/sandbox never blocks PDF previews.
      bodyHtml = `
        <div class="pdf-viewer">
          <div class="pdf-toolbar">
            <div class="pdf-controls-group">
              <button type="button" class="btn btn-secondary btn-sm" id="pdf-prev-btn" disabled>Prev</button>
              <span class="pdf-page-info" id="pdf-page-info">Page — / —</span>
              <button type="button" class="btn btn-secondary btn-sm" id="pdf-next-btn" disabled>Next</button>
            </div>
            <div class="pdf-controls-group">
              <button type="button" class="btn btn-secondary btn-sm" id="pdf-zoom-out" aria-label="Zoom out">−</button>
              <span class="pdf-zoom-info" id="pdf-zoom-info">100%</span>
              <button type="button" class="btn btn-secondary btn-sm" id="pdf-zoom-in" aria-label="Zoom in">+</button>
            </div>
          </div>
          <div class="pdf-canvas-wrap" id="pdf-canvas-wrap">
            <p class="pdf-status" id="pdf-status">Loading PDF preview...</p>
            <canvas class="pdf-canvas hidden" id="pdf-canvas"></canvas>
          </div>
        </div>
      `;
    } else if (isImage) {
      newPreviewUrl = URL.createObjectURL(record.blob);
      bodyHtml = `<div class="preview-image-wrap"><img class="preview-image" src="${escapeHTML(newPreviewUrl)}" alt="${escapeHTML(resource.title)}" /></div>`;
    } else if (isVideo) {
      newPreviewUrl = URL.createObjectURL(record.blob);
      bodyHtml = `
        <div class="preview-video-wrap" id="preview-video-wrap">
          <video class="preview-video" id="preview-video" controls preload="metadata" src="${escapeHTML(newPreviewUrl)}" aria-label="${escapeHTML(resource.title)}">
            Your browser cannot play this video inline. Use Download to open it on your device.
          </video>
        </div>
      `;
    } else if (isText) {
      // Slice the Blob BEFORE decoding into memory so large files stay responsive.
      const truncated = record.blob.size > MAX_TEXT_PREVIEW_BYTES;
      const slicedBlob = truncated ? record.blob.slice(0, MAX_TEXT_PREVIEW_BYTES) : record.blob;
      const rawText = await slicedBlob.text();
      const display = truncated
        ? `${rawText}\n\n... (Preview truncated to first 200 KB. Download to view the full file.)`
        : rawText;
      bodyHtml = `<pre class="preview-text">${escapeHTML(display)}</pre>`;
    } else {
      bodyHtml = `
        <div class="preview-fallback">
          <div class="empty-icon">${ICONS.file}</div>
          <h3 class="empty-title">${escapeHTML(fileName)}</h3>
          <p class="empty-desc">Inline preview is not available for this file format (${escapeHTML(formatFileSize(record.size))}). Download it to open on your device.</p>
          <button type="button" class="btn btn-primary btn-sm" id="preview-fallback-download">
            ${ICONS.download}<span>Download File</span>
          </button>
        </div>
      `;
    }

    openModal({
      title: fileName,
      size: isPdf || isImage || isVideo || isText ? 'lg' : 'md',
      bodyHtml,
      footerHtml: `
        <button type="button" class="btn btn-secondary btn-sm" data-close-modal>Close</button>
        <button type="button" class="btn btn-primary btn-sm" id="preview-modal-download">
          ${ICONS.download}<span>Download</span>
        </button>
      `,
      onMount: async (root) => {
        activePreviewObjectUrl = newPreviewUrl;

        // Reuse the already-downloaded Blob instead of fetching from Storage a second time.
        const handlePreviewDownload = (e) => {
          const btn = e.currentTarget;
          if (btn?.disabled) return;
          const restoreDownloadBtn = setActionButtonBusy(btn, 'Preparing...');
          try {
            triggerBlobDownload(record.blob, fileName);
            showToast(`Downloading ${fileName}...`, 'success');
          } catch (err) {
            showToast(err.message || 'Could not download file.', 'error');
          } finally {
            restoreDownloadBtn();
          }
        };
        root.querySelector('#preview-modal-download')?.addEventListener('click', handlePreviewDownload);
        root.querySelector('#preview-fallback-download')?.addEventListener('click', handlePreviewDownload);

        if (isVideo) {
          const videoEl = root.querySelector('#preview-video');
          const videoWrap = root.querySelector('#preview-video-wrap');
          videoEl?.addEventListener('error', () => {
            if (!videoWrap) return;
            videoWrap.innerHTML = `
              <div class="preview-fallback">
                <div class="empty-icon">${ICONS.file}</div>
                <h3 class="empty-title">Video preview unavailable</h3>
                <p class="empty-desc">Your browser could not play this video inline. Use Download to open it on your device.</p>
              </div>
            `;
          });
          return;
        }

        if (!isPdf) return;

        const statusEl = root.querySelector('#pdf-status');
        const canvas = root.querySelector('#pdf-canvas');
        const pageInfoEl = root.querySelector('#pdf-page-info');
        const zoomInfoEl = root.querySelector('#pdf-zoom-info');
        const prevBtn = root.querySelector('#pdf-prev-btn');
        const nextBtn = root.querySelector('#pdf-next-btn');
        const zoomOutBtn = root.querySelector('#pdf-zoom-out');
        const zoomInBtn = root.querySelector('#pdf-zoom-in');
        const wrap = root.querySelector('#pdf-canvas-wrap');

        let currentPage = 1;
        let zoomLevel = 1.0;
        let pdfRenderToken = 0;

        async function renderPdfPage(pageNum) {
          if (!activePdfDoc || !canvas || !canvas.isConnected) return;
          const myToken = ++pdfRenderToken;
          const currentDoc = activePdfDoc;

          if (activePdfRenderTask) {
            try {
              activePdfRenderTask.cancel();
            } catch {
              // Ignore cancellation.
            }
            activePdfRenderTask = null;
          }

          try {
            const page = await currentDoc.getPage(pageNum);
            if (myToken !== pdfRenderToken || activePdfDoc !== currentDoc || !canvas.isConnected) {
              return;
            }
            const unscaled = page.getViewport({ scale: 1 });
            const availableWidth = Math.max(260, (wrap?.clientWidth || 720) - 36);
            const baseScale = Math.min(availableWidth / unscaled.width, 1.5);
            const scale = baseScale * zoomLevel;
            const dpr = window.devicePixelRatio || 1;
            const viewport = page.getViewport({ scale: scale * dpr });

            canvas.width = Math.floor(viewport.width);
            canvas.height = Math.floor(viewport.height);
            canvas.style.width = `${Math.floor(viewport.width / dpr)}px`;
            canvas.style.height = `${Math.floor(viewport.height / dpr)}px`;
            canvas.classList.toggle('is-zoomed', zoomLevel > 1.01);

            const ctx = canvas.getContext('2d');
            const task = page.render({ canvasContext: ctx, viewport });
            activePdfRenderTask = task;
            await task.promise;

            if (myToken !== pdfRenderToken || activePdfDoc !== currentDoc || !canvas.isConnected) {
              return;
            }
            activePdfRenderTask = null;

            statusEl.classList.add('hidden');
            canvas.classList.remove('hidden');
            pageInfoEl.textContent = `Page ${pageNum} / ${currentDoc.numPages}`;
            zoomInfoEl.textContent = `${Math.round(zoomLevel * 100)}%`;
            prevBtn.disabled = pageNum <= 1;
            nextBtn.disabled = pageNum >= currentDoc.numPages;
            zoomOutBtn.disabled = zoomLevel <= 0.75;
            zoomInBtn.disabled = zoomLevel >= 2.25;
          } catch (err) {
            if (err?.name === 'RenderingCancelledException' || myToken !== pdfRenderToken) return;
            statusEl.textContent = 'Could not render this PDF page. You can still download the file below.';
            statusEl.classList.remove('hidden');
            canvas.classList.add('hidden');
          }
        }

        try {
          const arrayBuffer = await record.blob.arrayBuffer();
          const loadingTask = pdfjsLib.getDocument({ data: new Uint8Array(arrayBuffer) });
          const pdfDoc = await loadingTask.promise;

          // If the user closed this modal or opened a different preview while loading, clean up right away.
          if (!canvas.isConnected || root.querySelector('#pdf-canvas') !== canvas) {
            pdfDoc.destroy();
            return;
          }

          activePdfDoc = pdfDoc;
          prevBtn.addEventListener('click', () => {
            if (currentPage > 1) {
              currentPage -= 1;
              renderPdfPage(currentPage);
            }
          });
          nextBtn.addEventListener('click', () => {
            if (activePdfDoc && currentPage < activePdfDoc.numPages) {
              currentPage += 1;
              renderPdfPage(currentPage);
            }
          });
          zoomOutBtn.addEventListener('click', () => {
            if (zoomLevel > 0.75) {
              zoomLevel = Math.max(0.75, +(zoomLevel - 0.25).toFixed(2));
              renderPdfPage(currentPage);
            }
          });
          zoomInBtn.addEventListener('click', () => {
            if (zoomLevel < 2.25) {
              zoomLevel = Math.min(2.25, +(zoomLevel + 0.25).toFixed(2));
              renderPdfPage(currentPage);
            }
          });

          await renderPdfPage(currentPage);
        } catch (err) {
          if (statusEl && statusEl.isConnected) {
            statusEl.textContent =
              err?.name === 'PasswordException'
                ? 'This PDF is password-protected. Download it to open on your device.'
                : 'Could not preview this PDF file. Use Download to open it directly.';
            statusEl.classList.remove('hidden');
          }
        }
      },
    });
  } catch (err) {
    showToast(err.message || 'Could not preview file. Please try again.', 'error');
  } finally {
    restoreBtn();
  }
}

/* --------------------------------------------------------------------------
 * View-Specific Form Bindings (Profile Edit)
 * -------------------------------------------------------------------------- */
function bindViewForms() {
  const profileForm = document.getElementById('profile-form');
  if (profileForm) {
    const avatarInput = document.getElementById('profile-avatar-input');
    if (avatarInput) {
      avatarInput.addEventListener('change', (e) => {
        const file = e.target.files?.[0] || null;
        const avatarErr = document.getElementById('profile-avatar-error');
        if (avatarErr) {
          avatarErr.textContent = '';
          avatarErr.classList.remove('is-visible');
        }
        if (!file) return;
        if (!ALLOWED_AVATAR_TYPES.includes(file.type)) {
          if (avatarErr) {
            avatarErr.textContent = 'Please choose a PNG, JPG, WEBP, or GIF image.';
            avatarErr.classList.add('is-visible');
          }
          avatarInput.value = '';
          return;
        }
        if (file.size === 0 || file.size > MAX_AVATAR_BYTES) {
          if (avatarErr) {
            avatarErr.textContent = `Image must be under ${formatFileSize(MAX_AVATAR_BYTES)}.`;
            avatarErr.classList.add('is-visible');
          }
          avatarInput.value = '';
          return;
        }

        clearPendingAvatarState();
        state.pendingAvatarFile = file;
        state.pendingAvatarPreviewUrl = URL.createObjectURL(file);
        state.pendingAvatarRemove = false;
        render();
      });
    }

    const profileBranchSelect = document.getElementById('profile-branch');
    const profileBranchOtherGroup = document.getElementById('profile-branch-other-group');
    const profileBranchOtherInput = document.getElementById('profile-branch-other');
    if (profileBranchSelect && profileBranchOtherGroup && profileBranchOtherInput) {
      profileBranchSelect.addEventListener('change', () => {
        const isOther = profileBranchSelect.value === 'Other';
        profileBranchOtherGroup.classList.toggle('hidden', !isOther);
        profileBranchOtherInput.required = isOther;
        if (!isOther) {
          profileBranchOtherInput.value = '';
          profileBranchOtherInput.classList.remove('is-invalid');
          profileBranchOtherInput.removeAttribute('aria-invalid');
          const errEl = document.getElementById('profile-branch-other-error');
          if (errEl) {
            errEl.textContent = '';
            errEl.classList.remove('is-visible');
          }
        } else {
          profileBranchOtherInput.focus();
        }
      });
    }

    profileForm.querySelectorAll('.input, .select').forEach((input) => {
      const clearInvalid = () => {
        if (input.classList.contains('is-invalid')) {
          input.classList.remove('is-invalid');
          input.removeAttribute('aria-invalid');
          const errEl = document.getElementById(`${input.id}-error`);
          if (errEl) {
            errEl.textContent = '';
            errEl.classList.remove('is-visible');
          }
        }
      };
      input.addEventListener('input', clearInvalid);
      input.addEventListener('change', clearInvalid);
    });

    profileForm.addEventListener('submit', async (e) => {
      e.preventDefault();
      clearModalErrors(profileForm);
      const alertEl = document.getElementById('profile-form-alert');
      if (alertEl) {
        alertEl.textContent = '';
        alertEl.classList.remove('is-visible');
      }

      const name = document.getElementById('profile-name').value.trim();
      const email = state.session.isGoogleOnly
        ? state.session.email
        : document.getElementById('profile-email').value.trim();
      const branch = document.getElementById('profile-branch').value;
      const customBranch = (document.getElementById('profile-branch-other')?.value || '').trim();
      const year = document.getElementById('profile-year').value;
      const branchYear = formatBranchYear(branch, year, customBranch);
      const studentId = document.getElementById('profile-student-id').value.trim();

      let valid = true;
      if (name.length < 2) {
        setModalFieldError('profile-name', 'profile-name-error', 'Enter your full name.');
        valid = false;
      }
      if (!state.session.isGoogleOnly && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
        setModalFieldError('profile-email', 'profile-email-error', 'Enter a valid email address.');
        valid = false;
      }
      if (!branch) {
        setModalFieldError('profile-branch', 'profile-branch-error', 'Select your branch or department.');
        valid = false;
      } else if (branch === 'Other') {
        if (customBranch.length < 2) {
          setModalFieldError(
            'profile-branch-other',
            'profile-branch-other-error',
            'Enter your branch or stream (at least 2 characters).',
          );
          valid = false;
        } else if (customBranch.includes('/')) {
          setModalFieldError(
            'profile-branch-other',
            'profile-branch-other-error',
            'Avoid using "/" in your branch or stream name.',
          );
          valid = false;
        }
      }
      if (!year) {
        setModalFieldError('profile-year', 'profile-year-error', 'Select your study year.');
        valid = false;
      }
      if (!valid) return;

      const saveBtn = document.getElementById('profile-save-btn');
      if (saveBtn) {
        saveBtn.disabled = true;
        saveBtn.textContent = 'Saving...';
      }

      try {
        const result = await updateUserProfile({
          name,
          email,
          branchYear,
          studentId,
          avatarFile: state.pendingAvatarFile,
          removeAvatar: state.pendingAvatarRemove,
        });
        state.session = result.user;
        state.profileEditing = false;
        clearPendingAvatarState();
        render();
        showToast(
          result.emailChangePending
            ? 'Profile saved. Confirm your new email address via the link sent to your inbox.'
            : 'Profile saved.',
          'success',
        );
      } catch (err) {
        if (alertEl) {
          alertEl.textContent = err.message || 'Could not update profile.';
          alertEl.classList.add('is-visible');
        }
        if (saveBtn) {
          saveBtn.disabled = false;
          saveBtn.textContent = 'Save Changes';
        }
      }
    });
  }

  const partnerSubjectSelect = document.getElementById('partner-subject-filter');
  if (partnerSubjectSelect) {
    partnerSubjectSelect.addEventListener('change', (e) => {
      state.filters.partnerSubject = e.target.value;
      state.pages.partners = 1;
      render();
    });
  }

  const resourceSubjectSelect = document.getElementById('resource-subject-filter');
  if (resourceSubjectSelect) {
    resourceSubjectSelect.addEventListener('change', (e) => {
      state.filters.resourceSubject = e.target.value;
      state.pages.resources = 1;
      render();
    });
  }
}

/* --------------------------------------------------------------------------
 * Global Event Listeners & Delegation
 * -------------------------------------------------------------------------- */
document.addEventListener('click', async (e) => {
  // Navigation links & buttons
  const navTrigger = e.target.closest('[data-nav]');
  if (navTrigger) {
    const target = navTrigger.dataset.nav;
    if (VALID_VIEWS.has(target)) {
      e.preventDefault();
      navigateTo(target);
      return;
    }
  }

  // Theme choice buttons inside Profile page
  const themeChoice = e.target.closest('[data-theme-choice]');
  if (themeChoice) {
    handleToggleTheme(themeChoice.dataset.themeChoice);
    showToast(`Switched to ${themeChoice.dataset.themeChoice} mode.`, 'info');
    return;
  }

  // Notice category filter pills
  const noticeFilterBtn = e.target.closest('[data-filter-notice]');
  if (noticeFilterBtn) {
    state.filters.noticeCategory = noticeFilterBtn.dataset.filterNotice;
    state.pages.notices = 1;
    render();
    return;
  }

  // Resource type filter pills
  const resourceTypeBtn = e.target.closest('[data-filter-resource-type]');
  if (resourceTypeBtn) {
    state.filters.resourceType = resourceTypeBtn.dataset.filterResourceType;
    state.pages.resources = 1;
    render();
    return;
  }

  // Pagination controls
  const pageBtn = e.target.closest('[data-page-list]');
  if (pageBtn) {
    if (pageBtn.disabled) return;
    const listKey = pageBtn.dataset.pageList;
    const targetPage = Number(pageBtn.dataset.page);
    if (
      Object.prototype.hasOwnProperty.call(state.pages, listKey) &&
      Number.isInteger(targetPage) &&
      targetPage >= 1 &&
      targetPage !== state.pages[listKey]
    ) {
      state.pages[listKey] = targetPage;
      render();
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }
    return;
  }

  // Delegated actions
  const actionBtn = e.target.closest('[data-action]');
  if (!actionBtn) return;

  const action = actionBtn.dataset.action;
  const id = actionBtn.dataset.id;

  switch (action) {
    case 'open-notice-modal':
      openPostNoticeModal();
      break;
    case 'open-partner-modal':
      openPostPartnerModal();
      break;
    case 'open-resource-modal':
      openShareResourceModal();
      break;
    case 'go-resources':
      navigateTo('resources');
      break;
    case 'edit-profile':
      clearPendingAvatarState();
      state.profileEditing = true;
      render();
      document.getElementById('profile-name')?.focus();
      break;
    case 'cancel-edit-profile':
      clearPendingAvatarState();
      state.profileEditing = false;
      render();
      break;
    case 'remove-avatar':
      clearPendingAvatarState();
      state.pendingAvatarRemove = true;
      render();
      break;
    case 'clear-search':
      clearSearch();
      break;
    case 'toggle-description': {
      const descKey = actionBtn.dataset.descKey;
      const wrap = actionBtn.closest('.item-desc-wrap');
      const body = wrap?.querySelector('.item-card-body');
      if (!descKey || !body) break;
      const willExpand = !state.expandedDescriptions.has(descKey);
      if (willExpand) {
        state.expandedDescriptions.add(descKey);
      } else {
        state.expandedDescriptions.delete(descKey);
      }
      body.classList.toggle('is-clamped', !willExpand);
      body.classList.toggle('is-expanded', willExpand);
      actionBtn.textContent = willExpand ? 'Show less' : 'Read more';
      actionBtn.setAttribute('aria-expanded', String(willExpand));
      break;
    }
    case 'reset-notice-filter':
      state.filters.noticeCategory = 'All';
      state.pages.notices = 1;
      render();
      break;
    case 'reset-partner-filter':
      state.filters.partnerSubject = 'All';
      state.pages.partners = 1;
      render();
      break;
    case 'reset-resource-filter':
      state.filters.resourceSubject = 'All';
      state.filters.resourceType = 'All';
      state.pages.resources = 1;
      render();
      break;
    case 'edit-notice-expiration': {
      const notice = state.notices.find((n) => n.id === id);
      if (notice) openEditExpirationModal({ kind: 'notice', item: notice });
      break;
    }
    case 'edit-partner-expiration': {
      const partner = state.partners.find((p) => p.id === id);
      if (partner) openEditExpirationModal({ kind: 'partner', item: partner });
      break;
    }
    case 'delete-notice':
      openConfirmModal({
        title: 'Delete notice?',
        message: 'This notice will be permanently removed from the notice board.',
        confirmLabel: 'Delete Notice',
        onConfirm: async () => {
          await deleteNotice(id);
          state.notices = await getNotices();
          render();
          showToast('Notice deleted.', 'success');
        },
      });
      break;
    case 'delete-partner':
      openConfirmModal({
        title: 'Delete study request?',
        message: 'This request will be removed from the Study Partners board.',
        confirmLabel: 'Delete Request',
        onConfirm: async () => {
          await deletePartner(id);
          state.partners = await getPartners();
          render();
          showToast('Study request deleted.', 'success');
        },
      });
      break;
    case 'delete-resource':
      openConfirmModal({
        title: 'Delete resource?',
        message: 'This shared resource will be permanently removed.',
        confirmLabel: 'Delete Resource',
        onConfirm: async () => {
          await deleteResource(id);
          state.resources = await getResources();
          render();
          showToast('Resource deleted.', 'success');
        },
      });
      break;
    case 'preview-resource':
      await openPreviewResourceModal(id, actionBtn);
      break;
    case 'download-resource':
      await downloadResourceFile(id, actionBtn);
      break;
    case 'toggle-favorite': {
      if (!id || pendingFavoriteToggles.has(id)) break;
      pendingFavoriteToggles.add(id);
      actionBtn.disabled = true;
      actionBtn.setAttribute('aria-busy', 'true');
      try {
        const updated = await toggleFavorite(id);
        state.resources = await getResources();
        render();
        if (updated) {
          showToast(
            updated.isFavorite ? 'Saved to favourites.' : 'Removed from favourites.',
            'success',
          );
        }
      } catch (err) {
        showToast(err.message || 'Could not update favourite.', 'error');
      } finally {
        pendingFavoriteToggles.delete(id);
        if (actionBtn.isConnected) {
          actionBtn.disabled = false;
          actionBtn.removeAttribute('aria-busy');
        }
      }
      break;
    }
    case 'copy-contact': {
      const contact = actionBtn.dataset.contact || '';
      try {
        await copyToClipboard(contact);
        showToast(`Copied "${contact}" to clipboard.`, 'success');
      } catch {
        showToast('Could not copy contact info. Please copy it manually.', 'error');
      }
      break;
    }
    case 'share-item': {
      const details = getShareDetails(actionBtn.dataset.shareType, id);
      if (!details) {
        showToast('This shared item is no longer available.', 'info');
        break;
      }

      let shared = false;
      if (typeof navigator.share === 'function') {
        try {
          await navigator.share({
            title: details.title,
            text: details.text,
            url: details.url,
          });
          shared = true;
        } catch (err) {
          if (err && err.name === 'AbortError') {
            break;
          }
          // Fall back to clipboard copy on non-abort errors.
        }
      }

      if (!shared) {
        try {
          await copyToClipboard(details.url);
          showToast('Link copied! Share it anywhere.', 'success');
        } catch {
          showToast('Could not copy link. Please try again.', 'error');
        }
      }
      break;
    }
    case 'confirm-clear-data':
      openConfirmModal({
        title: 'Clear your data?',
        message:
          'This removes all notices, study partner requests, and shared resources you posted. Other students’ posts will not be affected.',
        confirmLabel: 'Clear My Data',
        onConfirm: async () => {
          const result = await clearAllData();
          const [notices, partners, resources] = await Promise.all([
            getNotices(),
            getPartners(),
            getResources(),
          ]);
          state.notices = notices;
          state.partners = partners;
          state.resources = resources;
          state.filters = {
            noticeCategory: 'All',
            partnerSubject: 'All',
            resourceSubject: 'All',
            resourceType: 'All',
          };
          state.pages = { notices: 1, partners: 1, resources: 1 };
          state.expandedDescriptions.clear();
          render();
          if (result?.storageCleanupFailed) {
            showToast(
              'Your posts were cleared, but some uploaded files could not be removed from storage.',
              'error',
            );
          } else {
            showToast('Your data has been cleared.', 'success');
          }
        },
      });
      break;
    case 'confirm-delete-account':
      openDeleteAccountModal();
      break;
    default:
      break;
  }
});

// Header Controls
headerThemeToggle.addEventListener('click', () => handleToggleTheme());

sidebarToggleBtn.addEventListener('click', () => {
  state.sidebarCollapsed = !state.sidebarCollapsed;
  sidebar.classList.toggle('is-collapsed', state.sidebarCollapsed);
  sidebarToggleBtn.setAttribute('aria-expanded', String(!state.sidebarCollapsed));
  sidebarToggleBtn.setAttribute(
    'title',
    state.sidebarCollapsed ? 'Expand sidebar' : 'Collapse sidebar'
  );
});

let unsubscribeRealtime = () => {};
let unsubscribeAuth = () => {};

logoutBtn.addEventListener('click', async () => {
  unsubscribeRealtime();
  unsubscribeAuth();
  clearPendingShare();
  try {
    await logoutUser();
  } catch {
    // Redirect even if sign-out network request fails.
  }
  window.location.href = './index.html?signedOut=1';
});

// Global Live Search
globalSearchInput.addEventListener('input', () => {
  const val = globalSearchInput.value;
  state.searchQuery = val;
  state.pages = { notices: 1, partners: 1, resources: 1 };
  globalSearchClear.classList.toggle('hidden', !val.length);

  if (val.trim()) {
    if (state.activeView !== 'search') {
      state.lastNonSearchView = state.activeView;
      state.activeView = 'search';
    }
  } else if (state.activeView === 'search') {
    state.activeView = state.lastNonSearchView || 'dashboard';
  }
  render();
});

globalSearchInput.addEventListener('keydown', (e) => {
  if (e.key === 'Escape' && globalSearchInput.value) {
    e.preventDefault();
    clearSearch();
  }
});

globalSearchClear.addEventListener('click', clearSearch);

// Browser Back/Forward hash routing
window.addEventListener('hashchange', () => {
  const next = getInitialViewFromHash();
  if (!state.searchQuery) {
    state.activeView = next;
    state.lastNonSearchView = next;
    render();
  }
});

// Keep "Read more" visibility accurate across viewport/orientation changes
let resizeSyncTimer = null;
window.addEventListener('resize', () => {
  window.clearTimeout(resizeSyncTimer);
  resizeSyncTimer = window.setTimeout(syncCollapsibleDescriptions, 120);
});

// Escape closes open modal
document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape' && modalRoot.children.length > 0) {
    closeModal();
  }
});

/* --------------------------------------------------------------------------
 * Bootstrap
 * -------------------------------------------------------------------------- */
function applyRealtimeUpdate() {
  if (!state.session) return;
  if (state.profileEditing) {
    syncNavState();
    return;
  }
  render();
}

async function refreshNoticesSafe() {
  try {
    state.notices = await getNotices();
    applyRealtimeUpdate();
  } catch {
    // Keep existing UI state on transient realtime refresh failure.
  }
}

async function refreshPartnersSafe() {
  try {
    state.partners = await getPartners();
    applyRealtimeUpdate();
  } catch {
    // Keep existing UI state on transient realtime refresh failure.
  }
}

async function refreshResourcesSafe() {
  try {
    state.resources = await getResources();
    applyRealtimeUpdate();
  } catch {
    // Keep existing UI state on transient realtime refresh failure.
  }
}

async function init() {
  syncThemeUI(state.theme);

  const urlShareTarget = getShareTargetFromUrl();
  if (!isSupabaseConfigured) {
    if (urlShareTarget) savePendingShare(urlShareTarget);
    window.location.replace('./index.html');
    return;
  }

  const session = await loadCurrentSession();
  if (!session) {
    if (urlShareTarget) savePendingShare(urlShareTarget);
    window.location.replace('./index.html');
    return;
  }

  state.session = session;
  const [notices, partners, resources] = await Promise.all([
    getNotices(),
    getPartners(),
    getResources(),
  ]);
  state.notices = notices;
  state.partners = partners;
  state.resources = resources;

  const activeShareTarget = urlShareTarget || loadPendingShare();
  if (!isProfileComplete(state.session)) {
    if (urlShareTarget) {
      savePendingShare(urlShareTarget);
      scrubShareQueryParams();
    }
    render();
    openCompleteProfileModal();
  } else if (activeShareTarget) {
    clearPendingShare();
    navigateToSharedItem(activeShareTarget);
  } else {
    render();
  }

  // Monitor auth state (handles sign-out in another tab or expired session)
  unsubscribeAuth = onAuthStateChange((event, authSession) => {
    if (event === 'SIGNED_OUT' || !authSession) {
      unsubscribeRealtime();
      window.location.replace('./index.html');
    }
  });

  // Live updates via Supabase Realtime
  unsubscribeRealtime = subscribeToCampusUpdates({
    onNoticesChange: refreshNoticesSafe,
    onPartnersChange: refreshPartnersSafe,
    onResourcesChange: refreshResourcesSafe,
  });

  // Periodically remove posts whose expiration deadline passed while tab stayed open
  const sweepExpiredPosts = () => {
    const nowMs = Date.now();
    const nextNotices = state.notices.filter((n) => isPostUnexpired(n, nowMs));
    const nextPartners = state.partners.filter((p) => isPostUnexpired(p, nowMs));
    if (
      nextNotices.length !== state.notices.length ||
      nextPartners.length !== state.partners.length
    ) {
      state.notices = nextNotices;
      state.partners = nextPartners;
      applyRealtimeUpdate();
    }
  };
  const expirationSweepTimer = window.setInterval(sweepExpiredPosts, 60 * 1000);

  window.addEventListener('beforeunload', () => {
    window.clearInterval(expirationSweepTimer);
    unsubscribeRealtime();
    unsubscribeAuth();
    clearPendingAvatarState();
  });
}

init().catch((err) => {
  console.error('[CampusConnect] Workspace initialization failed:', {
    code: err?.code,
    status: err?.status,
    message: err?.message,
  });
  if (err?.status === 401) {
    const urlShareTarget = getShareTargetFromUrl();
    if (urlShareTarget) savePendingShare(urlShareTarget);
    window.location.replace('./index.html');
    return;
  }
  const isNetworkError = err?.code === 'NETWORK_ERROR';
  const heading = isNetworkError
    ? 'Unable to connect to Supabase'
    : 'Could not load your workspace';
  const message = err?.message || 'Failed to load workspace data. Please refresh and try again.';
  showToast(message, 'error');
  if (mainContent) {
    mainContent.innerHTML = `
      <div class="empty-state">
        <div class="empty-icon">${ICONS.alert}</div>
        <h2 class="empty-title">${escapeHTML(heading)}</h2>
        <p class="empty-desc">${escapeHTML(message)}</p>
        <div style="display: flex; gap: 10px; flex-wrap: wrap; justify-content: center;">
          <button type="button" class="btn btn-primary btn-sm" id="retry-workspace-btn">Try Again</button>
          <button type="button" class="btn btn-secondary btn-sm" id="error-signout-btn">Sign Out</button>
        </div>
      </div>
    `;
    document.getElementById('retry-workspace-btn')?.addEventListener('click', () => {
      window.location.reload();
    });
    document.getElementById('error-signout-btn')?.addEventListener('click', async () => {
      try {
        await logoutUser();
      } catch {
        // Redirect even if sign-out fails.
      }
      window.location.replace('./index.html');
    });
  }
});
