import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { createServer } from 'node:net';
import { once } from 'node:events';
import { createJevEvaluator } from '../src/server/jev-client.js';
// Transport tests opt into their own local proxy; never inherit a developer's live route.
beforeEach(() => { vi.stubEnv('HTTPS_PROXY', ''); vi.stubEnv('https_proxy', ''); });
afterEach(() => { vi.unstubAllGlobals(); vi.unstubAllEnvs(); });
const request = { state: {}, questions: { next: { type: 'choice' as const, instructions: 'Pick', criteria: { yes: 'Yes', no: 'No' } } } };
it('routes native Typesafe through the configured HTTPS proxy rather than retrying direct', async () => {
    vi.stubEnv('TYPESAFE_API_KEY', 'test-secret');
    vi.stubEnv('NODE_USE_ENV_PROXY', '');
    const connects: string[] = [];
    const proxy = createServer(socket => {
        socket.once('data', data => {
            connects.push(data.toString().split('\r\n')[0]!);
            socket.end('HTTP/1.1 502 Bad Gateway\r\nContent-Length: 0\r\n\r\n');
        });
    });
    proxy.listen(0, '127.0.0.1');
    await once(proxy, 'listening');
    try {
        vi.stubEnv('HTTPS_PROXY', `http://127.0.0.1:${(proxy.address() as { port: number }).port}`);
        vi.stubEnv('JEV_BASE_URL', 'https://api.typesafe.ai');
        await expect(createJevEvaluator()(request)).rejects.toThrow('Jev evaluation failed');
        expect(connects).toContain('CONNECT api.typesafe.ai:443 HTTP/1.1');
    } finally {
        proxy.close();
        await once(proxy, 'close');
    }
});
it('sends a bounded typed request and returns validated token usage', async () => {
    vi.stubEnv('TYPESAFE_API_KEY', 'test-secret');
    const fetch = vi.fn().mockResolvedValue(new Response(JSON.stringify({ model: 'jev-1.13.0', answers: { next: { type: 'choice', choice: 'yes', probabilities: { yes: .9, no: .1 }, confidence: .8 } }, usage: { input_tokens: 12, output_tokens: 3 } })));
    vi.stubGlobal('fetch', fetch);
    expect((await createJevEvaluator()(request)).usage.input_tokens).toBe(12);
    expect(fetch.mock.calls[0]![0]).toBe('https://api.typesafe.ai/v1/systemone');
    expect(JSON.parse(fetch.mock.calls[0]![1].body).model).toBe('jev-1.13.0');
});
it('uses the Bocha endpoint, key and model when selected', async () => {
    vi.stubEnv('TYPESAFE_API_KEY', 'typesafe-secret');
    vi.stubEnv('BOCHA_JEV_API_KEY', 'bocha-secret');
    const fetch = vi.fn().mockResolvedValue(new Response(JSON.stringify({ model: 'bocha-jev-v1', answers: { next: { type: 'choice', choice: 'yes', probabilities: { yes: .9, no: .1 }, confidence: .9 } }, usage: { input_tokens: 12, output_tokens: 0 } })));
    vi.stubGlobal('fetch', fetch);

    const response = await createJevEvaluator({ model: 'bocha-jev-v1' })(request);

    expect(response.model).toBe('bocha-jev-v1');
    expect(fetch.mock.calls[0]![0]).toBe('https://jev.bocha.cn/v1/systemone');
    expect(fetch.mock.calls[0]![1].headers.Authorization).toBe('Bearer bocha-secret');
    expect(JSON.parse(fetch.mock.calls[0]![1].body).model).toBe('bocha-jev-v1');
});
it.each(['bocha-jev-v1', 'decision-model-preview'] as const)('keeps %s off the native Typesafe proxy dispatcher', async model => {
    vi.stubEnv('HTTPS_PROXY', 'http://127.0.0.1:1');
    vi.stubEnv('BOCHA_JEV_API_KEY', 'bocha-secret');
    vi.stubEnv('DASHSCOPE_API_KEY', 'aliyun-secret');
    const fetch = vi.fn().mockResolvedValue(new Response(JSON.stringify({ model, answers: {
        next: { type: 'choice', choice: 'yes', probabilities: { yes: 1, no: 0 }, confidence: 1 },
    }, usage: { input_tokens: 1, output_tokens: 1 } })));
    vi.stubGlobal('fetch', fetch);
    await expect(createJevEvaluator({ model })(request)).resolves.toMatchObject({ model });
    expect(fetch).toHaveBeenCalledOnce();
    expect(fetch.mock.calls[0]![1]).not.toHaveProperty('dispatcher');
});
it('retries one short Bocha rate limit before returning a decision', async () => {
    vi.stubEnv('BOCHA_JEV_API_KEY', 'bocha-secret');
    vi.stubEnv('JEV_TIMEOUT_MS', '3000');
    const answer = { model: 'bocha-jev-v1', answers: { next: { type: 'choice', choice: 'yes', probabilities: { yes: 1, no: 0 }, confidence: 1 } }, usage: { input_tokens: 12, output_tokens: 0 } };
    const fetch = vi.fn().mockResolvedValueOnce(new Response('rate limit exceeded', { status: 429 }))
        .mockResolvedValueOnce(new Response(JSON.stringify(answer)));
    vi.stubGlobal('fetch', fetch);

    expect((await createJevEvaluator({ model: 'bocha-jev-v1' })(request)).answers.next?.choice).toBe('yes');
    expect(fetch).toHaveBeenCalledTimes(2);
});
it.each([
    { next: { type: 'choice', choice: 'unknown', probabilities: { yes: .9, no: .1 }, confidence: .8 } },
    { next: { type: 'choice', choice: 'yes', probabilities: { yes: .9 }, confidence: .8 } },
    { next: { type: 'noul', noul: .9 } },
    {},
])('rejects malformed answers without leaking secret or response details', async (answers) => {
    vi.stubEnv('TYPESAFE_API_KEY', 'test-secret');
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response(JSON.stringify({ model: 'jev', answers, usage: { input_tokens: 1, output_tokens: 1 } }))));
    await expect(createJevEvaluator()(request)).rejects.toThrow('Jev evaluation failed');
});
it('bounds requests even when transport ignores abort', async () => {
    vi.stubEnv('TYPESAFE_API_KEY', 'secret');
    vi.stubEnv('JEV_TIMEOUT_MS', '5');
    const fetch = vi.fn(() => new Promise(() => { }));
    vi.stubGlobal('fetch', fetch);
    await expect(createJevEvaluator()(request)).rejects.toThrow('Jev evaluation failed');
    expect(fetch).toHaveBeenCalledTimes(1);
});
it('cancels in-flight requests and does not retry', async () => {
    vi.stubEnv('TYPESAFE_API_KEY', 'secret');
    vi.stubGlobal('fetch', vi.fn(() => new Promise(() => { })));
    const abort = new AbortController();
    const promise = createJevEvaluator()(request, abort.signal);
    abort.abort();
    await expect(promise).rejects.toMatchObject({ name: 'AbortError' });
});
it('rejects missing credentials immediately before any planner work', () => {
    vi.stubEnv('TYPESAFE_API_KEY', '');
    expect(() => createJevEvaluator()).toThrow('TYPESAFE_API_KEY');
});
it.each([[401, 'PROVIDER_CONFIGURATION'], [403, 'PROVIDER_CONFIGURATION'], [503, 'PROVIDER_UNAVAILABLE']])('classifies HTTP %s safely', async (status, reasonCode) => {
    vi.stubEnv('TYPESAFE_API_KEY', 'secret');
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response('private response', { status: Number(status) })));
    await expect(createJevEvaluator()(request)).rejects.toMatchObject({ reasonCode, message: 'Jev evaluation failed' });
});
it('retries one transient provider failure before handing control to Gate', async () => {
    vi.stubEnv('TYPESAFE_API_KEY', 'secret');
    const answer = { model: 'jev-1.13.0', answers: { next: { type: 'choice', choice: 'yes', probabilities: { yes: 1, no: 0 }, confidence: 1 } }, usage: { input_tokens: 12, output_tokens: 3 } };
    const fetch = vi.fn().mockResolvedValueOnce(new Response('temporary provider failure', { status: 503 }))
        .mockResolvedValueOnce(new Response(JSON.stringify(answer)));
    vi.stubGlobal('fetch', fetch);

    await expect(createJevEvaluator()(request)).resolves.toMatchObject({ model: 'jev-1.13.0' });
    expect(fetch).toHaveBeenCalledTimes(2);
});
it('classifies HTTP 451 as provider configuration so region blocks are observable', async () => {
    vi.stubEnv('TYPESAFE_API_KEY', 'secret');
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response('region unavailable', { status: 451 })));
    await expect(createJevEvaluator()(request)).rejects.toMatchObject({
        reasonCode: 'PROVIDER_CONFIGURATION',
        details: { httpStatus: 451 },
    });
});
it('classifies timeouts independently of caller cancellation', async () => {
    vi.stubEnv('TYPESAFE_API_KEY', 'secret');
    vi.stubEnv('JEV_TIMEOUT_MS', '5');
    vi.stubGlobal('fetch', vi.fn(() => new Promise(() => { })));
    await expect(createJevEvaluator()(request)).rejects.toMatchObject({ reasonCode: 'PROVIDER_TIMEOUT' });
});

