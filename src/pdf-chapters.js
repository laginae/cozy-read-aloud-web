import outline from '../vendor/mobile/pdf-outline.js';
import {mapPdfItems} from './pdf-selection.js';

export async function resolvePdfBookmarks(pdf, signal) {
  try {
    return await outline.resolvePdfBookmarks(pdf, () => signal.aborted);
  } catch (error) {
    if (signal.aborted) throw error;
    return []; // An unusable bookmark tree need not prevent heading inference.
  }
}

// Keep references to the original lines through typography and offset indexing.
export function inferPdfChapters(doc, bookmarks = []) {
  const raw = doc.pages.map(p => {
    const lines = p.layout.lines.filter(l => !l.runningHeader && !l.footnote && !p.paper?.has(l));
    const layout = outline.outlineLayout({ ...p.layout, lines }, p.items, p.content?.styles, p.sourceViewport);
    return { ...p, layout, originalLines: lines };
  });
  const model=outline.buildPdfOutline(raw, bookmarks), starts=new Set(), anchors=new Map();
  if (!model.entries.length) return [];
  for (const entry of model.entries) {
    const indexed=model.pages[entry.page-1];
    const i=indexed.layout.lines.findIndex(l=>l.offset===entry.offset &&
      (!entry.inferred || (l.xMin===entry.x && l.y===entry.y)));
    const line = indexed.originalLines[i] || indexed.originalLines[0];
    if (line) {
      starts.add(line);
      anchors.set(entry, line);
    }
  }
  const targets=new Map(), blocks=[];
  for(const block of doc.blocks){
    const cuts=[0,...block.lines.flatMap((l,i)=>i && starts.has(l)?[i]:[]),block.lines.length];
    for(let j=1;j<cuts.length;j++){
      const lines=block.lines.slice(cuts[j-1],cuts[j]), first=lines[0],p=block.pageData;
      if(starts.has(first)){
        const vp=p.sourceViewport,[x,y]=vp.convertToViewportPoint(first.xMin,first.y);
        targets.set(first,{block:blocks.length,el:block.el,point:[x/vp.width,y/vp.height]});
      }
      blocks.push(cuts.length===2?block:{...block,lines,rects:block.rects.slice(cuts[j-1],cuts[j]),
        raw:lines.map(l=>l.text).join('\n').replace(/([A-Za-z])-\n(?=[a-z])/g,'$1')});
    }
  }
  if(blocks.length!==doc.blocks.length){
    doc.blocks=blocks;
    for(const p of doc.pages) mapPdfItems(doc,p);
  }
  return model.entries.map(entry => {
    const target = targets.get(anchors.get(entry));
    return { ...entry, ...(target || { el: doc.pages[entry.page - 1].box,
      block: Math.max(0, blocks.findIndex(b => b.page === entry.page)) }) };
  });
}

export function outlineTarget(entry) {
  if(!entry.point || !entry.el?.isConnected) return entry.el;
  const anchor=entry.el.querySelector('[data-reading-heading]') || entry.el.appendChild(entry.el.ownerDocument.createElement('span'));
  anchor.dataset.readingHeading='';
  anchor.setAttribute('aria-hidden','true');
  Object.assign(anchor.style,{position:'absolute',width:'1px',height:'1px',pointerEvents:'none',
    left:Math.max(0,Math.min(100,entry.point[0]*100))+'%',top:Math.max(0,Math.min(100,entry.point[1]*100))+'%'});
  return anchor;
}
