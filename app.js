'use strict';

const $ = id => document.getElementById(id);
function el(tag, cls, text) {
  const node = document.createElement(tag);
  if (cls) node.className = cls;
  if (text != null) node.textContent = text;
  return node;
}
const prices = row => row.rent == null ? 'Rent unknown' : row.rent + ' / mo';
const period = row => (row.start || '?') + ' to ' + (row.end || '?');
const summary = row => [row.beds == null ? null : row.beds === 0 ? 'Studio' : row.beds + ' bed',
  row.walk == null ? null : row.walk + ' min walk', row.status].filter(Boolean).join(' / ');
const dialog = document.querySelector('dialog');
const map = $('map');
const compared = new Set();
const cards = new Map();
let data, project, visible, selected, center, scale, fitScale, dirty = false;
let highlighted = [];
const position = row => project(row.x ?? row.lon, row.y ?? row.lat);

function setData(dataset) {
  $('detail').replaceChildren();
  $('save').disabled = false;
  $('filters-button').disabled = false;
  $('start').hidden = true;
  document.querySelector('main').hidden = false;
  data = dataset;
  project = projection(data.listings);
  compared.clear();
  selected = null;
  dirty = false;
  $('error').hidden = true;
  for (const id of ['beds','status']) {
    const values = [...new Set(data.listings.map(r => r[id]).filter(x => x != null && x !== ''))];
    values.sort((a,b) => id === 'beds' ? a-b : a.localeCompare(b));
    $(id).replaceChildren(new Option('Any',''), ...values.map(v => new Option(v === 0 ? 'Studio' : String(v), v)));
  }
  $('sort').value = 'id';
  resetFilters();
}

function setCompare() {
  $('compare').disabled = compared.size < 2;
  $('compare').textContent = 'Compare' + (compared.size ? ' (' + compared.size + ')' : '');
}
function select(row, focus = false) {
  if (selected) cards.get(selected)?.classList.remove('selected');
  selected = row;
  const card = cards.get(row);
  card.classList.add('selected');
  $('list').scrollTop += listingScrollDelta($('list').getBoundingClientRect(),[card.getBoundingClientRect()]);
  if (focus) card.querySelector('.title').focus({preventScroll:true});
  center = position(row);
  draw();
}
function preview(rows) {
  for (const row of highlighted) cards.get(row)?.classList.remove('hover');
  highlighted = rows;
  for (const row of highlighted) cards.get(row)?.classList.add('hover');
  for (const pin of $('pins').children) pin.classList.toggle('hover',pin.offers.some(row => rows.includes(row)));
}

function makeCard(row) {
  const card = el('article');
  const title = el('button','title');
  title.append(el('span','number',row.id),el('span',null,row.name),el('span','price',prices(row)));
  title.onclick = () => select(row);
  card.append(title);
  if (summary(row)) card.append(el('p',null,summary(row)));
  if (row.start || row.end || $('day').value) {
    const uncertain = $('day').value && leaseCoverage(row,$('day').value) === 'unknown';
    card.append(el('p',null,period(row) + (uncertain ? ' (uncertain)' : '')));
  }
  if (row.description) card.append(el('p',null,row.description));
  const actions = el('div','actions');
  const label = el('label','check');
  const check = el('input');
  check.type = 'checkbox';
  check.checked = compared.has(row);
  check.onchange = () => {
    if (check.checked) compared.add(row);
    else compared.delete(row);
    setCompare();
  };
  label.append(check,'Compare');
  const toggle = el('button',null,row.notes ? 'Edit notes' : 'Add notes');
  const field = el('textarea');
  field.setAttribute('aria-label','Notes for ' + row.name);
  field.spellcheck = false;
  field.autocomplete = 'off';
  field.value = row.notes;
  field.hidden = true;
  field.oninput = () => { row.notes = field.value; dirty = true; };
  toggle.onclick = () => {
    field.hidden = !field.hidden;
    toggle.textContent = field.hidden ? (row.notes ? 'Edit notes' : 'Add notes') : 'Hide notes';
    if (!field.hidden) field.focus();
  };
  actions.append(label,toggle);
  card.append(actions,field);
  card.classList.toggle('selected',row === selected);
  card.onpointerenter = () => preview([row]);
  card.onpointerleave = () => preview([]);
  cards.set(row,card);
  return card;
}
function showDialog(title, content) {
  dialog.querySelector('h2').textContent = title;
  $('detail').replaceChildren(...content);
  dialog.showModal();
}
function openGroup(rows) {
  const controls = rows.map(row => {
    const button = el('button',null,row.id + '. ' + row.name + ' / ' + prices(row));
    button.onclick = () => { dialog.close(); select(row,true); };
    return button;
  });
  showDialog('Listings at this point', controls);
}
$('close').onclick = () => dialog.close();
$('compare').onclick = () => {
  const table = el('table');
  for (const [label, value] of [
    ['Listing', r => r.name], ['Monthly rent',r => r.rent], ['Bedrooms',r => r.beds],
    ['Walk (min)',r => r.walk], ['Lease',period], ['Availability',r => r.status],
    ['Description',r => r.description], ['Notes',r => r.notes]
  ]) {
    const tr = el('tr');
    tr.append(el('th',null,label));
    for (const row of compared) tr.append(el('td',null,value(row) ?? '-'));
    table.append(tr);
  }
  const clear = el('button',null,'Clear comparison');
  clear.onclick = () => { dialog.close(); compared.clear(); refresh(); };
  showDialog('Comparison',[table,clear]);
};

