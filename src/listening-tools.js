import {createElement, Repeat, X, CircleStop, Pause, Play, Locate, StepBack, StepForward, FastForward, Repeat1} from "lucide";
import cat from '../vendor/mobile/cat-button.js';
import {queueBlocks} from "./speech-queue.js";

const actions = {
  replay:[Repeat1,'重听','Replay'], locate:[Locate,'定位','Locate'], prev:[StepBack,'上一句或小段','Previous sentence or part'],
  next:[StepForward,'下一句或小段','Next sentence or part'], stop:[CircleStop,'停止','Stop'],
  skip:[FastForward,'跳过间隔','Skip wait'], exit:[X,'退出跟读','Exit shadowing'],
  pause:[Pause,'暂停','Pause'], resume:[Play,'继续','Resume'], tools:[Repeat,'听读工具','Listening tools'],
};

export function currentPage(doc,reader) {
  const frame=reader.getBoundingClientRect();
  let page, largest=0;
  for (const p of doc.pages) {
    const r=p.box.getBoundingClientRect();
    const visible=Math.min(r.bottom,frame.bottom)-Math.max(r.top,frame.top);
    if (visible>largest) { page=p;largest=visible; }
  }
  return page;
}

export function previewPage(doc,page,settings) {
  if (!page || !doc.pages.includes(page) || doc.complete===false) throw Error('页面尚未就绪。 / Page unavailable.');
  const blocks=doc.blocks.flatMap((b,index)=>b.pageData===page?[{...b,index}]:[]);
  const review=[];
  const items=queueBlocks(doc,blocks,settings,review);
  return {items,review};
}

