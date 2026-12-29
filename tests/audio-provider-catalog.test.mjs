import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync, readFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { audio_catalog, audio_provider_summaries, select_audio_model } from '../dist/modules/audio/catalog.js';
import { gradium_transcribe } from '../dist/providers/gradium/transcribe.js';
import { save_tts_settings, tts_settings } from '../dist/modules/audio/tts_settings.js';
test('audio provider catalog uses the documented endpoints and does not leak keys or recommend audio as chat', async () => {
  const before=globalThis.fetch, requests=[];
  globalThis.fetch=async (url,opts)=>{
    requests.push([url,opts.headers,opts.redirect]);
    if(url.includes('/v1/models'))return Response.json([{model_id:'eleven_flash_v2_5',name:'Flash',can_do_text_to_speech:true},{model_id:'not-tts',can_do_text_to_speech:false}]);
    if(url.includes('/v2/voices'))return Response.json({voices:[{voice_id:'voice_a',name:'Voice A'}]});
    if(url.includes('/api/voices/'))return Response.json([{uid:'voice_b',name:'Voice B'}]);
    throw new Error('unexpected endpoint');
  };
  try {
    const eleven=await audio_catalog('elevenlabs',{ELEVENLABS_API_KEY:'test-secret'},{voices:true});
    assert.equal(eleven.models.find(row=>row.id==='eleven_flash_v2_5').source,'provider');
    assert.ok(eleven.models.some(row=>row.id==='scribe_v2'&&row.mode==='stt'));
    assert.ok(!eleven.models.some(row=>row.id==='not-tts'));
    assert.deepEqual(eleven.voices,[{id:'voice_a',name:'Voice A'}]);
    assert.equal(eleven.activeProvider,false);
    const gradium=await audio_catalog('gradium',{GRADIUM_API_KEY:'test-secret'},{voices:true});
    assert.deepEqual(gradium.models.map(row=>row.id),['full-duplex-tts','default']);
    assert.deepEqual(gradium.voices,[{id:'voice_b',name:'Voice B'}]);
    assert.ok(!JSON.stringify([eleven,gradium,audio_provider_summaries({GRADIUM_API_KEY:'test-secret'})]).includes('test-secret'));
    assert.equal(requests[0][0],'https://api.elevenlabs.io/v1/models');
    assert.equal(requests[0][1]['xi-api-key'],'test-secret');
    assert.equal(requests[2][1]['x-api-key'],'test-secret');
    assert.ok(requests.every(row=>row[2]==='error'));
  }finally{globalThis.fetch=before;}
});
test('audio model selection persists independent podcast and transcription settings without changing LLM',()=>{
  const dir=mkdtempSync(join(tmpdir(),'pagelm-audio-catalog-'));
  try {
    const env={LLM_PROVIDER:'openai',OPENAI_MODEL:'chat-model',ELEVENLABS_API_KEY:'test-secret',ELEVEN_VOICE_A:'voice_a',GRADIUM_API_KEY:'gradium-test'};
    select_audio_model('elevenlabs','eleven_flash_v2_5',env,dir);
    assert.equal(env.TTS_PROVIDER,'eleven');
    assert.equal(env.ELEVEN_TTS_MODEL,'eleven_flash_v2_5');
    select_audio_model('gradium','default',env,dir);
    assert.equal(env.TRANSCRIPTION_PROVIDER,'gradium');
    assert.equal(env.LLM_PROVIDER,'openai');
    assert.equal(env.OPENAI_MODEL,'chat-model');
    assert.throws(()=>select_audio_model('gradium','full-duplex-tts',env,dir),/voices/);
    const saved=save_tts_settings({provider:'elevenlabs',values:{ELEVEN_STT_MODEL:'scribe_v3'},activate:false,transcription:true},env,dir);
    assert.equal(saved.transcription,'elevenlabs');
    assert.equal(env.ELEVEN_STT_MODEL,'scribe_v3');
    assert.equal(env.ELEVEN_TTS_MODEL,'eleven_flash_v2_5');
    assert.equal(env.ELEVEN_VOICE_A,'voice_a');
    assert.ok(!JSON.stringify(saved).includes('test-secret'));
    assert.match(readFileSync(join(dir,'.env'),'utf8'),/TRANSCRIPTION_PROVIDER=elevenlabs/);
  }finally{rmSync(dir,{recursive:true,force:true});}
});
test('Gradium STT consumes bounded NDJSON word events and requires a terminal event',async()=>{
  const signal=AbortSignal.timeout(5000), convert=async()=>Buffer.from('wav fixture'), env={GRADIUM_API_KEY:'secret'};
  const text=await gradium_transcribe(Buffer.from('fixture'),signal,env,async(url,options)=>{
    assert.equal(new URL(url).pathname,'/api/speech/asr');
    assert.equal(options.headers['x-api-key'],'secret');
    assert.equal(options.headers['content-type'],'audio/wav');
    return new Response('{"type":"text","text":"Hello"}\n{"type":"text","text":"world"}\n{"type":"end_of_stream"}\n');
  },convert);
  assert.equal(text,'Hello world');
  await assert.rejects(gradium_transcribe(Buffer.from('fixture'),signal,env,async()=>new Response('{"type":"text","text":"partial"}\n'),convert),/ended early/);
});


test('all speech providers and audio model catalogue entries supply local brand assets', () => {
  const providers = [...tts_settings({}).providers,...audio_provider_summaries({})];
  assert.equal(tts_settings({}).providers.length,8);
  for (const provider of providers) {
    assert.match(provider.logo,/^\/provider-logos\//,provider.id);
    assert.ok(existsSync(new URL('../public'+provider.logo,import.meta.url)),provider.logo);
  }
  assert.equal(providers.find(item=>item.id==='eleven').logo,providers.find(item=>item.id==='elevenlabs').logo);
});