function refresh() {
  const filters = Object.fromEntries(['query','rent','beds','status','day'].map(id => [id,$(id).value]));
  $('unknown').disabled = !filters.day;
  filters.unknown = $('unknown').checked;
  visible = data.listings.filter(row => matches(row,filters)).sort((a,b) => rankRows(a,b,$('sort').value));
  if (!visible.includes(selected)) selected = null;
  $('count').textContent = visible.length + (visible.length === 1 ? ' listing' : ' listings');
  cards.clear();
  highlighted = [];
  $('list').replaceChildren(...visible.map(makeCard));
  $('list').scrollTop = 0;
  setCompare();
  fit();
}
function resetFilters() {
  for (const id of ['query','rent','beds','status','day']) $(id).value = '';
  $('unknown').checked = false;
  refresh();
}
$('filters-button').onclick = event => {
  $('filters').hidden = !$('filters').hidden;
  event.currentTarget.setAttribute('aria-expanded',String(!$('filters').hidden));
};
$('reset').onclick = resetFilters;
for (const id of ['query','rent','beds','status','day','unknown','sort']) $(id).oninput = refresh;

function fit() {
  if (!data) return;
  const points = (visible.length ? visible : data.listings).map(position);
  const xs = points.map(p => p[0]), ys = points.map(p => p[1]);
  const x = Math.min(...xs), y = Math.min(...ys);
  const dx = Math.max(...xs)-x, dy = Math.max(...ys)-y;
  center = [x + dx/2,y + dy/2];
  const w = Math.max(50,map.clientWidth - 88), h = Math.max(12,map.clientHeight - 142);
  fitScale = Math.min(dx ? w/dx : Infinity, dy ? h/dy : Infinity);
  if (!dx && !dy) fitScale = data.listings[0].lat == null ? Math.min(w,h)/50 : Math.min(w,h)*100;
  scale = fitScale;
  center[1] -= 23/scale;
  draw();
}

