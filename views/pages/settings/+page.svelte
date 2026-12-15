<script>
	import { page } from "$app/state";
	import { getIcon } from "$lib/icons/icons.js";
	import { PUBLIC_APP_NAME, PUBLIC_APP_HOST } from "$env/static/public";

	import Dropdown from "$lib/components/Dropdown.svelte";
	import Aside from "$lib/includes/Aside.svelte";
	import Alerts from "$lib/components/Alerts.svelte";
	import Switch from "$lib/components/Switch.svelte";

	const tabs = [
		{ id: "general", label: "General", icon: "settings" },
		{ id: "plugins", label: "Plugins", icon: "puzzle" },
		{ id: "api-keys", label: "API keys", icon: "key" },
		{ id: "misc", label: "Misc", icon: "sliders" },
	];
	const models = [
		"Gemini 4 Argon",
		"Gemini 4 Hydrogen"
	];

	const themes = ["Dark"];

	let activeTab = $state("general");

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

	let keys = $state({
		openai: "gsrhhr5h5hwefliuahbolaerbg",
		anthropic: "glaieu5gbw45ybvg",
		gemini: "",
	});

	let show = $state({
		openai: false,
		anthropic: false,
		gemini: false,
	});

	const providers = [
		{ id: "openai", name: "OpenAI", placeholder: "sk-..." },
		{ id: "anthropic", name: "Anthropic", placeholder: "sk-ant-..." },
		{ id: "gemini", name: "Google Gemini", placeholder: "AIza..." },
	];

	let autoSave = $state(true);
	let saved = $state(false);

	function save() {
		saved = true;
		setTimeout(() => (saved = false), 2000);
	}
</script>

<Aside />
<Alerts />

