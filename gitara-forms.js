// Gitara Forms. Browser-only widget. No token, analytics, storage or write API.
const list=x=>Array.isArray(x)?x:[];
// Share one schema between Studio, the widget and custom renderers.
// This is a display filter. Never use it to protect private data.
const fieldKey=f=>f.key??f.name;
const collectionKey=c=>c.id??c.key;
const priceKeys=['price','salePrice','annual','bulkPrice','bulkMin','currency'];
const formKeys=['enabled','button','fields','template','branches','cart','minimum','reservation'];
// Populate a new site's manifest without modifying a shared preset.
export function withFeatures(preset){
  const copy=structuredClone(preset);
  const {schema}=copy;
  const flags=Object.fromEntries(schema.collections.map(c=>[collectionKey(c),true]));
  const keys=new Set(schema.collections.flatMap(c=>list(c.fields).map(fieldKey)));
  for(const key of ['price','stock','variants','cart','reservation','extras','resume','quota','weight'])
    if(keys.has(key))flags[key]=true;
  if(schema.gitara?.source)flags.search=true;
  schema.features={...flags,forms:true,contacts:true,whatsappOrder:true,emailOrder:true,...schema.features};
  return copy;
}
export function resolveSchema(schema){
  const flags=schema?.features;
  if(flags===undefined)return schema;
  if(!flags||typeof flags!=='object'||Array.isArray(flags)||Object.values(flags).some(v=>typeof v!=='boolean'))
    throw Error('features harus berupa objek dengan nilai true atau false.');
  const active=(...keys)=>keys.every(k=>flags[k]!==false);
  const meta=schema.gitara;
  const visible=(node,key,path)=>active(key,path)&&(!node.feature||active(node.feature));
  const fieldsFor=(fields,parent)=>list(fields).flatMap(f=>{
    if(!f)return [];
    const key=fieldKey(f),path=parent+'.'+key;
    if(!visible(f,key,path))return [];
    if(priceKeys.includes(key)&&!active('price'))return [];
    if(key==='whatsapp'&&!active('whatsappOrder','contacts'))return [];
    if(parent==='gitara'){
      if((formKeys.includes(key)||key==='name')&&!active('forms','enabled'))return [];
      if(key==='channels'&&!active('contacts'))return [];
    }
    if(f.type!=='repeater')return [f];
    let nested=fieldsFor(f.fields,path);
    if(path==='gitara.channels'){
      const excluded=['WhatsApp','Email'].filter(t=>!active(t==='WhatsApp'?'whatsappOrder':'emailOrder'));
      if(!nested.some(sub=>fieldKey(sub)==='target'))return [];
      nested=nested.map(sub=>fieldKey(sub)==='type'?{...sub,options:list(sub.options).filter(v=>!excluded.includes(v))}:sub);
      if(!nested.some(sub=>fieldKey(sub)==='type'&&sub.options.length))return [];
      return [{...f,fields:nested,excluded}];
    }
    return nested.length?[{...f,fields:nested}]:[];
  });
  const collections=list(schema.collections).flatMap(c=>{
    if(!c)return [];
    const key=collectionKey(c);
    if(!visible(c,key,key))return [];
    if(/\.md$/i.test(c.file||''))return active('body',key+'.body')?[c]:[];
    const fields=fieldsFor(c.fields,key);
    return fields.length?[{...c,fields}]:[];
  });
  const has=id=>collections.some(c=>collectionKey(c)===id);
  const out={...schema,collections};
  if(!meta)return out;
  out.gitara={...meta};
  if(!has(meta.source))out.gitara.source='';
  if(!has(meta.choices))delete out.gitara.choices;
  const config=collections.find(c=>collectionKey(c)==='gitara');
  if(config){
    const canOrder=!!out.gitara.source;
    const canForm=config.fields.some(f=>fieldKey(f)==='enabled')&&
      (config.fields.some(f=>fieldKey(f)==='channels')||
      collections.some(c=>collectionKey(c)==='locations'&&c.fields?.some(f=>fieldKey(f)==='whatsapp')));
    config.fields=config.fields.filter(f=>{
      const key=fieldKey(f);
      if((formKeys.includes(key)||key==='name')&&!canForm)return false;
      if(['cart','minimum'].includes(key)&&!canOrder)return false;
      if(key==='currency'&&!collections.some(c=>[out.gitara.source,out.gitara.choices].includes(collectionKey(c))&&c.fields?.some(f=>fieldKey(f)==='price')))return false;
      if(key==='branches'&&!has('locations'))return false;
      return true;
    });
    if(!config.fields.length)collections.splice(collections.indexOf(config),1);
    else if(config.fields.length===1&&fieldKey(config.fields[0])==='channels')config.label='Kontak & media sosial';
  }
  return out;
}

