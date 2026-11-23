# Instructions

- Following Playwright test failed.
- Explain why, be concise, respect Playwright best practices.
- Provide a snippet of code with the fix, if possible.

# Test info

- Name: jev-local-dispatch.spec.ts >> local Dispatch reaches real SDK: select (controlled)
- Location: tests/e2e/jev-local-dispatch.spec.ts:13:3

# Error details

```
Error: Invalid Jev answer type
```

# Page snapshot

```yaml
- group "Records" [ref=e2]:
  - generic [ref=e4]:
    - heading "First record" [level=2] [ref=e5]
    - generic [ref=e6]:
      - text: Reference
      - textbox "Reference" [ref=e7]: KEEP
  - generic [ref=e8]:
    - heading "Second record" [level=2] [ref=e9]
    - generic [ref=e10]:
      - text: Reference
      - textbox "Reference" [ref=e11]
  - generic [ref=e12]:
    - text: Category
    - combobox "Category" [ref=e13]:
      - option "Choose" [selected]
      - option "Blue"
  - button "Add record" [ref=e14]
```

# Test source

```ts
  14  | export type JevScoreRequest = {
  15  |     state: unknown;
  16  |     questions: Record<string, { type: 'score'; instructions: string; criteria: string[] }>;
  17  | };
  18  | export type JevPrimitiveRequest = JevRequest | JevScoreRequest;
  19  | export type JevPrimitiveEvaluator = (request: JevPrimitiveRequest, signal?: AbortSignal) => Promise<JevResponse>;
  20  | export type JevResponse = {
  21  |     model: string;
  22  |     answers: Record<string, {
  23  |         type: string;
  24  |         choice?: string;
  25  |         probabilities?: Record<string, number>;
  26  |         confidence?: number;
  27  |         noul?: number;
  28  |         score?: number;
  29  |         legend?: Record<string, string>;
  30  |     }>;
  31  |     request_id?: string;
  32  |     latency_ms?: number;
  33  |     usage: {
  34  |         input_tokens: number;
  35  |         output_tokens: number;
  36  |     };
  37  | };
  38  | export type JevProviderErrorCode =
  39  |     | 'PROVIDER_TIMEOUT'
  40  |     | 'PROVIDER_UNAVAILABLE'
  41  |     | 'PROVIDER_CONFIGURATION'
  42  |     | 'PROVIDER_INPUT_TOO_LARGE'
  43  |     | 'PROVIDER_RATE_LIMITED'
  44  |     | 'PROVIDER_MALFORMED_RESPONSE';
  45  | const providerCodeSchema = z.enum(['max_tokens_exceeded', 'token_budget_exceeded', 'too_long', 'string_too_long', 'too_short']);
  46  | export type JevProviderErrorDetails = {
  47  |     httpStatus: number;
  48  |     providerCode?: z.infer<typeof providerCodeSchema>;
  49  |     budget?: 'expanded_input_tokens';
  50  |     countedTokens?: number;
  51  |     limitTokens?: number;
  52  |     countComplete?: boolean;
  53  | };
  54  | export class JevProviderError extends Error {
  55  |     constructor(readonly reasonCode: JevProviderErrorCode, readonly details?: JevProviderErrorDetails) { super('Jev evaluation failed'); }
  56  | }
  57  | // Only explicit provider codes and typed counters may leave the HTTP boundary.
  58  | // Never retain messages, input echoes, arbitrary code strings or response bodies.
  59  | function providerErrorDetails(httpStatus: number, raw: unknown): JevProviderErrorDetails {
  60  |     const parsed = z.object({ detail: z.union([
  61  |         z.object({ code: z.unknown().optional(), error_type: z.unknown().optional(), budget: z.unknown().optional(),
  62  |             counted_tokens: z.unknown().optional(), limit_tokens: z.unknown().optional(), count_complete: z.unknown().optional() }),
  63  |         z.array(z.object({ type: z.string() })),
  64  |     ]) }).safeParse(raw);
  65  |     const result: JevProviderErrorDetails = { httpStatus };
  66  |     if (!parsed.success) return result;
  67  |     const detail = parsed.data.detail;
  68  |     const codes = (Array.isArray(detail) ? detail.map(issue => issue.type) : [detail.code, detail.error_type])
  69  |         .flatMap(code => { const parsed = providerCodeSchema.safeParse(code); return parsed.success ? [parsed.data] : []; });
  70  |     result.providerCode = codes.find(code => code !== 'too_short') ?? codes[0];
  71  |     if (!result.providerCode) delete result.providerCode;
  72  |     if (!Array.isArray(detail)) {
  73  |         if (detail.budget === 'expanded_input_tokens') result.budget = detail.budget;
  74  |         const count = z.number().int().nonnegative().max(Number.MAX_SAFE_INTEGER);
  75  |         const counted = count.safeParse(detail.counted_tokens), limit = count.safeParse(detail.limit_tokens);
  76  |         if (counted.success) result.countedTokens = counted.data;
  77  |         if (limit.success) result.limitTokens = limit.data;
  78  |         if (typeof detail.count_complete === 'boolean') result.countComplete = detail.count_complete;
  79  |     }
  80  |     return result;
  81  | }
  82  | export type JevEvaluator = (request: JevRequest, signal?: AbortSignal) => Promise<JevResponse>;
  83  | const probability = z.number().finite().min(0).max(1);
  84  | const responseSchema = z.object({
  85  |     model: z.string().min(1),
  86  |     request_id: z.string().optional(),
  87  |     latency_ms: z.number().finite().nonnegative().optional(),
  88  |     answers: z.record(z.string(), z.discriminatedUnion('type', [
  89  |         z.object({ type: z.literal('choice'), choice: z.string(), probabilities: z.record(z.string(), probability), confidence: probability }),
  90  |         z.object({ type: z.literal('noul'), noul: probability }),
  91  |         z.object({ type: z.literal('score'), score: z.number().finite(),
  92  |             probabilities: z.record(z.string(), probability), confidence: probability,
  93  |             legend: z.record(z.string(), z.string()) }),
  94  |     ])),
  95  |     usage: z.object({ input_tokens: z.number().int().nonnegative(), output_tokens: z.number().int().nonnegative() }),
  96  | });
  97  | // Aliyun's decision API reports input usage only; other providers remain strict.
  98  | const aliyunResponseSchema = responseSchema.extend({
  99  |     usage: z.object({ input_tokens: z.number().int().nonnegative(), output_tokens: z.number().int().nonnegative().default(0) }),
  100 | });
  101 | const nativeProxyAgents = new Map<string, ProxyAgent>();
  102 | const sameKeys = (a: object, b: object) => Object.keys(a).length === Object.keys(b).length && Object.keys(a).every(key => Object.hasOwn(b, key));
  103 | /** Also applied by the controller to injected evaluators: no unvalidated selection enters execution. */
  104 | export function validateJevResponse(request: JevPrimitiveRequest, input: unknown): JevResponse {
  105 |     const parsed = responseSchema.safeParse(input);
  106 |     if (!parsed.success)
  107 |         throw new Error('Invalid Jev response');
  108 |     const result = parsed.data;
  109 |     if (!sameKeys(request.questions, result.answers))
  110 |         throw new Error('Invalid Jev answer keys');
  111 |     for (const [key, question] of Object.entries(request.questions)) {
  112 |         const answer = result.answers[key]!;
  113 |         if (answer.type !== question.type)
> 114 |             throw new Error('Invalid Jev answer type');
      |                   ^ Error: Invalid Jev answer type
  115 |         if (answer.type === 'score') {
  116 |             const levels = question.criteria;
  117 |             if (!Array.isArray(levels) || levels.length < 2 || levels.length > 10)
  118 |                 throw new Error('Invalid score levels');
  119 |             const legend = Object.fromEntries(levels.map((level, index) => [String(index), level]));
  120 |             if (!sameKeys(legend, answer.probabilities) || !sameKeys(legend, answer.legend)
  121 |                 || Object.entries(legend).some(([key, level]) => answer.legend[key] !== level))
  122 |                 throw new Error('Invalid score levels');
  123 |             const sum = Object.values(answer.probabilities).reduce((total, value) => total + value, 0);
  124 |             const expected = Object.entries(answer.probabilities).reduce((total, [level, value]) => total + Number(level) * value, 0);
  125 |             if (Math.abs(sum - 1) > .02 || answer.score < 0 || answer.score > levels.length - 1
  126 |                 || Math.abs(answer.score - expected) > .02)
  127 |                 throw new Error('Invalid score distribution');
  128 |         }
  129 |         if (answer.type === 'choice') {
  130 |             const criteria = question.criteria ?? {};
  131 |             if (!sameKeys(criteria, answer.probabilities) || !Object.hasOwn(criteria, answer.choice))
  132 |                 throw new Error('Invalid Jev choice');
  133 |             const probabilities = Object.values(answer.probabilities);
  134 |             if (Math.abs(probabilities.reduce((sum, value) => sum + value, 0) - 1) > .02 || probabilities.some(p => p > answer.probabilities[answer.choice]!))
  135 |                 throw new Error('Invalid Jev distribution');
  136 |         }
  137 |     }
  138 |     return result;
  139 | }
  140 | export function jevProviderAvailable(model: string = 'jev-1.13.0'): boolean {
  141 |     return Boolean((model === 'decision-model-preview' ? process.env.DASHSCOPE_API_KEY
  142 |         : model === 'bocha-jev-v1' ? process.env.BOCHA_JEV_API_KEY : process.env.TYPESAFE_API_KEY)?.trim());
  143 | }
  144 | export function createJevEvaluator(options: { model?: JevModel } = {}): JevPrimitiveEvaluator {
  145 |     const model = options.model ?? (process.env.JEV_MODEL || 'jev-1.13.0');
  146 |     const aliyun = model === 'decision-model-preview';
  147 |     const bocha = model === 'bocha-jev-v1';
  148 |     const keyName = aliyun ? 'DASHSCOPE_API_KEY' : bocha ? 'BOCHA_JEV_API_KEY' : 'TYPESAFE_API_KEY';
  149 |     const key = process.env[keyName];
  150 |     if (!key?.trim())
  151 |         throw new Error(`${keyName} is required for Jev`);
  152 |     const timeout = Number(process.env.JEV_TIMEOUT_MS || 15000);
  153 |     const base = aliyun ? process.env.ALIYUN_JEV_BASE_URL || 'https://trial.cn-beijing.maas.aliyuncs.com/compatible-mode'
  154 |         : bocha ? process.env.BOCHA_JEV_BASE_URL || 'https://jev.bocha.cn'
  155 |         : process.env.JEV_BASE_URL || 'https://api.typesafe.ai';
  156 |     if (!Number.isFinite(timeout) || timeout <= 0 || timeout > 60000)
  157 |         throw new Error('Invalid Jev configuration');
  158 |     let url: URL;
  159 |     try {
  160 |         url = new URL(base);
  161 |     }
  162 |     catch {
  163 |         throw new Error('Invalid Jev configuration');
  164 |     }
  165 |     if (!['https:', 'http:'].includes(url.protocol) || url.username || url.password)
  166 |         throw new Error('Invalid Jev configuration');
  167 |     let proxy: ProxyAgent | undefined;
  168 |     if (!aliyun && !bocha && process.env.HTTPS_PROXY?.trim()) {
  169 |         const proxyUrl = process.env.HTTPS_PROXY.trim();
  170 |         try {
  171 |             const parsed = new URL(proxyUrl);
  172 |             if (!['http:', 'https:'].includes(parsed.protocol)) throw new Error('Invalid proxy protocol');
  173 |             proxy = nativeProxyAgents.get(proxyUrl);
  174 |             if (!proxy) {
  175 |                 proxy = new ProxyAgent(proxyUrl);
  176 |                 nativeProxyAgents.set(proxyUrl, proxy);
  177 |             }
  178 |         } catch {
  179 |             throw new Error('Invalid Jev configuration');
  180 |         }
  181 |     }
  182 |     return async (request, signal) => {
  183 |         if (signal?.aborted)
  184 |             throw new DOMException('Aborted', 'AbortError');
  185 |         const controller = new AbortController();
  186 |         let timer: ReturnType<typeof setTimeout> | undefined;
  187 |         const onAbort = () => controller.abort();
  188 |         signal?.addEventListener('abort', onAbort, { once: true });
  189 |         try {
  190 |             const deadline = new Promise<never>((_, reject) => {
  191 |                 timer = setTimeout(() => { reject(new JevProviderError('PROVIDER_TIMEOUT')); controller.abort(); }, timeout);
  192 |                 controller.signal.addEventListener('abort', () => reject(new DOMException('Aborted', 'AbortError')), { once: true });
  193 |             });
  194 |             const operation = async () => {
  195 |                 const requestUrl = `${url.toString().replace(/\/$/, '')}/v1/systemone`;
  196 |                 const requestInit = {
  197 |                     method: 'POST', headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' },
  198 |                     body: JSON.stringify({ ...request, model }), signal: controller.signal,
  199 |                 };
  200 |                 const send = () => proxy
  201 |                     ? proxyFetch(requestUrl, { ...requestInit, dispatcher: proxy })
  202 |                     : fetch(requestUrl, requestInit);
  203 |                 let response: Pick<Response, 'ok' | 'status' | 'json'>;
  204 |                 let malformedRetryUsed = false;
  205 |                 for (let attempt = 0; ; attempt++) {
  206 |                     try {
  207 |                         response = await send();
  208 |                     }
  209 |                     catch (error) {
  210 |                         if (attempt === 0 && !controller.signal.aborted) {
  211 |                             await new Promise(resolve => setTimeout(resolve, 100));
  212 |                             continue;
  213 |                         }
  214 |                         throw error;
```