<main class="max-w-7xl mx-auto px-4 sm:px-6 py-10 flex items-start gap-8">
	<div class="w-full space-y-10 text-zinc-200">
		<header class="flex flex-col md:flex-row md:items-center justify-between gap-4 border-b border-zinc-800/80 pb-4">
			<h1 class="text-xl font-medium tracking-tight text-zinc-100">Settings</h1>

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
			<section class="space-y-4">
				<h2 class="text-xs font-semibold uppercase tracking-wider text-zinc-500">General</h2>

				<div class="divide-y divide-zinc-800/60 border-y border-zinc-800/60">
					<div class="flex flex-col sm:flex-row sm:items-center justify-between gap-4 py-4">
						<div>
							<h3 class="text-sm font-medium text-zinc-200">Workspace Name</h3>
							<p class="text-xs text-zinc-400 mt-0.5">Shown in the sidebar and exported notes.</p>
						</div>
						<input type="text" bind:value={name} class="w-full sm:w-64 px-3 py-1.5 text-sm bg-white/5 border border-zinc-800 rounded-lg text-zinc-200 placeholder-zinc-500 focus:outline-none focus:border-zinc-600 transition-colors" />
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

					<div class="flex items-center justify-between gap-4 py-4">
						<div>
							<h3 class="text-sm font-medium text-zinc-200">Stream Responses</h3>
							<p class="text-xs text-zinc-400 mt-0.5">Render tokens incrementally as they generate.</p>
						</div>
						<Switch bind:checked={stream} />
					</div>
				</div>
			</section>
		{:else if activeTab === "plugins"}
			<section class="space-y-4">
				<div class="flex items-center justify-between">
					<h2 class="text-xs font-semibold uppercase tracking-wider text-zinc-500">Installed Plugins</h2>
					<span class="text-xs text-zinc-600 tabular-nums">
						{plugins.filter((p) => p.enabled).length} of {plugins.length} active
					</span>
				</div>

				<div class="divide-y divide-zinc-800/60 border-y border-zinc-800/60">
					{#each plugins as plugin (plugin.id)}
						<div class="group flex items-center justify-between gap-4 py-4 px-2 -mx-2 rounded-lg hover:bg-zinc-900/50 transition-colors">
							<div class="flex items-center gap-3.5 min-w-0">
								<div class="flex-shrink-0 text-zinc-400 group-hover:text-zinc-200 transition-colors">
									{@html getIcon(plugin.icon, "size-5")}
								</div>
								<div class="min-w-0 flex-1">
									<h3 class="text-sm font-medium text-zinc-200 group-hover:text-white truncate">
										{plugin.name}
									</h3>
									<p class="text-xs text-zinc-400 line-clamp-1 mt-0.5">
										{plugin.text}
									</p>
								</div>
							</div>
							<Switch bind:checked={plugin.enabled} class="hidden" />
						</div>
					{/each}
				</div>
			</section>
		{:else if activeTab === "api-keys"}
			<section class="space-y-4">
				<div class="flex items-center justify-between">
					<h2 class="text-xs font-semibold uppercase tracking-wider text-zinc-500">Provider API Keys</h2>
					<span class="text-xs text-zinc-500">Stored locally in browser</span>
				</div>

				<div class="divide-y divide-zinc-800/60 border-y border-zinc-800/60">
					{#each providers as provider (provider.id)}
						<div class="flex flex-col sm:flex-row sm:items-center justify-between gap-4 py-4">
							<div>
								<h3 class="text-sm font-medium text-zinc-200">{provider.name}</h3>
								<p class="text-xs text-zinc-400 mt-0.5">
									{keys[provider.id] ? "Configured" : "Not set"}
								</p>
							</div>

							<div class="flex items-center gap-2 w-full sm:w-80">
								<input
									type={show[provider.id] ? "text" : "password"}
									bind:value={keys[provider.id]}
									placeholder={provider.placeholder}
									class="w-full px-3 py-1.5 text-sm font-mono bg-white/5 border border-zinc-800 rounded-lg text-zinc-200 placeholder-zinc-600 focus:outline-none focus:border-zinc-600 transition-colors" />
								<button type="button" onclick={() => (show[provider.id] = !show[provider.id])} class="px-2.5 py-1.5 text-xs text-zinc-400 hover:text-zinc-200 bg-white/5 hover:bg-white/10 rounded-lg transition-colors flex-shrink-0">
									{show[provider.id] ? "Hide" : "Show"}
								</button>
							</div>
						</div>
					{/each}
				</div>
			</section>
		{:else if activeTab === "misc"}
			<section class="space-y-4">
				<h2 class="text-xs font-semibold uppercase tracking-wider text-zinc-500">Data & Miscellaneous</h2>

				<div class="divide-y divide-zinc-800/60 border-y border-zinc-800/60">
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
						<button type="button" class="px-3.5 py-1.5 text-xs font-medium text-zinc-200 bg-white/5 hover:bg-white/10 border border-zinc-800 rounded-lg transition-colors self-start sm:self-auto"> Export JSON </button>
					</div>

					<div class="flex flex-col sm:flex-row sm:items-center justify-between gap-4 py-4">
						<div>
							<h3 class="text-sm font-medium text-red-400">Clear Local Cache</h3>
							<p class="text-xs text-zinc-400 mt-0.5">Remove cached embeddings and temporary session data.</p>
						</div>
						<button type="button" class="px-3.5 py-1.5 text-xs font-medium text-red-400 bg-red-500/10 hover:bg-red-500/20 border border-red-500/20 rounded-lg transition-colors self-start sm:self-auto"> Clear Cache </button>
					</div>
				</div>
			</section>
		{/if}

		<footer class="flex items-center justify-end gap-3 pt-2">
			{#if saved}
				<span class="text-xs text-zinc-400">Changes saved</span>
			{/if}
			<button type="button" onclick={save} class="px-4 py-2 text-xs font-medium bg-zinc-200 text-zinc-950 hover:bg-white rounded-full transition-colors"> Save Changes </button>
		</footer>
	</div>
</main>