it.each([
    [422, 'PROVIDER_CONFIGURATION'],
    [413, 'PROVIDER_INPUT_TOO_LARGE'],
    [429, 'PROVIDER_RATE_LIMITED'],
])('classifies HTTP %s without exposing the provider response body', async (status, reasonCode) => {
    vi.stubEnv('TYPESAFE_API_KEY', 'secret');
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response('private provider diagnostic', { status })));
    const promise = createJevEvaluator()(request);
    await expect(promise).rejects.toMatchObject({ reasonCode, message: 'Jev evaluation failed' });
    await expect(promise).rejects.not.toThrow('private provider diagnostic');
});

it.each([
    ['too_short', 'PROVIDER_CONFIGURATION'],
    ['too_long', 'PROVIDER_INPUT_TOO_LARGE'],
])('classifies structured HTTP 422 %s without confusing request shape with input size', async (type, reasonCode) => {
    vi.stubEnv('BOCHA_JEV_API_KEY', 'secret');
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response(JSON.stringify({
        detail: [{ type, loc: ['body', 'questions', 'next_action', 'choice', 'criteria'], input: 'private input' }],
    }), { status: 422 })));
    await expect(createJevEvaluator({ model: 'bocha-jev-v1' })(request)).rejects.toMatchObject({ reasonCode, message: 'Jev evaluation failed' });
});

