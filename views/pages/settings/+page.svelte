<script>
	import { page } from "$app/state";
	import { onMount } from "svelte";
	import { getIcon } from "#lib/icons/icons.js";
	import { PUBLIC_APP_NAME, PUBLIC_APP_HOST } from "$app/env/public";

	import Dropdown from "#lib/components/Dropdown.svelte";
	import Aside from "#lib/includes/Aside.svelte";
	import Alerts from "#lib/components/Alerts.svelte";
	import Switch from "#lib/components/Switch.svelte";

	const tabs = [
		{ id: "general", label: "General", icon: "settings" },
		{ id: "plugins", label: "Plugins", icon: "puzzle" },
		{ id: "providers", label: "Providers", icon: "key" },
		{ id: "misc", label: "Misc", icon: "sliders" },
	];
	const models = ["Gemini 4 Argon", "Gemini 4 Hydrogen"];
	const themes = ["Dark"];

	let activeTab = $state("providers");

	let name = $state(PUBLIC_APP_NAME);
	let model = $state(models[0]);
	let theme = $state(themes[0]);
	let stream = $state(true);

	let plugins = $state([
		{
			id: "web-search",
			name: "Web Search",
			text: "Allow the assistant to fetch live web pages and recent documentation.",
			icon: "search",
			enabled: true,
		},
		{
			id: "code-runner",
			name: "Code Interpreter",
			text: "Execute sandboxed Python and JavaScript snippets inline.",
			icon: "code",
			enabled: true,
		},
		{
			id: "pdf-reader",
			name: "Document Parser",
			text: "Extract structured text and tables from uploaded PDFs.",
			icon: "book",
			enabled: false,
		},
	]);

	let autoSave = $state(true);
	let saved = $state(false);

	function save() {
		saved = true;
		setTimeout(() => (saved = false), 2000);
	}

	let providers = $state([]);
	let loading = $state(true);
	let error = $state("");

	let values = $state({});
	let revealed = $state({});
	let selected = $state({});
	let modelSearch = $state({});

	onMount(async () => {
		try {
			const res = await fetch(`${PUBLIC_APP_HOST}/api/v1/providers`);
			if (!res.ok) throw new Error(`Failed to load providers (${res.status})`);
			const json = (await res.json())?.data ?? [];
			providers = Array.isArray(json) ? json : [json];

			for (const provider of providers) {
				const meta = provider.meta;
				if (meta?.id) {
					selected[meta.id] = meta.models?.find((m) => m.default)?.id ?? meta.models?.[0]?.id ?? "";
				}
			}
		} catch (err) {
			error = err.message;
		} finally {
			loading = false;
		}
	});

	function format(num) {
		if (num >= 1_000_000) return `${(num / 1_000_000).toFixed(1).replace(/\.0$/, "")}M`;
		if (num >= 1_000) return `${(num / 1_000).toFixed(1).replace(/\.0$/, "")}K`;
		return String(num);
	}

	function validate(key, secret) {
		const val = values[key];
		if (!val) return null;
		return new RegExp(secret.pattern).test(val);
	}
</script>

<Aside />
<Alerts />

