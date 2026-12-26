# Monarch Initiative MCP server

Find entities and examine associations between genes, phenotypes and diseases.

Retain the namespace prefix in each identifier. Check the total and any truncation flag before treating the returned page as a complete list.

## Connect a client

Use Node.js 26 or later. Run these commands in the repository directory.

```sh
npm ci
npm test
```

Replace `/absolute/path/to` with the directory that contains your checkout. Add this entry to your client’s Model Context Protocol (MCP) configuration. The client starts the server over standard input and output.

```json
{
  "mcpServers": {
    "monarch": {
      "command": "node",
      "args": [
        "/absolute/path/to/monarch-mcp-server/build/index.js"
      ]
    }
  }
}
```

## Try a request

Select `monarch_data` in your MCP client. Pass this JSON as the tool arguments.

```json
{
  "method": "search",
  "query": "migraine",
  "limit": 1
}
```

## Use with BioClaw

Set `MONARCH_MCP_SERVER_PATH` in BioClaw’s `.env` to the absolute path of this checkout. Run `npm run test:pathways` from BioClaw to check the [whole suite](https://github.com/DanielTillett/bioclaw/blob/main/docs/servers.md). Prepare the other servers in the suite first.

## Operation reference

The server exposes 1 tool and 9 operations.

### `monarch_data`

Pass one of these values in `method`. Use `tools/list` to check the input schema. Each row shows the other fields in one example request. A dash means the example used only `method`.

| Method | Example fields |
| --- | --- |
| `search` | `query`, `limit` |
| `get_entity` | `id` |
| `get_associations` | `id`, `limit` |
| `get_disease_genes` | `disease_id` |
| `get_gene_diseases` | `gene_id` |
| `get_gene_phenotypes` | `gene_id` |
| `get_disease_phenotypes` | `disease_id` |
| `get_phenotype_genes` | `hpo_id` |
| `phenotype_gene_search` | `hpo_ids` |

## Reading the results

The `monarch_data` tool queries the [Monarch API](https://api.monarchinitiative.org/v3/docs). Use `method` to select a lookup. Unfiltered association queries include both directions. Set `limit` between 1 and 100. Multi-phenotype summaries sample up to 100 associations per distinct input and flag truncated results.
