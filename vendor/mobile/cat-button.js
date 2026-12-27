'use strict';

function floatingStyle(value) {
  return value === 'cat-static' || value === 'cat-animated' ? value : 'standard';
}

// Self-contained artwork: no image URLs, HTML parsing or document-wide IDs.
// Use the button's own document so pop-out windows work too.
function catFace(doc) {
  const ink = '#442831';
  function node(parent, tag, attrs) {
    const el = doc.createElementNS('http://www.w3.org/2000/svg', tag);
    for (const [key, value] of Object.entries(attrs)) el.setAttribute(key, value);
    if (parent) parent.appendChild(el);
    return el;
  }
  const face = node(null, 'svg', { viewBox:'0 0 64 64', class:'cozy-cat-face',
    'aria-hidden':'true', focusable:'false', 'stroke-linecap':'round', 'stroke-linejoin':'round' });
  const path = (parent, d, fill, width=0) => node(parent, 'path',
    { d, fill, stroke:width ? ink : 'none', 'stroke-width':width });
  const band = 'M7 35C7 -6 57 -6 57 35';
  path(face, band, 'none', 8);
  node(face, 'path', { d:band, fill:'none', stroke:'#ff8071', 'stroke-width':3.4 });
  path(face, 'M10 27Q7 8 12 8Q16 7 24 15Q32 13 40 15Q48 7 52 8Q57 8 54 27Q61 40 53 50Q46 59 32 59Q18 59 11 50Q3 40 10 27Z', '#ffb057', 3);
  path(face, 'M13 23L12.5 13Q15 12 20 18Z M51 23L51.5 13Q49 12 44 18Z', '#ff8471');
  path(face, 'M29 15.5Q32 15 35 15.5L34 23Q32 27 30 23Z M21 19L25 17L27 22Q26 26 23 23Z M43 19L39 17L37 22Q38 26 41 23Z', '#dc6728');
  path(face, 'M14 48Q18 41 26 43Q32 37 38 43Q46 41 50 48Q45 57.5 32 57.5Q19 57.5 14 48Z', '#fff1d6');
  path(face, 'M16 33Q20.5 39 25 33 M39 33Q43.5 39 48 33', 'none', 3).setAttribute('class','cozy-cat-listen');
  const awake = node(face, 'g', { class:'cozy-cat-awake' });
  for (const x of [20.5,43.5]) {
    node(face,'ellipse',{cx:x,cy:41,rx:4,ry:2,fill:'#f58357'});
    node(awake,'ellipse',{cx:x,cy:33,rx:3.6,ry:4.5,fill:ink});
    node(awake,'circle',{cx:x-1,cy:31.5,r:1.2,fill:'#fff'});
  }
  path(face, 'M29 40Q32 38.5 35 40Q35 42 32 43Q29 42 29 40Z', ink);
  path(face, 'M25 45Q28 49 32 44Q36 49 39 45', 'none', 2.35);
  const pads = node(face,'g',{class:'cozy-cat-earphones'});
  for (const x of [7,57]) {
    const pad = node(pads,'g',{transform:'rotate('+(x<32?5:-5)+' '+x+' 36)'});
    node(pad,'rect',{x:x-4.75,y:25,width:9.5,height:22,rx:4.6,fill:'#fa635e',stroke:ink,'stroke-width':2.8});
    node(pad,'path',{d:'M'+(x-1.5)+' 30v6',stroke:'#ffb5a0','stroke-width':2.1});
  }
  return face;
}

// Keep the button and its event handlers stable across progress and state updates.
function floatingIconTarget(button, value, phase) {
  const style = floatingStyle(value);
  if (style === 'standard') {
    if (button.dataset?.cozyCat) {
      button.replaceChildren();
      delete button.dataset.cozyCat;
      delete button.dataset.catPhase;
    }
    return button;
  }
  if (!button.dataset.cozyCat) {
    const badge = button.ownerDocument.createElement('span');
    badge.className = 'cozy-cat-action';
    badge.setAttribute('aria-hidden','true');
    button.replaceChildren(catFace(button.ownerDocument),badge);
    delete button.dataset.icon;
  }
  if (button.dataset.cozyCat !== style) button.dataset.cozyCat = style;
  if (button.dataset.catPhase !== phase) button.dataset.catPhase = phase;
  return button.lastElementChild;
}

module.exports = { floatingStyle, floatingIconTarget };
