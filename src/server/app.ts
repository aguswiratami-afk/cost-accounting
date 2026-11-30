import express, { type NextFunction, type Request, type Response } from 'express';
import { GoogleGenAI, Type } from '@google/genai';
import { z } from 'zod';
import { hasPermission, ROLE_DEFINITIONS } from '../lib/rbac.ts';
import type { RoleCode } from '../types/domain.ts';
import { checkAuthRateLimit } from './apiAuth.ts';
import { createApiV1Router } from './apiV1Router.ts';

const AnalyzeRequestSchema = z.object({
  module: z.enum(['BUDGET_ASSISTANT', 'AI_ANALYST', 'COST_DETECTIVE', 'STRATEGIC_INSIGHT']),
  question: z.string().trim().min(2).max(2000),
  roleCode: z.string().trim().min(2),
  organizationId: z.string().trim().min(1),
  dataPeriod: z.string().trim().min(1),
  contextPayload: z.record(z.string(), z.unknown()),
});

const StructuredAiResponseSchema = {
  type: Type.OBJECT,
  properties: {
    summary: { type: Type.STRING, description: 'Concise executive summary grounded strictly in observed data.' },
    findings: {
      type: Type.ARRAY,
      items: {
        type: Type.OBJECT,
        properties: {
          title: { type: Type.STRING },
          detail: { type: Type.STRING },
          evidenceType: { type: Type.STRING },
        },
        required: ['title', 'detail', 'evidenceType'],
      },
    },
    evidence: { type: Type.ARRAY, items: { type: Type.STRING } },
    financial_impact: { type: Type.STRING },
    root_causes: { type: Type.ARRAY, items: { type: Type.STRING } },
    risks: { type: Type.ARRAY, items: { type: Type.STRING } },
    recommendations: { type: Type.ARRAY, items: { type: Type.STRING } },
    action_plan: {
      type: Type.ARRAY,
      items: {
        type: Type.OBJECT,
        properties: {
          action: { type: Type.STRING },
          ownerRole: { type: Type.STRING },
          priority: { type: Type.STRING },
        },
        required: ['action', 'ownerRole', 'priority'],
      },
    },
    confidence: { type: Type.STRING },
    limitations: { type: Type.ARRAY, items: { type: Type.STRING } },
    data_period: { type: Type.STRING },
    generated_at: { type: Type.STRING },
  },
  required: [
    'summary',
    'findings',
    'evidence',
    'financial_impact',
    'root_causes',
    'risks',
    'recommendations',
    'action_plan',
    'confidence',
    'limitations',
    'data_period',
    'generated_at',
  ],
};

function createGeminiClient(): GoogleGenAI | null {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey || apiKey === 'MY_GEMINI_API_KEY') return null;
  return new GoogleGenAI({ apiKey, httpOptions: { headers: { 'User-Agent': 'aistudio-build' } } });
}