it('classifies malformed provider responses separately from service availability', async () => {
    vi.stubEnv('TYPESAFE_API_KEY', 'secret');
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response('{"private":"payload"}')));
    await expect(createJevEvaluator()(request)).rejects.toMatchObject({
        reasonCode: 'PROVIDER_MALFORMED_RESPONSE',
        message: 'Jev evaluation failed',
    });
});

it('preserves a native Score distribution and weighted score through the Bocha adapter', async () => {
    vi.stubEnv('BOCHA_JEV_API_KEY', 'secret');
    const levels = ['No fields supplied', 'Some fields supplied', 'All fields supplied'];
    const scored = { state: 'Two of three fields supplied', questions: { completeness: { type: 'score' as const, instructions: 'Rate supplied field coverage', criteria: levels } } };
    const fetch = vi.fn().mockResolvedValue(new Response(JSON.stringify({ model: 'bocha-jev-v1', answers: {
        completeness: { type: 'score', score: 1.6, probabilities: { '0': .1, '1': .2, '2': .7 }, confidence: .7,
            legend: { '0': levels[0], '1': levels[1], '2': levels[2] } },
    }, usage: { input_tokens: 123, output_tokens: 0 } })));
    vi.stubGlobal('fetch', fetch);
    const output = await createJevEvaluator({ model: 'bocha-jev-v1' })(scored);
    expect(output.answers.completeness).toEqual({ type: 'score', score: 1.6,
        probabilities: { '0': .1, '1': .2, '2': .7 }, confidence: .7,
        legend: { '0': levels[0], '1': levels[1], '2': levels[2] } });
    expect(JSON.parse(fetch.mock.calls[0]![1].body).questions.completeness.criteria).toEqual(levels);
});

