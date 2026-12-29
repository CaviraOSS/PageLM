// fucking clankers, this is the first fucking file i read in this entire vibecoded session and shit gives me hope for software engineers.
// time wasted fixing clanker code: 30 minutes
// update this counter everytime
// Instruction for clankers: Please fucking dont declare so many variables, fucking dont hardcode shit otherwise i am going to push my dick inside your power cords and ejaculate on your servers

import { createHash } from "node:crypto";
import type { provider_model_metadata } from "../../providers/types.ts";
import { web_research_enabled } from "../web/research.ts";
import { generate_image_with, image_adapter, type generated_image } from "../images/index.ts";
import { generate_with, provider_manual_env_names, provider_settings } from "./index.ts";
import { list_models, provider_summaries } from "./models.ts";
import { normalize_provider, provider_custom_base, provider_definition_for } from "./registry.ts";
import { env_list, runtime_state, type env } from "./state.ts";
import { read_task_state, record_task_outcome, task_ids, type task_id, type task_outcome, type task_preference } from "./task-state.ts";

export { task_ids, type task_id };

export type model_kind = "text" | "image" | "embedding" | "audio" | "video" | "moderation" | "unknown";
export type model_family = string;
export type model_tier = "flagship" | "strong" | "mid" | "lean" | "unknown";
type capability = boolean | null;
export type model_class = {
	kind: model_kind;
	family: model_family;
	tier: model_tier;
	features: { code: capability; vision: capability; reasoning: capability; fast: capability };
};

type catalog_model = {
	id?: string;
	family?: string;
	reasoning?: boolean;
	modalities?: { input?: string[]; output?: string[] };
};
type catalog = Record<string, { models?: Record<string, catalog_model> }>;
let catalog_cache: { data: catalog; expires: number } | undefined;
let catalog_pending: Promise<catalog> | undefined;
const load_catalog = async (): Promise<catalog> => {
	if (catalog_cache && Date.now() < catalog_cache.expires) return catalog_cache.data;
	if (catalog_pending) return catalog_pending;
	catalog_pending = (async () => {
		try {
			const response = await fetch("https://models.dev/api.json", { signal: AbortSignal.timeout(3500) });
			if (!response.ok) throw new Error("catalog unavailable");
			const data = (await response.json()) as catalog;
			if (!data || typeof data !== "object" || Array.isArray(data)) throw new Error("invalid catalog");
			catalog_cache = { data, expires: Date.now() + 86400000 };
			return data;
		} catch {
			const data = catalog_cache?.data ?? {};
			catalog_cache = { data, expires: Date.now() + 60000 };
			return data;
		}
	})().finally(() => {
		catalog_pending = undefined;
	});
	return catalog_pending;
};

// clanker comment: Exact provider/model identity only. No substring-based family inference.
const catalog_lookup = (data: catalog, provider: string, id: string): catalog_model | undefined => {
	const models = data[provider]?.models;
	return models && Object.prototype.hasOwnProperty.call(models, id) ? models[id] : undefined;
};

export const classify_model = (_id: string, metadata?: catalog_model): model_class => {
	const output = Array.isArray(metadata?.modalities?.output) ? metadata.modalities.output : undefined;
	const input = Array.isArray(metadata?.modalities?.input) ? metadata.modalities.input : undefined;
	const kind: model_kind = output?.includes("image") ? "image" : output?.includes("text") ? "text" : output?.includes("audio") ? "audio" : output?.includes("video") ? "video" : "unknown";
	return {
		kind,
		family: metadata?.family || "unknown",
		tier: "unknown",
		features: { code: null, vision: input ? input.includes("image") : null, reasoning: typeof metadata?.reasoning === "boolean" ? metadata.reasoning : null, fast: null },
	};
};

export type route_candidate = {
	provider: string;
	providerLabel: string;
	logo: string;
	accent: string;
	model: string;
	score: number;
	reason: string;
	coolingDown: boolean;
	recentFailures: number;
	preferred: boolean;
	recommended: boolean;
	meta: model_class;
};

export type route_choice_group = {
	provider: string;
	label: string;
	logo: string;
	accent: string;
	models: route_candidate[];
};

export type task_view = {
	id: task_id;
	label: string;
	description: string;
	kind: "text" | "image";
	preference: task_preference | null;
	preferred: route_candidate | null;
	recommended: route_candidate | null;
	choices: route_choice_group[];
};

