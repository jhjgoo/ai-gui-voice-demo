import { z } from 'zod';
import type { JevModel } from '../shared/protocol.js';
export type JevRequest = {
    state: unknown;
    questions: Record<string, {
        type: 'choice' | 'noul';
        instructions: string;
        criteria?: Record<string, string>;
    }>;
};
export type JevScoreRequest = {
    state: unknown;
    questions: Record<string, { type: 'score'; instructions: string; criteria: string[] }>;
};
export type JevPrimitiveRequest = JevRequest | JevScoreRequest;
export type JevPrimitiveEvaluator = (request: JevPrimitiveRequest, signal?: AbortSignal) => Promise<JevResponse>;
export type JevResponse = {
    model: string;
    answers: Record<string, {
        type: string;
        choice?: string;
        probabilities?: Record<string, number>;
        confidence?: number;
        noul?: number;
        score?: number;
        legend?: Record<string, string>;
    }>;
    request_id?: string;
    latency_ms?: number;
    usage: {
        input_tokens: number;
        output_tokens: number;
    };
};
export type JevProviderErrorCode =
    | 'PROVIDER_TIMEOUT'
    | 'PROVIDER_UNAVAILABLE'
    | 'PROVIDER_CONFIGURATION'
    | 'PROVIDER_INPUT_TOO_LARGE'
    | 'PROVIDER_RATE_LIMITED'
    | 'PROVIDER_MALFORMED_RESPONSE';
