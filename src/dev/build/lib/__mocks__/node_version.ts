/*
 * Copyright OpenSearch Contributors
 * SPDX-License-Identifier: Apache-2.0
 */

// Keeps tests that build a `Config` off the network
export const resolveNodeVersion = jest.fn(async () => '26.13.1');