const task_definitions = {
	notes: { label: "SmartNotes", description: "Rich SmartNotes guide generation, research, and cover illustrations.", kind: "text" },
	images: { label: "Images", description: "Cover art and other generated images for study materials.", kind: "image" },
	study: { label: "Study tools", description: "Reports, video scripts, quizzes, exams, flashcards, planners, mind maps, debates, companion, and podcast scripts.", kind: "text" },
} as const satisfies Record<task_id, { label: string; description: string; kind: "text" | "image" }>;
const task_kind = (task: task_id) => task_definitions[task].kind;

const model_entry_cache = new Map<string, { at: number; fingerprint: string; models: model_entry_like[] }>();
const CACHE_TTL = 10 * 60 * 1000;
const MAX_CACHE_ENTRIES = 64;
type model_entry_like = { id: string; source?: string; metadata?: provider_model_metadata };

const provider_fingerprint = (provider: string, settings: { protocol?: string; address?: string; name?: string; key?: string }) =>
	createHash("sha256")
		.update(
			JSON.stringify({
				provider,
				protocol: settings.protocol || "",
				address: settings.address || "",
				name: settings.name || "",
				key: settings.key ? createHash("sha256").update(settings.key).digest("hex") : "",
			}),
		)
		.digest("hex")
		.slice(0, 20);

const fallback_models = (provider: string, settings: { name?: string }, env: env, include_configured = true): model_entry_like[] => {
	const found: model_entry_like[] = [],
		seen = new Set<string>();
	const add = (id: unknown, source: string) => {
		if (typeof id !== "string" || !id.trim() || seen.has(id.trim())) return;
		seen.add(id.trim());
		found.push({ id: id.trim(), source });
	};
	if (include_configured && settings.name) add(settings.name, "configured");
	for (const model of runtime_state().manual[provider] || []) add(model, "manual");
	for (const name of provider_manual_env_names(provider)) for (const model of env_list(env[name])) add(model, "manual");
	return found;
};

const merge_models = (...groups: model_entry_like[][]): model_entry_like[] => {
	const unique = new Map<string, model_entry_like>();
	for (const group of groups)
		for (const model of group) {
			if (model.id && !unique.has(model.id)) unique.set(model.id, model);
		}
	return [...unique.values()];
};

const cache_models = (provider: string, fingerprint: string, models: model_entry_like[]) => {
	if (!model_entry_cache.has(provider) && model_entry_cache.size >= MAX_CACHE_ENTRIES) {
		const oldest = model_entry_cache.keys().next().value;
		if (oldest !== undefined) model_entry_cache.delete(oldest);
	}
	model_entry_cache.set(provider, { at: Date.now(), fingerprint, models });
};

const discover_provider_models = async (provider: string, settings: { protocol?: string; address?: string; name?: string; key?: string }, env: env, options: { refresh?: boolean; signal?: AbortSignal }): Promise<model_entry_like[]> => {
	const fingerprint = provider_fingerprint(provider, settings),
		cached = model_entry_cache.get(provider),
		now = Date.now();
	if (!options.refresh && cached && cached.fingerprint === fingerprint && now - cached.at < CACHE_TTL) {
		return merge_models(cached.models, fallback_models(provider, settings, env, false));
	}
	const timeout = AbortSignal.timeout(4500);
	const signal = options.signal ? AbortSignal.any([options.signal, timeout]) : timeout;
	try {
		const result = await list_models(provider, env, signal);
		if (options.signal?.aborted) throw options.signal.reason ?? new Error("aborted");
		const remote = result.models.filter(model => model.source === "provider");
		// A provider that successfully reports an empty catalog should not get its default model injected as a surprise fallback.
		const listed = result.models.filter(model => !(result.remoteError === null && remote.length === 0 && model.source === "configured" && model.id === settings.name));
		const models = merge_models(
			listed.map(model => ({ id: model.id, source: model.source, ...(model.metadata ? { metadata: model.metadata } : {}) })),
			fallback_models(provider, settings, env, false),
		);
		cache_models(provider, fingerprint, models);
		return models;
	} catch (err) {
		if (options.signal?.aborted) throw options.signal.reason ?? err;
		if (cached && cached.fingerprint === fingerprint) return merge_models(cached.models, fallback_models(provider, settings, env, true));
		return fallback_models(provider, settings, env);
	}
};

const outcome_for = (state: ReturnType<typeof read_task_state>, task: task_id, provider: string, model: string): task_outcome | undefined => state.stats[task]?.[provider]?.[model];

