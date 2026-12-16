/**
 * Manifest contract tests.
 *
 * `forge deploy` validates the manifest against Atlassian's schema, and a schema
 * error there costs a deploy cycle. These tests check the same rules locally:
 *
 *   1. the whole manifest validates against `@forge/manifest`'s published JSON
 *      schema (with `app.rovo` removed — see below);
 *   2. `app.rovo` satisfies the documented limits, which the published schema does
 *      not describe yet (Atlassian's own community report: the CLI accepts it,
 *      editors using the published schema do not);
 *   3. every cross-reference resolves: MCP tools → actions, actions → functions,
 *      functions → real exports in `src/index.ts`, modules → existing resources.
 */

import { readFileSync, existsSync } from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';
import Ajv from 'ajv';
import { describe, expect, it } from 'vitest';

const require = createRequire(import.meta.url);
const yaml = require('js-yaml') as typeof import('js-yaml');
const root = path.resolve(__dirname, '..');

function readManifest(): Record<string, any> {
  return yaml.load(readFileSync(path.join(root, 'manifest.yml'), 'utf8')) as Record<string, any>;
}

const manifest = readManifest();
const modules = manifest.modules as Record<string, any[]>;

describe('manifest schema', () => {
  it('validates against the published @forge/manifest schema', () => {
    const schemaPath = require.resolve('@forge/manifest/schema.json');
    const schema = JSON.parse(readFileSync(schemaPath, 'utf8'));
    const ajv = new Ajv({ strict: false, allErrors: true, allowUnionTypes: true });
    const validate = ajv.compile(schema);

    // `app.rovo` is documented (required for rovo:mcp from 2027-01-05) but missing
    // from the published schema, which sets additionalProperties: false. `app.id`
    // is filled in by `forge register`, so validation runs with a placeholder.
    const comparable = JSON.parse(JSON.stringify(manifest));
    delete comparable.app.rovo;
    comparable.app.id = 'ari:cloud:ecosystem::app/00000000-0000-0000-0000-000000000000';

    const valid = validate(comparable);
    expect(validate.errors ?? []).toEqual([]);
    expect(valid).toBe(true);
  });

  it('declares app.rovo within the documented limits', () => {
    const rovo = manifest.app.rovo;
    expect(rovo).toBeTruthy();
    expect(rovo.tag.length).toBeLessThanOrEqual(8);
    expect(rovo.description.length).toBeLessThanOrEqual(100);
    expect((rovo.keywords as string[]).join('').length).toBeLessThanOrEqual(50);
  });

  it('uses a supported Node runtime', () => {
    expect(['nodejs22.x', 'nodejs24.x', 'nodejs26.x']).toContain(manifest.app.runtime.name);
  });
});

describe('modules and cross-references', () => {
  const actionKeys = new Set((modules.action ?? []).map((action) => action.key));
  const functionKeys = new Set((modules.function ?? []).map((entry) => entry.key));

  it('exposes exactly one MCP module with a short name', () => {
    expect(modules['rovo:mcp']).toHaveLength(1);
    const mcp = modules['rovo:mcp'][0];
    expect(mcp.name.length).toBeLessThanOrEqual(30);
    expect(mcp.tools.length).toBeGreaterThan(0);
    expect(mcp.tools.length).toBeLessThanOrEqual(50);
  });

  it('only exposes actions that exist', () => {
    for (const toolKey of modules['rovo:mcp'][0].tools as string[]) {
      expect(actionKeys.has(toolKey)).toBe(true);
    }
  });

  it('defines the four billing actions with the documented shape', () => {
    expect(actionKeys).toEqual(
      new Set(['get-billing-summary', 'list-unbilled-work', 'draft-client-update', 'explain-budget-variance']),
    );

    for (const action of modules.action) {
      expect(action.key).toMatch(/^[a-zA-Z0-9-_]+$/);
      expect(action.key.length).toBeLessThanOrEqual(64);
      expect(action.description.length).toBeLessThanOrEqual(255);
      expect(['GET', 'CREATE', 'UPDATE', 'DELETE', 'TRIGGER']).toContain(action.actionVerb);
      expect(functionKeys.has(action.function)).toBe(true);
      expect(Object.keys(action.inputs ?? {}).length).toBeLessThanOrEqual(10);

      for (const input of Object.values(action.inputs ?? {}) as Array<Record<string, unknown>>) {
        expect(input.title).toBeTruthy();
        expect(['string', 'integer', 'number', 'boolean']).toContain(input.type);
        expect(typeof input.required).toBe('boolean');
        expect(input.description).toBeTruthy();
      }
    }
  });

  it('points every function at a real export of src/index.ts', () => {
    const entry = readFileSync(path.join(root, 'src', 'index.ts'), 'utf8');
    for (const entryPoint of modules.function) {
      const [file, exportName] = String(entryPoint.handler).split('.');
      expect(file).toBe('index');
      expect(entry).toContain(exportName);
    }
  });

  it('renders the project page with UI Kit and an existing resolver', () => {
    const page = modules['jira:projectPage'][0];
    expect(page.render).toBe('native');
    expect(functionKeys.has(page.resolver.function)).toBe(true);
    const resource = (manifest.resources as Array<{ key: string; path: string }>).find((item) => item.key === page.resource);
    expect(resource).toBeTruthy();
    expect(existsSync(path.join(root, resource!.path))).toBe(true);
  });

  it('asks only for the scopes Closebook needs', () => {
    expect(manifest.permissions.scopes).toEqual(['read:jira-work', 'read:jira-user', 'storage:app']);
  });
});
