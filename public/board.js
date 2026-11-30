import {library,newBook,save,status,coverOf,createDecodedImage,sanitizeNoteHtml} from './library.js';
const $ = id => document.getElementById(id);
const notebook = $('notebook'), board = $('board'), world = $('world');
let id = null, book, selected, editing, gesture;
let editMode = false;
let textEditNeedsSnapshot = false;
const textResizeDirections = ['nw','n','ne','e','se','s','sw','w'];
const minTextWidth = 48, minTextHeight = 43;
const urls = new Map(), histories = new Map();
const historyFor = key => {
  if (!histories.has(key)) histories.set(key,{past:[],future:[]});
  return histories.get(key);
};
const snapshot = b => b.items.map(item => ({...item}));
function remember(key,b) {
  const history = historyFor(key);
  history.past.push(snapshot(b)); if (history.past.length>50) history.past.shift();
  history.future.length = 0;
}
function updateTools() {
  if (!id) return;
  const history = historyFor(id);
  $('undo').disabled = !history.past.length; $('redo').disabled = !history.future.length;
  $('selection-tools').hidden = !editMode || !selected;
  const item = book.items.find(i=>i.id===selected);
  const photo = item?.type === 'image' ? item : null;
  updateBoldButton();
  $('set-cover').hidden = !photo;
  $('set-cover').disabled = photo?.id === coverOf(book)?.id;
  board.querySelector('.empty-board').hidden = book.items.length > 0;
  $('save-state').textContent = status(id);
  $('save-state').classList.toggle('error',status(id).includes('失败'));
}
window.addEventListener('librarychange',updateTools);
function transform() {
  const {x,y,k} = book.view;
  world.style.transform = 'translate('+x+'px,'+y+'px) scale('+k+')';
  board.style.backgroundPosition = x+'px '+y+'px';
  $('level').textContent = Math.round(100*k)+'%';
}
function pos(e) {
  const r = board.getBoundingClientRect(), v = book.view;
  return {x:(e.clientX-r.left-v.x)/v.k,y:(e.clientY-r.top-v.y)/v.k};
}
function center() {
  const v = book.view;
  return {x:(board.clientWidth/2-v.x)/v.k,y:(board.clientHeight/2-v.y)/v.k};
}
function styleItem(el,item) {
  el.style.left = item.x+'px'; el.style.top = item.y+'px'; el.style.width = item.w+'px';
  el.style.height = item.h === undefined ? '' : item.h+'px';
  if (item.type==='text') {
    el.classList.toggle('fixed-height',item.h !== undefined);
  }
}
function renderNoteText(content,item) {
  if (item.formattedText !== undefined) {
    content.innerHTML = sanitizeNoteHtml(item.formattedText);
  } else if (item.bold) {
    const bold = document.createElement('b');
    bold.textContent = item.text;
    content.replaceChildren(bold);
  } else {
    content.textContent = item.text;
  }
}
function select(key) {
  selected = key;
  for (const el of world.children) {
    el.classList.toggle('selected',el.dataset.key === selected);
  }
  updateTools();
}
function render() {
  world.replaceChildren();
  const cover = coverOf(book);
  for (const [blob,url] of urls) {
    if (!book.items.some(i=>i.blob===blob)) {URL.revokeObjectURL(url); urls.delete(blob);}
  }
  for (const item of book.items) {
    const el = document.createElement('div'); el.dataset.key = item.id;
    el.className = 'item '+(item.type==='text'?'note':'photo'); styleItem(el,item);
    if (item.type==='text') {
      const content = document.createElement('div');
      content.className = 'note-text';
      renderNoteText(content,item);
      el.append(content);
    } else {
      const image = new Image(); image.draggable = false; image.alt = '线索图片';
      if (!urls.has(item.blob)) urls.set(item.blob,URL.createObjectURL(item.blob));
      image.src = urls.get(item.blob); el.append(image);
    }
    for (const direction of item.type==='text' ? textResizeDirections : ['se']) {
      const grip = document.createElement('span');
      grip.className = 'handle'; grip.dataset.resize = direction;
      grip.setAttribute('aria-hidden','true');
      el.append(grip);
    }
    if (item===cover) el.classList.add('cover');
    world.append(el);
  }
  select(book.items.some(i=>i.id===selected) ? selected : null); transform();
}
export function showBook(key,name) {
  endEdit(); finishGesture();
  id = key;
  if (!library.has(id)) library.set(id,newBook());
  book = library.get(id); selected = null; $('book-name').textContent = name;
  setEditMode(false);
  notebook.hidden = false; document.body.classList.add('open'); render();
}
export function hideBook() {
  endEdit(); finishGesture(); id = null; selected = null; world.replaceChildren();
  setEditMode(false);
  for (const url of urls.values()) URL.revokeObjectURL(url);
  urls.clear(); notebook.hidden = true; document.body.classList.remove('open','expanded');
  updateExpand();
}
export function resetHistory() { histories.clear(); }
function setEditMode(enabled) {
  editMode = enabled;
  notebook.dataset.mode = enabled ? 'edit' : 'view';
  $('book-tools').hidden = !enabled;
  $('book-mode').textContent = enabled ? '完成编辑' : '编辑';
  $('empty-board-hint').textContent = enabled ? '拖入图片，或双击空白处写字' : '点击「编辑」添加线索';
}
$('book-mode').onclick = () => {
  if (!id) return;
  endEdit(); finishGesture();
  setEditMode(!editMode);
  select(null);
};
$('set-cover').onclick = () => {
  if (!editMode || !selected) return;
  remember(id,book);
  for (const item of book.items) {
    if (item.type==='image') item.cover = item.id===selected;
  }
  render(); commit();
};
function endEdit() { if (editing) editing.blur(); }
function edit(el,item,created=false) {
  const content = el.querySelector('.note-text');
  if (editing === content) return;
  endEdit(); select(item.id); editing = content;
  content.contentEditable = 'true'; content.classList.add('editing'); content.focus();
  const selection = getSelection(); selection.selectAllChildren(content); selection.collapseToEnd();
  textEditNeedsSnapshot = !created;
  content.onbeforeinput = e => {
    if (e.inputType.startsWith('format') && e.inputType !== 'formatBold') e.preventDefault();
  };
  content.oninput = () => {
    if (textEditNeedsSnapshot) { remember(id,book); textEditNeedsSnapshot=false; }
    item.text = content.innerText;
    item.formattedText = sanitizeNoteHtml(content.innerHTML);
    delete item.bold;
    save(id,book);
  };
  content.onblur = () => {
    editing = null; content.contentEditable='false'; content.classList.remove('editing');
    renderNoteText(content,item);
    content.onbeforeinput = content.oninput = content.onblur = null;
    if (!item.text.trim()) {book.items=book.items.filter(i=>i!==item);selected=null;render();save(id,book);}
    updateTools();
  };
}
function hasTextSelection() {
  const selection = getSelection();
  return editMode && editing && selection && !selection.isCollapsed
    && editing.contains(selection.anchorNode) && editing.contains(selection.focusNode);
}
function updateBoldButton() {
  const enabled = hasTextSelection();
  $('bold').disabled = !enabled;
  $('bold').setAttribute('aria-pressed',String(Boolean(enabled && document.queryCommandState('bold'))));
}
document.addEventListener('selectionchange',updateBoldButton);
function toggleBold() {
  if (!hasTextSelection()) return;
  textEditNeedsSnapshot = true;
  if (document.execCommand('bold') && textEditNeedsSnapshot) editing.oninput();
  textEditNeedsSnapshot = true;
  updateBoldButton();
}
$('bold').onpointerdown = e => {if (editing) e.preventDefault();};
$('bold').onclick = toggleBold;
function addText(point) {
  if (!editMode) return;
  endEdit(); remember(id,book);
  const item = {id:crypto.randomUUID(),type:'text',...point,w:185,text:''};
  book.items.push(item); selected=item.id; render(); edit(world.lastChild,item,true);
}
$('add-text').onclick = () => {const p=center();addText({x:p.x-90,y:p.y-20});};
board.ondblclick = e => {
  if (!editMode || e.target.closest('.handle')) return;
  const el = e.target.closest('.item');
  if (!el) addText(pos(e));
  else if (el.classList.contains('note')) edit(el,book.items.find(i=>i.id===el.dataset.key));
};
function commit() {save(id,book); updateTools();}
board.onpointerdown = e => {
  if (e.button!==0 || (editing && editing.contains(e.target))) return;
  endEdit();
  if (gesture) return;
  const el = editMode ? e.target.closest('.item') : null;
  const item = el && book.items.find(i=>i.id===el.dataset.key);
  const resize = item && e.target.dataset.resize;
  select(item?.id); board.focus({preventScroll:true});
  gesture = {pointer:e.pointerId,sx:e.clientX,sy:e.clientY,item,el,resize,
    original:{...(item || book.view)},moved:false};
  if (resize && item.type==='text') gesture.original.h = el.offsetHeight;
  // Capture only after movement so native double clicks retain their target.
};
board.onpointermove = e => {
  if (!gesture || e.pointerId!==gesture.pointer) return;
  const g=gesture, dx=e.clientX-g.sx, dy=e.clientY-g.sy;
  if (!g.moved) {
    if (Math.hypot(dx,dy)<3) return;
    g.moved=true; board.setPointerCapture(e.pointerId); if (g.item) remember(id,book);
  }
  const v=book.view, a=g.original;
  if (!g.item) {v.x=a.x+dx;v.y=a.y+dy;transform();return;}
  if (g.resize && g.item.type==='text') {
    const west=g.resize.includes('w'), north=g.resize.includes('n');
    if (west || g.resize.includes('e')) {
      g.item.w=Math.max(minTextWidth,a.w+(west ? -dx : dx)/v.k);
      if (west) g.item.x=a.x+a.w-g.item.w;
    }
    if (north || g.resize.includes('s')) {
      g.item.h=Math.max(minTextHeight,a.h+(north ? -dy : dy)/v.k);
      if (north) g.item.y=a.y+a.h-g.item.h;
    }
  } else if (g.resize) {
    const scale=Math.max(20/a.w, (a.w*(a.w+dx/v.k)+a.h*(a.h+dy/v.k))/(a.w*a.w+a.h*a.h));
    g.item.w=a.w*scale;g.item.h=a.h*scale;
  } else {g.item.x=a.x+dx/v.k;g.item.y=a.y+dy/v.k;}
  styleItem(g.el,g.item);
};
function finishGesture(e) {
  if (!gesture || (e && e.pointerId!==gesture.pointer)) return;
  if (gesture.moved) commit();
  gesture=null;
}
window.addEventListener('pointerup',finishGesture); window.addEventListener('pointercancel',finishGesture);
board.addEventListener('wheel',e=>{
  const content = e.target.closest('.note-text');
  if (content && content.scrollHeight>content.clientHeight && !e.ctrlKey && !e.metaKey) return;
  e.preventDefault(); const p=pos(e),v=book.view;
  const k=Math.max(.02,Math.min(8,v.k*Math.exp(-e.deltaY*.002)));
  v.x+=p.x*(v.k-k);v.y+=p.y*(v.k-k);v.k=k;transform();commit();
},{passive:false});
$('fit').onclick=()=>{
  if (!book.items.length) book.view=newBook().view;
  else {
    let left=Infinity,top=Infinity,right=-Infinity,bottom=-Infinity;
    book.items.forEach((i,n)=>{
      left=Math.min(left,i.x);top=Math.min(top,i.y);right=Math.max(right,i.x+i.w);
      bottom=Math.max(bottom,i.y+(i.type==='text' ? world.children[n].offsetHeight : i.h));
    });
    const k=Math.max(.02,Math.min(1.5,(board.clientWidth-40)/(right-left),(board.clientHeight-40)/(bottom-top)));
    book.view={k,x:(board.clientWidth-(left+right)*k)/2,y:(board.clientHeight-(top+bottom)*k)/2};
  }
  transform();commit();
};
async function insertImages(files,p) {
  if (!id || !editMode) return;
  const key=id,target=book,items=[]; let failed=0;
  for (const blob of files) {
    try {
      if (!blob.type.startsWith('image/')) throw new Error();
      const size=await createDecodedImage(blob), w=Math.min(290,size.w), offset=items.length*30;
      items.push({id:crypto.randomUUID(),type:'image',blob,w,h:w*size.h/size.w,x:p.x+offset,y:p.y+offset});
    } catch { failed++; }
  }
  if (items.length && library.get(key)===target) {
    remember(key,target); target.items.push(...items);
    if (key===id) {
      endEdit(); finishGesture();
      if (editMode) selected=items.at(-1).id;
      render();
    }
    save(key,target);
  }
  if (failed) window.dispatchEvent(new CustomEvent('notice',{detail:'有 '+failed+' 个文件无法作为图片读取'}));
}
$('add-image').onclick=()=>$('images').click();
$('images').onchange=e=>{const p=center();insertImages([...e.target.files],{x:p.x-100,y:p.y-60});e.target.value='';};
board.ondragover=e=>e.preventDefault();
board.ondrop=e=>{e.preventDefault();insertImages([...e.dataTransfer.files],pos(e));};
window.addEventListener('paste',e=>{
  if (!editMode || e.target.matches('input,textarea')) return;
  if (editing) {
    e.preventDefault();
    document.execCommand('insertText',false,e.clipboardData.getData('text/plain'));
    return;
  }
  const files=[...e.clipboardData.files];
  if (files.length) {e.preventDefault();const p=center();insertImages(files,{x:p.x-100,y:p.y-60});}
});
function changeSelected(action) {
  if (!editMode) return;
  const n=book.items.findIndex(i=>i.id===selected); if(n<0)return;
  remember(id,book);
  const cover = coverOf(book);
  if (cover) cover.cover = true;
  const [item]=book.items.splice(n,1);
  if(action==='front')book.items.push(item);
  else if(action==='back')book.items.unshift(item);
  else selected=null;
  render();commit();
}
for(const action of ['front','back','delete']) $(action).onclick=()=>changeSelected(action);
function travel(backwards) {
  if (!editMode) return;
  endEdit();const h=historyFor(id),source=backwards?h.past:h.future,dest=backwards?h.future:h.past;
  if(!source.length)return;
  dest.push(snapshot(book));book.items=source.pop();selected=null;render();commit();
}
$('undo').onclick=()=>travel(true);$('redo').onclick=()=>travel(false);
window.addEventListener('keydown',e=>{
  if(!editMode || e.isComposing || e.target.matches('input,textarea,select'))return;
  if((e.ctrlKey||e.metaKey) && !e.altKey && e.key.toLowerCase()==='b' && editing) {
    e.preventDefault();
    if (!e.repeat) toggleBold();
    return;
  }
  if(editing)return;
  if(e.key==='Delete' && selected) {e.preventDefault();changeSelected('delete');}
  if((e.ctrlKey||e.metaKey) && ['z','y'].includes(e.key.toLowerCase())) {
    e.preventDefault();travel(e.key.toLowerCase()==='z'&&!e.shiftKey);
  }
});
function updateExpand() {
  const label=document.body.classList.contains('expanded')?'返回地图':'展开画布';
  $('expand').title=label;$('expand').setAttribute('aria-label',label);
}
$('expand').onclick=()=>{document.body.classList.toggle('expanded');updateExpand();};

