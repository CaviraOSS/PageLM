# PageLM UI kit (beUI registry, MIT)

Files here are copied from the public MIT [beUI registry](https://beui.dev) source (`starc007/ui-components`): the MIT licence is kept in [LICENSE](LICENSE). They drive the workspace shell:

- `dock` — Dock and MobileNav pill navigation.
- `shared-layout-bg` — hover gliding pill in the rail.
- `tooltip`, `tabs`, `command-palette` (Ctrl+K), `morphing-modal`, `animated-toast-stack`, `switch`, `number-ticker`, `text-reveal`, `loader`, `button` (base, stateful, magnetic), `magnetic`.

PageLM changes, kept to the boundaries:

- Imports resolve relative to this directory.
- Portal contents are wrapped in `<div className="pagelm-ui" data-beui-portal>` so the AMOLED token scope in `styles/workspace/motion/ui-kit.css` reaches them.
- Modal and palette scrims are `bg-black/70 backdrop-blur-md` instead of a pale tint.
- Helper `lib/` files are the registry ones, unmodified.

Only beUI (MIT) source is vendored here. OrbUI, OriginKit and Wensity did not establish a public-repo redistribution grant, so none of their source or SVGs were copied.