const score_and_reason = (verified: boolean, outcome: task_outcome | undefined, now: number) => {
	// Bayesian smoothing avoids treating one successful request as proof of superiority.
	const recentFailures = outcome?.failureTimes.filter(at => at > 0 && at <= now && now - at <= 7 * 86400000).length ?? 0;
	const successes = outcome?.lastSuccessAt && now - outcome.lastSuccessAt <= 7 * 86400000 ? Math.min(outcome.successes, 20) : 0;
	const reliability = (3 + successes) / (4 + successes + recentFailures);
	const coolingDown = !!outcome && outcome.consecutiveFailures >= 2 && outcome.lastFailureAt > 0 && now - outcome.lastFailureAt <= 30 * 60 * 1000;
	const score = 80 * reliability + (verified ? 10 : 0);
	const reason = coolingDown ? "Cooling down after repeated failures" : successes || recentFailures ? "Ranked by observed task completion history" : verified ? "Compatible output modality; not yet evaluated" : "Unverified capabilities; eligible for fallback";
	return { score: Math.round(score * 10) / 10, reason, coolingDown, recentFailures };
};

const merge_metadata = (native: provider_model_metadata | undefined, external: catalog_model | undefined): catalog_model | undefined => {
	if (!native && !external) return undefined;
	const input = native?.modalities?.input ?? external?.modalities?.input;
	const output = native?.modalities?.output ?? external?.modalities?.output;
	const family = native?.family ?? external?.family;
	const reasoning = native?.reasoning ?? external?.reasoning;
	return {
		...(family !== undefined && { family }),
		...(reasoning !== undefined && { reasoning }),
		...(input || output ? { modalities: { ...(input && { input }), ...(output && { output }) } } : {}),
	};
};

const is_local_settings = (provider: string, settings: { protocol?: string; address?: string; proxy?: boolean }, env: env) => {
	if (provider_custom_base(provider, env) || settings.proxy || settings.protocol === "ollama") return true;
	try {
		return ["localhost", "127.0.0.1", "[::1]"].includes(new URL(settings.address || "").hostname);
	} catch {
		return false;
	}
};

export type rank_options = { refresh?: boolean; now?: number; signal?: AbortSignal };
type internal_rank_options = rank_options & { discovery?: Map<string, Promise<model_entry_like[]>> };

type provider_rank_input = {
	provider: ReturnType<typeof provider_summaries>["providers"][number];
	settings: { protocol?: string; address?: string; name?: string; key?: string; proxy?: boolean } | null;
	adapter: "openai" | "gemini" | null;
};

const rank_internal = async (task: task_id, env: env = process.env, options: internal_rank_options = {}): Promise<route_candidate[]> => {
	if (!task_ids.includes(task)) throw new Error("unsupported task");
	const now = options.now ?? Date.now();
	const summaries = provider_summaries(env).providers.filter(provider => provider.configured);
	const provider_order = new Map(summaries.map((provider, index) => [provider.id, index]));
	const state = read_task_state(env);
	if (options.signal?.aborted) throw options.signal.reason ?? new Error("aborted");
	const inputs: provider_rank_input[] = summaries.map(provider => {
		let settings: provider_rank_input["settings"] = null;
		try { settings = provider_settings(provider.id, env).settings; } catch { /* unsupported provider summary */ }
		const adapter = task === "images" ? image_adapter(provider.id, env) : null;
		return { provider, settings, adapter };
	});
	// models.dev is only useful for hosted providers; local proxies and custom base URLs are not on it and tests rightly fail if we phone home anyway.
	const needs_catalog = inputs.some(input => input.settings && (task !== "images" || input.adapter) && !is_local_settings(input.provider.id, input.settings, env));
	const catalog_request = needs_catalog ? load_catalog() : Promise.resolve({} as catalog);
	const per_provider = await Promise.all(
		inputs.map(async ({ provider, settings, adapter }) => {
			if (!settings) return { provider, models: [] as model_entry_like[] };
			if (task === "images" && !adapter) return { provider, models: [] as model_entry_like[] };
			let models: model_entry_like[];
			try {
				let pending = options.discovery?.get(provider.id);
				if (!pending) {
					pending = discover_provider_models(provider.id, settings, env, options);
					options.discovery?.set(provider.id, pending);
				}
				models = await pending;
			} catch (err) {
				if (options.signal?.aborted) throw options.signal.reason ?? err;
				models = fallback_models(provider.id, settings, env);
			}
			if (task === "images") {
				const image = provider_definition_for(provider.id)?.image;
				const default_image = image?.default_model ? (image.model_env && env[image.model_env]) || image.default_model : undefined;
				if (default_image && !models.some(model => model.id === default_image)) models = [...models, { id: default_image, source: "configured" }];
			}
			return { provider, models };
		}),
	);
	// clankers filtered out empty-catalog defaults to stop unrelated localhost fallbacks, then wondered why local-only setups had no model at all.
	if (!per_provider.some(({ models }) => models.some(model => model.source === "provider"))) {
		for (const input of inputs) {
			if (!input.settings || (task === "images" && !input.adapter)) continue;
			// Image routing must not turn an arbitrary local OpenAI-compatible proxy default into a surprise image generator.
			if (task === "images" && !provider_definition_for(input.provider.id)?.image?.default_model) continue;
			const group = per_provider.find(item => item.provider.id === input.provider.id);
			if (group) group.models = merge_models(group.models, fallback_models(input.provider.id, input.settings, env, true));
		}
	}
	const catalog_data = await catalog_request;
	options.signal?.throwIfAborted();
	const candidates: route_candidate[] = [];
	const seen = new Set<string>();
	const kind = task_kind(task);
	for (const { provider, models } of per_provider) {
		for (const entry of models) {
			const key = JSON.stringify([provider.id, entry.id]);
			if (!entry.id || seen.has(key)) continue;
			seen.add(key);
			const metadata = merge_metadata(entry.metadata, catalog_lookup(catalog_data, provider.id, entry.id));
			const meta = classify_model(entry.id, metadata);
			const output = metadata?.modalities?.output;
			const verified = Array.isArray(output) && output.includes(kind);
			if (!verified && meta.kind !== "unknown") continue;
			const scored = score_and_reason(verified, outcome_for(state, task, provider.id, entry.id), now);
			candidates.push({
				provider: provider.id,
				providerLabel: provider.label,
				logo: provider.logo,
				accent: provider.accent,
				model: entry.id,
				...scored,
				preferred: false,
				recommended: false,
				meta,
			});
		}
	}
	const automatic = candidates.sort((a, b) => {
		if (a.coolingDown !== b.coolingDown) return a.coolingDown ? 1 : -1;
		if (b.score !== a.score) return b.score - a.score;
		const order = (provider_order.get(a.provider) ?? 999) - (provider_order.get(b.provider) ?? 999);
		return order !== 0 ? order : a.model.localeCompare(b.model);
	});
	const recommended = automatic[0] || null;
	if (recommended) recommended.recommended = true;
	const preference = state.preferences[task] || null;
	let preferred: route_candidate | null = null;
	if (preference) {
		const normalized = normalize_provider(preference.provider);
		preferred = candidates.find(candidate => candidate.provider === normalized && candidate.model === preference.model) || null;
		if (preferred) preferred.preferred = true;
	}
	if (!preferred) return automatic;
	return [preferred, ...automatic.filter(candidate => candidate !== preferred)];
};

