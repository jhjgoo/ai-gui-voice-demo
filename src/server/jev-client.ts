import { z } from 'zod';
import { ProxyAgent, fetch as proxyFetch } from 'undici';
import type { JevModel } from '../shared/protocol.js';
export type JevRequest = {
    state: unknown;
    questions: Record<string, {
        type: 'choice' | 'noul';
        instructions: string;
        criteria?: Record<string, string>;
        policyVersion?: number;
        policy?: unknown;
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
const providerCodeSchema = z.enum(['max_tokens_exceeded', 'token_budget_exceeded', 'too_long', 'string_too_long', 'too_short']);
export type JevProviderErrorDetails = {
    httpStatus: number;
    providerCode?: z.infer<typeof providerCodeSchema>;
    budget?: 'expanded_input_tokens';
    countedTokens?: number;
    limitTokens?: number;
    countComplete?: boolean;
};
export class JevProviderError extends Error {
    constructor(readonly reasonCode: JevProviderErrorCode, readonly details?: JevProviderErrorDetails) { super('Jev evaluation failed'); }
}
// Only explicit provider codes and typed counters may leave the HTTP boundary.
// Never retain messages, input echoes, arbitrary code strings or response bodies.
function providerErrorDetails(httpStatus: number, raw: unknown): JevProviderErrorDetails {
    const parsed = z.object({ detail: z.union([
        z.object({ code: z.unknown().optional(), error_type: z.unknown().optional(), budget: z.unknown().optional(),
            counted_tokens: z.unknown().optional(), limit_tokens: z.unknown().optional(), count_complete: z.unknown().optional() }),
        z.array(z.object({ type: z.string() })),
    ]) }).safeParse(raw);
    const result: JevProviderErrorDetails = { httpStatus };
    if (!parsed.success) return result;
    const detail = parsed.data.detail;
    const codes = (Array.isArray(detail) ? detail.map(issue => issue.type) : [detail.code, detail.error_type])
        .flatMap(code => { const parsed = providerCodeSchema.safeParse(code); return parsed.success ? [parsed.data] : []; });
    result.providerCode = codes.find(code => code !== 'too_short') ?? codes[0];
    if (!result.providerCode) delete result.providerCode;
    if (!Array.isArray(detail)) {
        if (detail.budget === 'expanded_input_tokens') result.budget = detail.budget;
        const count = z.number().int().nonnegative().max(Number.MAX_SAFE_INTEGER);
        const counted = count.safeParse(detail.counted_tokens), limit = count.safeParse(detail.limit_tokens);
        if (counted.success) result.countedTokens = counted.data;
        if (limit.success) result.limitTokens = limit.data;
        if (typeof detail.count_complete === 'boolean') result.countComplete = detail.count_complete;
    }
    return result;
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
const nativeProxyAgents = new Map<string, ProxyAgent>();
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
    let proxy: ProxyAgent | undefined;
    if (!aliyun && !bocha && process.env.HTTPS_PROXY?.trim()) {
        const proxyUrl = process.env.HTTPS_PROXY.trim();
        try {
            const parsed = new URL(proxyUrl);
            if (!['http:', 'https:'].includes(parsed.protocol)) throw new Error('Invalid proxy protocol');
            proxy = nativeProxyAgents.get(proxyUrl);
            if (!proxy) {
                proxy = new ProxyAgent(proxyUrl);
                nativeProxyAgents.set(proxyUrl, proxy);
            }
        } catch {
            throw new Error('Invalid Jev configuration');
        }
    }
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
                const requestUrl = `${url.toString().replace(/\/$/, '')}/v1/systemone`;
                const requestInit = {
                    method: 'POST', headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' },
                    body: JSON.stringify({ ...request, model }), signal: controller.signal,
                };
                const send = () => proxy
                    ? proxyFetch(requestUrl, { ...requestInit, dispatcher: proxy })
                    : fetch(requestUrl, requestInit);
                let response: Pick<Response, 'ok' | 'status' | 'json'>;
                let malformedRetryUsed = false;
                for (let attempt = 0; ; attempt++) {
                    try {
                        response = await send();
                    }
                    catch (error) {
                        if (attempt === 0 && !controller.signal.aborted) {
                            await new Promise(resolve => setTimeout(resolve, 100));
                            continue;
                        }
                        throw error;
                    }
                    const retryable = [408, 429, 500, 502, 503, 504].includes(response.status);
                    if (!retryable || attempt > 0) break;
                    await new Promise(resolve => setTimeout(resolve, bocha && response.status === 429 ? 1_000 : 100));
                    if (controller.signal.aborted) throw new DOMException('Aborted', 'AbortError');
                }
                if (!response.ok) {
                    const details = providerErrorDetails(response.status, await response.json().catch(() => null));
                    const inputTooLarge = response.status === 413 || [400, 422].includes(response.status)
                        && ['max_tokens_exceeded', 'token_budget_exceeded', 'too_long', 'string_too_long'].includes(details.providerCode ?? '');
                    const reasonCode: JevProviderErrorCode = response.status === 401 || response.status === 403
                        ? 'PROVIDER_CONFIGURATION'
                        : response.status === 451
                            ? 'PROVIDER_CONFIGURATION'
                        : inputTooLarge
                            ? 'PROVIDER_INPUT_TOO_LARGE'
                            : response.status === 422
                                ? 'PROVIDER_CONFIGURATION'
                                : response.status === 429
                                    ? 'PROVIDER_RATE_LIMITED'
                                    : 'PROVIDER_UNAVAILABLE';
                    throw new JevProviderError(reasonCode, details);
                }
                for (;;) {
                    let parsedBody: unknown;
                    try {
                        parsedBody = await response.json();
                        const parsed = aliyun ? aliyunResponseSchema.parse(parsedBody) : parsedBody;
                        return validateJevResponse(request, parsed);
                    }
                    catch {
                        // Native JEV sometimes returns an HTTP 200 body that violates the
                        // choice contract. One bounded re-request is cheaper than handing a
                        // mechanical protocol miss to the user as a safety decision.
                        if (!malformedRetryUsed && !controller.signal.aborted) {
                            malformedRetryUsed = true;
                            response = await send();
                            if (!response.ok) {
                                const details = providerErrorDetails(response.status, await response.json().catch(() => null));
                                throw new JevProviderError('PROVIDER_MALFORMED_RESPONSE', details);
                            }
                            continue;
                        }
                        throw new JevProviderError('PROVIDER_MALFORMED_RESPONSE');
                    }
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
