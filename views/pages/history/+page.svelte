<script>
	import { getIcon } from "$lib/icons/icons.js";
	import Aside from "$lib/includes/Aside.svelte";
	import Alerts from "$lib/components/Alerts.svelte";

	const history = [
		{
			name: "Understanding Large Language Models",
			date: "2025-06-01",
			desc: "Learned about the architecture, training process, and applications of Large Language Models (LLMs).",
			icon: "book",
			uuid: 1,
		},
		{
			name: "Svelte 5 Runes Deep Dive",
			date: "2026-01-15",
			desc: "Explored fine-grained reactivity using $state, $derived, and $effect across complex component trees.",
			icon: "code",
			uuid: 2,
		},
	];

	const grouped = $derived.by(() => {
		const sorted = [...history].sort((a, b) => new Date(b.date) - new Date(a.date));
		const groups = new Map();

		for (const item of sorted) {
			const year = new Date(item.date).getFullYear();
			if (!groups.has(year)) groups.set(year, []);
			groups.get(year).push(item);
		}

		return Array.from(groups, ([year, items]) => ({ year, items }));
	});
</script>

<Aside />
<Alerts />

<main class="max-w-7xl mx-auto px-4 sm:px-6 py-10 flex items-start gap-8">
	<div class="w-full space-y-10 text-zinc-200">
		<header class="border-b border-zinc-800/80 pb-4">
			<h1 class="text-xl font-medium tracking-tight text-zinc-100">History</h1>
		</header>

		<div class="space-y-10">
			{#each grouped as { year, items } (year)}
				<section class="space-y-3">
					<h2 class="text-xs font-semibold uppercase tracking-wider text-zinc-500">
						{year}
					</h2>

					<div class="divide-y divide-zinc-800/60 border-y border-zinc-800/60">
						{#each items as entry (entry.name + entry.date)}
							<a href={`/chats/${entry.uuid}`} class="group flex items-center justify-between gap-4 py-3.5 px-2 -mx-2 rounded-lg hover:bg-zinc-900/50 transition-colors">
								<div class="flex items-center gap-3.5 min-w-0">
									<div class="flex-shrink-0 text-zinc-400 group-hover:text-zinc-200 transition-colors">
										{@html getIcon(entry.icon, "size-5")}
									</div>
									<div class="min-w-0 flex-1">
										<h3 class="text-sm font-medium text-zinc-200 group-hover:text-white truncate">
											{entry.name}
										</h3>
										<p class="text-xs text-zinc-400 line-clamp-1 mt-0.5">
											{entry.desc}
										</p>
									</div>
								</div>

								<time datetime={entry.date} class="flex-shrink-0 text-xs tabular-nums text-zinc-500">
									{new Date(entry.date).toLocaleDateString("en-US", { month: "short", day: "numeric" })}
								</time>
							</a>
						{/each}
					</div>
				</section>
			{/each}
		</div>
	</div>
</main>