export class JevProviderError extends Error {
    constructor(readonly reasonCode: JevProviderErrorCode) { super('Jev evaluation failed'); }
}
export type JevEvaluator = (request: JevRequest, signal?: AbortSignal) => Promise<JevResponse>;
const probability = z.number().finite().min(0).max(1);
const responseSchema = z.object({
    model: z.string().min(1),
    request_id: z.string().optional(),
    latency_ms: z.number().finite().nonnegative().optional(),
    answers: z.record(z.string(), z.discriminatedUnion('type', [
        z.object({ type: z.literal('choice'), choice: z.string(), probabilities: z.record(z.string(), probability), confidence: probability }),
        z.object({ type: z.literal('noul'), noul: probability }),
        z.object({ type: z.literal('score'), score: z.number().finite(),
            probabilities: z.record(z.string(), probability), confidence: probability,
            legend: z.record(z.string(), z.string()) }),
    ])),
    usage: z.object({ input_tokens: z.number().int().nonnegative(), output_tokens: z.number().int().nonnegative() }),
});
// Aliyun's decision API reports input usage only; other providers remain strict.
const aliyunResponseSchema = responseSchema.extend({
    usage: z.object({ input_tokens: z.number().int().nonnegative(), output_tokens: z.number().int().nonnegative().default(0) }),
});
const sameKeys = (a: object, b: object) => Object.keys(a).length === Object.keys(b).length && Object.keys(a).every(key => Object.hasOwn(b, key));
/** Also applied by the controller to injected evaluators: no unvalidated selection enters execution. */
export function validateJevResponse(request: JevPrimitiveRequest, input: unknown): JevResponse {
    const parsed = responseSchema.safeParse(input);
    if (!parsed.success)
        throw new Error('Invalid Jev response');
    const result = parsed.data;
    if (!sameKeys(request.questions, result.answers))
        throw new Error('Invalid Jev answer keys');
    for (const [key, question] of Object.entries(request.questions)) {
        const answer = result.answers[key]!;
        if (answer.type !== question.type)
            throw new Error('Invalid Jev answer type');
        if (answer.type === 'score') {
            const levels = question.criteria;
            if (!Array.isArray(levels) || levels.length < 2 || levels.length > 10)
                throw new Error('Invalid score levels');
            const legend = Object.fromEntries(levels.map((level, index) => [String(index), level]));
            if (!sameKeys(legend, answer.probabilities) || !sameKeys(legend, answer.legend)
                || Object.entries(legend).some(([key, level]) => answer.legend[key] !== level))
                throw new Error('Invalid score levels');
            const sum = Object.values(answer.probabilities).reduce((total, value) => total + value, 0);
            const expected = Object.entries(answer.probabilities).reduce((total, [level, value]) => total + Number(level) * value, 0);
            if (Math.abs(sum - 1) > .02 || answer.score < 0 || answer.score > levels.length - 1
                || Math.abs(answer.score - expected) > .02)
                throw new Error('Invalid score distribution');
        }
        if (answer.type === 'choice') {
            const criteria = question.criteria ?? {};
            if (!sameKeys(criteria, answer.probabilities) || !Object.hasOwn(criteria, answer.choice))
                throw new Error('Invalid Jev choice');
            const probabilities = Object.values(answer.probabilities);
            if (Math.abs(probabilities.reduce((sum, value) => sum + value, 0) - 1) > .02 || probabilities.some(p => p > answer.probabilities[answer.choice]!))
                throw new Error('Invalid Jev distribution');
        }
    }
    return result;
}
export function jevProviderAvailable(model: string = 'jev-1.13.0'): boolean {
    return Boolean((model === 'decision-model-preview' ? process.env.DASHSCOPE_API_KEY
        : model === 'bocha-jev-v1' ? process.env.BOCHA_JEV_API_KEY : process.env.TYPESAFE_API_KEY)?.trim());
}
export function createJevEvaluator(options: { model?: JevModel } = {}): JevPrimitiveEvaluator {
    const model = options.model ?? (process.env.JEV_MODEL || 'jev-1.13.0');
    const aliyun = model === 'decision-model-preview';
    const bocha = model === 'bocha-jev-v1';
    const keyName = aliyun ? 'DASHSCOPE_API_KEY' : bocha ? 'BOCHA_JEV_API_KEY' : 'TYPESAFE_API_KEY';
    const key = process.env[keyName];
    if (!key?.trim())
        throw new Error(`${keyName} is required for Jev`);
    const timeout = Number(process.env.JEV_TIMEOUT_MS || 15000);
    const base = aliyun ? process.env.ALIYUN_JEV_BASE_URL || 'https://trial.cn-beijing.maas.aliyuncs.com/compatible-mode'
        : bocha ? process.env.BOCHA_JEV_BASE_URL || 'https://jev.bocha.cn'
        : process.env.JEV_BASE_URL || 'https://api.typesafe.ai';
    if (!Number.isFinite(timeout) || timeout <= 0 || timeout > 60000)
        throw new Error('Invalid Jev configuration');
    let url: URL;
    try {
        url = new URL(base);
    }
    catch {
        throw new Error('Invalid Jev configuration');
    }
    if (!['https:', 'http:'].includes(url.protocol) || url.username || url.password)
        throw new Error('Invalid Jev configuration');
    return async (request, signal) => {
        if (signal?.aborted)
            throw new DOMException('Aborted', 'AbortError');
        const controller = new AbortController();
        let timer: ReturnType<typeof setTimeout> | undefined;
        const onAbort = () => controller.abort();
        signal?.addEventListener('abort', onAbort, { once: true });
        try {
            const deadline = new Promise<never>((_, reject) => {
                timer = setTimeout(() => { reject(new JevProviderError('PROVIDER_TIMEOUT')); controller.abort(); }, timeout);
                controller.signal.addEventListener('abort', () => reject(new DOMException('Aborted', 'AbortError')), { once: true });
            });
            const operation = async () => {
                const send = () => fetch(`${url.toString().replace(/\/$/, '')}/v1/systemone`, {
                    method: 'POST', headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' },
                    body: JSON.stringify({ ...request, model }), signal: controller.signal,
                });
                let response = await send();
                if (bocha && response.status === 429) {
                    await new Promise(resolve => setTimeout(resolve, 1_000));
                    if (controller.signal.aborted) throw new DOMException('Aborted', 'AbortError');
                    response = await send();
                }
                if (!response.ok) {
                    const validation = response.status === 422
                        ? z.object({ detail: z.array(z.object({ type: z.string() })) }).safeParse(await response.json().catch(() => null))
                        : undefined;
                    const inputTooLarge = response.status === 413 || validation?.success
                        && validation.data.detail.some(issue => ['too_long', 'string_too_long'].includes(issue.type));
                    const reasonCode: JevProviderErrorCode = response.status === 401 || response.status === 403
                        ? 'PROVIDER_CONFIGURATION'
                        : inputTooLarge
                            ? 'PROVIDER_INPUT_TOO_LARGE'
                            : response.status === 422
                                ? 'PROVIDER_CONFIGURATION'
                                : response.status === 429
                                    ? 'PROVIDER_RATE_LIMITED'
                                    : 'PROVIDER_UNAVAILABLE';
                    throw new JevProviderError(reasonCode);
                }
                try {
                    const raw = await response.json();
                    return validateJevResponse(request, aliyun ? aliyunResponseSchema.parse(raw) : raw);
                }
                catch {
                    throw new JevProviderError('PROVIDER_MALFORMED_RESPONSE');
                }
            };
            return await Promise.race([operation(), deadline]);
        }
        catch (error) {
            if (signal?.aborted)
                throw new DOMException('Aborted', 'AbortError');
            throw error instanceof JevProviderError ? error : new JevProviderError('PROVIDER_UNAVAILABLE');
        }
        finally {
            clearTimeout(timer);
            signal?.removeEventListener('abort', onAbort);
        }
    };
}