// All text is local. A preview never changes the playback queue or starts a voice.
export function listeningTools({anchor,reader,preferences={},save=()=>{},documentForReading,selection,chooseSelection,player,notify,perform,language=()=>false}) {
  let armed=null;
  const node=(tag,parent,cls='')=>{
    const el=document.createElement(tag);el.className=cls;parent.append(el);return el;
  };
  const t=(zh,en)=>language()?en:zh;
  const button=(parent,action,run)=>{
    const el=node('button',parent,'cozy-tool');
    el.type='button';el.dataset.tool=action;
    el.addEventListener('click',event=>{if(event.isTrusted) run();});
    return el;
  };
  const title=(el,action)=>{
    const [icon,zh,en]=actions[action];
    let target=el;
    if (el.parentElement===rail && el.dataset.tool==='pause') {
      const phase=state()==='paused'?'paused':state()==='loading'?'loading':player().practice?.waiting?'resting':'playing';
      target=cat.floatingIconTarget(el,preferences.floatingButtonStyle,phase,preferences);
    }
    if (target.toolIcon!==icon || !target.firstElementChild) {
      target.replaceChildren(createElement(icon));target.toolIcon=icon;
    }
    el.title=t(zh,en);el.setAttribute('aria-label',el.title);
  };
  const trigger = button(anchor.parentElement,'tools',open);
  trigger.id='practice-open';anchor.before(trigger);
  const dialog=node('dialog',document.body,'cozy-listen-dialog');
  dialog.setAttribute('aria-labelledby','cozy-tools-title');
  const strip=node('div',reader.parentElement,'cozy-practice-strip');
  reader.after(strip);
  const rail=node('div',document.body,'cozy-quick');
  const state=()=>player().status || player().state;
  const running=()=>['playing','loading','paused'].includes(state());
  const act=id=>{
    const p=player(), practice=p.practice;
    if (!running()) return;
    if (id==='skip') return practice?.skipGap();
    if (id==='exit') {
      practice?.configure({mode:'off'}); refresh(); return;
    }
    if (id==='tools') return open();
    perform(id);
  };
  const controls={};
  for(const id of ['prev','pause','next','count','skip','exit'])
    controls[id]=id==='count'?node('span',strip):button(strip,id,()=>act(id));
  let petPosition;
  function position() {
    if (rail.hidden) return;
    const r=reader.getBoundingClientRect();
    if(preferences.floatingButtonStyle!=='cat-full' || !preferences.catDrag)petPosition=null;
    const x=Math.max(r.left+8,Math.min(r.right-rail.offsetWidth-16,(petPosition?.x??Infinity)-rail.lastElementChild.offsetLeft));
    const y=Math.min(r.bottom-12,Math.max(r.top+rail.offsetHeight+8,petPosition?.bottom??Infinity));
    rail.style.right=(innerWidth-x-rail.offsetWidth)+'px';
    rail.style.bottom=(innerHeight-y)+'px';
    rail.style.visibility=r.height>rail.offsetHeight+20 && r.width>rail.offsetWidth+24?'visible':'hidden';
  }
  globalThis.addEventListener('resize',position);
  const observer=new ResizeObserver(position); observer.observe(reader);
  function refresh() {
    const p=player(), loop=p.practice, on=running() && loop && loop.mode!=='off';
    const paused=state()==='paused', count=(p.items || p.queue).length;
    title(trigger,'tools');
    trigger.setAttribute('aria-pressed',String(!!(on || armed)));
    strip.hidden=!on;
    const extras=[...new Set([1,2,3].map(i=>preferences['quick'+i]).filter(id=>Object.hasOwn(actions,id) && id!=='pause'))];
    const catOnly=!extras.length && cat.floatingStyle(preferences.floatingButtonStyle)!=='standard';
    rail.classList.toggle('is-cat-only',catOnly);
    if(!rail.hidden && ['complete','ended'].includes(state()))cat.finishPet(rail.lastElementChild);
    rail.hidden=(!extras.length && !catOnly) || !running();
    if (!rail.hidden && rail.dataset.layout!==extras.join()) {
      rail.dataset.layout=extras.join();
      rail.replaceChildren();
      for(const id of [...extras,'pause']) button(rail,id,()=>act(id));
      cat.bindPetDrag(rail.lastElementChild,pos=>{petPosition=pos;position();});
    }
    if(on) {
      controls.count.textContent=(loop.waiting?t('间隔 ','Gap '):'')+(loop.mode==='selection'?
        t('选区 ','Loop ')+loop.selectionPass:loop.pass+'/'+(loop.mode==='loop'?'∞':loop.mode));
    }
    for(const el of [...strip.querySelectorAll('button'),...rail.children]) {
      const id=el.dataset.tool;
      title(el,id==='pause'&&paused?'resume':id);
      el.disabled=(id==='exit'&&!on) || (id==='skip'&&(!loop?.waiting||paused))
        || (id==='prev'&&p.index<=0) || (id==='next'&&p.index>=count-1)
        || (id==='replay'&&state()==='loading') || (id==='pause' && state()==='loading' && !p.status);
    }
    position();
  }
  function open() {
    const doc=documentForReading(), loop=player().practice;
    const options=running()?loop:armed;
    dialog.replaceChildren();
    const head=node('div',dialog,'cozy-tool-heading');
    const h=node('h2',head);h.id='cozy-tools-title';h.textContent=t('听读工具','Listening tools');
    const close=button(head,'close',()=>dialog.close());
    title(close,'exit');close.title=t('关闭','Close');close.setAttribute('aria-label',close.title);
    const row=(label,id,values,initial)=>{
      const field=node('label',dialog,'cozy-tool-field');
      field.append(label);const select=node('select',field);select.id=id;
      for(const [value,title] of values)select.add(new Option(title,value));
      select.value=initial;
      return select;
    };
    const modes=[['off',t('关闭','Off')],['loop',t('循环当前句或小段','Loop sentence or part')],
      ...[2,3,5].map(n=>[String(n),t('每句播放 '+n+' 遍',n+' plays per sentence')])];
    if (!running() || loop?.selection) modes.push(['selection',t('循环选区','Loop selection')]);
    const mode=row(t('跟读模式','Shadowing'),'practice-mode',modes,options?.mode||'off');
    const gap=row(t('两遍间隔','Pause'),'practice-gap',[
      ...[0,1,2,3].map(n=>[String(n),n+t(' 秒',' s')]),['match',t('与朗读时长相同','Match playback')]],options?.gap||'1');
    mode.disabled=running()&&!loop;
    gap.disabled=mode.disabled||mode.value==='off';
    mode.onchange=()=>{gap.disabled=mode.value==='off';};
    node('p',dialog).textContent=mode.disabled?t('请停止后再设置下一次跟读。','Stop to set up shadowing for the next reading.')
      : t('仅本次。长句可能按小段练习。逐句合成可能增加首次请求；在线重播不重复合成。','One reading only. Long sentences may be split. Sentence preparation may add requests; online repeats reuse audio.');
    const extra=node('details',dialog);
    node('summary',extra).textContent=t('悬浮快捷按钮','Floating shortcuts');
    const style=row(t('播放按钮样式','Playback button'),'floating-button-style',[
      ['standard',t('标准图标（默认）','Standard icon (default)')],
      ['cat-static',t('小橘猫 · 静态','Orange cat · Static')],
      ['cat-animated',t('小橘猫 · 动态','Orange cat · Animated')],
      ['cat-full',t('全身小橘猫','Orange cat · Full body')],
    ],cat.floatingStyle(preferences.floatingButtonStyle));
    extra.append(style.parentElement);
    const sample=node('span',style.parentElement,'cozy-cat-sample');
    sample.setAttribute('aria-hidden','true');
    style.before(sample);
    const current=cat.petSettings(preferences);
    const size=row(t('大小','Size'),'cat-size',[48,64,80].map(n=>[String(n),n+' px']),String(current.catSize));
    const motion=row(t('动画','Motion'),'cat-motion',[['off',t('关闭','Off')],['gentle',t('轻柔','Gentle')],['lively',t('活泼','Lively')]],current.catMotion);
    const toggle=(id,name,checked)=>{
      const label=node('label',extra,'cozy-tool-field');label.append(name);
      const input=node('input',label);input.type='checkbox';input.id=id;input.checked=checked;
      return input;
    };
    const drag=toggle('cat-drag',t('允许拖动','Allow dragging'),current.catDrag);
    const sleep=toggle('cat-sleep',t('暂停 30 秒后休息','Rest after 30 seconds paused'),current.catSleep);
    const petOptions=()=>({catSize:Number(size.value),catMotion:motion.value,catDrag:drag.checked,catSleep:sleep.checked});
    const petFields=[size,motion,drag,sleep];
    for(const el of petFields)extra.append(el.parentElement);
    const previewStyle=()=>{
      for(const el of petFields) el.parentElement.hidden=style.value!=='cat-full';
      cat.floatingIconTarget(sample,style.value,'playing',petOptions());
    };
    style.onchange=motion.onchange=previewStyle;
    previewStyle();
    const slots=[1,2,3].map(i=>{
      const el=row(t('附加按钮 ','Action ')+i,'quick'+i,[['',t('不显示','Hidden')],
        ...['replay','locate','prev','next','stop','tools','skip','exit'].map(id=>[id,t(actions[id][1],actions[id][2])])],preferences['quick'+i]||'');
      extra.append(el.parentElement);return el;
    });
    const preview=node('div',dialog,'cozy-tool-preview');
    const text=node('pre',dialog,'cozy-spoken');text.hidden=true;
    const changes=node('div',dialog,'cozy-review');
    function show(selected) {
      changes.replaceChildren();text.hidden=false;
      try {
        if(!doc || doc!==documentForReading())throw Error(t('请先打开文档。','Open a document first.'));
        let items;
        if (selected) items=selection();
        else {
          const page=currentPage(doc,reader);
          const data=previewPage(doc,page,preferences);
          items=data.items;
          if (data.review.length) {
            const list=node('details',changes);
            node('summary',list).textContent=t('本页处理示例','Page processing examples');
            for(const item of data.review)node('p',list).textContent=item;
          }
        }
        const content=items.map(i=>i.text).join('\n');
        text.textContent=content.length>12000?content.slice(0,12000).replace(/[\uD800-\uDBFF]$/,'')+'…'
          :content||t('没有可朗读的文字。','No readable text.');
      }catch(error){text.textContent=error.message;}
    }
    if (doc?.kind==='pdf') {
      const page=node('button',preview);page.id='preview-page';
      page.textContent=t('预览本页','Preview page');page.onclick=()=>show(false);
    }
    if(doc) {
      const chosen=node('button',preview);chosen.id='preview-selection';
      chosen.textContent=t('预览选区','Preview selection');chosen.onclick=()=>show(true);
    }
    const apply=node('button',dialog,'cozy-tool-apply');apply.id='practice-apply';apply.textContent=t('应用','Apply');
    apply.onclick=event=>{
      if(!event.isTrusted)return;
      if(doc!==documentForReading())return dialog.close();
      preferences.floatingButtonStyle=cat.floatingStyle(style.value);
      Object.assign(preferences,petOptions());
      slots.forEach((el,i)=>{preferences['quick'+(i+1)]=el.value;});
      save();
      if(!mode.disabled) {
        const next={mode:mode.value,gap:gap.value};
        if(running() && loop && player().practice===loop)loop.configure(next);
        else if(!running() && !loop){
          armed=mode.value==='off'?null:next;
          if(mode.value==='selection')chooseSelection();
        }
      }
      dialog.close();refresh();
    };
    dialog.showModal();
  }
  dialog.onclose=()=>dialog.replaceChildren();
  const clear=()=>{petPosition=null;armed=null;if(dialog.open)dialog.close();dialog.replaceChildren();};
  globalThis.addEventListener('pagehide',clear);
  return {refresh,clear,take(){const next=armed;armed=null;return next;}};
}
