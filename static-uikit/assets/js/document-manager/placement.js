// The manager stores top-left display coordinates. Feed the shared placement
// engine the same visible boxes and baseline offsets as the print adapter.
const {Placement, schema, pdfRules, fieldGroups} = window.CRMDocumentBuilder;
const cache = new WeakMap();
const clamp = (x, a, b) => Math.max(a, Math.min(b, x));
const near = (a, b) => Math.abs(a - b) < 1e-5;
const check = f => f.kind === 'check' || f.raw?.type === 'check';
export const movable = f => !f.raw?.locked &&
  (f.fixed || !['flow-reference', 'wordFlow'].includes(f.raw?.layoutMode));

function asField(f) {
  const raw = f.raw;
  const field = {id:f.id, page:f.p, left:f.x, top:f.y, width:f.w, height:f.h};
  if (check(f)) {
    // The positions include the mark's offsets already.
    return {...field, type:'check', boxSize:f.w, glyphSize:f.h,
      baselineTop:schema.checkboxBaseline({boxSize:f.w, glyphSize:f.h}, f.y)};
  }
  const offset = raw ? raw.baselineTop - schema.fieldGeometry(raw).top : Math.min(f.h - 1, f.size + 2);
  const region = !f.fixed && raw?.flowRegions?.[0] || raw;
  return {...field, baselineTop:f.y + Math.max(0, offset), baselineShift:region?.baselineShift};
}

async function references(page, PDF, d) {
  const vp = page.getViewport({scale:1});
  const [lines, runs] = await Promise.all([
    // Match the visible crop and rotation, rather than snapping to invisible rules.
    pdfRules(page, PDF, {width:d.w, height:d.h, displayMatrix:vp.transform}),
    page.getTextContent().catch(() => ({items:[]}))
  ]);
  const text = [];
  for (const run of runs.items) {
    if (!run.str?.trim() || !run.transform) continue;
    const [a,b,,,x,y] = PDF.Util.transform(vp.transform, run.transform);
    if (a > 0 && Math.abs(b) < 0.01)
      text.push({text:run.str, left:x, baselineTop:y, width:run.width * vp.scale});
  }
  return {rules:lines.guides, cells:lines.cells, text};
}

export async function targets(source, pageIndex, PDF, d) {
  const page = await source.getPage(pageIndex + 1);
  if (!cache.has(page)) cache.set(page, references(page, PDF, d));
  return cache.get(page);
}

export function prepare(d, scale, page, fields, refs) {
  return new Placement({width:d.w, height:d.h}, scale, fields.filter(movable).map(asField),
    refs?.text, page, null, refs?.rules);
}

export function move(place, anchor, fields, dx, dy, snap) {
  const field = asField(anchor);
  const patch = place.move(field, dx, dy, snap);
  const x = (patch.left ?? field.left) - field.left, y = (patch.top ?? field.top) - field.top;
  // Keep the entire group inside the page without changing internal spacing.
  dx = clamp(x, -Math.min(...fields.map(f => f.x)),
    place.page.width - Math.max(...fields.map(f => f.x + f.w)));
  dy = clamp(y, -Math.min(...fields.map(f => f.y)),
    place.page.height - Math.max(...fields.map(f => f.y + f.h)));
  place.guides = place.guides.filter(g => g.axis === 'x' ? near(dx,x) : near(dy,y));
  return fields.map(f => ({id:f.id, x:f.x + dx, y:f.y + dy}));
}

// All four handles keep the diagonally opposite corner fixed.
export function resize(place, f, handle, dx, dy, snap) {
  const sx = handle.endsWith('l') ? -1 : 1, sy = handle.startsWith('t') ? -1 : 1;
  const x = sx === 1 ? f.x : f.x + f.w, y = sy === 1 ? f.y : f.y + f.h;
  const maxW = sx === 1 ? place.page.width - x : x;
  const maxH = sy === 1 ? place.page.height - y : y;
  const min = Math.min(f.w, f.h, 8);
  let w = clamp(f.w + dx * sx, min, maxW), h = clamp(f.h + dy * sy, min, maxH);
  place.guides = [];
  if (check(f)) {
    w = h = place._square(x, y, sx, sy, Math.abs(dx) >= Math.abs(dy) ? w : h, min, 0, snap);
  } else if (snap) {
    const horizontal = [y, y + sy*h], vertical = [x, x + sx*w];
    if (dx) w += sx * place._delta(place._match('x', {edge:x + sx*w},
      Math.min(...horizontal), Math.max(...horizontal), sx > 0 ? min-w : w-maxW, sx > 0 ? maxW-w : w-min));
    if (dy) h += sy * place._delta(place._match('y', {edge:y + sy*h},
      Math.min(...vertical), Math.max(...vertical), sy > 0 ? min-h : h-maxH, sy > 0 ? maxH-h : h-min));
  }
  return {id:f.id, x:sx === 1 ? x : x-w, y:sy === 1 ? y : y-h, w, h,
    ...(check(f) ? {size:h} : {}), layoutEdited:true};
}

export function draw(place, start, end, tool, snap) {
  const rect = place.draw({left:start.x, top:start.y}, {left:end.x, top:end.y}, tool, snap, 14);
  return {x:rect.left, y:rect.top, w:rect.width, h:rect.height};
}

export function paintGuides(container, place) {
  container.querySelectorAll('.snap-guide').forEach(el => el.remove());
  for (const g of place.guides) {
    const x = g.axis === 'x', {width,height} = place.page;
    const span = x ? height : width;
    const from = g.from ?? 0, to = g.to ?? span;
    const line = document.createElement('i');
    line.className = 'snap-guide ' + g.axis;
    line.dataset.kind = g.kind;
    line.style[x ? 'left' : 'top'] = (100*g.value/(x ? width : height)) + '%';
    line.style[x ? 'top' : 'left'] = (100*from/span) + '%';
    line.style[x ? 'height' : 'width'] = (100*(to-from)/span) + '%';
    container.append(line);
  }
}

export function buttons(fields, btn) {
  const enabled = fields.every(movable);
  return '<div class="group-tools">' + fieldGroups.actions.map(([key,title,hint]) => {
    const disabled = !enabled || (key === 'baseline' && fields.some(check)) ||
      (key.startsWith('space-') && fields.length < 3);
    return btn('arrange/' + key, title, '', 'outline sm', 'title="' + hint + '"' + (disabled ? ' disabled' : ''));
  }).join('') + '</div><p class="small">Выравнивание по первому выбранному полю. Равные интервалы доступны от трёх полей.</p>';
}

export function arrange(fields, anchor, action, d) {
  if (!fields.every(movable) || fields.length < 2) return null;
  const items = [anchor, ...fields.filter(f => f !== anchor)].map(f => ({
    f, box:schema.fieldGeometry(asField(f)), dx:0, dy:0
  }));
  if (action.startsWith('space-')) {
    const x = action === 'space-x';
    if (items.length < 3 || !fieldGroups.distribute(items, x ? 'left' : 'top', x ? 'width' : 'height')) return null;
  } else fieldGroups.align(items, action);
  const changes = [];
  for (const {f,dx,dy} of items) {
    if (near(dx,0) && near(dy,0)) continue;
    const x = f.x+dx, y = f.y+dy;
    if (!Number.isFinite(x+y) || x < -1e-5 || y < -1e-5 || x+f.w > d.w+1e-5 || y+f.h > d.h+1e-5) return null;
    changes.push({id:f.id, x:Math.max(0,x), y:Math.max(0,y)});
  }
  return changes;
}
