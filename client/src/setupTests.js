import { configure } from '@testing-library/react';
import '@testing-library/jest-dom/vitest';
import { afterEach, beforeEach, vi } from 'vitest';
import { cleanup } from '@testing-library/react';

// Tests never reach a real API, even if one is running on this computer.
// A test that needs answers calls mockApi() to replace this.
beforeEach(() => {
  vi.stubGlobal('fetch', vi.fn(() => Promise.reject(new TypeError('No API in tests'))));
});

afterEach(() => {
  cleanup();
  localStorage.clear();
  vi.unstubAllGlobals();
});

// Screens are loaded when they are first opened; the map takes longer than the usual second
configure({ asyncUtilTimeout: 4000 });
