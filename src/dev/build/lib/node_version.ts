/*
 * Copyright OpenSearch Contributors
 * SPDX-License-Identifier: Apache-2.0
 */

// @ts-expect-error TS7016 TODO(ts-error): fixme
import fetch from 'node-fetch';
import semver from 'semver';

const RELEASES_URL = 'https://nodejs.org/dist/index.json';
const ATTEMPTS = 3;

/**
 * Turns the `.node-version` spec into the exact Node.js version to bundle.
 *
 * - `OSD_NODE_VERSION` (an exact version) wins, so a release can be rebuilt with the runtime
 *   its release candidate was tested on.
 * - An exact spec (`26.13.1`) is used as is.
 * - Anything else (`26`, `^26.1`) resolves to the newest stable release that satisfies it.
 *
 * The result must also satisfy `engines.node`, which is what OSD checks at startup.
 */
export async function resolveNodeVersion(spec: string, enginesRange: string): Promise<string> {
  const override = process.env.OSD_NODE_VERSION?.trim();
  const requested = override || spec;
  const source = override ? 'OSD_NODE_VERSION' : '.node-version';

  const version = semver.valid(requested)
    ? semver.clean(requested)!
    : await resolveNewest(requested, source);

  if (!semver.satisfies(version, enginesRange)) {
    throw new Error(
      `Node.js ${version} (from ${source}) does not satisfy engines.node "${enginesRange}" in package.json`
    );
  }
  return version;
}

async function resolveNewest(range: string, source: string) {
  if (!semver.validRange(range)) {
    throw new Error(`${source} must be a Node.js version or range, found "${range}"`);
  }

  const releases = await fetchReleases();
  const newest = semver.maxSatisfying(releases, range);
  if (!newest) {
    throw new Error(`No Node.js release at ${RELEASES_URL} satisfies "${range}" (from ${source})`);
  }
  return newest;
}

async function fetchReleases(): Promise<string[]> {
  let lastError: unknown;
  for (let attempt = 1; attempt <= ATTEMPTS; attempt++) {
    try {
      const response = await fetch(RELEASES_URL);
      if (!response.ok) {
        throw new Error(`${response.status} ${response.statusText}`);
      }
      const list: Array<{ version: string }> = await response.json();
      return list.map(({ version }) => version.replace(/^v/, ''));
    } catch (error) {
      lastError = error;
      if (attempt < ATTEMPTS) {
        await new Promise((done) => setTimeout(done, 1000 * attempt));
      }
    }
  }
  throw new Error(`Could not read the Node.js release list from ${RELEASES_URL}: ${lastError}`);
}
