/*
 * Copyright OpenSearch Contributors
 * SPDX-License-Identifier: Apache-2.0
 */

// @ts-expect-error TS7016 TODO(ts-error): fixme
import fetch from 'node-fetch';
import { resolveNodeVersion } from './node_version';

jest.mock('node-fetch', () => jest.fn());
const mockFetch = fetch as unknown as jest.Mock;

const releases = (...versions: string[]) => ({
  ok: true,
  json: async () => versions.map((version) => ({ version: `v${version}` })),
});

describe('resolveNodeVersion', () => {
  const ENGINES = '^26.0.0';

  beforeEach(() => {
    mockFetch.mockReset();
    delete process.env.OSD_NODE_VERSION;
    jest.spyOn(global, 'setTimeout').mockImplementation(((done: () => void) => {
      done();
      return 0;
    }) as any);
  });

  afterEach(() => {
    jest.restoreAllMocks();
    delete process.env.OSD_NODE_VERSION;
  });

  it('uses an exact version without a network call', async () => {
    await expect(resolveNodeVersion('26.13.1', ENGINES)).resolves.toBe('26.13.1');
    await expect(resolveNodeVersion('v26.13.1', ENGINES)).resolves.toBe('26.13.1');
    expect(mockFetch).not.toHaveBeenCalled();
  });

  it('resolves a range to the newest matching release', async () => {
    mockFetch.mockResolvedValue(releases('27.0.0', '26.14.0', '26.13.1', '24.22.3'));
    await expect(resolveNodeVersion('26', ENGINES)).resolves.toBe('26.14.0');
    await expect(resolveNodeVersion('~26.13', ENGINES)).resolves.toBe('26.13.1');
    expect(mockFetch).toHaveBeenCalledWith('https://nodejs.org/dist/index.json');
  });

  it('lets OSD_NODE_VERSION pin the version', async () => {
    process.env.OSD_NODE_VERSION = '26.12.1';
    await expect(resolveNodeVersion('26', ENGINES)).resolves.toBe('26.12.1');
    expect(mockFetch).not.toHaveBeenCalled();
  });

  it('rejects a version outside engines.node', async () => {
    await expect(resolveNodeVersion('24.22.3', ENGINES)).rejects.toThrow(
      'Node.js 24.22.3 (from .node-version) does not satisfy engines.node "^26.0.0"'
    );
    process.env.OSD_NODE_VERSION = '27.0.0';
    await expect(resolveNodeVersion('26', ENGINES)).rejects.toThrow('from OSD_NODE_VERSION');
  });

  it('rejects a spec that is neither a version nor a range', async () => {
    await expect(resolveNodeVersion('lts/*', ENGINES)).rejects.toThrow(
      '.node-version must be a Node.js version or range, found "lts/*"'
    );
  });

  it('fails when no release matches', async () => {
    mockFetch.mockResolvedValue(releases('24.22.3'));
    await expect(resolveNodeVersion('26', ENGINES)).rejects.toThrow(
      'No Node.js release at https://nodejs.org/dist/index.json satisfies "26"'
    );
  });

  it('retries the release list before giving up', async () => {
    mockFetch
      .mockRejectedValueOnce(new Error('ECONNRESET'))
      .mockResolvedValueOnce({ ok: false, status: 503, statusText: 'Service Unavailable' })
      .mockResolvedValueOnce(releases('26.13.1'));
    await expect(resolveNodeVersion('26', ENGINES)).resolves.toBe('26.13.1');
    expect(mockFetch).toHaveBeenCalledTimes(3);

    mockFetch.mockReset().mockRejectedValue(new Error('ENOTFOUND'));
    await expect(resolveNodeVersion('26', ENGINES)).rejects.toThrow(
      'Could not read the Node.js release list from https://nodejs.org/dist/index.json: Error: ENOTFOUND'
    );
  });
});
