import { signin, extractUserId, loadProfile, SessionError } from './api.js';
import { renderHeader, renderSection } from './profile.js';

const TOKEN_KEY = 'zone01_token';
const byId = (id) => document.getElementById(id);
const tabs = [...document.querySelectorAll('[role="tab"]')];
const errorMessage = (error) => error instanceof TypeError ? 'Cannot connect to Zone01. Please try again.' : error.message;
let token = null;
let profileData = null;
let loadingProfile = false;
const renderedTabs = new Set();

async function handleLogin(event) {
  event.preventDefault();
  const identifier = byId('identifier').value.trim();
  const password = byId('password').value;
  const error = byId('error');
  const button = event.currentTarget.querySelector('button');
  if (button.disabled) return;
  error.textContent = '';

  if (!identifier || !password) {
    error.textContent = 'Fill in all fields.';
    return;
  }

  button.disabled = true;
  button.textContent = 'Signing in…';
  try {
    const sessionToken = await signin(identifier, password);
    extractUserId(sessionToken); // Validate before saving the session.
    localStorage.setItem(TOKEN_KEY, sessionToken);
    byId('password').value = '';
    window.location.replace('profile.html');
  } catch (err) {
    error.textContent = errorMessage(err);
  } finally {
    button.disabled = false;
    button.textContent = 'Sign In';
  }
}

function handleLogout() {
  token = null;
  profileData = null;
  renderedTabs.clear();
  byId('content').hidden = true;

  try {
    localStorage.removeItem(TOKEN_KEY);
  } catch {
    // Storage can be disabled; still return to the login page.
  }
  window.location.replace('index.html');
}

function activateTab(selectedTab) {
  for (const tab of tabs) {
    const selected = tab === selectedTab;
    tab.setAttribute('aria-selected', selected);
    tab.tabIndex = selected ? 0 : -1;
    byId(tab.getAttribute('aria-controls')).hidden = !selected;
  }
  const id = selectedTab.getAttribute('aria-controls');
  if (!profileData || renderedTabs.has(id)) return;
  renderSection(id, profileData);
  renderedTabs.add(id);
}

function initializeTabs() {
  tabs.forEach((tab, index) => {
    tab.addEventListener('click', () => activateTab(tab));
    tab.addEventListener('keydown', (event) => {
      const next = {
        ArrowRight: (index + 1) % tabs.length, ArrowLeft: (index + tabs.length - 1) % tabs.length,
        Home: 0, End: tabs.length - 1,
      }[event.key];
      if (next == null) return;
      event.preventDefault();
      activateTab(tabs[next]);
      tabs[next].focus();
    });
  });
}

async function initializeProfile() {
  if (loadingProfile) return;
  loadingProfile = true;
  token = null;
  const loading = byId('loading');
  const message = byId('loadingMessage');
  const retry = byId('retryBtn');
  const content = byId('content');
  const main = byId('profileMain');
  loading.hidden = false;
  message.textContent = 'Loading your profile and learning history…';
  retry.hidden = true;
  main.setAttribute('aria-busy', 'true');
  content.hidden = true;

  try {
    token = localStorage.getItem(TOKEN_KEY);
    const userId = extractUserId(token);
    const data = await loadProfile(token, userId);
    if (!token) return;
    profileData = data;
    renderedTabs.clear();
    renderHeader(data);
    activateTab(tabs.find((tab) => tab.getAttribute('aria-selected') === 'true'));
    loading.hidden = true;
    content.hidden = false;
  } catch (error) {
    if (!token || error instanceof SessionError) {
      handleLogout();
      return;
    }
    message.textContent = errorMessage(error);
    retry.hidden = false;
  } finally {
    loadingProfile = false;
    main.setAttribute('aria-busy', 'false');
  }
}

document.addEventListener('DOMContentLoaded', () => {
  const loginForm = byId('loginForm');
  if (loginForm) {
    loginForm.addEventListener('submit', handleLogin);
    return;
  }

  byId('logoutBtn').addEventListener('click', handleLogout);
  byId('retryBtn').addEventListener('click', initializeProfile);
  initializeTabs();
  initializeProfile();
});

// Recheck the session if the browser restores a cached profile with Back.
window.addEventListener('pageshow', (event) => {
  if (event.persisted && byId('logoutBtn')) initializeProfile();
});
