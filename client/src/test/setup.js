import '@testing-library/jest-dom/vitest';
import { afterEach } from 'vitest';
import { cleanup, configure } from '@testing-library/react';

// The full suite runs many jsdom files in parallel; under that load a page can
// take over the default 1 s to show what a test waits for, which made a few
// tests fail at random. Give findBy/waitFor more time.
configure({ asyncUtilTimeout: 4000 });

afterEach(() => {
  cleanup();
  localStorage.clear();
});
