import {library, initialize, exportZip,readZip,replaceLibrary,categories,bookKey,coverOf,changeCategories} from './library.js';
import {showBook,hideBook,resetHistory} from './board.js';
const $=id=>document.getElementById(id);
const icons={
 atlas:'M3 4.5 9 2l6 3 6-2.5v16L15 21l-6-3-6 2.5z M9 2v16m6-13v16',
 globe:'M22 12a10 10 0 1 1-20 0 10 10 0 1 1 20 0z M2 12h20 M12 2c6 5 6 15 0 20-6-5-6-15 0-20z',
 book:'M3 4c3-1 6-1 9 1 3-2 6-2 9-1v15c-3-1-6-1-9 1-3-2-6-2-9-1z M12 5v15',
 archive:'M3 4h18v5H3z M5 9v11h14V9 M10 13h4',
 down:'m6 9 6 6 6-6',right:'m9 5 7 7-7 7',search:'M17 10a7 7 0 1 1-14 0 7 7 0 1 1 14 0z M15.3 15.3 21 21',
 layers:'m3 7 9-5 9 5-9 5z M3 12l9 5 9-5 M3 17l9 5 9-5',fit:'M3 9V3h6 M15 3h6v6 M21 15v6h-6 M9 21H3v-6',
 expand:'M14 3h7v7 M21 3l-8 8 M10 21H3v-7 M3 21l8-8',close:'m5 5 14 14 M19 5 5 19',
 image:'M3 4h18v16H3z M4 17l6-6 4 4 3-3 4 5 M17 8h.01',
 text:'M3 6V4h18v2 M12 4v16 M8 20h8',undo:'m9 4-6 6 6 5 M3 10h10c5 0 7 4 7 8',redo:'m15 4 6 6-6 5 M21 10H11c-5 0-7 4-7 8'
};
const icon=name=>'<svg class="icon" aria-hidden="true" viewBox="0 0 24 24"><path d="'+icons[name]+'"/></svg>';
document.querySelectorAll('[data-icon]').forEach(el=>el.innerHTML=icon(el.dataset.icon));
let noticeTimer;
function notify(msg){$('message').textContent=msg;$('message').hidden=false;clearTimeout(noticeTimer);noticeTimer=setTimeout(()=>$('message').hidden=true,5500);}
window.addEventListener('notice',e=>notify(e.detail));
const regions={'Asia':'亚洲','Europe':'欧洲','Africa':'非洲','North America':'北美洲','South America':'南美洲','Oceania':'大洋洲','Antarctica':'南极洲','Seven seas (open ocean)':'远洋岛屿'};
Object.entries(regions).forEach(([val,label])=>$('region').add(new Option(label,val)));
let features,byId,map,selected=null,notesOnly=false,ordered,labels,homeZoom,hasNotes=new Set();
const layers=new Map(),thumbs=new Map();
let category = 'pole', capitalPoints = [];
const italyMicrostates = new Set(['VAT','SMR']);
const visibleCountry = id => category !== 'bollard' || !italyMicrostates.has(id);
const bollardCountries = [
  'DEU','NOR','FIN','EST','LVA','LTU','ESP','PRT','CHE','LIE','SWE',
  'AUT','SVN','MNE','ITA','ALB','HRV','HUN','SRB','FRA','GBR','DNK','BEL','NLD','GRC','ROU',
  'MEX','ECU','PER','AUS','NZL','TUR','THA','KHM','BGD','LAO','IDN','MYS','RUS','URY'
];
// Bounds of the main landmasses used by the cutout artwork.
const bollardCoverage = {
  NZL:[[-46.6819,166.47478],[-34.41172,178.5643]],
  IDN:[[-9.10613,95.19898],[5.65469,140.97716]],
  MYS:[[0.85137,100.13746],[7.02676,119.27809]]
};
const bollardPhotos = [];
const bollardOutlines = new Map();
let italyOutlineCasing;
let bollardPhotoGroup;
function displayCountry(id) {
  const type = categories.find(t=>t.id===category);
  showBook(bookKey(category,id),byId.get(id).properties.name+' · '+type.name);
}
function selectCategory(id) {
  category = categories.some(t=>t.id===id) ? id : categories[0].id;
  const picker = $('category');
  picker.replaceChildren(...categories.map(t=>new Option(t.name,t.id)));
  const commands = document.createElement('optgroup');
  commands.label = '管理分类';
  for (const [value,name] of [[':new','新建分类…'],[':rename','重命名…'],[':delete','删除当前分类…']]) {
    const option = new Option(name,value);
    option.disabled = value===':delete' && categories.length===1;
    commands.append(option);
  }
  picker.append(commands); picker.value=category; picker.disabled=false;
  try {localStorage.setItem('atlas-active-category',category);} catch {}
  if (selected && !visibleCountry(selected)) closeCountry();
  else if (selected) displayCountry(selected);
  updateMicrostates();
  updateBollardPhotos();
  map?.fire('categorychange');
  syncLibrary();
  drawList();
}
$('category').onchange = async e => {
  const command = e.target.value;
  if (!command.startsWith(':')) { selectCategory(command); return; }
  const current = categories.find(t=>t.id===category);
  e.target.value=category;
  let next, target=category, removed;
  if (command===':delete') {
    if (!confirm('删除「'+current.name+'」及其中 '+hasNotes.size+' 个国家的笔记？')) return;
    removed=category; next=categories.filter(t=>t.id!==category); target=next[0].id;
  } else {
    const name=prompt(command===':new'?'新分类名称':'修改分类名称',command===':new'?'':current.name)?.trim();
    if (!name) return;
    if (categories.some(t=>t.name===name && (command===':new'||t.id!==category))) {
      notify('已有同名分类'); return;
    }
    if (command===':new') { target=crypto.randomUUID(); next=[...categories,{id:target,name}]; }
    else next=categories.map(t=>t.id===category?{...t,name}:t);
  }
  e.target.disabled=true;
  try {await changeCategories(next,removed);selectCategory(target);}
  catch(err){notify(err.message || '分类保存失败');}
  finally {$('category').disabled=false;}
};
function palette(id) {
  return {color:id===selected?'#28533e':'#939f86',weight:id===selected?1.7:.8,
    fillColor:id===selected?'#568665':hasNotes.has(id)?'#afcda4':'#f3f0df',fillOpacity:1};
}
function bollardOutlineStyle(id) {
  return id === selected ? {color:'#102b3a',weight:3.1} : {color:'#243b50',weight:2.3};
}
function overview() {
  map.invalidateSize({pan:false});
  const bounds=L.latLngBounds([[-54,-169],[75,179]]);
  homeZoom=map.getBoundsZoom(bounds);
  map.setView([23,5],homeZoom,{animate:false});
}
function polygonBounds(polygon) {return L.latLngBounds(polygon[0].map(([x,y])=>[y,x]));}
function updateMicrostates() {
  if (!map) return;
  for (const id of italyMicrostates) {
    layers.get(id).getElement().style.display = visibleCountry(id) ? '' : 'none';
  }
  // The two interior rings in Italy's mainland are Vatican City and San Marino.
  const country = layers.get('ITA');
  const original = L.GeoJSON.coordsToLatLngs(byId.get('ITA').geometry.coordinates,2);
  const italy = category === 'bollard' ? original.map(polygon=>polygon.slice(0,1)) : original;
  if (country.getLatLngs()[0].length === italy[0].length) return;
  country.setLatLngs(italy);
  bollardOutlines.get('ITA').setLatLngs(italy);
  italyOutlineCasing.setLatLngs(italy);
}
function updateBollardPhotos() {
  if (!map) return;
  map.getPane('bollard-outlines').hidden = category !== 'bollard';
  if (bollardPhotoGroup) bollardPhotoGroup.style.display = category === 'bollard' ? '' : 'none';
  if (category !== 'bollard') return;
  if (!bollardPhotoGroup) {
    const defs = L.SVG.create('defs');
    bollardPhotoGroup = L.SVG.create('g');
    bollardPhotoGroup.setAttribute('pointer-events', 'none');
    const svg = layers.get('SWE').getElement().ownerSVGElement;
    svg.prepend(defs);
    svg.append(bollardPhotoGroup);
    for (const id of bollardCountries) {
      const path = layers.get(id).getElement();
      path.id = 'bollard-country-' + id;
      const clip = L.SVG.create('clipPath');
      clip.id = 'bollard-clip-' + id;
      const outline = L.SVG.create('use');
      outline.setAttribute('href', '#' + path.id);
      outline.setAttribute('clip-rule', 'evenodd');
      clip.append(outline);
      defs.append(clip);
      const image = L.SVG.create('image');
      image.dataset.country = id;
      image.setAttribute('href', './data/bollard-cutouts/' + id + '.svg');
      image.setAttribute('preserveAspectRatio', 'xMidYMid slice');
      image.setAttribute('clip-path', 'url(#' + clip.id + ')');
      bollardPhotoGroup.append(image);
      const bounds = bollardCoverage[id] ? L.latLngBounds(bollardCoverage[id]) : focusBounds(byId.get(id));
      bollardPhotos.push({image,bounds});
    }
  }
  const origin = map.getPixelOrigin();
  for (const {image, bounds} of bollardPhotos) {
    const nw = map.project(bounds.getNorthWest()).subtract(origin);
    const se = map.project(bounds.getSouthEast()).subtract(origin);
    image.setAttribute('x', nw.x);
    image.setAttribute('y', nw.y);
    image.setAttribute('width', se.x - nw.x);
    image.setAttribute('height', se.y - nw.y);
  }
}
function focusBounds(feature,point) {
  const anchor=point||L.latLng(feature.properties.label);
  let best,score=Infinity;
  for (const poly of feature.geometry.coordinates) {
    const b=polygonBounds(poly);
    const lat=Math.max(b.getSouth(),Math.min(b.getNorth(),anchor.lat));
    const lng=Math.max(b.getWest(),Math.min(b.getEast(),anchor.lng));
    const distance=(lat-anchor.lat)**2+(lng-anchor.lng)**2+b.getCenter().distanceTo(anchor)*1e-14;
    if(distance<score){best=b;score=distance;}
  }
  return best;
}
function openCountry(feature,point) {
  const p=feature.properties,old=selected;selected=p.id;
  displayCountry(p.id);
  map.invalidateSize({pan:false});
  if(old)layers.get(old).setStyle(palette(old));
  layers.get(selected).setStyle(palette(selected)).bringToFront();
  bollardOutlines.get(old)?.setStyle(bollardOutlineStyle(old));
  bollardOutlines.get(selected)?.setStyle(bollardOutlineStyle(selected)).bringToFront();
  const coverage = category === 'bollard' && bollardCoverage[p.id];
  const b = coverage ? L.latLngBounds(coverage) : focusBounds(feature,point);
  map.fitBounds(b,{padding:[24,24],maxZoom:14,animate:false});
  $('map-context').textContent=p.name;drawList();drawLabels();
}
function closeCountry() {
  if(!selected)return;
  const old=selected;hideBook();selected=null;
  bollardOutlines.get(old)?.setStyle(bollardOutlineStyle(old));
  layers.get(old).setStyle(palette(old));map.invalidateSize({pan:false});
  $('map-context').textContent='浏览地图';drawList();drawLabels();
}
function initMap(capitals,australiaBoundaries) {
  capitalPoints = capitals.map(([, ,lat,lng])=>[lat,lng]);
  map=L.map('map',{zoomControl:false,zoomSnap:.05,zoomDelta:.75,minZoom:0,maxZoom:14,zoomAnimation:false,
    maxBounds:[[-85,-230],[85,230]],maxBoundsViscosity:.85,attributionControl:true});
  map.attributionControl.setPrefix(false); map.attributionControl.addAttribution('Natural Earth · 国界数据');
  overview();
  const lines=[];
  for(let x=-180;x<=180;x+=30)lines.push([[-85,x],[85,x]]);
  for(let y=-75;y<=75;y+=15)lines.push([[y,-210],[y,210]]);
  L.polyline(lines,{color:'#99b5aa',opacity:.5,weight:.7,dashArray:'3 5',interactive:false}).addTo(map);
  L.geoJSON(features,{style:f=>palette(f.properties.id),onEachFeature:(f,layer)=>{
    const id=f.properties.id;layers.set(id,layer);
    layer.on('click',e=>openCountry(f,e.latlng));
    layer.on('mouseover',()=>{if(selected!==id)layer.setStyle({fillColor:'#d8e3c9',color:'#537861'});});
    layer.on('mouseout',()=>layer.setStyle(palette(id)));
  }}).addTo(map);
  const statePane = map.createPane('australia-boundaries');
  statePane.style.zIndex = 405;
  statePane.style.pointerEvents = 'none';
  L.geoJSON(australiaBoundaries, {
    pane:'australia-boundaries', interactive:false,
    style:() => ({color:'#1c3831',weight:.75,dashArray:'4 3'})
  }).addTo(map);
  const outlinePane = map.createPane('bollard-outlines');
  outlinePane.style.zIndex = 410;
  outlinePane.style.pointerEvents = 'none';
  const outlineOptions = {
    pane:'bollard-outlines', interactive:false, fill:false,
    filter:f=>bollardCountries.includes(f.properties.id)
  };
  L.geoJSON(features, {
    ...outlineOptions,
    style:() => ({color:'#fff6de',weight:4}),
    onEachFeature:(f,layer)=>{if (f.properties.id === 'ITA') italyOutlineCasing = layer;}
  }).addTo(map);
  L.geoJSON(features, {
    ...outlineOptions,
    style:f=>bollardOutlineStyle(f.properties.id),
    onEachFeature:(f,layer)=>bollardOutlines.set(f.properties.id,layer)
  }).addTo(map);
  updateMicrostates();
  updateBollardPhotos();
  map.on('viewreset zoomend moveend', updateBollardPhotos);
  const capitalPane = map.createPane('capitals');
  capitalPane.style.zIndex = 440;
  const markers = capitals.map(([id,name,lat,lng]) => {
    const country = byId.get(id);
    const marker = L.circleMarker([lat,lng], {
      pane:'capitals', radius:3.5, color:'#fffaf0', weight:1.2,
      fillColor:'#a44929', fillOpacity:1, bubblingMouseEvents:false
    }).addTo(map);
    marker.bindTooltip(country.properties.name + ' · ' + name,{direction:'top'});
    marker.on('click',()=>openCountry(country,marker.getLatLng()));
    return marker;
  });
  function updateCapitalLabels() {
    const show = map.getZoom() >= 6;
    for (const [index, marker] of markers.entries()) {
      if (!visibleCountry(capitals[index][0])) {
        marker.remove();
        continue;
      }
      if (!map.hasLayer(marker)) marker.addTo(map);
      marker.setRadius(show ? 5 : 3.5);
      const overPhoto = category === 'bollard' && bollardCountries.includes(capitals[index][0]);
      if (show && !overPhoto && map.getBounds().contains(marker.getLatLng())) marker.openTooltip();
      else marker.closeTooltip();
    }
  }
  map.on('moveend categorychange',updateCapitalLabels);
  updateCapitalLabels();
  L.control.scale({imperial:false,maxWidth:90}).addTo(map);
  labels=document.createElement('div');labels.className='map-labels';$('map').append(labels);
  map.on('move zoom resize',scheduleLabels);
  new ResizeObserver(()=>{if($('map').clientWidth){map.invalidateSize({pan:false});scheduleLabels();}}).observe($('map'));
  $('zoom-in').onclick=()=>map.zoomIn();$('zoom-out').onclick=()=>map.zoomOut();
  $('home').onclick=()=>{closeCountry();overview();$('map-context').textContent='全球视野';};
  $('close').onclick=closeCountry;
  drawLabels();
}
let frame=0;
const previews = new WeakMap();
function previewImage(blob) {
  if (!previews.has(blob)) previews.set(blob,makePreview(blob));
  return previews.get(blob);
}
async function makePreview(blob) {
  const image = new Image(), url = URL.createObjectURL(blob);
  try {
    image.src = url; await image.decode();
    const scale = Math.min(1,144/image.naturalWidth,96/image.naturalHeight);
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1,Math.round(image.naturalWidth*scale));
    canvas.height = Math.max(1,Math.round(image.naturalHeight*scale));
    canvas.getContext('2d').drawImage(image,0,0,canvas.width,canvas.height);
    return canvas.toDataURL('image/png');
  } catch { return ''; }
  finally { URL.revokeObjectURL(url); }
}
function scheduleLabels(){if(!frame)frame=requestAnimationFrame(()=>{frame=0;drawLabels();});}
function drawLabels() {
  if(!labels)return;
  const candidates=[],fragment=document.createDocumentFragment(),used=[];
  const size=map.getSize(),z=map.getZoom();
  const overlaps = (a,b) => a.x<b.x+b.w && a.x+a.w>b.x && a.y<b.y+b.h && a.y+a.h>b.y;
  const capitals = capitalPoints.map(point=>{
    const {x,y}=map.latLngToContainerPoint(point);
    return {x:x-6,y:y-6,w:12,h:12};
  });
  const photoCountries = [...hasNotes].sort((a,b)=>Number(b===selected)-Number(a===selected)||a.localeCompare(b));
  const pictured = new Set();
  for (const id of photoCountries) {
    if (!visibleCountry(id)) continue;
    const image=coverOf(library.get(bookKey(category,id)));
    if (!image) continue;
    const feature=byId.get(id), p=feature.properties;
    const {x,y}=map.latLngToContainerPoint(p.label);
    const positions=[{x:x-36,y:y-77},{x:x-36,y:y+8}];
    const box=positions.map(pos=>({...pos,w:72,h:68})).find(r=>
      r.x>=0 && r.y>=0 && r.x+r.w<=size.x && r.y+r.h<=size.y &&
      !used.some(b=>overlaps(r,b)) && !capitals.some(b=>overlaps(r,b)));
    if (!box) continue;
    used.push(box); pictured.add(id);
    const card=document.createElement('button'), img=new Image(), caption=document.createElement('span');
    card.className='map-photo'; card.style.left=box.x+'px';card.style.top=box.y+'px';
    card.dataset.country=id; caption.textContent=p.name; img.alt='';
    card.append(img,caption); fragment.append(card);
    previewImage(image.blob).then(src=>{if(src)img.src=src;});
    L.DomEvent.disableClickPropagation(card);
    card.onclick=()=>openCountry(feature);
  }
  for(const f of features.features){
    const p=f.properties, pt=map.latLngToContainerPoint(p.label);
    if (!visibleCountry(p.id) || pictured.has(p.id)) continue;
    if(pt.x<0||pt.y<0||pt.x>size.x||pt.y>size.y)continue;
    if(p.id!==selected && p.rank>Math.max(1,Math.floor(z*1.65)-1))continue;
    candidates.push({p,pt});
  }
  candidates.sort((a,b)=>Number(b.p.id===selected)-Number(a.p.id===selected)||a.p.rank-b.p.rank);
  for(const {p,pt} of candidates) {
    const w=p.name.length*12+8;
    const r={x:pt.x-w/2,y:pt.y-9,w,h:18};
    if(used.some(b=>b.x<r.x+r.w&&b.x+b.w>r.x&&b.y<r.y+r.h&&b.y+b.h>r.y))continue;
    used.push(r);const el=document.createElement('span');el.className='country-label';el.textContent=p.name;
    el.style.left=pt.x+'px';el.style.top=pt.y+'px';fragment.append(el);
  }
  labels.replaceChildren(fragment);
}
function thumbnail(f) {
  const id=f.properties.id;if(thumbs.has(id))return thumbs.get(id);
  const b=focusBounds(f),pts=f.geometry.coordinates.find(poly=>polygonBounds(poly).equals(b))?.[0] || f.geometry.coordinates[0][0];
  const cos=Math.max(.15,Math.cos(b.getCenter().lat*Math.PI/180));
  const scale=24/Math.max(.0001,(b.getEast()-b.getWest())*cos,b.getNorth()-b.getSouth());
  const cx=b.getCenter().lng,cy=b.getCenter().lat;
  const step=Math.max(1,Math.floor(pts.length/110));
  const path=pts.filter((_,i)=>!(i%step)).map(([x,y])=>((x-cx)*scale*cos+14).toFixed(1)+','+((cy-y)*scale+14).toFixed(1)).join(' ');
  const svg='<svg viewBox="0 0 28 28" aria-hidden="true"><polygon points="'+path+'"/></svg>';thumbs.set(id,svg);return svg;
}
function drawList() {
  if(!ordered)return;
  const q=$('search').value.trim().toLowerCase(), region=$('region').value;
  const aliases={CHN:'中国 China',GBR:'英国 UK',USA:'美国 USA US',KOR:'韩国 South Korea',PRK:'朝鲜 North Korea'};
  const filtered=ordered.filter(({properties:p})=>visibleCountry(p.id)&&(!notesOnly||hasNotes.has(p.id))&&(!region||p.region===region)&&[p.name,p.english,p.id,aliases[p.id]||''].some(s=>s.toLowerCase().includes(q)));
  $('count').textContent=filtered.length;$('note-count').textContent=hasNotes.size+' 本笔记';
  const frag=document.createDocumentFragment();
  for(const f of filtered) {
    const p=f.properties, row=document.createElement('button');row.className='country'+(p.id===selected?' active':'');
    row.innerHTML='<span class="shape">'+thumbnail(f)+'</span><span><strong></strong><small></small></span><i class="arrow">'+icon('right')+'</i>';
    row.querySelector('strong').textContent=p.name;row.querySelector('small').textContent=p.english;
    row.onclick=()=>openCountry(f);frag.append(row);
  }
  if(!filtered.length){const empty=document.createElement('p');empty.className='no-results';empty.textContent=notesOnly&&!hasNotes.size?'还没有笔记。到世界地图选择国家，即可添加第一条线索。':'没有找到匹配的国家或地区。';frag.append(empty);}
  $('countries').replaceChildren(frag);
}
function syncLibrary() {
  if(labels) scheduleLabels();
  const next=new Set([...library].filter(([id,b])=>id.startsWith(category+'/') && b.items.length).map(([id])=>id.split('/')[1]));
  if(next.size===hasNotes.size&&[...next].every(id=>hasNotes.has(id)))return;
  const old=hasNotes;hasNotes=next;
  for(const id of new Set([...old,...next]))layers.get(id)?.setStyle(palette(id));
  drawList();
}
window.addEventListener('librarychange',syncLibrary);
function tab(notes) {
  closeCountry();notesOnly=notes;
  $('all-tab').setAttribute('aria-pressed',String(!notes));$('notes-tab').setAttribute('aria-pressed',String(notes));
  $('index-title').textContent=notes?'我的笔记':'国家索引';
  $('index-hint').textContent=notes?'继续整理已记录的国家线索。':'选择一个国家，打开你的线索画布。';
  $('search').value='';$('region').value='';drawList();
}
$('all-tab').onclick=()=>tab(false);$('notes-tab').onclick=()=>tab(true);
$('search').oninput=drawList;$('region').onchange=drawList;
function closeMenu(){$('backup-menu').hidden=true;$('backup').setAttribute('aria-expanded','false');}
$('backup').onclick=()=>{const open=$('backup-menu').hidden;$('backup-menu').hidden=!open;$('backup').setAttribute('aria-expanded',String(open));};
document.addEventListener('click',e=>{if(!e.target.closest('.backup-wrap'))closeMenu();});
document.addEventListener('keydown',e=>{if(e.key==='Escape')closeMenu();});
$('export').onclick=async()=>{
  closeMenu();
  try{const blob=await exportZip(),url=URL.createObjectURL(blob),a=document.createElement('a');
    a.href=url;a.download='图寻手记-'+new Date().toISOString().slice(0,10)+'.zip';a.click();
    setTimeout(()=>URL.revokeObjectURL(url),60000);notify('笔记备份已生成');
  }catch{notify('导出失败，当前画布已保留');}
};
$('import').onclick=()=>{closeMenu();$('restore').click();};
$('restore').onchange=async e=>{
  const file=e.target.files[0];e.target.value='';if(!file)return;
  try {
    const records=await readZip(file,byId);
    if(!confirm('恢复这份备份将替换本机全部笔记。确认恢复？'))return;
    document.querySelector('main').inert=true;document.querySelector('header').inert=true;
    await replaceLibrary(records);resetHistory();closeCountry();selectCategory(categories[0].id);tab(true);notify('已恢复备份');
  }catch{notify('恢复失败，请检查 ZIP 备份和本机存储空间。');}
  finally{document.querySelector('main').inert=false;document.querySelector('header').inert=false;}
};
async function start(){
  try{await initialize();}catch{notify('本机存储不可用，编辑后请导出备份');}
  const response=await fetch('./data/world.json');if(!response.ok)throw Error();
  features=await response.json();
  byId=new Map(features.features.map(f=>[f.properties.id,f]));
  ordered=features.features.slice().sort((a,b)=>a.properties.english.localeCompare(b.properties.english,'en'));
  const [capitals,australiaBoundaries] = await Promise.all([
    fetch('./data/capitals.json').then(response=>response.json()),
    fetch('./data/australia-admin1.json').then(response=>response.json())
  ]);
  let lastType;
  try {lastType=localStorage.getItem('atlas-active-category');} catch {}
  selectCategory(lastType);initMap(capitals,australiaBoundaries);drawList();
}
start().catch(err=>{console.error(err);notify('地图加载失败，请检查本机服务后刷新。');});


