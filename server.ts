import 'dotenv/config';
import express, { Request, Response } from 'express';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { GoogleGenAI, ThinkingLevel } from '@google/genai';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;
const CSV_PATH = path.resolve(
  __dirname,
  'public/assets/aistudio/Forge_Oil_and_Gas_Employee_Attrition_c10d79eb.csv'
);

function getAiClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey || apiKey === 'MY_GEMINI_API_KEY') {
    throw new Error(
      'GEMINI_API_KEY is not configured. Please verify your API key in Settings > Secrets.'
    );
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

async function generateWithRetry(
  prompt: string,
  systemInstruction: string
): Promise<string> {
  const ai = getAiClient();
  let lastErr: unknown;

  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      const response = await ai.models.generateContent({
        model: 'gemini-4-hydrogen',
        contents: prompt,
        config: {
          systemInstruction,
          thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
        },
      });
      const text = response.text?.trim();
      if (!text) {
        throw new Error('Empty response returned from Gemini model.');
      }
      return text;
    } catch (err) {
      lastErr = err;
      if (attempt === 0) {
        await new Promise((resolve) => setTimeout(resolve, 600));
      }
    }
  }
  throw lastErr;
}

function formatGeminiError(err: unknown): { status: number; message: string } {
  const msg = err instanceof Error ? err.message : String(err);
  if (msg.includes('GEMINI_API_KEY')) {
    return { status: 400, message: msg };
  }
  if (msg.includes('403') || msg.includes('PERMISSION_DENIED')) {
    return {
      status: 403,
      message:
        'Gemini API access was denied. Please check your GEMINI_API_KEY in Settings > Secrets.',
    };
  }
  if (msg.includes('429') || msg.includes('RESOURCE_EXHAUSTED')) {
    return {
      status: 429,
      message:
        'Gemini API quota exceeded. Please retry shortly or check quota in Settings > Secrets.',
    };
  }
  return {
    status: 500,
    message: `Unable to generate AI insight: ${msg}`,
  };
}

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '2mb' }));

  app.get('/api/health', (_req: Request, res: Response) => {
    res.json({ ok: true });
  });

  app.get('/api/dataset/default', (_req: Request, res: Response) => {
    try {
      if (!fs.existsSync(CSV_PATH)) {
        res.status(404).json({ error: 'Default dataset CSV not found.' });
        return;
      }
      const csvText = fs.readFileSync(CSV_PATH, 'utf8');
      res.type('text/csv').send(csvText);
    } catch (err) {
      res.status(500).json({
        error: err instanceof Error ? err.message : 'Failed to load dataset.',
      });
    }
  });

  app.post('/api/insights/executive', async (req: Request, res: Response) => {
    try {
      const { filters, analytics, topModelDrivers } = req.body ?? {};
      if (!analytics) {
        res.status(400).json({ error: 'Missing analytics payload.' });
        return;
      }

      const systemInstruction = `You are a senior People Analytics advisor to the executive leadership of Forge Oil and Gas (headquartered in Calgary, Alberta, Canada).
Write a crisp, high-impact executive briefing in plain business prose (around 160-220 words, structured into 3 short sections with clear headings: "Workforce Situation", "Key Correlates & Risk Patterns", and "Recommended Supportive Actions").
Critical analytical rules:
- Use ONLY the exact numbers provided in the JSON context. Never invent metrics.
- Explicitly distinguish statistical association from causation (observational data shows correlation, not guaranteed causal proof).
- Emphasize supportive retention strategies (workload balance, overtime relief, leadership coaching, career progression) rather than punitive actions.
- Avoid markdown code blocks or emojis.`;

      const prompt = `Summarize the current workforce analytics slice for Forge Oil and Gas as of 1 December 2026.

Active Filters: ${JSON.stringify(filters)}
Key Metrics:
- Active Employees: ${analytics.totalActiveEmployees}
- Recent Exits (Nov 2026): ${analytics.recentExitsCount}
- Historical 90-day Attrition Rate (eligible n=${analytics.eligibleHistoricalCount}): ${Number(analytics.historicalAttritionRatePct).toFixed(1)}%
- Average Job Satisfaction (current): ${Number(analytics.avgSatisfaction).toFixed(2)} / 5
- Average Monthly Overtime (current): ${Number(analytics.avgOvertimeHours).toFixed(1)} hours
- Model-Expected Departures (Next 90 Days): ${Number(analytics.expectedDepartures90).toFixed(1)} (95% CI: ${Number(analytics.expectedDepartures90Ci?.[0] ?? 0).toFixed(1)} - ${Number(analytics.expectedDepartures90Ci?.[1] ?? 0).toFixed(1)})
- Estimated Replacement Exposure: CAD $${Math.round(analytics.estimatedReplacementCostCad).toLocaleString()}

Top Departmental Attrition Rates (Historical): ${JSON.stringify((analytics.departmentAttrition ?? []).slice(0, 5))}
Retention Factor Comparisons (Stayed vs Resigned): ${JSON.stringify(analytics.retentionFactors ?? [])}
Top Logistic Model Drivers: ${JSON.stringify(topModelDrivers ?? [])}`;

      const summary = await generateWithRetry(prompt, systemInstruction);
      res.json({ summary });
    } catch (err) {
      const { status, message } = formatGeminiError(err);
      res.status(status).json({ error: message });
    }
  });

  app.post('/api/insights/simulator', async (req: Request, res: Response) => {
    try {
      const { profile, prediction } = req.body ?? {};
      if (!profile || !prediction) {
        res.status(400).json({ error: 'Missing profile or prediction payload.' });
        return;
      }

      const systemInstruction = `You are a People Analytics specialist at Forge Oil and Gas in Calgary, Alberta.
Explain the hypothetical employee attrition simulation result in clear, empathetic, plain business language (140-190 words).
Rules:
- State clearly that this is a hypothetical profile simulation for retention planning, not a deterministic forecast or individual employee ranking.
- Reference the exact 30/60/90-day probabilities, retention outlook, likely risk window, and top contributing workplace factors provided.
- Recommend 2-3 constructive, supportive workplace interventions tailored to the profile.
- Distinguish association from causation.`;

      const prompt = `Explain this hypothetical employee profile prediction for Forge Oil and Gas:

Hypothetical Profile:
- Department / Role: ${profile.Department} — ${profile.Job_Role}
- Location / Arrangement / Shift: ${profile.Work_Location}, ${profile.Work_Arrangement}, ${profile.Shift_Pattern} shift
- Tenure: ${profile.Tenure_Months} months | Salary: CAD $${Number(profile.Annual_Salary_CAD).toLocaleString()}
- Monthly Overtime: ${profile.Overtime_Hours_Last_30_Days} hrs | Workload: ${profile.Workload_Score}/5 | Job Satisfaction: ${profile.Job_Satisfaction_Score}/5
- Work-Life Balance: ${profile.Work_Life_Balance_Score}/5 | Manager Support: ${profile.Manager_Support_Score}/5 | Engagement: ${profile.Engagement_Score}/100
- Months Since Promotion: ${profile.Months_Since_Last_Promotion} | Training (90d): ${profile.Training_Hours_Last_90_Days} hrs

Model Output:
- 30-Day Resignation Probability: ${prediction.p30 ? (prediction.p30.probability * 100).toFixed(1) + '%' : 'N/A'}
- 60-Day Resignation Probability: ${prediction.p60 ? (prediction.p60.probability * 100).toFixed(1) + '%' : 'N/A'}
- 90-Day Resignation Probability: ${(prediction.p90.probability * 100).toFixed(1)}% (95% CI: ${(prediction.p90.ciLow * 100).toFixed(1)}% - ${(prediction.p90.ciHigh * 100).toFixed(1)}%)
- 90-Day Retention Probability: ${(prediction.retentionProbability90 * 100).toFixed(1)}%
- Most Likely Resignation Window: ${prediction.mostLikelyWindow}
- Top Influencing Factors: ${JSON.stringify(prediction.topFactors)}
- Rule-Based Retention Recommendations: ${JSON.stringify(prediction.recommendations)}`;

      const explanation = await generateWithRetry(prompt, systemInstruction);
      res.json({ explanation });
    } catch (err) {
      const { status, message } = formatGeminiError(err);
      res.status(status).json({ error: message });
    }
  });

  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req: Request, res: Response) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Forge Workforce Intelligence server running on http://0.0.0.0:${PORT}`);
  });
}

startServer();
