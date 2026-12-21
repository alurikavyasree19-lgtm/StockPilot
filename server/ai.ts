import { GoogleGenAI } from '@google/genai';

export interface ProductCopyInput {
  name: string;
  category: string;
  sku?: string;
  priceDollars?: number;
  features?: string;
  targetAudience?: string;
  keywords?: string;
  tone?: string;
}

export interface ProductCopyOutput {
  title: string;
  shortDescription: string;
  detailedDescription: string;
  tags: string[];
  seoKeywords: string[];
}

export interface RestockInsightItem {
  sku: string;
  name: string;
  currentStock: number;
  sold30d: number;
  daysLeft: number | null;
  recommendedReorderQty: number;
}

export interface RestockInsightsOutput {
  summary: string;
  priorities: Array<{
    sku: string;
    action: string;
    rationale: string;
  }>;
}

function getAiClient(): GoogleGenAI {
  const apiKey = (process.env.GEMINI_API_KEY || process.env.AI_API_KEY || '').trim();
  if (!apiKey || apiKey === 'MY_GEMINI_API_KEY' || apiKey === 'your_ai_api_key') {
    const err = new Error('Gemini API key is not configured on the server.');
    (err as Error & { statusCode?: number }).statusCode = 503;
    throw err;
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
  });
}

async function withTimeout<T>(promise: Promise<T>, ms: number, label: string): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([
      promise,
      new Promise<never>((_, reject) => {
        timer = setTimeout(() => {
          const err = new Error(`${label} timed out after ${Math.round(ms / 1000)}s.`);
          (err as Error & { statusCode?: number }).statusCode = 504;
          reject(err);
        }, ms);
      }),
    ]);
  } finally {
    if (timer) clearTimeout(timer);
  }
}

export async function generateProductCopy(input: ProductCopyInput): Promise<ProductCopyOutput> {
  const ai = getAiClient();

  const prompt = [
    `Product name: ${input.name.slice(0, 140)}`,
    `Category: ${input.category.slice(0, 80)}`,
    input.sku ? `SKU: ${input.sku.slice(0, 40)}` : '',
    typeof input.priceDollars === 'number' ? `Price: ₹${input.priceDollars.toFixed(2)}` : '',
    input.features ? `Product features: ${input.features.slice(0, 400)}` : '',
    input.targetAudience ? `Target audience: ${input.targetAudience.slice(0, 160)}` : '',
    input.keywords ? `Optional keywords: ${input.keywords.slice(0, 200)}` : '',
    `Desired tone: ${(input.tone || 'Clear, modern, concise e-commerce copy').slice(0, 100)}`,
  ]
    .filter(Boolean)
    .join('\n');

  const interaction = await withTimeout(
    ai.interactions.create({
      model: 'gemini-4-hydrogen',
      input: prompt,
      system_instruction:
        'You are an e-commerce catalog merchandiser. Return valid JSON containing: a refined product title, a crisp 1-sentence shortDescription (under 140 chars), a detailedDescription (2-4 accurate sentences with zero hype fluff or emojis), 3-6 lowercase hyphenated tags, and 4-6 concise SEO keywords based strictly on the provided details.',
      store: false,
      response_format: {
        type: 'text',
        mime_type: 'application/json',
        schema: {
          type: 'object',
          properties: {
            title: { type: 'string', description: 'Refined product title.' },
            shortDescription: {
              type: 'string',
              description: 'One concise summary sentence for product cards.',
            },
            detailedDescription: {
              type: 'string',
              description: '2 to 4 sentence detailed catalog description.',
            },
            tags: {
              type: 'array',
              items: { type: 'string' },
              description: '3 to 6 lowercase catalog tags.',
            },
            seoKeywords: {
              type: 'array',
              items: { type: 'string' },
              description: '4 to 6 concise SEO search phrases.',
            },
          },
          required: ['title', 'shortDescription', 'detailedDescription', 'tags', 'seoKeywords'],
        },
      },
    }),
    12000,
    'AI product description',
  );

  const rawText = interaction.output_text?.trim();
  if (!rawText) {
    const err = new Error('AI returned an empty response.');
    (err as Error & { statusCode?: number }).statusCode = 502;
    throw err;
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(rawText);
  } catch {
    const err = new Error('AI returned malformed JSON.');
    (err as Error & { statusCode?: number }).statusCode = 502;
    throw err;
  }

  const obj = parsed as Record<string, unknown>;
  if (
    typeof obj.title !== 'string' ||
    !obj.title.trim() ||
    typeof obj.shortDescription !== 'string' ||
    !obj.shortDescription.trim() ||
    typeof obj.detailedDescription !== 'string' ||
    !obj.detailedDescription.trim() ||
    !Array.isArray(obj.tags) ||
    !Array.isArray(obj.seoKeywords)
  ) {
    const err = new Error('AI response was missing required fields.');
    (err as Error & { statusCode?: number }).statusCode = 502;
    throw err;
  }

  const cleanTags = obj.tags
    .filter((t): t is string => typeof t === 'string' && t.trim().length > 0)
    .map((t) => t.trim().toLowerCase().replace(/\s+/g, '-'))
    .slice(0, 6);

  const cleanKeywords = obj.seoKeywords
    .filter((k): k is string => typeof k === 'string' && k.trim().length > 0)
    .map((k) => k.trim().toLowerCase())
    .slice(0, 8);

  return {
    title: obj.title.trim(),
    shortDescription: obj.shortDescription.trim(),
    detailedDescription: obj.detailedDescription.trim(),
    tags: cleanTags,
    seoKeywords: cleanKeywords,
  };
}

