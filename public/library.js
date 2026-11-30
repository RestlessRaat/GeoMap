const books = new Map();
const pending = new Set();
const savedVersions = new Map();
const conflicts = new Set();
let database, queue = Promise.resolve();
export const library = books;
export const newBook = () => ({items:[], view:{x:40,y:40,k:1}});
export let storageAvailable = false;
function request(req) {
  return new Promise((resolve,reject) => {
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}
function completed(tx) {
  return new Promise((resolve,reject) => {
    tx.oncomplete = resolve;
    tx.onabort = tx.onerror = () => reject(tx.error || new Error('存储事务失败'));
  });
}
const defaults = [{id:'pole',name:'电线杆'}, {id:'bollard',name:'道路桩'}, {id:'script',name:'文字'}];
const legacyTypes = () => [{id:'legacy',name:'未分类'}, ...defaults];
export let categories = defaults;
export const bookKey = (category,country) => category + '/' + country;
export function coverOf(book) {
  return book?.items.find(i=>i.type==='image' && i.cover) || book?.items.find(i=>i.type==='image');
}
export async function initialize() {
  const opening = indexedDB.open('geoclue-atlas',2);
  opening.onblocked = () => window.dispatchEvent(new CustomEvent('notice',{detail:'请关闭其他旧版地图标签页，以完成笔记升级'}));
  opening.onupgradeneeded = event => {
    const db = opening.result, catalog = db.createObjectStore('catalog');
    if (event.oldVersion === 0) {
      db.createObjectStore('books',{keyPath:'id'});
      catalog.put(defaults,'types');
      return;
    }
    const store = opening.transaction.objectStore('books');
    const all = store.getAll();
    all.onsuccess = () => {
      catalog.put(all.result.length ? legacyTypes() : defaults,'types');
      for (const row of all.result) {
        store.delete(row.id);
        store.put({...row,id:bookKey('legacy',row.id)});
      }
    };
  };
  database = await request(opening);
  database.onversionchange = () => database.close();
  categories = await request(database.transaction('catalog').objectStore('catalog').get('types'));
  const rows = await request(database.transaction('books').objectStore('books').getAll());
  rows.forEach(({id,version,...book}) => {
    books.set(id,book);
    savedVersions.set(id,version);
  });
  storageAvailable = true;
}
const state = () => window.dispatchEvent(new Event('librarychange'));
const errors = new Set();
export function status(id) {
  if (conflicts.has(id)) return '其他窗口已修改此笔记，请导出当前备份';
  if (!storageAvailable || errors.has(id)) return '保存失败，请导出备份';
  return pending.has(id) ? '正在保存…' : '已保存到本机';
}
const revisions = new Map();
export function save(id,book) {
  books.set(id,book);
  const revision = (revisions.get(id) || 0) + 1;
  revisions.set(id,revision); pending.add(id); state();
  queue = queue.then(async () => {
    if (revisions.get(id) !== revision) return;
    try {
      const tx = database.transaction(['books','catalog'],'readwrite');
      const done = completed(tx);
      const store = tx.objectStore('books');
      const types = await request(tx.objectStore('catalog').get('types'));
      if (!types.some(type=>type.id===id.split('/')[0])) {
        await done;
        throw Error('分类已删除');
      }
      const current = await request(store.get(id));
      if (savedVersions.has(id) !== Boolean(current) || savedVersions.get(id) !== current?.version) {
        conflicts.add(id);
        await done;
        throw new Error('另一窗口已修改笔记');
      }
      const version = crypto.randomUUID();
      store.put({id,...book,version});
      await done;
      savedVersions.set(id,version);
      errors.delete(id);
    } catch { errors.add(id); }
    if (revisions.get(id) === revision) pending.delete(id);
    state();
  });
}
export async function changeCategories(next, removed) {
  await queue;
  const tx = database.transaction(['catalog','books'],'readwrite');
  const done = completed(tx), catalog = tx.objectStore('catalog');
  const stored = await request(catalog.get('types'));
  if (JSON.stringify(stored) !== JSON.stringify(categories)) {
    await done;
    throw Error('分类已在其他窗口更新，请刷新后重试');
  }
  catalog.put(next,'types');
  const prefix = removed + '/';
  if (removed) tx.objectStore('books').delete(IDBKeyRange.bound(prefix,prefix+'\uffff'));
  await done;
  categories = next;
  if (removed) for (const key of books.keys()) {
    if (key.startsWith(prefix)) { books.delete(key); savedVersions.delete(key); }
  }
}
export function sanitizeNoteHtml(html) {
  const source = document.createElement('template');
  const clean = document.createElement('div');
  source.innerHTML = html;
  function copy(node, parent) {
    if (node.nodeType === Node.TEXT_NODE) {
      parent.append(node.cloneNode());
      return;
    }
    const tag = node.localName;
    if (!tag || ['script','style','template','iframe'].includes(tag)) return;
    const weight = node.style?.fontWeight;
    const bold = tag === 'b' || tag === 'strong' || weight === 'bold' || Number(weight) >= 600;
    const normal = weight === 'normal' || weight === '400';
    const block = tag === 'div' || tag === 'p';
    if (bold || normal || block || tag === 'br') {
      const element = document.createElement(block ? 'div' : bold ? 'b' : normal ? 'span' : 'br');
      if (normal) element.style.fontWeight = 'normal';
      if (block && bold) element.style.fontWeight = 'bold';
      parent.append(element);
      parent = element;
    }
    for (const child of node.childNodes) copy(child, parent);
  }
  for (const node of source.content.childNodes) copy(node, clean);
  return clean.innerHTML;
}

export async function exportZip() {
  const types = structuredClone(categories);
  const files = {}, entries = [];
  // Snapshot all records before reading any image asynchronously.
  const snapshot = structuredClone(Array.from(books.entries()));
  for (const [id,book] of snapshot) {
    const items = [];
    for (const item of book.items) {
      const {blob,...metadata} = item;
      if (blob) {
        metadata.file = 'images/' + id + '/' + item.id;
        metadata.mime = blob.type;
        files[metadata.file] = new Uint8Array(await blob.arrayBuffer());
      }
      items.push(metadata);
    }
    entries.push({id,view:book.view,items});
  }
  files['atlas.json'] = fflate.strToU8(JSON.stringify({version:2,categories:types,books:entries}));
  return new Blob([fflate.zipSync(files,{level:0})],{type:'application/zip'});
}
export async function readZip(file,countries) {
  const files = fflate.unzipSync(new Uint8Array(await file.arrayBuffer()));
  const manifest = JSON.parse(fflate.strFromU8(files['atlas.json']));
  function check(ok) { if (!ok) throw new Error('备份格式或内容无效'); }
  check([1,2].includes(manifest.version) && Array.isArray(manifest.books));
  const types = manifest.version===1 ? legacyTypes() : manifest.categories;
  check(Array.isArray(types) && types.length>0);
  const typeIds = new Set();
  for (const type of types) {
    check(typeof type.id==='string' && /^[a-zA-Z0-9-]+$/.test(type.id) && !typeIds.has(type.id) && typeof type.name==='string' && type.name.trim());
    typeIds.add(type.id);
  }
  const records = new Map();
  for (const {id,view,items} of manifest.books) {
    const key = manifest.version===1 ? bookKey('legacy',id) : id;
    const [category,country,...extra] = key.split('/');
    check(!extra.length && typeIds.has(category) && countries.has(country) && !records.has(key) && Array.isArray(items));
    check(view && [view.x,view.y,view.k].every(Number.isFinite) && view.k >= .02 && view.k <= 8);
    const ids = new Set(), restored = [];
    for (const item of items) {
      check(typeof item.id === 'string' && /^[a-zA-Z0-9-]+$/.test(item.id) && !ids.has(item.id));
      ids.add(item.id);
      check([item.x,item.y,item.w].every(Number.isFinite) && item.w > 0);
      const obj = {id:item.id,type:item.type,x:item.x,y:item.y,w:item.w};
      if (item.type === 'image') {
        check(Number.isFinite(item.h) && item.h>0 && /^image\//.test(item.mime) && files[item.file] instanceof Uint8Array);
        obj.cover = item.cover === true; obj.h = item.h; obj.blob = new Blob([files[item.file]],{type:item.mime});
        await createDecodedImage(obj.blob);
      } else {
        check(item.type === 'text' && typeof item.text === 'string');
        obj.text = item.text;
        if (item.h !== undefined) {
          check(Number.isFinite(item.h) && item.h > 0);
          obj.h = item.h;
        }
        if (item.bold !== undefined) {
          check(typeof item.bold === 'boolean');
          obj.bold = item.bold;
        }
        if (item.formattedText !== undefined) {
          check(typeof item.formattedText === 'string');
          obj.formattedText = sanitizeNoteHtml(item.formattedText);
        }
      }
      restored.push(obj);
    }
    records.set(key,{view:{x:view.x,y:view.y,k:view.k},items:restored});
  }
  return {records,types};
}
export async function replaceLibrary({records,types}) {
  await queue;
  const tx = database.transaction(['books','catalog'],'readwrite'), done = completed(tx);
  tx.objectStore('catalog').put(types,'types');
  const store = tx.objectStore('books');
  store.clear();
  const versions = new Map();
  for (const [id,book] of records) {
    const version = crypto.randomUUID();
    store.put({id,...book,version}); versions.set(id,version);
  }
  await done;
  categories = types;
  savedVersions.clear(); versions.forEach((version,id) => savedVersions.set(id,version));
  books.clear(); records.forEach((book,id) => books.set(id,book)); errors.clear(); conflicts.clear(); state();
}
export async function createDecodedImage(blob) {
  const img = new Image(), url = URL.createObjectURL(blob);
  try {
    img.src = url; await img.decode();
    if (!img.naturalWidth || !img.naturalHeight) throw new Error('图片尺寸无效');
    return {w:img.naturalWidth,h:img.naturalHeight};
  } finally { URL.revokeObjectURL(url); }
}

