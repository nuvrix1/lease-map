'use strict';

let preferredListWidth;
function listSizes(available, preferred) {
  const min = 340, max = Math.max(min, available - 380);
  const standard = Math.min(520, Math.max(380, Math.round(available * .34)));
  return { min, max, width: Math.max(min, Math.min(max, Math.round(preferred ?? standard))) };
}

function setupListDivider(main, signal) {
  const divider = document.getElementById('list-divider');
  divider.title = 'Drag or use the arrow keys to resize the list';
  let drag, available, sizes;
  function apply(width) {
    sizes = listSizes(available, width);
    main.style.setProperty('--list-width', sizes.width + 'px');
    divider.setAttribute('aria-valuemin', sizes.min);
    divider.setAttribute('aria-valuemax', sizes.max);
    divider.setAttribute('aria-valuenow', sizes.width);
    divider.setAttribute('aria-valuetext', sizes.width + ' pixels');
  }
  function resize() {
    available = main.clientWidth - divider.offsetWidth;
    apply(preferredListWidth);
  }
  function save(width) {
    apply(width);
    preferredListWidth = width == null ? undefined : sizes.width;
  }
  resize();
  window.addEventListener('resize', resize, { signal });
  divider.addEventListener('pointerdown', event => {
    if (!event.isPrimary || event.button !== 0 || drag) return;
    divider.setPointerCapture(event.pointerId);
    drag = { id: event.pointerId, x: event.clientX, width: sizes.width };
  });
  divider.addEventListener('pointermove', event => {
    if (event.pointerId === drag?.id) apply(drag.width + event.clientX - drag.x);
  });
  divider.addEventListener('pointerup', event => {
    if (event.pointerId !== drag?.id) return;
    const initial = drag.width;
    drag = null;
    if (sizes.width !== initial) save(sizes.width);
  });
  divider.addEventListener('lostpointercapture', event => {
    if (event.pointerId !== drag?.id) return;
    drag = null;
    apply(preferredListWidth);
  });
  divider.addEventListener('dblclick', () => save());
  divider.addEventListener('keydown', event => {
    if (event.altKey || event.ctrlKey || event.metaKey || drag) return;
    const step = event.shiftKey ? 48 : 16;
    switch (event.key) {
      case 'ArrowLeft': save(sizes.width - step); break;
      case 'ArrowRight': save(sizes.width + step); break;
      case 'Home': save(sizes.min); break;
      case 'End': save(sizes.max); break;
      case 'Enter': save(); break;
      default: return;
    }
    event.preventDefault();
  });
}
function listingScrollDelta(pane, cards) {
  let top = Math.min(...cards.map(card => card.top));
  let bottom = Math.max(...cards.map(card => card.bottom));
  // Widely separated offers may share a pin at low zoom.
  if (bottom - top > pane.height) ({ top, bottom } = cards[0]);
  if (top < pane.top || bottom - top > pane.height) return top - pane.top;
  return Math.max(0, bottom - pane.bottom);
}

function leaseCoverage({ start, end }, day) {
  const month = day.slice(0, 7);
  if ((start && start > day) || (end && end < day && end !== month)) return 'excluded';
  if (!start || !end || start === month || end === month) return 'unknown';
  return 'covered';
}

function rankRows(a, b, key) {
  const descending = key.startsWith('-');
  const sortBy = descending ? key.slice(1) : key;
  const number = row => row[sortBy];
  const left = number(a), right = number(b);
  // Keep missing rents last in either direction.
  if (Number.isFinite(left) !== Number.isFinite(right)) return Number.isFinite(left) ? -1 : 1;
  const difference = left - right;
  return (descending ? -difference : difference) || a.id - b.id;
}

function searchWords(text) {
  return text.normalize('NFKC').toLowerCase().match(/[\p{L}\p{N}]+/gu) || [];
}

function matches(row, filters) {
  const words = searchWords([row.name, row.alias, row.description, row.notes].join(' '));
  if (!searchWords(filters.query).every(term => words.some(word =>
    term.length === 1 || /^\d+$/.test(term) ? word === term : word.includes(term)))) return false;
  if (filters.status && filters.status !== row.status) return false;
  if (filters.beds && Number(filters.beds) !== row.beds) return false;
  if (filters.rent && (row.rent == null || row.rent > Number(filters.rent))) return false;
  if (!filters.day) return true;
  const coverage = leaseCoverage(row, filters.day);
  return coverage === 'covered' || (filters.unknown && coverage === 'unknown');
}

