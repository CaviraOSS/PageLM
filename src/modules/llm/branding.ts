import { provider_definition_for } from './registry.ts';

const DEFAULT_ACCENT = '#a9c2ff';
const speech_marks: Record<string, {logo:string;accent:string}> = {
  gradium: {logo:'gradium.svg',accent:'#d5d5d5'},
  eleven: {logo:'elevenlabs.svg',accent:'#f4f4f2'},
  elevenlabs: {logo:'elevenlabs.svg',accent:'#f4f4f2'},
  edge: {logo:'edge.svg',accent:'#42b8d7'},
  google: {logo:'google.svg',accent:'#4285f4'},
  voxcpm: {logo:'voxcpm.png',accent:'#30cbe5'},
  speechsdk: {logo:'speechsdk.png',accent:'#c7bcff'}
};

// Each provider owns its accent and optional PNG filename. Everything else
// falls back to the square SVG mark at public/provider-logos/<id>.svg.
export const provider_branding = (id: string): { logo: string; accent: string } => {
  const provider = provider_definition_for(id) || speech_marks[id];
  return {
    logo: `/provider-logos/${provider?.logo || `${id}.svg`}`,
    accent: provider?.accent || DEFAULT_ACCENT
  };
};
