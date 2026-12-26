import { describe, expect, it } from 'vitest';
import { createLatestRequest } from '../latest-request';

describe('latest request controller', () => {
  it('aborts the previous request and marks it stale', () => {
    const latest = createLatestRequest();
    const first = latest.begin();
    const second = latest.begin();

    expect(first.signal.aborted).toBe(true);
    expect(first.isCurrent()).toBe(false);
    expect(second.signal.aborted).toBe(false);
    expect(second.isCurrent()).toBe(true);
  });

  it('cancels the in-flight request and makes it stale', () => {
    const latest = createLatestRequest();
    const request = latest.begin();

    latest.cancel();

    expect(request.signal.aborted).toBe(true);
    expect(request.isCurrent()).toBe(false);
  });
});
