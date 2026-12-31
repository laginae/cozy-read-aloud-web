'use strict';
const catalog = require('@laginae/note-reader-core/speech-catalog');

// Fetch only the public catalogs on demand. No authorization, document or
// account state goes into either request, and redirects are not followed.
async function readPublic(url) {
  const controller = new AbortController();
  const timer = setTimeout(()=>controller.abort(),15000);
  let reader;
  try {
    const r=await fetch(url,{signal:controller.signal,credentials:'omit',cache:'no-store',
      redirect:'error',referrerPolicy:'no-referrer'});
    if(!r.ok || !r.body?.getReader) throw Error('Unavailable');
    reader=r.body.getReader();
    const decoder=new TextDecoder();
    let value='', size=0;
    for (;;) {
      const part=await reader.read();
      if(part.done)break;
      size+=part.value.byteLength;
      if(size>6*1024*1024) throw Error('Catalog too large');
      value+=decoder.decode(part.value,{stream:true});
    }
    return JSON.parse(value+decoder.decode());
  } finally {
    clearTimeout(timer);
    controller.abort();
    reader?.releaseLock();
  }
}
function refreshPublic() {
  return catalog.refreshCatalog(readPublic);
}
function catalogChoices() {
  const result=catalog.PRESETS.map(p=>({...p}));
  for (const [id,data] of catalog.currentCatalog() || []) {
    if (!data.tags.length || !data.voices.length) continue;
    const found=result.find(p=>p.id===id);
    if(found)found.voices=[...new Set([...found.voices,...data.voices])];
    else result.push({id,name:id,voices:data.voices});
  }
  return result;
}
function catalogInfo(model,zh) {
  return catalog.policyLabel(model,zh)+(zh
    ? '。ZDR 请求仍受账户设置影响。若不接受安全留存，请在 OpenRouter 隐私设置中为 Google 和其他模型组都选 ZDR only，并关闭输入输出日志与数据共享。'
    : '. ZDR requests follow account settings. To exclude safety retention, select ZDR only for Google and other models in OpenRouter privacy settings. Disable input/output logging and sharing.');
}
async function renewStrictCatalog() {
  if (catalog.currentCatalog()) return;
  if (catalog.wasRefreshed()) {
    try { await refreshPublic(); return; } catch { /* no less restrictive fallback */ }
  }
  throw new Error('Strict route unavailable. Refresh the catalog in settings. / 请先在设置中刷新严格路由目录。');
}
module.exports={refreshPublic,catalogChoices,catalogInfo,renewStrictCatalog};
