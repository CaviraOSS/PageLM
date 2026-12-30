import { transcode } from '../../modules/audio/ffmpeg.ts';

type Env = Record<string,string|undefined>;
export type gradium_stt_word = { text: string; start: number; end: number };
// Gradium returns newline-delimited word events, not a single JSON object.
// A terminal event is mandatory so an interrupted stream cannot look complete.
export async function gradium_transcribe(data:Buffer, signal:AbortSignal, env:Env=process.env, request=fetch, convert=transcode, onWord?: (word: gradium_stt_word) => void) {
  const key=env.GRADIUM_API_KEY?.trim(),host=(env.GRADIUM_HOST||'api.gradium.ai').trim();
  if(!key)throw new Error('missing credentials');
  if(!/^[a-z0-9.-]+(?::[0-9]{1,5})?$/i.test(host))throw new Error('invalid gradium host');
  const wav=await convert(data,['-nostdin','-protocol_whitelist','pipe','-i','pipe:0','-vn','-sn','-dn','-ac','1','-ar','24000','-f','wav','pipe:1'],32*1024*1024,signal);
  const url=new URL('https://'+host+'/api/speech/asr');
  url.searchParams.set('json_config',JSON.stringify({language:'any'}));
  const response=await request(url.toString(),{method:'POST',headers:{'x-api-key':key,'content-type':'audio/wav'},body:new Uint8Array(wav),signal,redirect:'error'});
  if(!response.ok||!response.body){await response.body?.cancel().catch(()=>{});throw new Error('transcription service failed');}
  const reader=response.body.getReader(), decoder=new TextDecoder(), words:string[]=[];
  let buffer='',size=0,textSize=0,ended=false;
  const consume=(line:string)=>{
    if(!line.trim())return;
    const event=JSON.parse(line);
    if(event?.type==='error')throw new Error('transcription service failed');
    if(event?.type==='end_of_stream')ended=true;
    if(event?.type==='text'&&typeof event.text==='string'){
      textSize+=event.text.length+1;if(textSize>1000000)throw new Error('transcription too long');
      words.push(event.text);
      const start = typeof event.start_s === 'number' && Number.isFinite(event.start_s) ? event.start_s : undefined;
      const end = typeof event.stop_s === 'number' && Number.isFinite(event.stop_s) ? event.stop_s : undefined;
      if (start !== undefined && end !== undefined && end > start) onWord?.({ text: event.text, start, end });
    }
  };
  try {
    for(;;){
      const part=await reader.read();if(part.done)break;
      size+=part.value.length;if(size>16*1024*1024)throw new Error('transcription response too large');
      buffer+=decoder.decode(part.value,{stream:true});
      let end:number;while((end=buffer.indexOf('\n'))>=0){consume(buffer.slice(0,end));buffer=buffer.slice(end+1);}
    }
    consume(buffer+decoder.decode());
  }finally{await reader.cancel().catch(()=>{});}
  if(!ended)throw new Error('transcription ended early');
  return words.join(' ').trim();
}