// Pass the original schema. Retain the original records separately for editing.
export function visibleData(schema,id,data){
  if(schema?.features===undefined)return data;
  const col=resolveSchema(schema).collections.find(c=>collectionKey(c)===id);
  if(!col)return undefined;
  if(/\.md$/i.test(col.file))return data;
  const pick=(fields,row)=>Object.fromEntries(fields.flatMap(f=>{
    const key=fieldKey(f);
    if(!row||!Object.hasOwn(row,key))return [];
    let value=row[key];
    if(f.type==='repeater'){
      value=list(value).filter(r=>r&&!f.excluded?.includes(r.type)).map(r=>pick(f.fields,r));
    }
    return [[key,value]];
  }));
  return col.type==='list'?list(data).map(row=>pick(col.fields,row)):pick(col.fields,data);
}

const filled=x=>x!==null&&x!==undefined&&x!=='';
const amount=(v,fallback=0)=>filled(v)&&Number.isFinite(+v)&&+v>=0?+v:fallback;
const minimum=x=>Math.max(1,Math.ceil(amount(x)));
const sum=(rows,key)=>rows.reduce((n,row)=>n+row[key],0);
export function money(n,currency='IDR'){
  return new Intl.NumberFormat('id-ID',{style:'currency',currency:/^[A-Z]{3}$/.test(currency)?currency:'IDR'}).format(n);
}
export function quote(product,quantity,variant,extras=[]){
  const q=Number(quantity);
  if(!Number.isSafeInteger(q)||q<minimum(product.minimum))throw Error('Jumlah minimal '+minimum(product.minimum)+' per pilihan.');
  const stock=filled(variant?.stock)?variant.stock:product.stock;
  if(product.status==='Habis'||(filled(stock)&&q>Number(stock)))throw Error('Jumlah melebihi stok display.');
  const base=amount(variant?.price,amount(product.price,NaN));
  const unit=Math.min(base,amount(product.salePrice,Infinity),q>=minimum(product.bulkMin)?amount(product.bulkPrice,Infinity):Infinity)+extras.reduce((n,x)=>n+amount(x.price),0);
  if(!Number.isFinite(unit*q))throw Error('Harga belum tersedia. Hubungi pengelola.');
  return {name:[product.title,variant?.name,...extras.map(x=>x.name)].filter(Boolean).join(' / '),quantity:q,unit,total:unit*q,weight:q*amount(variant?.weight,amount(product.weight))};
}
export function message(config,rows,fields,context={}){
  const format=n=>money(n,config.currency);
  const weight=sum(rows,'weight');
  const values={
    store_name:config.name||'',items:rows.map(r=>r.quantity+' × '+r.name+(context.priced===false?'':' — '+format(r.total))).join('\n'),
    total:context.priced!==false&&rows.length?format(sum(rows,'total')):'',weight:weight?'Berat: '+weight+' g':'',
    fields:fields.map(([key,value])=>key+': '+value).join('\n'),notes:fields.find(([key])=>/catatan|notes/i.test(key))?.[1]||'',
    product_url:context.url||'',branch:context.branch||''
  };
  const template=config.template||'Halo {store_name}\n{items}\n{total}\n{fields}';
  return String(template).split('\n').filter(line=>context.priced!==false||!line.includes('{total}')||line.replace('{total}','').includes('{')).join('\n').replace(/\{(\w+)\}/g,(token,key)=>Object.hasOwn(values,key)?values[key]:token).replace(/\n{3,}/g,'\n\n').trim();
}
export function destination(channel,text='',subject='Gitara'){
  if(!channel||channel.hidden)return '';
  const target=String(channel.target||'').trim();
  if(['WhatsApp','Telepon'].includes(channel.type)){
    const digits=target.replace(/[\s()+-]/g,'');
    if(!/^[1-9]\d{6,14}$/.test(digits))return '';
    return channel.type==='Telepon'?'tel:+'+digits:'https://wa.me/'+digits+(text?'?text='+encodeURIComponent(text):'');
  }
  if(channel.type==='Email'){
    if(!/^[\w.+-]+@[\w.-]+\.[a-z]{2,}$/i.test(target))return '';
    return 'mailto:'+target+(text?'?subject='+encodeURIComponent(subject.replace(/[\r\n]/g,' '))+'&body='+encodeURIComponent(text):'');
  }
  try{const u=new URL(target);return u.protocol==='https:'&&!u.username&&!u.password?u.href:''}catch{return ''}
}
export function search(items,term){
  const q=String(term).trim().toLowerCase();
  return list(items).filter(x=>[x.title,x.name,x.category,x.sku,x.brand,x.tags].join(' ').toLowerCase().includes(q));
}
export function openNow(location,now=new Date()){
  if(!location.hours?.length||!location.zone)return null;
  try{
    const parts=Object.fromEntries(new Intl.DateTimeFormat('en-US',{timeZone:location.zone,weekday:'short',hour:'2-digit',minute:'2-digit',hourCycle:'h23'}).formatToParts(now).map(x=>[x.type,x.value]));
    const d=['Mon','Tue','Wed','Thu','Fri','Sat','Sun'].indexOf(parts.weekday),t=parts.hour+':'+parts.minute;
    return location.hours.some(x=>{
      const day=['Senin','Selasa','Rabu','Kamis','Jumat','Sabtu','Minggu'].indexOf(x.day);
      if(!x.open||!x.close||day<0)return false;
      return x.open<=x.close?day===d&&t>=x.open&&t<x.close:(day===d&&t>=x.open)||((day+1)%7===d&&t<x.close);
    });
  }catch{return null}
}

