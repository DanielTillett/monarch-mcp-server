#!/usr/bin/env node
/**
 * Monarch Initiative MCP Server
 * Single-tool server providing access to the Monarch knowledge graph
 * for diseases, genes, phenotypes, and their associations.
 */
import { AjvJsonSchemaValidator } from '@modelcontextprotocol/sdk/validation/ajv';
import { Server } from '@modelcontextprotocol/sdk/server/index.js';
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import { CallToolRequestSchema, ListToolsRequestSchema, } from '@modelcontextprotocol/sdk/types.js';
import axios from 'axios';
// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------
function txt(data) {
    return {
        content: [{ type: 'text', text: JSON.stringify(data, null, 2) }],
    };
}
function err(msg) {
    return {
        content: [{ type: 'text', text: JSON.stringify({ error: msg }) }],
        isError: true,
    };
}
// ---------------------------------------------------------------------------
// API client
// ---------------------------------------------------------------------------
const BASE_URL = 'https://api-v3.monarchinitiative.org/v3/api';
const api = axios.create({
    baseURL: BASE_URL,
    timeout: 30000,
    headers: {
        'Content-Type': 'application/json',
        Accept: 'application/json',
        'User-Agent': 'Monarch-MCP-Server/1.0.0',
    },
});
// ---------------------------------------------------------------------------
// Method handlers
// ---------------------------------------------------------------------------
api.interceptors.response.use((response) => {
    const data = response.data;
    if (response.config.url?.startsWith('/entity/')) {
        if (typeof data?.id !== 'string')
            throw new Error('Invalid Monarch entity response');
    }
    else if (!Number.isInteger(data?.total) ||
        !Array.isArray(data.items) ||
        (data.total > 0 && !data.items.length) ||
        data.items.some((item) => response.config.url === '/search'
            ? !item?.id
            : !item?.subject || !item?.object)) {
        throw new Error('Invalid Monarch result page');
    }
    return response;
});
async function search(args) {
    const query = args.query;
    if (!query)
        return err('query is required');
    const params = { q: query };
    if (args.category)
        params.category = args.category;
    params.limit = args.limit || 20;
    const res = await api.get('/search', { params });
    const data = res.data;
    return txt({
        total: data.total,
        limit: data.limit,
        items: (data.items || []).map((item) => ({
            id: item.id,
            name: item.name,
            category: item.category,
            description: item.description,
        })),
    });
}
async function getEntity(args) {
    const id = args.id;
    if (!id)
        return err('id is required');
    const res = await api.get(`/entity/${encodeURIComponent(id)}`);
    const d = res.data;
    return txt({
        id: d.id,
        name: d.name,
        category: d.category,
        description: d.description,
        xref: d.xref,
        provided_by: d.provided_by,
        symbol: d.symbol,
        synonym: d.synonym,
    });
}
function formatAssociationItems(items) {
    return items.map((a) => ({
        subject: { id: a.subject, label: a.subject_label },
        object: { id: a.object, label: a.object_label },
        predicate: a.predicate,
        subject_category: a.subject_category,
        object_category: a.object_category,
        subject_taxon: a.subject_taxon,
        subject_taxon_label: a.subject_taxon_label,
    }));
}
async function getAssociations(args) {
    const id = args.id;
    if (!id)
        return err('id is required');
    const params = {
        limit: args.limit || 20,
    };
    if (args.category) {
        params.subject = id;
        params.object_category = args.category;
    }
    else {
        params.entity = id;
    }
    const res = await api.get('/association', { params });
    const data = res.data;
    return txt({
        total: data.total,
        limit: data.limit,
        items: formatAssociationItems(data.items || []),
    });
}
async function getDiseaseGenes(args) {
    const diseaseId = args.disease_id;
    if (!diseaseId)
        return err('disease_id is required');
    const limit = args.limit || 20;
    const res = await api.get('/association', {
        params: {
            object: diseaseId,
            subject_category: 'biolink:Gene',
            limit,
        },
    });
    const data = res.data;
    return txt({
        disease_id: diseaseId,
        total: data.total,
        limit: data.limit,
        genes: (data.items || []).map((a) => ({
            gene_id: a.subject,
            gene_label: a.subject_label,
            predicate: a.predicate,
            taxon: a.subject_taxon_label,
        })),
    });
}
async function getGeneDiseases(args) {
    const geneId = args.gene_id;
    if (!geneId)
        return err('gene_id is required');
    const limit = args.limit || 20;
    const res = await api.get('/association', {
        params: {
            subject: geneId,
            object_category: 'biolink:Disease',
            limit,
        },
    });
    const data = res.data;
    return txt({
        gene_id: geneId,
        total: data.total,
        limit: data.limit,
        diseases: (data.items || []).map((a) => ({
            disease_id: a.object,
            disease_label: a.object_label,
            predicate: a.predicate,
        })),
    });
}
async function getGenePhenotypes(args) {
    const geneId = args.gene_id;
    if (!geneId)
        return err('gene_id is required');
    const limit = args.limit || 20;
    const res = await api.get('/association', {
        params: {
            subject: geneId,
            object_category: 'biolink:PhenotypicFeature',
            limit,
        },
    });
    const data = res.data;
    return txt({
        gene_id: geneId,
        total: data.total,
        limit: data.limit,
        phenotypes: (data.items || []).map((a) => ({
            phenotype_id: a.object,
            phenotype_label: a.object_label,
            predicate: a.predicate,
        })),
    });
}
async function getDiseasePhenotypes(args) {
    const diseaseId = args.disease_id;
    if (!diseaseId)
        return err('disease_id is required');
    const limit = args.limit || 20;
    // Try both directions: disease as object with phenotype subjects, and disease as subject with phenotype objects
    const [res1, res2] = await Promise.all([
        api.get('/association', {
            params: {
                object: diseaseId,
                subject_category: 'biolink:PhenotypicFeature',
                limit,
            },
        }),
        api.get('/association', {
            params: {
                subject: diseaseId,
                object_category: 'biolink:PhenotypicFeature',
                limit,
            },
        }),
    ]);
    const phenotypes1 = (res1.data.items || []).map((a) => ({
        phenotype_id: a.subject,
        phenotype_label: a.subject_label,
        predicate: a.predicate,
    }));
    const phenotypes2 = (res2.data.items || []).map((a) => ({
        phenotype_id: a.object,
        phenotype_label: a.object_label,
        predicate: a.predicate,
    }));
    // Deduplicate by phenotype_id
    const seen = new Set();
    const allPhenotypes = [];
    for (const p of [...phenotypes1, ...phenotypes2]) {
        if (!seen.has(p.phenotype_id)) {
            seen.add(p.phenotype_id);
            allPhenotypes.push(p);
        }
    }
    return txt({
        disease_id: diseaseId,
        returned: Math.min(limit, allPhenotypes.length),
        association_totals: {
            as_object: res1.data.total,
            as_subject: res2.data.total,
        },
        phenotypes: allPhenotypes.slice(0, limit),
        truncated: allPhenotypes.length > limit ||
            res1.data.total > res1.data.items.length ||
            res2.data.total > res2.data.items.length,
    });
}
async function getPhenotypeGenes(args) {
    const hpoId = args.hpo_id;
    if (!hpoId)
        return err('hpo_id is required');
    const limit = args.limit || 20;
    const res = await api.get('/association', {
        params: {
            object: hpoId,
            subject_category: 'biolink:Gene',
            limit,
        },
    });
    const data = res.data;
    return txt({
        hpo_id: hpoId,
        total: data.total,
        limit: data.limit,
        genes: (data.items || []).map((a) => ({
            gene_id: a.subject,
            gene_label: a.subject_label,
            predicate: a.predicate,
            taxon: a.subject_taxon_label,
        })),
    });
}
async function phenotypeGeneSearch(args) {
    const hpoIds = args.hpo_ids;
    if (!hpoIds || hpoIds.length === 0)
        return err('hpo_ids array is required');
    if (hpoIds.length > 10)
        return err('Maximum 10 HPO IDs to avoid timeouts');
    const limit = args.limit || 20;
    // For each HPO term, fetch associated genes
    const geneMatchCount = new Map();
    const results = await Promise.all(hpoIds.map(async (hpoId) => {
        const res = await api.get('/association', {
            params: {
                object: hpoId,
                subject_category: 'biolink:Gene',
                limit: 100, // fetch more to get good coverage
            },
        });
        return {
            hpoId,
            items: res.data.items,
            truncated: res.data.total > res.data.items.length,
        };
    }));
    for (const { hpoId, items } of results) {
        for (const a of items) {
            const geneId = a.subject;
            const existing = geneMatchCount.get(geneId);
            if (existing) {
                if (!existing.matched_phenotypes.includes(hpoId)) {
                    existing.count++;
                    existing.matched_phenotypes.push(hpoId);
                }
            }
            else {
                geneMatchCount.set(geneId, {
                    label: a.subject_label,
                    count: 1,
                    matched_phenotypes: [hpoId],
                });
            }
        }
    }
    // Sort by match count descending
    const ranked = Array.from(geneMatchCount.entries())
        .map(([geneId, info]) => ({
        gene_id: geneId,
        gene_label: info.label,
        matched_phenotype_count: info.count,
        total_input_phenotypes: hpoIds.length,
        match_ratio: Math.round((info.count / hpoIds.length) * 1000) / 1000,
        matched_phenotypes: info.matched_phenotypes,
    }))
        .sort((a, b) => b.matched_phenotype_count - a.matched_phenotype_count)
        .slice(0, limit);
    return txt({
        input_hpo_ids: hpoIds,
        total_candidate_genes: geneMatchCount.size,
        top_candidates: ranked,
        truncated: results.some((result) => result.truncated) || geneMatchCount.size > limit,
    });
}
// ---------------------------------------------------------------------------
// Server setup
// ---------------------------------------------------------------------------
const METHODS = [
    'search',
    'get_entity',
    'get_associations',
    'get_disease_genes',
    'get_gene_diseases',
    'get_gene_phenotypes',
    'get_disease_phenotypes',
    'get_phenotype_genes',
    'phenotype_gene_search',
];
const server = new Server({ name: 'monarch-server', version: '1.0.0' }, { capabilities: { tools: {} } });
const catalog = {
    tools: [
        {
            name: 'monarch_data',
            description: 'Query the Monarch Initiative knowledge graph for disease-gene-phenotype associations. Search entities, look up genes for diseases, find phenotypes, and rank candidate genes by matching HPO phenotypes (rare disease gene finder).',
            inputSchema: {
                type: 'object',
                additionalProperties: false,
                properties: {
                    method: {
                        type: 'string',
                        pattern: '\\S',
                        enum: METHODS,
                        description: [
                            'search - Full text search for entities (genes, diseases, phenotypes)',
                            'get_entity - Get entity details by ID (HP:, MONDO:, HGNC:, etc.)',
                            'get_associations - Get associations for an entity',
                            'get_disease_genes - Find genes associated with a disease',
                            'get_gene_diseases - Find diseases associated with a gene',
                            'get_gene_phenotypes - Get phenotypes for a gene',
                            'get_disease_phenotypes - Get HPO phenotypes for a disease',
                            'get_phenotype_genes - Find genes associated with an HPO phenotype',
                            'phenotype_gene_search - Rank candidate genes by matching multiple HPO phenotypes (rare disease gene finder)',
                        ].join('\n'),
                    },
                    query: {
                        type: 'string',
                        pattern: '\\S',
                        description: 'Search text for the search method.',
                    },
                    id: {
                        type: 'string',
                        pattern: '\\S',
                        description: 'Entity ID (HP:0001250, MONDO:0007739, HGNC:1100, etc.) for get_entity and get_associations.',
                    },
                    disease_id: {
                        type: 'string',
                        pattern: '\\S',
                        description: 'Disease ID (MONDO: or OMIM:) for get_disease_genes and get_disease_phenotypes.',
                    },
                    gene_id: {
                        type: 'string',
                        pattern: '\\S',
                        description: 'Gene ID (HGNC: or NCBIGene:) for get_gene_diseases and get_gene_phenotypes.',
                    },
                    hpo_id: {
                        type: 'string',
                        pattern: '\\S',
                        description: 'HPO term ID (HP:) for get_phenotype_genes.',
                    },
                    hpo_ids: {
                        type: 'array',
                        minItems: 1,
                        maxItems: 10,
                        uniqueItems: true,
                        items: { type: 'string', pattern: '\\S' },
                        description: 'Array of HPO IDs for phenotype_gene_search (max 10).',
                    },
                    category: {
                        type: 'string',
                        pattern: '\\S',
                        description: 'Entity category filter for search (e.g., biolink:Gene, biolink:Disease, biolink:PhenotypicFeature).',
                    },
                    limit: {
                        type: 'integer',
                        minimum: 1,
                        maximum: 100,
                        description: 'Max results (default: 20).',
                    },
                },
                required: ['method'],
            },
        },
    ],
};
const ajv = new AjvJsonSchemaValidator();
const validators = new Map(catalog.tools.map((tool) => [tool.name, ajv.getValidator(tool.inputSchema)]));
server.setRequestHandler(ListToolsRequestSchema, async () => catalog);
server.setRequestHandler(CallToolRequestSchema, async (request) => {
    if (request.params.name !== 'monarch_data') {
        return err(`Unknown tool: ${request.params.name}`);
    }
    const args = (request.params.arguments ?? {});
    const check = validators.get(request.params.name)(args);
    if (!check.valid)
        return err(check.errorMessage);
    if (args.id === '.' || args.id === '..')
        return err('Invalid entity ID');
    const method = args.method;
    try {
        switch (method) {
            case 'search':
                return await search(args);
            case 'get_entity':
                return await getEntity(args);
            case 'get_associations':
                return await getAssociations(args);
            case 'get_disease_genes':
                return await getDiseaseGenes(args);
            case 'get_gene_diseases':
                return await getGeneDiseases(args);
            case 'get_gene_phenotypes':
                return await getGenePhenotypes(args);
            case 'get_disease_phenotypes':
                return await getDiseasePhenotypes(args);
            case 'get_phenotype_genes':
                return await getPhenotypeGenes(args);
            case 'phenotype_gene_search':
                return await phenotypeGeneSearch(args);
            default:
                return err(`Unknown method: ${method}. Valid: ${METHODS.join(', ')}`);
        }
    }
    catch (e) {
        const axErr = e;
        if (axErr.response) {
            return err(`Monarch API ${axErr.response.status}: ${axErr.response.statusText}`);
        }
        return err(e instanceof Error ? e.message : String(e));
    }
});
async function main() {
    const transport = new StdioServerTransport();
    await server.connect(transport);
    console.error('Monarch Initiative MCP Server running on stdio');
}
main().catch((e) => {
    console.error('Server error:', e);
    process.exit(1);
});
