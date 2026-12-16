import AsyncStorage from '@react-native-async-storage/async-storage';
import * as FileSystem from 'expo-file-system/legacy';
import { Platform } from 'react-native';
import { checkIsOnline } from './offlineSync';

export type ScanWasteCategory = 'General' | 'Mixed' | 'Hazardous' | 'Clinical' | 'ResidualPotential' | 'ResidualDisposal' | 'NonBiodegradable' | 'Special' | 'Recycle';

export interface WasteScanResult {
  itemTitle: string;
  category: ScanWasteCategory;
  confidence: 'High' | 'Medium' | 'Low';
  safetyStatus: string;
  detectedItems: string[];
  summary: string;
  safetyWarning: string | null;
  disposalTip: string;
  severity: 'safe' | 'caution' | 'danger';
}

export interface DailyScanQuota {
  date: string;
  used: number;
  limit: number;
  remaining: number;
}

export const DAILY_SCAN_LIMIT = 5;
const SCAN_QUOTA_KEY = 'greenguard_ai_scan_quota';
const GROQ_ENDPOINT = 'https://api.groq.com/openai/v1/chat/completions';
const GROQ_VISION_MODELS = ['qwen/qwen3.8-27b'];
const SCAN_TIMEOUT_MS = 25000;

const VALID_CATEGORIES: ScanWasteCategory[] = ['General', 'Mixed', 'Hazardous', 'Clinical', 'ResidualPotential', 'ResidualDisposal', 'NonBiodegradable', 'Special', 'Recycle'];