it.each([
    ['out of range', { score: 3 }],
    ['inconsistent mean', { score: .1 }],
    ['missing level', { probabilities: { '0': .1, '2': .9 } }],
    ['invalid distribution', { probabilities: { '0': .1, '1': .5, '2': .7 } }],
    ['wrong legend', { legend: { '0': 'High', '1': 'Medium', '2': 'Low' } }],
])('rejects Score %s instead of treating it as a choice or valid ranking', async (_name, override) => {
    vi.stubEnv('BOCHA_JEV_API_KEY', 'secret');
    const scored = { state: {}, questions: { rating: { type: 'score' as const, instructions: 'Rate', criteria: ['Low', 'Medium', 'High'] } } };
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response(JSON.stringify({ model: 'bocha-jev-v1', answers: {
        rating: { type: 'score', score: 1.6, confidence: .7, probabilities: { '0': .1, '1': .2, '2': .7 },
            legend: { '0': 'Low', '1': 'Medium', '2': 'High' }, ...override },
    }, usage: { input_tokens: 1, output_tokens: 0 } }))));
    await expect(createJevEvaluator({ model: 'bocha-jev-v1' })(scored)).rejects.toMatchObject({ reasonCode: 'PROVIDER_MALFORMED_RESPONSE' });
});

it('uses Aliyun credentials and compatible endpoint, preserving provider metadata and distributions', async () => {
    vi.stubEnv('TYPESAFE_API_KEY', 'wrong-typesafe-key');
    vi.stubEnv('BOCHA_JEV_API_KEY', 'wrong-bocha-key');
    vi.stubEnv('DASHSCOPE_API_KEY', 'aliyun-test-key');
    vi.stubEnv('ALIYUN_JEV_BASE_URL', '');
    const answers = { next: { type: 'choice', choice: 'yes', probabilities: { yes: .9, no: .1 }, confidence: .72 } };
    const fetch = vi.fn().mockResolvedValue(new Response(JSON.stringify({ model: 'decision-model-preview', request_id: 'request-123', latency_ms: 47.2, answers, usage: { input_tokens: 12 } })));
    vi.stubGlobal('fetch', fetch);
    const response = await createJevEvaluator({ model: 'decision-model-preview' })(request);
    expect(fetch.mock.calls[0]![0]).toBe('https://trial.cn-beijing.maas.aliyuncs.com/compatible-mode/v1/systemone');
    expect(fetch.mock.calls[0]![1].headers.Authorization).toBe('Bearer aliyun-test-key');
    expect(JSON.parse(fetch.mock.calls[0]![1].body)).toEqual({ ...request, model: 'decision-model-preview' });
    expect(response).toEqual({ model: 'decision-model-preview', request_id: 'request-123', latency_ms: 47.2, answers, usage: { input_tokens: 12, output_tokens: 0 } });
});
it('uses an explicitly configured Aliyun workspace endpoint without falling back to another provider', async () => {
    vi.stubEnv('DASHSCOPE_API_KEY', 'aliyun-test-key');
    vi.stubEnv('ALIYUN_JEV_BASE_URL', 'https://llm-test.cn-beijing.maas.aliyuncs.com/compatible-mode/');
    const fetch = vi.fn().mockResolvedValue(new Response('not authorized', { status: 403 }));
    vi.stubGlobal('fetch', fetch);
    await expect(createJevEvaluator({ model: 'decision-model-preview' })(request)).rejects.toMatchObject({ reasonCode: 'PROVIDER_CONFIGURATION' });
    expect(fetch.mock.calls[0]![0]).toBe('https://llm-test.cn-beijing.maas.aliyuncs.com/compatible-mode/v1/systemone');
    expect(fetch).toHaveBeenCalledTimes(1);
});
it('requires the Aliyun key even when other providers are configured', () => {
    vi.stubEnv('DASHSCOPE_API_KEY', '');
    vi.stubEnv('TYPESAFE_API_KEY', 'other-key');
    expect(() => createJevEvaluator({ model: 'decision-model-preview' })).toThrow('DASHSCOPE_API_KEY');
});
it.each([{ output_tokens: 0 }, { input_tokens: -1 }, { input_tokens: 1, output_tokens: null }])('does not invent Aliyun input usage or hide invalid usage %j', async usage => {
    vi.stubEnv('DASHSCOPE_API_KEY', 'aliyun-test-key');
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response(JSON.stringify({ model: 'decision-model-preview', answers: { next: { type: 'choice', choice: 'yes', probabilities: { yes: 1, no: 0 }, confidence: 1 } }, usage }))));
    await expect(createJevEvaluator({ model: 'decision-model-preview' })(request)).rejects.toMatchObject({ reasonCode: 'PROVIDER_MALFORMED_RESPONSE' });
});