function el(tag,text='',props={}){
  const node=document.createElement(tag);
  node.textContent=text;
  return Object.assign(node,props);
}
const button=(text,onclick)=>el('button',text,{type:'button',onclick});
const anchor=(label,href)=>el('a',label,{href,target:'_blank',rel:'noopener noreferrer'});
function labeled(root,title,input){
  const label=el('label',title);
  label.append(input);root.append(label);return input;
}
function choose(names){
  const select=el('select');
  names.forEach((name,i)=>select.add(new Option(name,String(i))));
  return select;
}
const css=`
:host{display:block;color:inherit;font:inherit}
*{box-sizing:border-box}
section,form,article,div,label{display:grid;gap:.8rem;min-width:0}
nav,fieldset{display:flex;gap:.6rem;flex-wrap:wrap;align-items:center;border:0;padding:0;margin:0}
article,form{border:1px solid #8886;border-radius:14px;padding:1rem}
label{gap:.35rem;font-size:.94em}
input,select,textarea,a,button{font:inherit;color:inherit;border:1px solid #8888;border-radius:8px;padding:.65em .8em;max-width:100%;min-width:0;background:transparent}
option{color:CanvasText;background:Canvas} input:not([type=checkbox]),select,textarea{width:100%}
textarea{min-height:6rem}textarea[readonly]{min-height:12rem}
a,button{cursor:pointer;text-decoration:none;line-height:1.4}
button:hover,a:hover{border-color:currentColor}
button[type=submit],.primary{background:var(--gitara-accent,#ffda60);color:#141414;border:0;font-weight:650}
[hidden]{display:none!important}
strong,small,output,span{overflow-wrap:anywhere}
figure{display:flex;overflow:auto;margin:0;gap:.5rem}img{max-width:100%;height:160px;object-fit:contain;border-radius:6px}
`;
export async function mountGitara(host,{base='./',data,images=true}={}){
  if(typeof host==='string')host=document.querySelector(host);
  if(!host)throw Error('Elemen Gitara tidak ditemukan.');
  const url=new URL(base,document.baseURI);
  const read=async path=>{
    const res=await fetch(new URL(path,url));
    if(!res.ok)throw Error('Gagal membaca '+path);
    return res.json();
  };
  const raw=data?.schema??await read('data/schema.json');
  const schema=resolveSchema(raw);
  const meta=schema.gitara;
  if(!meta)throw Error('Schema belum mengaktifkan Gitara Forms.');
  const managed=raw.features!==undefined;
  const settings=list(schema.collections).find(c=>collectionKey(c)==='gitara');
  const config=managed&&!settings?{}:visibleData(raw,'gitara',data?.config??await read(managed?settings.file:meta.config));
  const source=list(schema.collections).find(c=>collectionKey(c)===meta.source);
  const priced=!managed||!source||source.fields.some(f=>fieldKey(f)==='price');
  const get=async id=>{
    const col=schema.collections.find(x=>collectionKey(x)===id);
    return col?list(visibleData(raw,id,data?.[id]??await read(col.file))):[];
  };
  const root=host.shadowRoot||host.attachShadow({mode:'open'});
  const panel=el('section');
  root.replaceChildren(el('style',css),panel);
  if(managed&&!settings&&!source){root.replaceChildren();return}
  const channels=list(config.channels).filter(c=>destination(c)).sort((a,b)=>Number(!!b.primary)-Number(!!a.primary));
  const name=c=>[c.icon,c.label||c.type].filter(Boolean).join(' ');
  const social=el('nav');
  social.setAttribute('aria-label','Kontak dan media sosial');
  channels.forEach(c=>social.append(anchor(name(c),destination(c))));
  if(channels.length)panel.append(social);
  const products=meta.source?await get(meta.source):[];
  const branches=(!managed||config.enabled)&&(meta.preset==='restaurant'||config.branches)?await get('locations'):[];
  const suggestions=meta.choices&&config.enabled?await get(meta.choices):[];
  const carts=[];
  const form=el('form','',{autocomplete:'off'});
  form.onsubmit=e=>e.preventDefault();
  const choices=channels.filter(c=>c.type!=='Telepon');
  const branchAdmin=b=>({type:'WhatsApp',label:b?.name,target:b?.whatsapp});
  const hasBranch=branches.some(b=>destination(branchAdmin(b)));
  const enabled=!!config.enabled&&(choices.length>0||hasBranch);
  const cart=el('div'),warning=el('output'),review=el('div');
  const format=n=>money(n,config.currency);
  const invalidate=()=>{review.replaceChildren();warning.textContent=''};
  form.addEventListener('input',e=>{if(!review.contains(e.target))invalidate()});
  const redraw=()=>{
    invalidate();cart.replaceChildren();
    carts.forEach((line,i)=>{
      const row=el('nav');
      row.append(el('span',line.quantity+' × '+line.name+(priced?' · '+format(line.total):'')),button('Hapus',()=>{carts.splice(i,1);redraw()}));
      cart.append(row);
    });
    if(carts.length)cart.append(el('strong',(priced?'Total '+format(sum(carts,'total')):sum(carts,'quantity')+' item')+(sum(carts,'weight')?' · '+sum(carts,'weight')+' g':'')));
  };
  if(meta.source){
    const filter=labeled(panel,'Cari dari '+products.length+' item',el('input','',{type:'search',placeholder:'Nama, merek, kategori…'}));
    const grid=el('div');
    panel.append(grid);
    const cards=products.map(product=>{
      const card=el('article'),variants=list(product.variants),extras=list(product.extras);
      grid.append(card);card.append(el('strong',product.title||'Tanpa judul'));
      const photos=[product.image,...list(product.photos)].filter(Boolean);
      if(images&&photos.length){
        const gallery=el('figure');
        for(const path of photos){
          try{const src=new URL(path,url);if(['https:','http:'].includes(src.protocol))gallery.append(el('img','',{src:src.href,loading:'lazy',alt:product.title||''}))}catch{}
        }
        card.append(gallery);
      }
      const description=el('template');
      description.innerHTML=String(product.description||'');
      if(product.description)card.append(el('span',description.content.textContent));
      for(const x of list(product.specs))card.append(el('small',x.label+' · '+x.value));
      const variant=variants.length?labeled(card,'Varian',choose(variants.map(v=>v.name))):null;
      const ticks=extras.map(x=>labeled(card,x.name+(priced&&filled(x.price)?' + '+format(amount(x.price)):''),el('input','',{type:'checkbox'})));
      const quantity=labeled(card,'Jumlah',el('input','',{type:'number',min:String(minimum(product.minimum)),value:String(minimum(product.minimum)),step:'1'}));
      const subtotal=el('output'),status=el('small');
      const current=()=>variants[variant?.selectedIndex];
      const line=q=>{
        const extra=extras.filter((x,i)=>ticks[i].checked);
        if(priced)return quote(product,q,current(),extra);
        return quote({...product,price:0},q,current(),extra);
      };
      const add=button(config.cart?'Tambah ke keranjang':'Pilih untuk dipesan',()=>{
        try{
          const key=JSON.stringify([products.indexOf(product),variant?.selectedIndex,ticks.map(t=>t.checked)]);
          const existing=config.cart?carts.find(x=>x.key===key):null;
          const next=line(config.cart?+quantity.value+(existing?.quantity||0):+quantity.value);
          const same=config.cart?carts.filter(x=>x.product===product&&x!==existing):[];
          for(const [stock,items] of [[product.stock,same],[current()?.stock,same.filter(x=>x.variant===current())]]){
            if(filled(stock)&&sum(items,'quantity')+next.quantity>Number(stock))throw Error('Jumlah gabungan melebihi stok display.');
          }
          if(!config.cart)carts.length=0;
          const row={...next,key,product,variant:current()};
          if(existing)Object.assign(existing,row);else carts.push(row);
          redraw();subtotal.textContent=priced?'Ditambahkan · '+format(next.total):'Ditambahkan';
        }catch(e){subtotal.textContent=e.message}
      });
      const refresh=()=>{
        const stock=current()?.stock;
        status.textContent=[product.category,product.status,filled(stock??'')?'Stok varian '+stock:'',filled(product.stock)?'Stok '+product.stock:'',priced&&filled(product.salePrice)?'Promo '+format(product.salePrice):'',priced&&filled(product.bulkPrice)?'Grosir mulai '+minimum(product.bulkMin)+' unit':''].filter(Boolean).join(' · ');
        try{const q=line(quantity.value);subtotal.textContent=priced?format(q.unit)+' × '+q.quantity+' = '+format(q.total):'';add.disabled=false}
        catch(e){subtotal.textContent=e.message;add.disabled=true}
      };
      if(!enabled&&managed){
        quantity.parentNode.remove();
        ticks.forEach(t=>t.disabled=true);
      }
      card.append(status,subtotal);
      if(enabled)card.append(add);
      for(const x of [{label:'Lihat produk',url:product.link},{label:'Video',url:product.video},...list(product.links)]){
        const href=destination({target:x.url});if(href)card.append(anchor(x.label||'Buka',href));
      }
      if(product.featured)card.prepend(el('small','★ Unggulan'));
      if(priced&&filled(product.price))card.insertBefore(el('small','Harga normal '+format(product.price)),status);
      card.oninput=refresh;refresh();return card;
    });
    if(raw.features?.search===false)filter.parentNode.remove();
    filter.oninput=()=>{const matches=new Set(search(products,filter.value));cards.forEach((c,i)=>c.hidden=!matches.has(products[i]))};
  }
  if(!enabled){
    if(config.enabled)panel.append(el('small','Kontak untuk formulir belum tersedia.'));
    return;
  }
  panel.append(form);form.append(el('strong',config.button||'Hubungi kami'),cart);
  const branch=branches.length?labeled(form,'Cabang',choose(branches.map(b=>{
    const open=openNow(b);return b.name+(open===null?'':open?' · Buka':' · Tutup');
  }))):null;
  const reservation=config.reservation?labeled(form,'Permintaan reservasi',el('input','',{type:'checkbox'})):null;
  const booking=el('div');booking.hidden=true;form.append(booking);
  const reserve=reservation?['Tanggal','Jam','Jumlah orang'].map((label,i)=>[label,labeled(booking,label,el('input','',{type:['date','time','number'][i],min:i===2?'1':'',disabled:true,required:true}))]):[];
  if(reservation)reservation.onchange=()=>{booking.hidden=!reservation.checked;reserve.forEach(([,input])=>input.disabled=booking.hidden)};
  const inputs=list(config.fields).map(field=>{
    const input=field.type==='select'?choose([]):field.type==='textarea'?el('textarea'):el('input','',{type:['date','time','number'].includes(field.type)?field.type:'text'});
    if(field.type==='select'){
      input.add(new Option(field.placeholder||'Pilih…',''));
      for(const value of String(field.options||'').split(',').map(s=>s.trim()).filter(Boolean))input.add(new Option(value,value));
    }
    input.placeholder=field.placeholder||'';input.required=!!field.required;
    return [field.label,labeled(form,field.label+(field.required?' *':''),input)];
  });
  if(suggestions.length&&inputs[0]?.[1].type==='text'){
    const picker=choose([]);
    picker.add(new Option('Pilih dari website…',''));
    for(const item of suggestions){
      if(!item.title)continue;
      if(meta.choices==='pricing'){
        if(filled(item.price))picker.add(new Option(item.title+' · '+format(item.price)+' / bulan'));
        if(filled(item.annual))picker.add(new Option(item.title+' · '+format(item.annual)+' / tahun'));
        if(filled(item.price)||filled(item.annual))continue;
      }
      picker.add(new Option(item.title));
    }
    picker.onchange=()=>{inputs[0][1].value=picker.value;invalidate()};
    const label=el('label','Pilihan website');
    label.append(picker);inputs[0][1].parentNode.before(label);
  }
  const channel=labeled(form,'Tujuan pesan',choose([]));
  const targets=()=>{
    const admin=branchAdmin(branches[branch?.selectedIndex]);
    return destination(admin)?[admin,...choices]:choices;
  };
  const sync=()=>{channel.replaceChildren(...targets().map(c=>new Option(name(c)+' · '+c.type)));invalidate()};
  if(branch)branch.onchange=sync;
  sync();
  form.append(el('small','Data formulir hanya ada di halaman ini. Periksa pesan dan kirim sendiri melalui aplikasi tujuan. Ketersediaan perlu dikonfirmasi.'),el('button','Siapkan pesan',{type:'submit'}),warning,review);
  form.onsubmit=e=>{
    e.preventDefault();invalidate();
    if(meta.source&&!reservation?.checked&&sum(carts,'quantity')<minimum(config.minimum)){warning.textContent='Pilih minimal '+minimum(config.minimum)+' item.';return}
    const picked=targets()[channel.selectedIndex];
    if(!picked){warning.textContent='Kontak belum tersedia untuk cabang ini.';return}
    const values=[...inputs,...reserve].filter(([,n])=>!n.disabled&&n.value.trim()).map(([label,n])=>[label,n.value.trim()]);
    const branchName=branches[branch?.selectedIndex]?.name||'';
    if(reservation?.checked)values.unshift(['Permintaan','Reservasi']);
    const text=message(config,carts,values,{priced,branch:branchName,url:location.origin+location.pathname});
    const output=el('textarea','',{readOnly:true,value:text,'ariaLabel':'Isi pesan'});
    const direct=['WhatsApp','Email'].includes(picked.type);
    const href=destination(picked,text,config.button||'Pertanyaan');
    const auto=direct&&href.length<1900;
    const copy=button('Salin pesan',async()=>{
      try{await navigator.clipboard.writeText(text);copy.textContent='Tersalin'}
      catch{output.select();warning.textContent='Salin teks yang dipilih secara manual.'}
    });
    review.append(output,copy);
    if(!auto)review.append(el('small','Salin pesan, buka tujuan, lalu tempel pesan.'));
    const link=anchor('Buka '+name(picked),auto?href:destination(picked));link.className='primary';
    review.append(link);
  };
}
