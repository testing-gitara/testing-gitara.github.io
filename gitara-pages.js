// Shared by the CLI and browser. This module does not execute site source.
export function imageKey(src){
  let h=2166136261;
  for(const c of src)h=Math.imul(h^c.codePointAt(0),16777619);
  return 'img_'+(h>>>0).toString(36);
}
export function matchesWhen(rule,data){
  if(!rule)return true;
  const [key,...value]=rule.split('=');
  return Object.hasOwn(data,key)&&(value.length?String(data[key])===value.join('='):!!data[key]);
}
export function activePages(schema){
  if(!schema?.collections?.some?.(c=>c?.generatedBy==='gitara-sync'))return schema;
  return {...schema,collections:schema.collections.flatMap(c=>{
    if(c?.generatedBy!=='gitara-sync')return [c];
    if(c.inactive)return [];
    return [{...c,fields:c.fields.filter(f=>!f.inactive)}];
  })};
}
const templates=new WeakMap();
const originalKeys=new WeakMap();
function safePath(path,base){
  if(!path)return '';
  try{
    const url=new URL(path,base);
    return ['https:','http:'].includes(url.protocol)?url.href:'';
  }catch{return ''}
}
async function bind(root,fields,data,base){
  const nodes=root.querySelectorAll('[data-gitara],[data-gitara-each],img[src]');
  for(const node of nodes){
    if(node.closest('[data-gitara-ignore]')||node.parentElement?.closest('[data-gitara-each]'))continue;
    const key=node.dataset.gitara||node.dataset.gitaraEach||originalKeys.get(node)||
      (node.tagName==='IMG'?imageKey(node.getAttribute('src')):'');
    const field=fields.find(f=>f.key===key);
    if(!field)continue;
    originalKeys.set(node,key);
    if(field.off){node.hidden=true;continue}
    if(field.when)node.hidden=!matchesWhen(field.when,data);
    if(!Object.hasOwn(data,key))continue;
    const value=data[key];
    if(field.type==='repeater'&&node.hasAttribute('data-gitara-each')){
      if(!templates.has(node))templates.set(node,node.querySelector('template')?.content);
      const template=templates.get(node);
      if(!template||!Array.isArray(value))continue;
      const result=document.createDocumentFragment();
      for(const row of value){
        const clone=template.cloneNode(true);
        await bind(clone,field.fields,row,base);
        result.append(clone);
      }
      node.replaceChildren(result);
    }else if(field.type==='gallery'&&Array.isArray(value)){
      node.replaceChildren(...value.map(path=>safePath(path,base)).filter(Boolean).map(src=>Object.assign(new Image(),{src,alt:'',loading:'lazy'})));
    }else if(node.tagName==='IMG'||node.tagName==='A'){
      const attr=node.tagName==='IMG'?'src':'href';
      const link=safePath(value,base);
      if(link)node.setAttribute(attr,link);else node.removeAttribute(attr);
      if(attr==='src')node.removeAttribute('srcset');
    }else if(field.type==='richtext'){
      const {richText}=await import('./gitara-display.js');
      richText(node,value);
    }else node.textContent=Array.isArray(value)?value.join(', '):String(value??'');
  }
}
export async function mountPage({root=document,base=new URL('.',import.meta.url),route}={}){
  const site=new URL(base,document.baseURI);
  const read=async path=>{
    const file=new URL(path,site);
    if(file.origin!==site.origin)throw Error('Sumber data harus satu origin.');
    const res=await fetch(file,{cache:'no-cache'});
    if(!res.ok)throw Error('Gagal memuat '+path);
    return res.json();
  };
  const path=route??('/'+(location.pathname.startsWith(site.pathname)?location.pathname.slice(site.pathname.length):location.pathname.replace(/^\//,'')));
  const clean=path.replace(/\/index\.html?$/i,'/').replace(/\.html?$/i,'').replace(/\/+$/,'')||'/';
  const schema=activePages(await read('data/schema.json'));
  const col=schema.collections.find(c=>c.route===clean);
  if(!col||schema.features?.[col.id]===false)return false;
  const data=await read(col.file);
  const fields=col.fields.map(f=>({...f,off:schema.features?.[col.id+'.'+f.key]===false||
    schema.features?.[f.key]===false||(f.feature&&schema.features?.[f.feature]===false)}));
  await bind(root,fields,data,site);
  return true;
}
