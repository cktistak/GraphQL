import { signin, extractUserId, loadProfile, SessionError } from './api.js';
import { renderProfile } from './profile.js';

const TOKEN_KEY = 'zone01_token';
const byId = (id) => document.getElementById(id);
const tabs = [...document.querySelectorAll('[role="tab"]')];
const errorMessage = (error) => error instanceof TypeError ? 'Cannot connect to Zone01. Please try again.' : error.message;

async function handleLogin(event) {
  event.preventDefault();
  const identifier = byId('identifier').value.trim();
  const password = byId('password').value;
  const error = byId('error');
  const button = event.currentTarget.querySelector('button');
  error.textContent = '';

  if (!identifier || !password) {
    error.textContent = 'Fill in all fields.';
    return;
  }

  button.disabled = true;
  button.textContent = 'Signing in…';
  try {
    const token = await signin(identifier, password);
    extractUserId(token); // Validate before saving the session.
    localStorage.setItem(TOKEN_KEY, token);
    window.location.replace('profile.html');
  } catch (err) {
    error.textContent = errorMessage(err);
    button.disabled = false;
    button.textContent = 'Sign In';
  }
}

function logout() {
  localStorage.removeItem(TOKEN_KEY);
  window.location.replace('index.html');
}

function activateTab(selectedTab) {
  for (const tab of tabs) {
    const selected = tab === selectedTab;
    tab.setAttribute('aria-selected', selected);
    tab.tabIndex = selected ? 0 : -1;
    byId(tab.getAttribute('aria-controls')).hidden = !selected;
  }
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
  const main = byId('profileMain');
  const message = byId('loadingMessage');
  const retry = byId('retryBtn');
  main.setAttribute('aria-busy', 'true');
  message.textContent = 'Loading your profile…';
  retry.hidden = true;

  try {
    const token = localStorage.getItem(TOKEN_KEY);
    renderProfile(await loadProfile(token, extractUserId(token)));
    byId('loading').hidden = true;
    byId('content').hidden = false;
  } catch (error) {
    if (error instanceof SessionError) return logout();
    message.textContent = errorMessage(error);
    retry.hidden = false;
  } finally {
    main.setAttribute('aria-busy', 'false');
  }
}

document.addEventListener('DOMContentLoaded', () => {
  const loginForm = byId('loginForm');
  if (loginForm) {
    loginForm.addEventListener('submit', handleLogin);
    return;
  }

  byId('logoutBtn').addEventListener('click', logout);
  byId('retryBtn').addEventListener('click', initializeProfile);
  initializeTabs();
  initializeProfile();
});

// If Back restores a cached profile after logging out, leave it.
window.addEventListener('pageshow', (event) => {
  if (event.persisted && byId('logoutBtn') && !localStorage.getItem(TOKEN_KEY)) logout();
});
