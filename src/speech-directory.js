import directory from '../vendor/mobile/catalog-client.js';
import catalog from '@laginae/note-reader-core/speech-catalog';

export function speechDirectory({model,voice,preset,strict,changed,language,custom}) {
  const t=(zh,en)=>language()?en:zh;
  const button=document.createElement('button'),info=document.createElement('p');
  button.type='button'; button.className='command';button.id='speech-refresh';
  info.className='setting-note';info.setAttribute('role','status');
  const label=document.createElement('label'),voices=document.createElement('select');
  label.className='field';
  const caption=document.createElement('span');
  label.append(caption,voices);voices.id='speech-voices';
  preset.parentElement.after(label,button,info);
  const base=[...preset.options].filter(o=>o.value!=='custom');
  const defaults=catalog.ROUTER_DEFAULT;
  if (!model.value && !voice.value) {
    model.value=defaults.model;
    voice.value=defaults.voice;
  }
  const defaultVoices=['sarah','george','alice','daniel','brian','lily'];
  let choices=[];
  function update() {
    choices=directory.catalogChoices();
    const listed=choices.find(row=>row.id===defaults.model);
    choices=[{ id: defaults.model, name:'Kokoro 82M',
      voices:[...new Set([defaults.voice,...(listed?.voices || [])])] },
      ...choices.filter(row=>row.id!==defaults.model)];
    const options=new Map(base.map(o=>[o.value,o.textContent]));
    for(const item of choices)if(!options.has(item.id))options.set(item.id,item.name);
    preset.replaceChildren(...[...options].map(([id,name])=>new Option(name,id)),new Option(t('自定义模型','Custom model'),'custom'));
    preset.value=options.has(model.value)?model.value:'custom';
    if(custom)custom.hidden=preset.value!=='custom';
    const id=model.value, row=choices.find(p=>p.id===id);
    const ids=base.some(o=>o.value===id) ? [...new Set([...defaultVoices,...(row?.voices||[])])] : row?.voices || [];
    caption.textContent=t('预设音色','Voice preset');
    voices.replaceChildren(new Option(t('自定义音色','Custom voice'),''),...ids.map(v=>new Option(v,v)));
    voices.value=ids.includes(voice.value)?voice.value:'';
    button.textContent=t('刷新公开目录','Refresh public catalog');
    info.textContent=directory.catalogInfo(id,!language())+' '+t('刷新不含正文或密钥。严格筛选需要近一小时内刷新的目录。','Refresh sends no text or key. Strict filtering needs a catalog refreshed in the past hour.');
  }
  button.onclick=async event=>{
    if(!event.isTrusted || button.disabled)return;
    button.disabled=true;
    try {await directory.refreshPublic();update();}
    catch {info.textContent=t('刷新失败，未修改选择。','Refresh failed. Selection unchanged.');}
    finally {button.disabled=false;}
  };
  preset.onchange=()=>{
    const id=preset.value;
    if(custom)custom.hidden=id!=='custom';
    if(id!=='custom') {
      model.value=id;
      voice.value=base.some(o=>o.value===id)?'sarah':choices.find(item=>item.id===id)?.voices[0]||'';
      update();
    } else {
      if(custom)model.focus();
      voices.value='';
    }
    changed();
  };
  voices.onchange=()=>{
    if(voices.value) { voice.value=voices.value;changed(); }
    else voice.focus();
  };
  voice.addEventListener('input',()=>{voices.value=voice.value;});
  model.addEventListener('change',update);
  strict.onchange=changed;
  update();
  return update;
}