function readDataset(raw) {
  const data = Array.isArray(raw) ? {listings:raw} : raw;
  if (!Array.isArray(data?.listings) || !data.listings.length || data.listings.length > 2000)
    throw Error('Choose a JSON file with between 1 and 2000 listings.');
  const isNumber = value => Number.isFinite(value) && Math.abs(value) <= 1e9;
  const validDate = value => {
    if (typeof value !== 'string' || !/^\d{4}-\d{2}(-\d{2})?$/.test(value)) return false;
    const full = value.length === 7 ? value + '-01' : value;
    const date = new Date(full);
    return Number.isFinite(+date) && date.toISOString().startsWith(full);
  };
  const geo = data.listings[0]?.lat != null;
  const listings = data.listings.map((item, i) => {
    const fail = key => { throw Error('Check ' + key + ' for listing ' + (i+1) + '.'); };
    if (!item || typeof item.name !== 'string' || !item.name.trim()) fail('name');
    const row = {id:i + 1};
    for (const key of ['name','alias','description','status','notes']) {
      if (item[key] != null && typeof item[key] !== 'string') fail(key);
      row[key] = item[key] ?? '';
    }
    for (const key of ['rent','walk','beds']) {
      if (item[key] == null) continue;
      if (!isNumber(item[key]) || item[key] < 0 || (key === 'beds' && !Number.isInteger(item[key]))) fail(key);
      row[key] = item[key];
    }
    for (const key of ['start','end']) {
      if (item[key] == null || item[key] === '') continue;
      if (!validDate(item[key])) fail(key);
      row[key] = item[key];
    }
    if (row.start && row.end && row.start > row.end && row.start.slice(0,7) !== row.end) fail('lease dates');
    for (const key of geo ? ['lat','lon'] : ['x','y']) {
      if (!isNumber(item[key])) fail(key);
      row[key] = item[key];
    }
    if (geo && (Math.abs(row.lat) > 90 || Math.abs(row.lon) > 180)) fail('coordinates');
    return row;
  });
  const features = data.features ?? [];
  if (!Array.isArray(features) || features.length > 1000) throw Error('Provide up to 1000 map features.');
  let vertices = 0;
  const parsed = features.map((f, i) => {
    const type = f?.type;
    const invalid = () => { throw Error('Check geometry and label for feature ' + (i + 1) + '.'); };
    if (!['line','area','label'].includes(type) || !Array.isArray(f.points)) invalid();
    if (f.points.length < ({area:3,line:2,label:1})[type] || (vertices += f.points.length) > 50000) invalid();
    if (f.label != null && typeof f.label !== 'string') invalid();
    const points = f.points.map(pair => {
      if (!Array.isArray(pair) || pair.length !== 2 || !pair.every(isNumber)) invalid();
      if (geo && (Math.abs(pair[0]) > 180 || Math.abs(pair[1]) > 90)) invalid();
      return pair;
    });
    return {type, points, label:f.label ?? ''};
  });
  return {listings, features:parsed};
}

function projection(rows) {
  if (rows[0].lat == null) return (x, y) => [x, y];
  const middle = rows.reduce((sum, row) => sum + row.lat, 0) / rows.length;
  const factor = Math.cos(middle * Math.PI / 180);
  const origin = rows[0].lon;
  return (lon, lat) => [((lon - origin + 540) % 360 - 180) * factor, -lat];
}

function groupPins(rows, position) {
  const places = [];
  for (const row of rows) {
    const [x,y] = position(row);
    const match = places.find(place => Math.hypot(x-place.x, y-place.y) < 46);
    if (match) match.rows.push(row);
    else places.push({x,y,rows:[row]});
  }
  return places;
}

if (typeof module !== 'undefined') {
  module.exports = {listSizes, listingScrollDelta, leaseCoverage, rankRows, matches, readDataset, projection, groupPins};
}
