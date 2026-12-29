import { provider_branding } from '../llm/branding.ts';
// Audio providers share the model catalog, but never enter the text-model router.
import { read_json } from '../../providers/http.ts';
import { update_env_file } from '../../modules/llm/setup.ts';
import { ModelError } from '../../modules/llm/state.ts';
import { tts_settings } from './tts_settings.ts';

type Env = Record<string, string | undefined>;
type AudioModel = { id: string; name: string; source: 'provider' | 'configured'; mode: 'tts' | 'stt' };
type Voice = { id: string; name: string };
export const is_audio_provider = (id: string) => id === 'gradium' || id === 'elevenlabs';
const key_for = (id: string, env: Env) => id === 'gradium' ? env.GRADIUM_API_KEY : env.ELEVENLABS_API_KEY || env.ELEVEN_API_KEY;
const eleven_stt = ['scribe_v1','scribe_v2','scribe_v3'];
const defaults = (id: string, env: Env): AudioModel[] => id === 'gradium' ? [
  { id: 'full-duplex-tts', name: 'Full-duplex TTS', source: 'configured', mode: 'tts' },
  { id: 'default', name: 'Gradium transcription', source: 'configured', mode: 'stt' }
] : [
  ...[...new Set([env.ELEVEN_TTS_MODEL || 'eleven_multilingual_v2','eleven_multilingual_v2','eleven_flash_v2_5','eleven_turbo_v2_5','eleven_v3','eleven_v4','eleven_v4_turbo'])].map(id=>({id,name:id,source:'configured' as const,mode:'tts' as const})),
  ...eleven_stt.map(id=>({id,name:id,source:'configured' as const,mode:'stt' as const}))
];
const gradium_host = (env: Env) => {
  const host=(env.GRADIUM_HOST||'api.gradium.ai').trim();
  if(!/^[a-z0-9.-]+(?::[0-9]{1,5})?$/i.test(host))throw new ModelError('invalid Gradium host');
  return host;
};
const selected = (id: string, env: Env) => ({
  activeTts: (env.TTS_PROVIDER === (id==='elevenlabs'?'eleven':id) || env.TTS_PROVIDER===id) ? id==='gradium'?'full-duplex-tts':env.ELEVEN_TTS_MODEL||'eleven_multilingual_v2':null,
  activeStt: env.TRANSCRIPTION_PROVIDER===id ? id==='gradium'?'default':env.ELEVEN_STT_MODEL||'scribe_v2':null
});
export const audio_provider_summaries = (env: Env = process.env) => ['gradium','elevenlabs'].map(id=>({
  id,label:id==='gradium'?'Gradium':'ElevenLabs',...provider_branding(id),
  capability:'audio' as const, keyRequired:true, configured:!!key_for(id,env)?.trim(),
  selected:!!(selected(id,env).activeTts||selected(id,env).activeStt),
  defaultModel:id==='gradium'?'full-duplex-tts':'eleven_multilingual_v2', ...selected(id,env)
}));
const request = (url:string,key:string,id:string,signal:AbortSignal) => fetch(url,{headers:id==='gradium'?{'x-api-key':key}:{'xi-api-key':key},redirect:'error',signal}).then(response=>read_json(response,2*1024*1024));
export async function audio_catalog(id:string, env:Env=process.env, options:{voices?:boolean;signal?:AbortSignal}={}) {
  if(!is_audio_provider(id))throw new ModelError('unsupported audio provider');
  const key=key_for(id,env)?.trim(), fallback=defaults(id,env);
  const timeout=AbortSignal.timeout(6000),signal=options.signal?AbortSignal.any([options.signal,timeout]):timeout;
  let models=fallback,voices:Voice[]=[],remoteError:string|null=null;
  if(!key)remoteError='Connect an API key in Settings to discover your provider models and voices.';
  else {
    if(id==='elevenlabs')try {
      const response=await request('https://api.elevenlabs.io/v1/models',key,id,signal);
      if(!Array.isArray(response))throw new Error('invalid model catalog');
      const live:AudioModel[]=response.filter(item=>item && typeof item.model_id==='string' && item.can_do_text_to_speech===true)
        .map(item=>({id:item.model_id,name:typeof item.name==='string'?item.name:item.model_id,source:'provider',mode:'tts'}));
      if(live.length){ const seen=new Set(live.map(item=>item.id));models=[...live,...fallback.filter(item=>!seen.has(item.id))]; }
    }catch{remoteError='Live model discovery failed; showing configured models.';}
    if(options.voices)try {
      const response=await request(id==='gradium'?'https://'+gradium_host(env)+'/api/voices/?include_catalog=true&limit=250':'https://api.elevenlabs.io/v2/voices?page_size=100',key,id,signal);
      const items=id==='gradium'?response:response && typeof response==='object' && 'voices' in response?response.voices:null;
      if(!Array.isArray(items))throw new Error('invalid voice catalog');
      voices=items.flatMap(item=>{const voice=id==='gradium'?item?.uid:item?.voice_id;return typeof voice==='string' && /^[a-zA-Z0-9_-]{1,100}$/.test(voice)?[{id:voice,name:typeof item.name==='string'?item.name:voice}]:[];});
    }catch{remoteError=[remoteError,'Voice discovery failed; enter voice IDs manually.'].filter(Boolean).join(' ');}
  }
  return {provider:id, capability:'audio', models,voices, ...selected(id,env),activeProvider:false,activeModel:null,remoteError};
}
export function select_audio_model(id:string, model:unknown, env:Env=process.env, directory=process.cwd()) {
  if(!is_audio_provider(id)||typeof model!=='string'||!/^[a-zA-Z0-9_-]{1,100}$/.test(model))throw new ModelError('invalid audio model');
  if(!key_for(id,env)?.trim())throw new ModelError('Connect the audio provider in Settings first.');
  const stt=id==='gradium'?model==='default':eleven_stt.includes(model);
  const tts=id==='gradium'?model==='full-duplex-tts':/^eleven_[a-zA-Z0-9_-]+$/.test(model);
  if(!stt&&!tts)throw new ModelError('unsupported audio model');
  const provider=id==='elevenlabs'?'eleven':id;
  if(tts&&!tts_settings(env).providers.find(item=>item.id===provider)?.configured)throw new ModelError('Configure the podcast voices in Settings first.');
  const updates:Record<string,string>=stt?{TRANSCRIPTION_PROVIDER:id,...(id==='elevenlabs'?{ELEVEN_STT_MODEL:model}:{})}:{TTS_PROVIDER:provider,...(id==='elevenlabs'?{ELEVEN_TTS_MODEL:model}:{})};
  update_env_file(directory,updates); Object.assign(env,updates);
  return {provider:id,model,capability:'audio',mode:stt?'stt':'tts'};
}