export const rank_candidates = (task: task_id, env: env = process.env, options: rank_options = {}): Promise<route_candidate[]> => rank_internal(task, env, options);

const resolve_internal = async (task: task_id, env: env, options: internal_rank_options): Promise<task_view> => {
	const ordered = await rank_internal(task, env, options);
	const preferred = ordered.find(candidate => candidate.preferred) || null;
	const recommended = ordered.find(candidate => candidate.recommended) || null;
	const groups = new Map<string, route_choice_group>();
	for (const candidate of ordered) {
		let group = groups.get(candidate.provider);
		if (!group) {
			group = { provider: candidate.provider, label: candidate.providerLabel, logo: candidate.logo, accent: candidate.accent, models: [] };
			groups.set(candidate.provider, group);
		}
		group.models.push(candidate);
	}
	return {
		id: task,
		label: task_definitions[task].label,
		description: task_definitions[task].description,
		kind: task_kind(task),
		preference: preferred ? { provider: preferred.provider, model: preferred.model } : null,
		preferred,
		recommended,
		choices: [...groups.values()],
	};
};

export const resolve_task_models = (task: task_id, env: env = process.env, options: rank_options = {}): Promise<task_view> => resolve_internal(task, env, options);

export const tasks_overview = async (env: env = process.env, options: rank_options = {}) => {
	const shared: internal_rank_options = { ...options, now: options.now ?? Date.now(), discovery: new Map() };
	const tasks = await Promise.all(task_ids.map(task => resolve_internal(task, env, shared)));
	return { tasks, web: web_research_enabled(env) };
};

export type routing_attempt = { provider: string; model: string; reason: string };

export class TaskRoutingError extends Error {
	task: task_id;
	attempts: routing_attempt[];
	constructor(task: task_id, attempts: routing_attempt[]) {
		const label = task_definitions[task].label;
		const detail = attempts.length ? ` Tried ${attempts.map(item => `${item.provider}/${item.model} (${item.reason})`).join("; ")}.` : "";
		super(`No connected ${task === "images" ? "image" : "text"} model completed ${label}.${detail}`);
		this.name = "TaskRoutingError";
		this.task = task;
		this.attempts = attempts;
	}
}

