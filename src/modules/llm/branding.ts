import { provider_definition_for } from './registry.ts';

const DEFAULT_ACCENT = '#a9c2ff';

// Each provider owns its accent and optional PNG filename. Everything else
// falls back to the square SVG mark at public/provider-logos/<id>.svg.
export const provider_branding = (id: string): { logo: string; accent: string } => {
  const provider = provider_definition_for(id);
  return {
    logo: `/provider-logos/${provider?.logo || `${id}.svg`}`,
    accent: provider?.accent || DEFAULT_ACCENT
  };
};