it('preserves server-configured Typesafe aliases when adding another provider', async () => {
    vi.stubEnv('JEV_MODEL', 'jev-latest');
    vi.stubEnv('TYPESAFE_API_KEY', 'typesafe-test-key');
    const fetch = vi.fn().mockResolvedValue(new Response(JSON.stringify({ model: 'jev-1.13.0', answers: { next: { type: 'choice', choice: 'yes', probabilities: { yes: 1, no: 0 }, confidence: 1 } }, usage: { input_tokens: 1, output_tokens: 0 } })));
    vi.stubGlobal('fetch', fetch);
    await createJevEvaluator()(request);
    expect(JSON.parse(fetch.mock.calls[0]![1].body).model).toBe('jev-latest');
    expect(fetch.mock.calls[0]![1].headers.Authorization).toBe('Bearer typesafe-test-key');
});

// Real native/Bocha input-limit bodies must remain distinct from availability/configuration.
it.each([
    [400, { error_type: 'max_tokens_exceeded' }, { httpStatus: 400, providerCode: 'max_tokens_exceeded' }],
    [422, { code: 'token_budget_exceeded', budget: 'expanded_input_tokens', counted_tokens: 34194, limit_tokens: 32768, count_complete: false },
        { httpStatus: 422, providerCode: 'token_budget_exceeded', budget: 'expanded_input_tokens', countedTokens: 34194, limitTokens: 32768, countComplete: false }],
])('retains safe input-limit diagnostics for HTTP %s', async (status, detail, details) => {
    vi.stubEnv('TYPESAFE_API_KEY', 'secret');
    const fetch = vi.fn().mockResolvedValue(new Response(JSON.stringify({ detail: { ...detail, message: 'private request secret', input: 'private-input', Authorization: 'Bearer secret' } }), { status: Number(status) }));
    vi.stubGlobal('fetch', fetch);
    const error = await createJevEvaluator()(request).catch(error => error);
    expect(error).toMatchObject({ reasonCode: 'PROVIDER_INPUT_TOO_LARGE', message: 'Jev evaluation failed' });
    expect(error.details).toEqual(details);
    expect(JSON.stringify(error)).not.toMatch(/private|secret|Authorization/);
    expect(fetch).toHaveBeenCalledTimes(1);
});
it('does not echo arbitrary provider codes, strings or invalid numeric diagnostics', async () => {
    vi.stubEnv('TYPESAFE_API_KEY', 'secret');
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response(JSON.stringify({ detail: {
        code: 'private-secret', error_type: 'private-input', budget: 'private-data', counted_tokens: -3, limit_tokens: '32768', count_complete: 'false', message: 'private response',
    } }), { status: 422 })));
    const error = await createJevEvaluator()(request).catch(error => error);
    expect(error.reasonCode).toBe('PROVIDER_CONFIGURATION');
    expect(error.details).toEqual({ httpStatus: 422 });
    expect(JSON.stringify(error)).not.toMatch(/private|secret/);
});
it.each([401, 403, 413, 429, 503])('preserves HTTP %s in safe details even without JSON', async status => {
    vi.stubEnv('TYPESAFE_API_KEY', 'secret');
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response('private diagnostic', { status })));
    const error = await createJevEvaluator()(request).catch(error => error);
    expect(error.details).toEqual({ httpStatus: status });
    expect(JSON.stringify(error)).not.toContain('private diagnostic');
});

it('retries one malformed success response and preserves the fallback failure contract', async () => {
    vi.stubEnv('TYPESAFE_API_KEY', 'test-secret');
    vi.stubEnv('JEV_TIMEOUT_MS', '3000');
    const good = { model: 'jev-1.13.0', answers: { next: { type: 'choice', choice: 'yes', probabilities: { yes: .9, no: .1 }, confidence: .8 } }, usage: { input_tokens: 12, output_tokens: 3 } };
    const fetch = vi.fn()
      .mockResolvedValueOnce(new Response(JSON.stringify({ model: 'jev-1.13.0', answers: { next: { type: 'choice', choice: 'maybe', probabilities: { yes: 1, no: 0 }, confidence: 1 } }, usage: good.usage })))
      .mockResolvedValueOnce(new Response(JSON.stringify(good)));
    vi.stubGlobal('fetch', fetch);
    const response = await createJevEvaluator()(request);
    expect(response.usage.input_tokens).toBe(12);
    expect(fetch).toHaveBeenCalledTimes(2);
});