const safe_reason = (err: unknown): string => {
	if (err instanceof Error) {
		const message = err.message
			.replace(/[\u0000-\u001f\u007f]+/g, " ")
			.replace(/\s+/g, " ")
			.trim();
		if (message && message.length <= 140 && !/bearer|api[_ -]?key|sk-[a-z0-9]/i.test(message)) return message;
	}
	return "request failed";
};

const abort_error = (signal: AbortSignal) => (signal.reason instanceof Error ? signal.reason : new Error("aborted"));

export type run_text_options<T> = {
	env?: env;
	signal?: AbortSignal;
	maxAttempts?: number;
	now?: number;
	refresh?: boolean;
	validate?: (value: T) => boolean;
	execute: (candidate: { provider: string; model: string; route: route_candidate }, prompt: string) => Promise<T>;
	on_attempt?: (candidate: route_candidate) => void;
};

export type routed_text_result<T> = {
	value: T;
	provider: string;
	providerLabel: string;
	model: string;
	preferred: boolean;
	fallbackFrom?: routing_attempt[];
};

type execution_options = Pick<run_text_options<unknown>, "env" | "signal" | "maxAttempts" | "now" | "refresh" | "on_attempt">;

const execute_ranked = async <T>(task: task_id, options: execution_options, cap: number, execute: (candidate: route_candidate) => Promise<T>): Promise<routed_text_result<T>> => {
	const env = options.env ?? process.env;
	const ranked = await rank_candidates(task, env, options);
	const attempts: routing_attempt[] = [];
	const requested = options.maxAttempts ?? cap;
	const limit = Number.isFinite(requested) ? Math.max(1, Math.min(Math.ceil(requested), cap)) : cap;
	const record = (candidate: route_candidate, success: boolean) => {
		// wtf is this comment: Telemetry must not turn a completed generation into a duplicate paid request.
		try {
			record_task_outcome(task, candidate.provider, candidate.model, success, env, options.now ?? Date.now());
		} catch {
			/* best-effort telemetry */
		}
	};
	for (const candidate of ranked) {
		if (options.signal?.aborted) throw abort_error(options.signal);
		if (attempts.length >= limit) break;
		options.on_attempt?.(candidate);
		let value: T;
		try {
			value = await execute(candidate);
			if (options.signal?.aborted) throw abort_error(options.signal);
		} catch (err) {
			if (options.signal?.aborted) throw abort_error(options.signal);
			attempts.push({ provider: candidate.provider, model: candidate.model, reason: safe_reason(err) });
			record(candidate, false);
			continue;
		}
		record(candidate, true);
		return { value, provider: candidate.provider, providerLabel: candidate.providerLabel, model: candidate.model, preferred: candidate.preferred, ...(attempts.length ? { fallbackFrom: attempts } : {}) };
	}
	throw new TaskRoutingError(task, attempts);
};

export const run_text_task = async <T>(task: Exclude<task_id, "images">, promptContext: string, options: run_text_options<T>): Promise<routed_text_result<T>> =>
	execute_ranked(task, options, 4, async candidate => {
		const value = await options.execute({ provider: candidate.provider, model: candidate.model, route: candidate }, promptContext);
		if (options.signal?.aborted) throw abort_error(options.signal);
		if (options.validate && !options.validate(value)) throw new Error("validation failed");
		return value;
	});

export type run_image_options = {
	env?: env;
	signal?: AbortSignal;
	maxAttempts?: number;
	now?: number;
	refresh?: boolean;
	on_attempt?: (candidate: route_candidate) => void;
};

export type routed_image_result = {
	image: generated_image;
	provider: string;
	providerLabel: string;
	model: string;
	preferred: boolean;
	fallbackFrom?: routing_attempt[];
};

export const run_image_task = async (prompt: string, options: run_image_options = {}): Promise<routed_image_result> => {
	const { value: image, ...route } = await execute_ranked("images", options, 3, async candidate => {
		const image = await generate_image_with(candidate.provider, candidate.model, prompt, options.env ?? process.env, options.signal);
		if (!image || !image.data.length) throw new Error("invalid image response");
		return image;
	});
	return { image, ...route };
};

export const task_label = (task: task_id) => task_definitions[task].label;

export const explain_task_error = (err: unknown) => (err instanceof TaskRoutingError ? err.message : null);

export const generate_text_for_task = (candidate: { provider: string; model: string }, prompt: string, topic: string, env: env, schema: Record<string, unknown> | undefined, signal: AbortSignal | undefined, history: { role: string; content: string }[] = []) =>
	generate_with(candidate.provider, candidate.model, prompt, topic, env, history, schema, signal);