function getLocalDateKey(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

/**
 * Get today's AI scan token usage (resets automatically at local midnight).
 */
export async function getDailyScanQuota(): Promise<DailyScanQuota> {
  const today = getLocalDateKey();
  try {
    const raw = await AsyncStorage.getItem(SCAN_QUOTA_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as { date?: string; used?: number };
      if (parsed.date === today && typeof parsed.used === 'number' && parsed.used >= 0) {
        const used = Math.min(parsed.used, DAILY_SCAN_LIMIT);
        return {
          date: today,
          used,
          limit: DAILY_SCAN_LIMIT,
          remaining: Math.max(0, DAILY_SCAN_LIMIT - used),
        };
      }
    }
  } catch {
    // Fall through to fresh daily quota if storage read/parse fails
  }

  return {
    date: today,
    used: 0,
    limit: DAILY_SCAN_LIMIT,
    remaining: DAILY_SCAN_LIMIT,
  };
}

/**
 * Consume 1 daily AI scan token after a successful scan.
 */
async function consumeScanToken(): Promise<DailyScanQuota> {
  const current = await getDailyScanQuota();
  const nextUsed = Math.min(current.used + 1, DAILY_SCAN_LIMIT);
  const nextQuota: DailyScanQuota = {
    date: current.date,
    used: nextUsed,
    limit: DAILY_SCAN_LIMIT,
    remaining: Math.max(0, DAILY_SCAN_LIMIT - nextUsed),
  };

  try {
    await AsyncStorage.setItem(SCAN_QUOTA_KEY, JSON.stringify({ date: nextQuota.date, used: nextUsed }));
  } catch {
    // Non-fatal if storage write fails
  }
  return nextQuota;
}

function inferMimeType(uri: string): string {
  const lower = uri.toLowerCase();
  if (lower.startsWith('data:image/png') || lower.endsWith('.png')) return 'image/png';
  if (lower.startsWith('data:image/webp') || lower.endsWith('.webp')) return 'image/webp';
  return 'image/jpeg';
}

async function imageUriToDataUrl(uri: string): Promise<string> {
  if (uri.startsWith('data:')) {
    return uri;
  }

  const mimeType = inferMimeType(uri);

  if (Platform.OS === 'web') {
    const res = await fetch(uri);
    const blob = await res.blob();
    return await new Promise<string>((resolve, reject) => {
      const reader = new FileReader();
      reader.onloadend = () => {
        if (typeof reader.result === 'string' && reader.result.startsWith('data:')) {
          resolve(reader.result);
        } else {
          reject(new Error('Could not read image data'));
        }
      };
      reader.onerror = () => reject(new Error('Failed to encode image'));
      reader.readAsDataURL(blob);
    });
  }

  const base64 = await FileSystem.readAsStringAsync(uri, {
    encoding: FileSystem.EncodingType.Base64,
  });
  return `data:${mimeType};base64,${base64}`;
}

function normalizeScanResult(raw: Record<string, unknown>): WasteScanResult {
  const rawCategory = String(raw.category || '').trim();
  const matchedCategory = VALID_CATEGORIES.find(
    (c) => c.toLowerCase() === rawCategory.toLowerCase()
  );
  const category: ScanWasteCategory = matchedCategory || 'Mixed';

  const itemTitle =
    typeof raw.itemTitle === 'string' && raw.itemTitle.trim()
      ? raw.itemTitle.trim()
      : `${category} Waste`;

  const rawConf = String(raw.confidence || 'Medium').trim().toLowerCase();
  const confidence: 'High' | 'Medium' | 'Low' =
    rawConf === 'high' ? 'High' : rawConf === 'low' ? 'Low' : 'Medium';

  const detectedItems = Array.isArray(raw.detectedItems)
    ? raw.detectedItems
        .map((item) => String(item).trim())
        .filter(Boolean)
        .slice(0, 5)
    : [];

  const summary =
    typeof raw.summary === 'string' && raw.summary.trim()
      ? raw.summary.trim()
      : `The image shows ${category.toLowerCase()} waste items that should be sorted and handled according to Buug MENRO guidelines.`;

  const safetyWarningRaw =
    typeof raw.safetyWarning === 'string' && raw.safetyWarning.trim()
      ? raw.safetyWarning.trim()
      : null;

  let safetyWarning = safetyWarningRaw;
  if (!safetyWarning && category === 'Hazardous') {
    safetyWarning =
      'Hazardous items can injure collectors or leak toxins. Avoid touching sharp or chemical waste bare-handed and wrap broken glass or sharp metal securely before disposal.';
  } else if (!safetyWarning && category === 'Clinical') {
    safetyWarning =
      'Medical or clinical waste (such as expired capsules, medicines, or sharps) can harm stray animals, children, and sanitation crews. Keep sealed away from regular household bins.';
  } else if (!safetyWarning && category === 'Special') {
    safetyWarning =
      'Special waste includes industrial, chemical, or regulated materials that require licensed handling and disposal. Contact MENRO Buug for proper collection procedures.';
  } else if (!safetyWarning && category === 'ResidualPotential') {
    safetyWarning =
      'This waste has potential for diversion or recycling if properly segregated. Consider separating recyclable components before disposal to reduce landfill waste.';
  } else if (!safetyWarning && category === 'NonBiodegradable') {
    safetyWarning =
      'Non-biodegradable materials (plastics, metals, glass) do not decompose naturally. Prioritize recycling and proper segregation to minimize environmental impact.';
  }

  const disposalTip =
    typeof raw.disposalTip === 'string' && raw.disposalTip.trim()
      ? raw.disposalTip.trim()
      : category === 'ResidualPotential'
      ? 'Separate recyclable components and bring to nearest MRF or recycling center. Coordinate with MENRO Buug for collection.'
      : category === 'ResidualDisposal'
      ? 'Dispose in designated sanitary landfill. No further recovery possible. Coordinate with MENRO Buug for proper haul.'
      : category === 'NonBiodegradable'
      ? 'Segregate plastics, metals, and glass for recycling. Clean containers before placing in recycling bins.'
      : category === 'Special'
      ? 'Contact MENRO Buug immediately for licensed special waste collection. Do not mix with regular waste.'
      : category === 'Recycle'
      ? 'Place clean, segregated recyclables in designated recycling bins or bring to nearest Materials Recovery Facility.'
      : 'Pin the exact purok location so MENRO Buug can send the right collection crew.';

  const rawSeverity = String(raw.severity || '').trim().toLowerCase();
  const severity: 'safe' | 'caution' | 'danger' =
    rawSeverity === 'danger' || category === 'Clinical' || category === 'Special'
      ? 'danger'
      : rawSeverity === 'caution' || category === 'Hazardous' || category === 'ResidualPotential' || category === 'NonBiodegradable' || Boolean(safetyWarning)
      ? 'caution'
      : 'safe';

  const defaultSafetyStatus =
    category === 'Clinical'
      ? 'Biohazard & Animal Risk'
      : category === 'Hazardous'
      ? 'Sharp / Toxic Hazard'
      : category === 'Mixed'
      ? 'Unsegregated Mixed Trash'
      : category === 'Special'
      ? 'Special Handling Required'
      : category === 'ResidualPotential'
      ? 'Diversion Potential'
      : category === 'ResidualDisposal'
      ? 'Final Disposal Waste'
      : category === 'NonBiodegradable'
      ? 'Non-Biodegradable Waste'
      : category === 'Recycle'
      ? 'Clean Recyclables'
      : 'Low Risk (Biodegradable)';

  const safetyStatus =
    typeof raw.safetyStatus === 'string' && raw.safetyStatus.trim()
      ? raw.safetyStatus.trim()
      : defaultSafetyStatus;

  return {
    itemTitle,
    category,
    confidence,
    safetyStatus,
    detectedItems,
    summary,
    safetyWarning,
    disposalTip,
    severity,
  };
}

const SCAN_PROMPT = `You are the waste classification & citizen safety AI for GreenGuard (MENRO Municipality of Buug, Philippines).
Inspect the attached photo carefully and respond ONLY with a single valid JSON object (no markdown, no extra text) using this exact structure:
{
  "itemTitle": "Clear 2-5 word title of what was scanned (e.g. 'Mixed Plastic & Food Bag', 'Broken Glass Shards', 'Expired Medicine Capsules', 'Computer Mouse (E-Waste)', 'Organic Fruit & Leaf Waste', 'Clean PET Bottles', 'Industrial Sludge')",
  "category": "General" | "Mixed" | "Hazardous" | "Clinical" | "ResidualPotential" | "ResidualDisposal" | "NonBiodegradable" | "Special" | "Recycle",
  "confidence": "High" | "Medium" | "Low",
  "safetyStatus": "Short 2-4 word status label (e.g. 'Safe to Handle', 'Unsegregated Mixed Trash', 'Sharp / Toxic Hazard', 'Biohazard & Animal Risk', 'Diversion Potential', 'Final Disposal Waste', 'Non-Biodegradable Waste', 'Special Handling Required', 'Clean Recyclables')",
  "detectedItems": ["item 1", "item 2", "item 3"],
  "summary": "Write a rich, descriptive 3-4 sentence analysis explaining the visible objects, materials, textures, condition, and what it means for waste sorting or local environment.",
  "safetyWarning": "Detailed precaution if sharp, toxic, e-waste, chemical, or medical/animal-risk; otherwise null",
  "disposalTip": "1-2 practical sentences explaining how residents should safely store, wrap, or report this item to MENRO Buug.",
  "severity": "safe" | "caution" | "danger"
}

Classification Rules (aligned with Menro ESWM Plan 2023-2032):
1. "General": Single-stream biodegradable/organic waste (food scraps, fruit peels, leaves, yard waste, clean cardboard/paper). Biodegradable composition ~49.50%.
2. "Mixed": Unsegregated trash (cellophane/plastic bag containing multiple kinds of waste like plastics, wrappers, sachets, and food scraps mixed together).
3. "Hazardous": Sharp, toxic, or electronic waste (broken glass, shards, batteries, electronics/computer mice/cables, chemicals, paint, pesticides, aerosol cans). Set severity="caution" and write a clear safetyWarning.
4. "Clinical": Medical/pharmaceutical waste (expired capsules, tablets, blister packs, medicine bottles, syringes, bandages). Set severity="danger" and warn in safetyWarning that it can harm stray animals, children, and waste collectors.
5. "ResidualPotential": Waste with potential for diversion/recycling (contaminated recyclables, partially recoverable materials, items that could be recycled if properly segregated). Set severity="caution". Per ESWM Plan: ~18.56% of waste stream.
6. "ResidualDisposal": Waste remaining after maximum diversion efforts, destined for final disposal/sanitary landfill. No further recovery possible. Set severity="safe". Per ESWM Plan: ~2.00% of waste stream.
7. "NonBiodegradable": Non-biodegradable waste (plastics, metals, glass, non-organic materials that do not decompose naturally). Set severity="caution".
8. "Special": Industrial, hazardous, or regulated waste requiring special handling (industrial sludge, chemical waste, asbestos, regulated medical waste beyond clinical). Set severity="danger" with detailed safetyWarning. Per ESWM Plan: ~1.57% of waste stream.
9. "Recycle": Clean, segregated recyclables ready for material recovery (clean PET bottles, aluminum cans, paper/cardboard, glass bottles). Set severity="safe". Per ESWM Plan: ~28.40% of waste stream.`;

/**
 * Analyze a waste photo with Groq Vision (Qwen 3.8 27B multimodal,
 * or an optional proxy endpoint) and enforce the daily scan token allowance.
 */
export async function scanWasteImage(
  photoUri: string
): Promise<{ result: WasteScanResult; quota: DailyScanQuota }> {
  const quota = await getDailyScanQuota();
  if (quota.remaining <= 0) {
    throw new Error(
      `Daily limit reached (${DAILY_SCAN_LIMIT}/${DAILY_SCAN_LIMIT} AI scans used today). You can still select a category manually and submit your report.`
    );
  }

  const online = await checkIsOnline();
  if (!online) {
    throw new Error(
      'You are currently offline. You can still attach photos, pick a category manually, and submit—GreenGuard will save it to your offline outbox.'
    );
  }

  const proxyUrl = process.env.EXPO_PUBLIC_AI_PROXY_URL?.trim();
  const apiKey = process.env.EXPO_PUBLIC_GROQ_API_KEY?.trim();
  const useMock = !apiKey && !proxyUrl;

  if (useMock) {
    const { getMockAiResponse } = await import('./mockAiResponse');
    const result = getMockAiResponse(photoUri);
    const updatedQuota = await consumeScanToken();
    return { result, quota: updatedQuota };
  }

  if (!proxyUrl && !apiKey) {
    throw new Error(
      'Groq AI is not configured yet. Add EXPO_PUBLIC_GROQ_API_KEY to .env.local and restart Expo.'
    );
  }

  const imageDataUrl = await imageUriToDataUrl(photoUri);

  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
  };
  if (!proxyUrl && apiKey) {
    headers.Authorization = `Bearer ${apiKey}`;
  }

  const modelsToTry = proxyUrl ? ['proxy'] : GROQ_VISION_MODELS;
  const controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
  const timer = setTimeout(() => controller?.abort(), SCAN_TIMEOUT_MS);

  try {
    let lastError: Error | null = null;

    for (let i = 0; i < modelsToTry.length; i++) {
      const model = modelsToTry[i];
      const endpoint = proxyUrl || GROQ_ENDPOINT;

      const requestBody = {
        model,
        temperature: 0.2,
        max_completion_tokens: 700,
        reasoning_effort: 'none',
        response_format: { type: 'json_object' },
        messages: [
          {
            role: 'user',
            content: [
              { type: 'text', text: SCAN_PROMPT },
              {
                type: 'image_url',
                image_url: { url: imageDataUrl },
              },
            ],
          },
        ],
      };

      const response = await Promise.race([
        fetch(endpoint, {
          method: 'POST',
          headers,
          body: JSON.stringify(requestBody),
          signal: controller?.signal,
        }),
        new Promise<never>((_, reject) =>
          setTimeout(
            () =>
              reject(
                new Error('AI scan timed out. Please try again or pick a category manually.')
              ),
            SCAN_TIMEOUT_MS
          )
        ),
      ]);

      const data = (await response.json().catch(() => ({}))) as {
        error?: { message?: string };
        choices?: {
          message?: { content?: string };
        }[];
      };

      if (!response.ok) {
        if (response.status === 401 || response.status === 403) {
          throw new Error(
            'Groq API key is invalid or unauthorized. Please check EXPO_PUBLIC_GROQ_API_KEY.'
          );
        }
        if ((response.status === 404 || response.status === 503) && i < modelsToTry.length - 1) {
          lastError = new Error(data.error?.message || `HTTP ${response.status}`);
          continue;
        }
        if (response.status === 429) {
          throw new Error('Groq AI is busy right now (rate limit). Please try again in a minute.');
        }
        throw new Error(data.error?.message || `AI scan failed (HTTP ${response.status}).`);
      }

      const rawText = data.choices?.[0]?.message?.content || '';
      if (!rawText) {
        throw new Error(
          'AI could not read this image. Please try another angle or select a category manually.'
        );
      }

      const cleanedJson = rawText
        .replace(/<think>[\s\S]*?<\/think>/gi, '')
        .replace(/^```json\s*/i, '')
        .replace(/^```\s*/i, '')
        .replace(/```$/i, '')
        .trim();

      const parsed = JSON.parse(cleanedJson) as Record<string, unknown>;
      const result = normalizeScanResult(parsed);
      const updatedQuota = await consumeScanToken();
      return { result, quota: updatedQuota };
    }

    throw lastError || new Error('AI scan failed. Please try again.');
  } catch (err) {
    if (err instanceof Error && err.name === 'AbortError') {
      throw new Error('AI scan timed out. Please check your connection or select a category manually.');
    }
    throw err;
  } finally {
    clearTimeout(timer);
  }
}