<main class="max-w-7xl mx-auto px-4 sm:px-6 py-10 flex items-start gap-8 select-none">
	<div class="w-full space-y-6 text-zinc-200">
		<header class="flex flex-col md:flex-row md:items-center justify-between gap-4 border-b border-white/5 pb-4">
			<h1 class="text-xl font-medium tracking-tight text-white">Settings</h1>

			<nav class="flex items-center gap-0.5 w-full md:w-auto md:min-w-96" aria-label="Settings sections">
				{#each tabs as tab (tab.id)}
					<button
						type="button"
						onclick={() => (activeTab = tab.id)}
						class="w-full py-2 px-4 first:rounded-l-full last:rounded-r-full transition-all duration-300 flex items-center justify-center gap-1.5 whitespace-nowrap {activeTab === tab.id
							? 'bg-zinc-800 text-zinc-200 rounded-l-full rounded-r-full'
							: 'bg-white/5 hover:bg-white/10 rounded-sm text-zinc-400 hover:text-zinc-300'}">
						<span class="text-sm">{tab.label}</span>
					</button>
				{/each}
			</nav>
		</header>

		{#if activeTab === "general"}
			<section class="bg-zinc-950/50 border border-white/5 rounded-2xl p-5 space-y-4">
				<h2 class="text-xs font-medium uppercase tracking-wider text-zinc-400">General</h2>

				<div class="divide-y divide-white/5 border-t border-white/5">
					<div class="flex flex-col sm:flex-row sm:items-center justify-between gap-4 py-4">
						<div>
							<h3 class="text-sm font-medium text-zinc-200">Workspace Name</h3>
							<p class="text-xs text-zinc-400 mt-0.5">Shown in the sidebar and exported notes.</p>
						</div>
						<input
							type="text"
							bind:value={name}
							class="w-full sm:w-64 px-4 py-1.5 text-xs bg-white/5 border border-white/10 rounded-full text-white placeholder:text-zinc-500 focus:outline-none focus:border-white/30 transition" />
					</div>

					<div class="flex flex-col sm:flex-row sm:items-center justify-between gap-4 py-4">
						<div>
							<h3 class="text-sm font-medium text-zinc-200">Default Model</h3>
							<p class="text-xs text-zinc-400 mt-0.5">Model used when starting a new session.</p>
						</div>
						<div class="w-full sm:w-64">
							<Dropdown options={models} bind:value={model} />
						</div>
					</div>

					<div class="flex flex-col sm:flex-row sm:items-center justify-between gap-4 py-4">
						<div>
							<h3 class="text-sm font-medium text-zinc-200">Appearance</h3>
							<p class="text-xs text-zinc-400 mt-0.5">Select your preferred interface theme.</p>
						</div>
						<div class="w-full sm:w-64">
							<Dropdown options={themes} bind:value={theme} />
						</div>
					</div>

					<div class="flex items-center justify-between gap-4 pt-4">
						<div>
							<h3 class="text-sm font-medium text-zinc-200">Stream Responses</h3>
							<p class="text-xs text-zinc-400 mt-0.5">Render tokens incrementally as they generate.</p>
						</div>
						<Switch bind:checked={stream} />
					</div>
				</div>
			</section>
		{:else if activeTab === "plugins"}
			<section class="bg-zinc-950/50 border border-white/5 rounded-2xl p-5 space-y-4">
				<div class="flex items-center justify-between">
					<h2 class="text-xs font-medium uppercase tracking-wider text-zinc-400">Installed Plugins</h2>
					<span class="text-xs text-zinc-500 tabular-nums">
						{plugins.filter((p) => p.enabled).length} of {plugins.length} active
					</span>
				</div>

				<div class="flex flex-col gap-1.5 border-t border-white/5 pt-3">
					{#each plugins as plugin (plugin.id)}
						<div class="group flex items-center justify-between gap-4 px-3 py-2.5 rounded-xl border border-transparent hover:bg-white/5 transition">
							<div class="flex items-center gap-3.5 min-w-0">
								<div class="shrink-0 text-zinc-400 group-hover:text-white transition">
									{@html getIcon(plugin.icon, "size-5")}
								</div>
								<div class="min-w-0 flex-1">
									<h3 class="text-sm font-medium text-zinc-200 group-hover:text-white truncate">
										{plugin.name}
									</h3>
									<p class="text-xs text-zinc-500 line-clamp-1 mt-0.5">
										{plugin.text}
									</p>
								</div>
							</div>
							<Switch bind:checked={plugin.enabled} class="hidden" />
						</div>
					{/each}
				</div>
			</section>
		{:else if activeTab === "providers"}
			{#if loading}
				<div class="flex flex-col gap-3">
					{#each Array(2) as _}
						<div class="h-64 rounded-2xl bg-zinc-950/50 border border-white/5 animate-pulse"></div>
					{/each}
				</div>
			{:else if error}
				<div class="rounded-2xl bg-red-500/10 border border-red-500/20 px-4 py-3 text-xs text-red-400">
					{error}
				</div>
			{:else if providers.length === 0}
				<div class="rounded-2xl bg-zinc-950/50 border border-white/5 py-12 text-center text-xs text-zinc-500">
					No providers found.
				</div>
			{:else}
				<div class="flex flex-col gap-4">
					{#each providers as provider (provider.meta.id)}
						{@const meta = provider.meta}
						{@const query = (modelSearch[meta.id] ?? "").trim().toLowerCase()}
						{@const filteredModels = (meta.models ?? []).filter(
							(m) => !query || m.name.toLowerCase().includes(query) || m.id.toLowerCase().includes(query)
						)}
						{@const active = meta.models?.find((m) => m.id === selected[meta.id])}

						<section class="bg-zinc-950/50 border border-white/5 rounded-2xl overflow-hidden flex flex-col">
							<div class="p-4 border-b border-white/5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
								<div class="min-w-0">
									<div class="flex items-center gap-2 flex-wrap">
										<h2 class="text-sm font-medium text-white">{meta.name}</h2>
										<span class="text-[10px] px-2 py-0.5 rounded-full bg-white/5 text-zinc-300">
											v{meta.version}
										</span>
										<span class="text-[10px] px-2 py-0.5 rounded-full bg-white/5 text-zinc-400">
											{meta.vendor}
										</span>
										<code class="text-[11px] font-mono text-zinc-500">{meta.id}</code>
									</div>
									<p class="text-xs text-zinc-400 mt-1 truncate">{meta.description}</p>
								</div>

								<div class="flex items-center gap-3 text-[11px] text-zinc-500 shrink-0">
									<span>Author: {meta.author}</span>
									<a
										href={meta.homepage}
										target="_blank"
										rel="noreferrer"
										class="px-2.5 py-1 rounded-full bg-white/5 hover:bg-white/10 text-zinc-300 transition">
										Homepage ↗
									</a>
								</div>
							</div>

							<div class="p-4 border-b border-white/5 flex flex-col gap-2.5">
								<div class="flex items-center justify-between gap-3">
									<div class="flex items-center gap-2">
										<h3 class="text-xs font-medium text-zinc-300">Models</h3>
										<span class="text-[11px] text-zinc-500 tabular-nums">
											{filteredModels.length}{query ? ` / ${meta.models?.length ?? 0}` : ""}
										</span>
									</div>

									<input
										type="text"
										bind:value={modelSearch[meta.id]}
										placeholder="Filter models..."
										class="w-48 sm:w-64 bg-white/5 border border-white/10 rounded-full px-3.5 py-1 text-xs text-white placeholder:text-zinc-500 focus:outline-none focus:border-white/30 transition" />
								</div>

								<div class="max-h-56 overflow-y-auto rounded-xl bg-black/20 border border-white/5 p-1.5 flex flex-col gap-1">
									{#if filteredModels.length === 0}
										<div class="py-6 text-center text-xs text-zinc-500">
											No matching models found.
										</div>
									{:else}
										{#each filteredModels as item (item.id)}
											{@const isSelected = selected[meta.id] === item.id}
											<button
												type="button"
												onclick={() => (selected[meta.id] = item.id)}
												title={item.description}
												class="px-3 py-2 rounded-xl border transition cursor-pointer flex items-center justify-between gap-3 text-left shrink-0 {isSelected
													? 'bg-white/7 border-white/10'
													: 'border-transparent hover:bg-white/5'}">
												<div class="flex items-center gap-2.5 min-w-0">
													<span
														class="size-2 rounded-full shrink-0 transition {isSelected
															? 'bg-white'
															: 'bg-zinc-700'}"></span>
													<span class="text-xs font-medium truncate {isSelected ? 'text-white' : 'text-zinc-200'}">
														{item.name}
													</span>
													<code class="text-[11px] font-mono text-zinc-500 truncate hidden sm:inline">
														{item.id}
													</code>
													{#if item.default}
														<span class="text-[10px] px-2 py-0.5 rounded-full bg-emerald-500/10 text-emerald-400 shrink-0">
															Default
														</span>
													{/if}
												</div>

												<div class="flex items-center gap-3 shrink-0 text-[11px] text-zinc-400 tabular-nums">
													<span class="hidden md:inline text-zinc-500">
														{item.capabilities?.length ?? 0} caps
													</span>
													<span>{format(item.context)} ctx</span>
													<span class="text-zinc-500">/</span>
													<span>{format(item.output)} out</span>
												</div>
											</button>
										{/each}
									{/if}
								</div>

								{#if active}
									<div class="flex flex-wrap items-center justify-between gap-2 px-1 text-[11px] text-zinc-400">
										<span class="truncate">
											<strong class="text-zinc-300 font-medium">{active.name}:</strong>
											{active.description}
										</span>
										<div class="flex flex-wrap gap-1 shrink-0">
											{#each active.capabilities ?? [] as cap}
												<span class="px-1.5 py-0.5 rounded-md bg-white/5 font-mono text-[10px] text-zinc-300">
													{cap}
												</span>
											{/each}
										</div>
									</div>
								{/if}
							</div>

							<div class="p-4 flex flex-col gap-3">
								<h3 class="text-xs font-medium text-zinc-300">Secrets</h3>
								<div class="flex flex-col gap-3">
									{#each meta.secrets ?? [] as secret (secret.name)}
										{@const key = `${meta.id}:${secret.name}`}
										{@const valid = validate(key, secret)}
										<div class="flex flex-col gap-1.5">
											<div class="flex items-center justify-between text-xs">
												<label for={key} class="flex items-center gap-2">
													<code class="font-mono text-zinc-200">{secret.name}</code>
													{#if secret.required}
														<span class="text-[10px] px-2 py-0.5 rounded-full bg-red-500/10 text-red-400">
															Required
														</span>
													{/if}
												</label>
												<span class="text-[11px] text-zinc-500">{secret.type}</span>
											</div>

											<p class="text-xs text-zinc-500">{secret.description}</p>

											<div class="flex gap-2">
												<input
													id={key}
													type={revealed[key] ? "text" : "password"}
													placeholder="Enter {secret.name}..."
													bind:value={values[key]}
													class="flex-1 rounded-full border bg-white/5 px-4 py-1.5 font-mono text-xs text-white placeholder:text-zinc-500 focus:outline-none transition {valid === true
														? 'border-emerald-500/50'
														: valid === false
															? 'border-red-500/50'
															: 'border-white/10 focus:border-white/30'}" />
												<button
													type="button"
													onclick={() => (revealed[key] = !revealed[key])}
													class="cursor-pointer rounded-full bg-white/5 hover:bg-white/10 border border-white/10 px-3.5 py-1.5 text-xs text-zinc-300 transition">
													{revealed[key] ? "Hide" : "Show"}
												</button>
											</div>

											{#if valid === false}
												<span class="text-[11px] text-red-400">
													Does not match pattern: <code class="font-mono">{secret.pattern}</code>
												</span>
											{/if}
										</div>
									{/each}
								</div>
							</div>
						</section>
					{/each}
				</div>
			{/if}
		{:else if activeTab === "misc"}
			<section class="bg-zinc-950/50 border border-white/5 rounded-2xl p-5 space-y-4">
				<h2 class="text-xs font-medium uppercase tracking-wider text-zinc-400">Data & Miscellaneous</h2>

				<div class="divide-y divide-white/5 border-t border-white/5">
					<div class="flex items-center justify-between gap-4 py-4">
						<div>
							<h3 class="text-sm font-medium text-zinc-200">Auto-save History</h3>
							<p class="text-xs text-zinc-400 mt-0.5">Automatically log completed sessions to History.</p>
						</div>
						<Switch bind:checked={autoSave} />
					</div>

					<div class="flex flex-col sm:flex-row sm:items-center justify-between gap-4 py-4">
						<div>
							<h3 class="text-sm font-medium text-zinc-200">Export Data</h3>
							<p class="text-xs text-zinc-400 mt-0.5">Download all notes, sources, and history as JSON.</p>
						</div>
						<button
							type="button"
							class="px-3.5 py-1.5 text-xs font-medium text-zinc-200 bg-white/5 hover:bg-white/10 border border-white/10 rounded-full transition cursor-pointer self-start sm:self-auto">
							Export JSON
						</button>
					</div>

					<div class="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pt-4">
						<div>
							<h3 class="text-sm font-medium text-red-400">Clear Local Cache</h3>
							<p class="text-xs text-zinc-400 mt-0.5">Remove cached embeddings and temporary session data.</p>
						</div>
						<button
							type="button"
							class="px-3.5 py-1.5 text-xs font-medium text-red-400 bg-red-500/10 hover:bg-red-500/20 border border-red-500/20 rounded-full transition cursor-pointer self-start sm:self-auto">
							Clear Cache
						</button>
					</div>
				</div>
			</section>
		{/if}

		<footer class="flex items-center justify-end gap-3 pt-1">
			{#if saved}
				<span class="text-xs text-zinc-400">Changes saved</span>
			{/if}
			<button
				type="button"
				onclick={save}
				class="px-4 py-2 text-xs font-medium bg-zinc-200 text-zinc-950 hover:bg-white rounded-full transition cursor-pointer">
				Save Changes
			</button>
		</footer>
	</div>
</main>