export function createApiApp() {
  const app = express();
  app.set('trust proxy', 1);
  app.disable('x-powered-by');
  app.use(express.json({ limit: '1mb' }));

  app.use((_req: Request, res: Response, next: NextFunction) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=()');
    next();
  });

  app.use('/api', (_req: Request, res: Response, next: NextFunction) => {
    res.setHeader('Cache-Control', 'no-store');
    next();
  });

  app.get('/api/health', (_req: Request, res: Response) => {
    res.setHeader('Cache-Control', 'no-store');
    res.json({
      ok: true,
      status: 'ACTIVE',
      service: 'cost-intelligence-os',
      apiVersion: 'v1',
      openApiSpec: '/api/v1/openapi.json',
      aiConfigured: Boolean(process.env.GEMINI_API_KEY && process.env.GEMINI_API_KEY !== 'MY_GEMINI_API_KEY'),
      timestamp: new Date().toISOString(),
    });
  });

  app.use('/api/v1', createApiV1Router());

  app.post('/api/ai/analyze', async (req: Request, res: Response) => {
    const clientIp = req.ip || 'unknown';
    if (!checkAuthRateLimit(`ai:${clientIp}`)) {
      res.status(429).json({ ok: false, code: 'RATE_LIMITED', message: 'Terlalu banyak permintaan analisis AI.' });
      return;
    }

    const parsed = AnalyzeRequestSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({
        code: 'AI_VALIDATION_ERROR',
        message: 'Permintaan analisis AI tidak valid.',
        details: parsed.error.issues.map((issue) => issue.message),
      });
      return;
    }

    const { module, question, roleCode, organizationId, dataPeriod, contextPayload } = parsed.data;
    if (!Object.prototype.hasOwnProperty.call(ROLE_DEFINITIONS, roleCode) ||
        !hasPermission(roleCode as RoleCode, 'ai:query')) {
      res.status(403).json({
        code: 'AUTHZ_AI_DENIED',
        message: `Role "${roleCode}" tidak memiliki izin "ai:query" untuk menjalankan AI Analyst.`,
      });
      return;
    }

    const ai = createGeminiClient();
    if (!ai) {
      res.status(503).json({
        code: 'GEMINI_KEY_MISSING',
        message: 'GEMINI_API_KEY belum tersedia di Settings > Secrets server.',
      });
      return;
    }

    const systemInstruction = [
      'You are the Enterprise Financial & Cost Intelligence Analyst inside Cost Intelligence OS.',
      'ONLY cite numbers, currencies, accounts, variances, KPIs, and benchmarks present in the provided JSON context.',
      'Never fabricate financial numbers or claim correlation equals causation.',
      'State missing data in limitations and lower confidence.',
      'Answer in clear executive-grade Indonesian.',
    ].join('\n');

    const prompt = [
      `Module: ${module}`,
      `Organization: ${organizationId}`,
      `Data Period: ${dataPeriod}`,
      `User Question: ${question}`,
      '',
      JSON.stringify(contextPayload, null, 2),
    ].join('\n');

    try {
      const response = await ai.models.generateContent({
        model: 'gemini-4-hydrogen',
        contents: prompt,
        config: {
          systemInstruction,
          responseMimeType: 'application/json',
          responseSchema: StructuredAiResponseSchema,
        },
      });
      const rawText = (response.text ?? '').trim();
      if (!rawText) {
        res.status(502).json({ code: 'AI_EMPTY_RESPONSE', message: 'Model AI mengembalikan respons kosong.' });
        return;
      }
      const structured = JSON.parse(rawText) as Record<string, unknown>;
      structured.data_period = structured.data_period || dataPeriod;
      structured.generated_at = new Date().toISOString();
      structured.model_name = 'gemini-4-hydrogen';
      res.json({ ok: true, result: structured });
    } catch (err: unknown) {
      const status =
        typeof err === 'object' && err !== null && 'status' in err && typeof err.status === 'number'
          ? err.status
          : 502;
      const errMsg = err instanceof Error ? err.message : 'Upstream Gemini API error';
      res.status(status >= 400 && status < 600 ? status : 502).json({
        code: 'AI_UPSTREAM_ERROR',
        message: `Gagal memproses analisis AI: ${errMsg}`,
      });
    }
  });

  app.use((err: unknown, _req: Request, res: Response, _next: NextFunction) => {
    if (err instanceof SyntaxError && 'status' in err && (err as { status?: number }).status === 400) {
      res.status(400).json({ ok: false, code: 'VAL_INVALID_JSON', message: 'Payload JSON tidak valid.' });
      return;
    }
    const status =
      typeof err === 'object' && err !== null && 'status' in err && typeof (err as { status?: unknown }).status === 'number'
        ? (err as { status: number }).status
        : 500;
    res.status(status >= 400 && status < 600 ? status : 500).json({
      ok: false,
      code: 'INTERNAL_SERVER_ERROR',
      message: process.env.NODE_ENV === 'production'
        ? 'Terjadi kesalahan internal pada server.'
        : err instanceof Error
          ? err.message
          : 'Unexpected server error',
    });
  });

  return app;
}
