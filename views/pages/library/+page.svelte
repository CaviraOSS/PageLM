<script>
	import { getIcon } from "#lib/icons/icons.js";
	import Aside from "#lib/includes/Aside.svelte";
	import Alerts from "#lib/components/Alerts.svelte";

	const notes = [
		{
			name: "Understanding Large Language Models",
			date: "2025-06-01",
			text: "Learned about the architecture, training process, and applications of Large Language Models (LLMs).",
			icon: "book",
			uuid: 1,
		},
	];

	const podcasts = [
		{
			name: "Understanding Large Language Models",
			date: "2025-06-01",
			text: "Learned about the architecture, training process, and applications of Large Language Models (LLMs).",
			icon: "book",
			uuid: 1,
		},
	];

	const sources = [
		{
			name: "Understanding Large Language Models",
			date: "2025-06-01",
			text: "Learned about the architecture, training process, and applications of Large Language Models (LLMs).",
			icon: "book",
			uuid: 1,
		},
	];

	let activeTab = $state("all");

	const sections = [
		{ id: "notes", label: "Notes", items: notes },
		{ id: "podcasts", label: "Podcasts", items: podcasts },
		{ id: "sources", label: "Sources", items: sources },
	];

	const tabs = [{ id: "all", label: "All", count: notes.length + podcasts.length + sources.length }, ...sections.map((s) => ({ id: s.id, label: s.label, count: s.items.length }))];
	const visible = $derived(activeTab === "all" ? sections : sections.filter((section) => section.id === activeTab));

	function format(dateStr) {
		return new Date(dateStr).toLocaleDateString("en-US", {
			year: "numeric",
			month: "short",
			day: "numeric",
		});
	}
</script>

<Aside />
<Alerts />

<main class="max-w-7xl mx-auto px-4 sm:px-6 py-10 flex items-start gap-8">
	<div class="w-full space-y-10 text-zinc-200">
		<header class="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-zinc-800/80 pb-4">
			<h1 class="text-xl font-medium tracking-tight text-zinc-100">Library</h1>

			<nav class="flex items-center gap-0.5 w-full sm:w-auto sm:min-w-80" aria-label="Library categories">
				{#each tabs as tab (tab.id)}
					<button
						type="button"
						onclick={() => (activeTab = tab.id)}
						class="w-full py-2 px-4 first:rounded-l-full last:rounded-r-full transition-all duration-300 flex items-center justify-center gap-1.5 {activeTab === tab.id
							? 'bg-zinc-800 text-zinc-200 rounded-l-full rounded-r-full'
							: 'bg-white/5 hover:bg-white/10 rounded-sm text-zinc-400 hover:text-zinc-300'}">
						<span class="text-sm">{tab.label}</span>
						<span class="text-xs opacity-60 tabular-nums">{tab.count}</span>
					</button>
				{/each}
			</nav>
		</header>

		<div class="space-y-10">
			{#each visible as section (section.id)}
				<section class="space-y-3">
					<div class="flex items-center justify-between">
						<h2 class="text-xs font-semibold uppercase tracking-wider text-zinc-500">
							{section.label}
						</h2>
						<span class="text-xs text-zinc-600 tabular-nums">
							{section.items.length}
							{section.items.length === 1 ? "item" : "items"}
						</span>
					</div>

					{#if section.items.length > 0}
						<div class="divide-y divide-zinc-800/60 border-y border-zinc-800/60">
							{#each section.items as entry (`${section.id}-${entry.uuid}`)}
								<div class="group flex items-center justify-between gap-4 py-3.5 px-2 -mx-2 rounded-lg hover:bg-zinc-900/50 transition-colors">
									<div class="flex items-center gap-3.5 min-w-0">
										<div class="flex-shrink-0 text-zinc-400 group-hover:text-zinc-200 transition-colors">
											{@html getIcon(entry.icon, "size-5")}
										</div>
										<div class="min-w-0 flex-1">
											<h3 class="text-sm font-medium text-zinc-200 group-hover:text-white truncate">
												{entry.name}
											</h3>
											<p class="text-xs text-zinc-400 line-clamp-1 mt-0.5">
												{entry.text}
											</p>
										</div>
									</div>

									<time datetime={entry.date} class="flex-shrink-0 text-xs tabular-nums text-zinc-500">
										{format(entry.date)}
									</time>
								</div>
							{/each}
						</div>
					{:else}
						<p class="text-xs text-zinc-500 py-4 border-y border-zinc-800/60">
							No {section.label.toLowerCase()} yet.
						</p>
					{/if}
				</section>
			{/each}
		</div>
	</div>
</main>