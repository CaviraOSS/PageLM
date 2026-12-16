import fs from 'fs';

const META = JSON.parse(fs.readFileSync('./meta.json', 'utf-8'));
const ENDPOINT = 'https://generativelanguage.googleapis.com/v1beta/models';
const DEFAULT = META.models.find((m: { default?: boolean; id: string }) => m.default)?.id || 'gemini-3.5_flash';

export interface Options {
	model?: string;
	system?: string;
	temperature?: number;
	tokens?: number;
}

export interface Part {
	text?: string;
	inlineData?: {
		mimeType: string;
		data: string;
	};
}

export interface Message {
	role: 'user' | 'model';
	parts: Part[];
}

interface Payload {
	candidates?: Array<{
		content?: {
			parts?: Array<{ text?: string }>;
		};
	}>;
	error?: {
		code: number;
		message: string;
		status: string;
	};
}

function verify(secret: string): string {
	if (!secret) {
		throw new Error('Missing API secret.');
	}
	return secret;
}

function build(contents: Message[], options: Options) {
	const body: Record<string, unknown> = { contents };

	if (options.system) {
		body.systemInstruction = {
			parts: [{ text: options.system }],
		};
	}

	const config: Record<string, unknown> = {};
	if (options.temperature !== undefined) config.temperature = options.temperature;
	if (options.tokens !== undefined) config.maxOutputTokens = options.tokens;

	if (Object.keys(config).length > 0) {
		body.generationConfig = config;
	}

	return body;
}

function extract(data: Payload): string {
	return (
		data.candidates?.[0]?.content?.parts
			?.map((part) => part.text ?? '')
			.join('') ?? ''
	);
}

export async function generate(
	secret: string,
	prompt: string,
	options: Options = {}
): Promise<string> {
	const key = verify(secret);
	const model = options.model ?? DEFAULT;
	const url = `${ENDPOINT}/${model}:generateContent?key=${encodeURIComponent(key)}`;

	const res = await fetch(url, {
		method: 'POST',
		headers: { 'Content-Type': 'application/json' },
		body: JSON.stringify(
			build([{ role: 'user', parts: [{ text: prompt }] }], options)
		),
	});

	const data = (await res.json()) as Payload;
	if (!res.ok) {
		throw new Error(`Gemini API error (${res.status}): ${data.error?.message ?? res.statusText}`);
	}

	return extract(data);
}

export async function stream(
	secret: string,
	prompt: string,
	callback: (text: string) => void,
	options: Options = {}
): Promise<string> {
	const key = verify(secret);
	const model = options.model ?? DEFAULT;
	const url = `${ENDPOINT}/${model}:streamGenerateContent?alt=sse&key=${encodeURIComponent(key)}`;

	const res = await fetch(url, {
		method: 'POST',
		headers: { 'Content-Type': 'application/json' },
		body: JSON.stringify(
			build([{ role: 'user', parts: [{ text: prompt }] }], options)
		),
	});

	if (!res.ok || !res.body) {
		const err = await res.text();
		throw new Error(`Gemini stream error (${res.status}): ${err}`);
	}

	const reader = res.body.getReader();
	const decoder = new TextDecoder();
	let buffer = '';
	let output = '';

	while (true) {
		const { done, value } = await reader.read();
		if (done) break;

		buffer += decoder.decode(value, { stream: true });
		const lines = buffer.split('\n');
		buffer = lines.pop() ?? '';

		for (const line of lines) {
			if (!line.startsWith('data: ')) continue;
			const raw = line.slice(6).trim();
			if (!raw) continue;

			const parsed = JSON.parse(raw) as Payload;
			const chunk = extract(parsed);
			if (chunk) {
				output += chunk;
				callback(chunk);
			}
		}
	}

	return output;
}

export async function chat(
	secret: string,
	history: Message[],
	message: string,
	options: Options = {}
): Promise<{ reply: string; history: Message[] }> {
	const key = verify(secret);
	const model = options.model ?? DEFAULT;
	const url = `${ENDPOINT}/${model}:generateContent?key=${encodeURIComponent(key)}`;

	const updated: Message[] = [
		...history,
		{ role: 'user', parts: [{ text: message }] },
	];

	const res = await fetch(url, {
		method: 'POST',
		headers: { 'Content-Type': 'application/json' },
		body: JSON.stringify(build(updated, options)),
	});

	const data = (await res.json()) as Payload;
	if (!res.ok) {
		throw new Error(`Gemini API error (${res.status}): ${data.error?.message ?? res.statusText}`);
	}

	const reply = extract(data);
	return {
		reply,
		history: [...updated, { role: 'model', parts: [{ text: reply }] }],
	};
}

export async function vision(
	secret: string,
	image: string,
	mime: string,
	prompt: string,
	options: Options = {}
): Promise<string> {
	const key = verify(secret);
	const model = options.model ?? DEFAULT;
	const url = `${ENDPOINT}/${model}:generateContent?key=${encodeURIComponent(key)}`;

	const contents: Message[] = [
		{
			role: 'user',
			parts: [
				{ text: prompt },
				{ inlineData: { mimeType: mime, data: image } },
			],
		},
	];

	const res = await fetch(url, {
		method: 'POST',
		headers: { 'Content-Type': 'application/json' },
		body: JSON.stringify(build(contents, options)),
	});

	const data = (await res.json()) as Payload;
	if (!res.ok) {
		throw new Error(`Gemini API error (${res.status}): ${data.error?.message ?? res.statusText}`);
	}

	return extract(data);
}