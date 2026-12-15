<script>
	import { page } from "$app/stores";
	import { getIcon } from "$lib/icons/icons.js";

	import { PUBLIC_APP_NAME, PUBLIC_APP_HOST } from "$env/static/public";

	const appName = PUBLIC_APP_NAME;
	const appHost = PUBLIC_APP_HOST;
	const appLogo = appHost + "/favicon.ico";

	let currentPath = $state($page.url.pathname);

	const links = [
		{
			icon: "home",
			label: "Home",
			href: "/",
		},
		{
			icon: "clock",
			label: "History",
			href: "/history",
		},
		{
			icon: "bookmark",
			label: "Library",
			href: "/library",
		},
		{
			icon: "cog",
			label: "Settings",
			href: "/settings",
		},
	];
</script>

<aside class="lg:left-2 lg:top-1/2 lg:-translate-y-1/2 bg-black z-40 lg:hover:left-4 lg:translate-x-0 bottom-4 -translate-x-1/2 left-1/2 h-fit fixed p-2 border border-stone-900/50 backdrop-blur-xl flex lg:flex-col lg:gap-2 gap-4 text-lg group rounded-full lg:rounded-3xl duration-300 transition-all">
	<!-- I guess hide this too via settings menu. -->
	<a href="https://github.com/CaviraOSS/PageLM" target="_blank" class="hidden lg:flex items-center duration-300 ease-in-out transition-all px-1.5 py-2 lg:group-hover:px-3 mb-24">
		<img src={appLogo} alt="" class="size-8" />
		<span class="font-funnel opacity-0 w-0 lg:group-hover:w-32 lg:group-hover:opacity-100 duration-300 transition-all text-left lg:group-hover:pl-3">{appName}</span>
	</a>

	{#each links as link}
		<a href={link.href} class="flex items-center duration-300 ease-in-out transition-all p-2 px-2.5 lg:group-hover:px-4 {currentPath === link.href ? 'bg-zinc-800/80 backdrop-blur-xl text-white rounded-full' : 'hover:bg-zinc-900 hover:text-white rounded-2xl'}">
			{@html getIcon(link.icon, "size-6")}
			<span class="opacity-0 w-0 lg:group-hover:w-32 lg:group-hover:opacity-100 duration-300 transition-all text-left lg:group-hover:pl-4">{link.label}</span>
		</a>
	{/each}

	<!-- TODO: Add an UI option later in the settings menu to toggle this.  -->
	<a href="https://github.com/CaviraOSS/PageLM" target="_blank" class="hidden lg:flex items-center duration-300 ease-in-out transition-all p-2 px-2.5 lg:group-hover:px-4 hover:bg-zinc-900 hover:text-white rounded-2xl mt-24">
		{@html getIcon("info", "size-6")}
		<span class="opacity-0 w-0 lg:group-hover:w-32 lg:group-hover:opacity-100 duration-300 transition-all text-left lg:group-hover:pl-4">GitHub</span>
	</a>
</aside>
