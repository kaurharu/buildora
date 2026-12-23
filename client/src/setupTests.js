import { configure } from '@testing-library/react';
import '@testing-library/jest-dom/vitest';
import { afterEach, beforeEach, vi } from 'vitest';
import { cleanup } from '@testing-library/react';
import { setOnline } from './offline/connection.js';
import { reset } from './offline/outbox.js';
import * as copies from './offline/copies.js';

// Tests never reach a real API, even if one is running on this computer.
// A test that needs answers calls mockApi() to replace this.
beforeEach(() => {
  vi.stubGlobal('fetch', vi.fn(() => Promise.reject(new TypeError('No API in tests'))));
});

afterEach(async () => {
  cleanup();
  setOnline(true);
  await Promise.all([reset(), copies.clear()]);
  localStorage.clear();
  vi.unstubAllGlobals();
});

// Screens are loaded when they are first opened, which takes longer than the usual second on a busy computer
configure({ asyncUtilTimeout: 10_000 });
