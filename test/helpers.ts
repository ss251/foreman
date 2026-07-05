/**
 * Shared test fixtures. A minimal ProviderSpec so unit tests exercise the hire
 * path without depending on the real roster's endpoints.
 */
import type { ProviderSpec, ProviderOutput } from '../src/types.ts';

export function testSpec(overrides: Partial<ProviderSpec> = {}): ProviderSpec {
  return {
    id: overrides.id ?? 'test-1',
    name: overrides.name ?? 'Test Provider',
    endpoint: overrides.endpoint ?? 'https://example.test/x402/run',
    method: overrides.method ?? 'POST',
    priceUsd: overrides.priceUsd ?? 0.25,
    buildRequest:
      overrides.buildRequest ??
      ((target: string) => ({ url: 'https://example.test/x402/run', body: { target } })),
    parse:
      overrides.parse ??
      ((raw: unknown): ProviderOutput => ({
        agentId: overrides.id ?? 'test-1',
        summary: `parsed ${JSON.stringify(raw)}`,
        fields: { raw },
        raw,
      })),
  };
}