export async function generateRestockInsights(
  items: RestockInsightItem[],
): Promise<RestockInsightsOutput> {
  const ai = getAiClient();

  const condensed = items.slice(0, 12).map((item) => ({
    sku: item.sku,
    name: item.name,
    currentStock: item.currentStock,
    sold30d: item.sold30d,
    daysLeft: item.daysLeft,
    recommendedReorderQty: item.recommendedReorderQty,
  }));

  const interaction = await withTimeout(
    ai.interactions.create({
      model: 'gemini-4-hydrogen',
      input: `Analyze these inventory velocity metrics from the past 30 days and return an executive purchasing briefing:\n${JSON.stringify(condensed)}`,
      system_instruction:
        'You are an inventory operations planner. Summarize urgent stock risks in 2 concise sentences and list the top 3-5 SKU reorder actions with brief data-grounded rationale.',
      store: false,
      response_format: {
        type: 'text',
        mime_type: 'application/json',
        schema: {
          type: 'object',
          properties: {
            summary: { type: 'string', description: '2-sentence operational purchasing summary.' },
            priorities: {
              type: 'array',
              items: {
                type: 'object',
                properties: {
                  sku: { type: 'string' },
                  action: { type: 'string' },
                  rationale: { type: 'string' },
                },
                required: ['sku', 'action', 'rationale'],
              },
            },
          },
          required: ['summary', 'priorities'],
        },
      },
    }),
    12000,
    'AI restock briefing',
  );

  const rawText = interaction.output_text?.trim();
  if (!rawText) {
    const err = new Error('AI returned an empty restock briefing.');
    (err as Error & { statusCode?: number }).statusCode = 502;
    throw err;
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(rawText);
  } catch {
    const err = new Error('AI returned malformed JSON.');
    (err as Error & { statusCode?: number }).statusCode = 502;
    throw err;
  }

  const obj = parsed as Record<string, unknown>;
  if (typeof obj.summary !== 'string' || !Array.isArray(obj.priorities)) {
    const err = new Error('AI restock briefing was missing required fields.');
    (err as Error & { statusCode?: number }).statusCode = 502;
    throw err;
  }

  const priorities = obj.priorities
    .filter(
      (p): p is { sku: string; action: string; rationale: string } =>
        Boolean(p) &&
        typeof (p as Record<string, unknown>).sku === 'string' &&
        typeof (p as Record<string, unknown>).action === 'string' &&
        typeof (p as Record<string, unknown>).rationale === 'string',
    )
    .slice(0, 6);

  return {
    summary: obj.summary.trim(),
    priorities,
  };
}
