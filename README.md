# Monarch Initiative MCP server

## Running this fork

Use Node.js 26 or later. Run `npm ci`, then `npm test` to build and run the offline MCP suite. Start the server with `npm start` over stdio.

The `monarch_data` tool queries the [Monarch API](https://api.monarchinitiative.org/v3/docs). Use `method` to select a lookup. Unfiltered association queries include both directions. Set `limit` between 1 and 100. Multi-phenotype summaries sample up to 100 associations per distinct input and flag truncated results.
