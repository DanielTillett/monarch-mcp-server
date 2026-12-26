import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js';

const client = new Client({ name: 'test', version: '1' });
before(async () => {
  await client.connect(
    new StdioClientTransport({
      command: process.execPath,
      args: ['--import', './fixtures/api.js', 'build/index.js'],
    }),
  );
  const { tools } = await client.listTools();
  assert.equal(tools.length, 1);
});
after(() => client.close());

async function call(method, args) {
  const result = await client.callTool({
    name: 'monarch_data',
    arguments: { method, ...args },
  });
  const text = result.content[0].text;
  if (result.isError) throw new Error(text);
  return JSON.parse(text);
}

test('rejects unknown arguments before contacting the service', async () => {
  await assert.rejects(
    call('search', { query: 'test', unknown: true }),
    /additional|unexpected/i,
  );
});

test('includes inbound associations for unfiltered queries', async () => {
  const result = await call('get_associations', { id: 'HP:0000001' });
  assert.equal(result.items[0].object.id, 'HP:0000001');
});
test('applies limits after combining directions', async () => {
  const data = await call('get_disease_phenotypes', {
    disease_id: 'MONDO:1',
    limit: 1,
  });
  assert.equal(data.phenotypes.length, 1);
  assert.equal(data.truncated, true);
  assert.equal(data.returned, 1);
  assert.equal(data.association_totals.as_subject, 150);
  assert.equal(data.total, undefined);
});
test('rejects duplicate inputs, invalid limits and malformed pages', async () => {
  await assert.rejects(
    call('phenotype_gene_search', { hpo_ids: ['HP:1', 'HP:1'] }),
    /duplicate/i,
  );
  await assert.rejects(call('search', { query: 'test', limit: -1 }));
  await assert.rejects(call('search', { query: 'bad' }), /Invalid/);
  await assert.rejects(call('search', { query: 'offline' }), /503/);
});

test('rejects an incomplete first page', async () => {
  await assert.rejects(call('search', { query: 'incomplete' }), /Invalid Monarch/i);
});