function screen([x,y]) {
  return [(x-center[0])*scale+map.clientWidth/2,(y-center[1])*scale+map.clientHeight/2];
}
function svg(tag, attrs) {
  const node = document.createElementNS('http://www.w3.org/2000/svg',tag);
  for (const [key,value] of Object.entries(attrs)) node.setAttribute(key,value);
  return node;
}
function draw() {
  const base = $('base');
  const shapes = [], labels = [];
  for (const feature of data.features) {
    const points = feature.points.map(([x,y]) => screen(project(x,y)));
    const coords = points.map(p => p.join(',')).join(' ');
    if (feature.type === 'area') shapes.push(svg('polygon',{points:coords,fill:'#c2debc',stroke:'#a3c7ab'}));
    if (feature.type === 'line') shapes.push(svg('polyline',{points:coords,fill:'none',stroke:'#fafdfb','stroke-width':9}));
    if (feature.label) {
      const avg = k => points.reduce((sum,p) => sum+p[k],0) / points.length;
      const label = svg('text',{x:avg(0),y:avg(1)});
      label.textContent = feature.label;
      labels.push(label);
    }
  }
  base.replaceChildren(...shapes,...labels);
  const pins = groupPins(visible, row => screen(position(row))).map(({x,y,rows}) => {
    const group = rows.length > 1;
    const pin = el('button',group ? 'pin group' : 'pin',group ? '+' + rows.length : rows[0].id);
    pin.style.left = x + 'px';
    pin.style.top = y + 'px';
    pin.offers = rows;
    pin.title = rows.map(row => row.name).join(' / ');
    pin.setAttribute('aria-label',pin.title);
    pin.classList.toggle('selected',rows.includes(selected));
    pin.onpointerenter = () => preview(rows);
    pin.onpointerleave = () => preview([]);
    pin.onclick = () => { preview([]); if (group) openGroup(rows); else select(rows[0],true); };
    return pin;
  });
  $('pins').replaceChildren(...pins);
}

function zoom(factor, x = 0, y = 0) {
  const next = Math.min(fitScale * 128, Math.max(fitScale/4,scale * factor));
  center[0] += x * (1/scale - 1/next);
  center[1] += y * (1/scale - 1/next);
  scale = next;
  draw();
}
$('fit').onclick = fit;
$('less').onclick = () => zoom(1/1.5);
$('more').onclick = () => zoom(1.5);
map.addEventListener('wheel', event => {
  event.preventDefault();
  const rect = map.getBoundingClientRect();
  zoom(event.deltaY < 0 ? 1.2 : 1/1.2,event.clientX - rect.left - rect.width/2,event.clientY - rect.top - rect.height/2);
},{passive:false});
let drag;
map.onpointerdown = event => {
  if (event.target.closest('button') || event.button !== 0 || !event.isPrimary) return;
  map.setPointerCapture(event.pointerId);
  drag = {id:event.pointerId, x:event.clientX, y:event.clientY, center};
};
map.onpointermove = event => {
  if (event.pointerId !== drag?.id) return;
  center = [drag.center[0] + (drag.x-event.clientX)/scale, drag.center[1] + (drag.y-event.clientY)/scale];
  draw();
};
map.onlostpointercapture = () => { drag = null; };
map.onkeydown = event => {
  if (event.ctrlKey || event.altKey || event.metaKey) return;
  const step = 40/scale;
  switch(event.key) {
    case 'ArrowLeft': center[0]-=step; break;
    case 'ArrowRight': center[0]+=step; break;
    case 'ArrowUp': center[1]-=step; break;
    case 'ArrowDown': center[1]+=step; break;
    case 'Home': fit(); break;
    case '+': case '=': zoom(1.5); break;
    case '-': zoom(1/1.5); break;
    default:return;
  }
  event.preventDefault();
  draw();
};
$('open').onclick = () => $('file').click();
$('file').onchange = async event => {
  const file = event.target.files[0];
  if (!file) return;
  event.target.value = '';
  try {
    if (file.size > 8*1024*1024) throw Error('Choose a JSON file under 8 MiB.');
    const parsed = readDataset(JSON.parse(await file.text()));
    if (dirty && !confirm('Discard unsaved notes and open this file?')) return;
    setData(parsed);
  } catch (error) {
    $('error').textContent = error instanceof SyntaxError ? 'Check the JSON syntax and try again.' : error.message;
    $('error').hidden = false;
  }
};
$('save').onclick = () => {
  const payload = {listings:data.listings.map(({id,...row}) => row),features:data.features};
  const blob = new Blob([JSON.stringify(payload,null,2)],{type:'application/json'});
  const link = el('a');
  link.href = URL.createObjectURL(blob);
  link.download = 'listings.json';
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href),30000);
  dirty = false;
};
window.addEventListener('beforeunload', event => {
  if (dirty) {
    event.preventDefault();
    event.returnValue = true;
  }
});
setupListDivider(document.querySelector('main'));
new ResizeObserver(fit).observe(map);
