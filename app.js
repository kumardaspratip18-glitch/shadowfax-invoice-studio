'use strict';
const $ = id => document.getElementById(id);
const KEY = 'shadowfax-invoice-studio-v1';
const ID = () => crypto.randomUUID ? crypto.randomUUID() : Array.from(crypto.getRandomValues(new Uint32Array(4)), n=>n.toString(36)).join('-');
const INR = new Intl.NumberFormat('en-IN',{style:'currency',currency:'INR',minimumFractionDigits:2});
const today = () => new Intl.DateTimeFormat('en-CA',{year:'numeric',month:'2-digit',day:'2-digit',timeZone:'Asia/Kolkata'}).format(new Date());
const displayDate = d => d && d.split('-').reverse().join('/');
const dateKey = d => displayDate(d).slice(0,5);
const emptyParty = () => ({name:'',email:'',phone:'',tax:'',address:''});
const defaultProfile = () => ({id:'shadowfax',label:'Shadowfax',...emptyParty(),name:'Shadowfax',logoId:''});
const newRow = () => ({id:ID(),description:'',qty:'1',rate:'',amount:''});
const blank = (profile='shadowfax') => ({number:'',date:'',company:profile,sender:null,customer:emptyParty(),items:[newRow()],notes:''});
const freshState = () => ({version:1,profiles:[defaultProfile()],logos:{},counters:{},records:{},draft:blank()});
const safeText = (v,max=350) => typeof v==='string' ? v.slice(0,max) : '';
const dateOk = d => typeof d==='string' && /^\d{4}-\d{2}-\d{2}$/.test(d) && d>='1900-01-01' && Number.isFinite(Date.parse(d)) && new Date(d).toISOString().slice(0,10)===d;
const party = p=> Object.fromEntries(Object.keys(emptyParty()).map(k=>[k,safeText(p?.[k])]));
const logoIdOf = p => typeof p?.logoId==='string' && /^[a-zA-Z0-9_-]{1,100}$/.test(p.logoId) && !['__proto__','constructor','prototype'].includes(p.logoId) ? p.logoId : '';
const senderParty = p => ({...party(p),logoId:logoIdOf(p)});
const validLogo = v => typeof v==='string' && v.length<=160000 && /^data:image\/(webp|jpeg|png);base64,[a-zA-Z0-9+\/]+={0,2}$/.test(v);

const numberOk = (n,d) => typeof n==='string' && /^SF\/\d{2}\/\d{2}\/\d{5,9}$/.test(n) && dateOk(d) && n.slice(3,8)===dateKey(d);
const safeKey = (k)=> typeof k==='string' && /^[a-zA-Z0-9_-]{1,100}$/.test(k) && !['__proto__','constructor','prototype'].includes(k);
function cleanInvoice(x, fallback) {
 const rows=Array.isArray(x?.items)?x.items.slice(0,400).map(a=>({id:safeKey(a?.id)?a.id:ID(),description:safeText(a?.description,320),qty:safeText(a?.qty,24),rate:safeText(a?.rate,24),amount:safeText(a?.amount,24)})):[newRow()];
 return {number:numberOk(x?.number,x?.date)?x.number:'',date:dateOk(x?.date)?x.date:'',company:safeKey(x?.company)?x.company:fallback,sender:x?.sender?senderParty(x.sender):null,customer:party(x?.customer),items:rows,notes:safeText(x?.notes,2000)};
}
function cleanState(raw) {
 if (!raw || raw.version!==1 || !Array.isArray(raw.profiles) || !raw.records || !raw.counters) throw Error('Not an Invoice Studio backup');
 const profiles=raw.profiles.slice(0,1000).filter(p=>safeKey(p?.id)&&safeText(p?.label).trim()&&safeText(p?.name).trim()).map(p=>({id:p.id,label:safeText(p.label,85),...senderParty(p)}));
 if (!profiles.length) profiles.push(defaultProfile());
 const draft=cleanInvoice(raw.draft,profiles[0].id);
 const records={};
 const counters={};
 for(const [k,n] of Object.entries(raw.counters))if((k==='global'||/^\d{2}\/\d{2}$/.test(k))&&Number.isSafeInteger(n)&&n>0&&n<999999999)counters[k]=n;
 for(const n of Object.keys(raw.records)){const x=cleanInvoice(raw.records[n],profiles[0].id);if(x.number===n && x.number)records[n]=x;}
 for(const n of [...Object.keys(records),draft.number].filter(Boolean)){const k=n.slice(3,8);counters[k]=Math.max(counters[k]||0,Number(n.split('/').pop()));}
 const logos=Object.fromEntries(Object.entries(raw.logos??{}).filter(([logoId,v])=>logoIdOf({logoId})&&validLogo(v)));
 return {version:1,profiles,draft,records,counters,logos};
}
function load(){return structuredClone(state);}
let state=freshState(), current=state.draft, view='editor', profileId='', manualDate=false, toastTimer, profileLogo='', logoTicket=0;
function toast(message){clearTimeout(toastTimer);$('toast').textContent=message;$('toast').hidden=false;toastTimer=setTimeout(()=>$('toast').hidden=true,4500);}
function commit(next){try{if(!window.InvoiceMembers?.save(next))return false;state=next;return true;}catch{toast('Could not queue this change. Export a backup before reloading.');return false;}}
function sync(records){const latest=load();return {...latest,profiles:state.profiles,draft:current,records:records??latest.records};}
function updateCount(){const n=Object.keys(state.records).length;$('invoiceCount').textContent=n?'('+n+')':'';}
function saveDraft(){const next=sync();if(current.number)next.records[current.number]=current;if(commit(next))updateCount();}
function sender(){return current.sender??state.profiles.find(p=>p.id===current.company)??state.profiles[0]??defaultProfile();}
function options(select, list, chosen){select.replaceChildren(...list.map(p=>new Option(p.label,p.id)));if(list.some(p=>p.id===chosen))select.value=chosen;}
function paintSender(){
 const list=[...state.profiles];if(!list.some(p=>p.id===current.company)&&current.sender)list.push({...current.sender,id:current.company,label:current.sender.name+' (saved on invoice)'});
 options($('company'),list,current.company);
 const p=sender(), activeProfile=state.profiles.find(x=>x.id===current.company);
 const apply=$('applySenderLogo'), logoId=activeProfile?.logoId||'';
 apply.hidden=!current.number||!activeProfile||logoId===(p.logoId||'');
 apply.textContent=logoId?'Apply profile logo to this invoice':'Remove logo from this invoice';
 $('senderSummary').textContent=[p.address,p.tax?'GSTIN: '+p.tax:'',p.phone,p.email].filter(Boolean).join(' · ')||'Add the company address and other details in Edit profile.';
}
function actual(n){const x=Number(n);return Number.isFinite(x)&&x>=0?x:0;}
function fixed(v, digits) {
 const m = /^(\d*)(?:\.(\d*))?$/.exec(v);
 if (!m || !(m[1] || m[2]) || (m[2]||'').length>digits || m[1].length>12) return 0;
 return Number(m[1]||0)*10**digits+Number((m[2]||'').padEnd(digits,'0'));
}
function calculatedCents(i){
 const q=fixed(i.qty,3),rate=fixed(i.rate,2);
 return Number((BigInt(q)*BigInt(rate)+500n)/1000n);
}
const cents = i => i.amount!=='' && i.amount!=null ? fixed(i.amount,2) : calculatedCents(i);
const currency = c => INR.format(c/100);
const total = data => data.items.reduce((s,i)=>s+cents(i),0);
const rowsFor = data => data.items.filter(i=>i.description.trim() || i.rate!=='' || i.amount!=='');
const customerMap={Name:'name',Email:'email',Phone:'phone',Tax:'tax',Address:'address'};
function el(tag, text, cls){const n=document.createElement(tag);if(text!==undefined)n.textContent=text;if(cls)n.className=cls;return n;}
function makeRows(){
 const list=current.items.map((row,index)=>{
  const wrap=el('div',undefined,'item-row');wrap.dataset.id=row.id;
  for(const [prop,title,ph] of [['description','Work description','e.g. Graphic design'],['qty','Qty','1'],['rate','Unit cost (₹)','0.00']]){
   const label=el('label',undefined,prop==='description'?'desc-field':'');label.append(el('span',title));
   const input=el(prop==='description'?'textarea':'input');input.setAttribute('aria-label',title+' for item '+(index+1));input.value=row[prop];input.dataset.field=prop;input.placeholder=ph;
   if(prop==='description'){input.rows=1;input.maxLength=320;}else{input.type='number';input.step=prop==='qty'?'0.001':'0.01';input.min=prop==='qty'?'0.001':'0';input.max=prop==='qty'?'999999':'99999999.99';input.inputMode='decimal';}
   label.append(input);wrap.append(label);
  }
  const aLabel=el('label',undefined,'amount-field');aLabel.append(el('span','Amount (₹)'));
  const amount=el('input');amount.type='number';amount.step='0.01';amount.min='0';amount.max='999999999999.99';amount.inputMode='decimal';amount.className='row-amount';amount.dataset.field='amount';amount.value=row.amount;amount.placeholder=(calculatedCents(row)/100).toFixed(2);amount.setAttribute('aria-label','Amount override for item '+(index+1));amount.title='Optional: enter an amount to override quantity × unit cost';aLabel.append(amount);wrap.append(aLabel);
  const remove=el('button','×','icon-button');remove.type='button';remove.dataset.remove=row.id;remove.setAttribute('aria-label','Remove item '+(index+1));wrap.append(remove);
  return wrap;
 });
 $('items').replaceChildren(...list);
}
function paperParty(target, p, empty){const nodes=[el('div',p.name||empty,'paper-party-name')];for(const v of [p.address,p.email,p.phone,p.tax?'GSTIN: '+p.tax:''])if(v)nodes.push(el('p',v));target.replaceChildren(...nodes);}
function renderLogo(img, value){
 if(value){if(img.getAttribute('src')!==value)img.src=value;img.hidden=false;}
 else {img.removeAttribute('src');img.hidden=true;}
}
function preview(){
 renderLogo($('paperLogo'),state.logos[sender().logoId]);
 $('paperNumber').textContent=current.number||'Not assigned';$('paperDate').textContent=displayDate(current.date||$('startDate').value||today());
 paperParty($('paperSender'),sender(),'Sender company');paperParty($('paperCustomer'),current.customer,'Customer name');
 const rows=rowsFor(current);$('paperItems').replaceChildren(...rows.map(i=>{const tr=el('tr');for(const v of [i.description||'Untitled work',i.qty||'0',currency(Math.round(actual(i.rate)*100)),currency(cents(i))])tr.append(el('td',v));return tr;}));
 if(!rows.length){const tr=el('tr'),td=el('td','Work items appear here.','empty-row');td.colSpan=4;tr.append(td);$('paperItems').append(tr);}
 $('editorTotal').textContent=$('paperTotal').textContent=currency(total(current));$('paperNotes').hidden=!current.notes.trim();$('paperNotes').replaceChildren(el('strong','NOTES'),el('p',current.notes));
 $('previewHelp').textContent=current.number?'Invoice number and date are locked for this invoice.':'Choose a date and click Start new to assign an invoice number.';
}
function paint(){paintSender();for(const [alias,k] of Object.entries(customerMap))$('customer'+alias).value=current.customer[k];$('notes').value=current.notes;makeRows();preview();updateCount();}
function showView(v){view=v;$('editorView').hidden=v!=='editor';$('historyView').hidden=v!=='history';$('pageTitle').textContent=v==='editor'?'Invoice Studio':'Invoice history';$('pageSubtitle').textContent=v==='editor'?'Create, preview and download a branded invoice in minutes.':'Find and reopen invoices saved to your account.';for(const b of document.querySelectorAll('[data-view]')){if(b.dataset.view===v)b.setAttribute('aria-current','page');else b.removeAttribute('aria-current');}if(v==='history')paintHistory();}
async function lock(fn){return navigator.locks?navigator.locks.request(KEY,fn):fn();}
async function startNew(){
 const btn=$('startNew');if(btn.disabled)return;
 if(!$('startDate').reportValidity())return;
 const date=$('startDate').value;if(!dateOk(date))return toast('Choose a valid invoice date.');
 btn.disabled=true;const workspace=$('memberWorkspace');workspace.inert=true;
 try{
  if(!(await window.InvoiceMembers.flush()))throw Error('Save your changes before starting a new invoice.');
  let next=load();const k=dateKey(date),n=Math.max(0,...Object.values(next.counters))+1;if(n>=999999999)throw Error('The numbering series is full.');
  let inv=current.number?blank(current.company):structuredClone(current);
  if(!next.profiles.some(p=>p.id===inv.company))inv.company=next.profiles[0].id;
  inv.number='SF/'+k+'/'+String(n).padStart(5,'0');inv.date=date;inv.sender=senderParty(next.profiles.find(p=>p.id===inv.company));next={...next,draft:inv,counters:{...next.counters,global:n,[k]:n},records:{...next.records,[inv.number]:inv}};
  // Do not reveal a number unless its cloud write succeeded; stale tabs cannot issue it.
  if(!await window.InvoiceMembers.reserve(next))throw Error('The new invoice number wasn’t confirmed. Check the save status.');
  if(!window.InvoiceMembers.active())return;
  state=next;current=inv;paint();toast('Started '+inv.number);
 }catch(e){toast(e.message);}finally{btn.disabled=false;workspace.inert=false;}
}
function setProfile(id){profileId=id;const p=state.profiles.find(x=>x.id===id)||{label:'',...emptyParty()};$('profileList').value=id;for(const [name,k] of Object.entries({Label:'label',...customerMap}))$('profile'+name).value=p[k];logoTicket++;profileLogo=state.logos[p.logoId]||'';$('profileLogo').value='';$('profileSave').disabled=false;paintProfileLogo();$('deleteProfile').disabled=!id||state.profiles.length<=1;}
function showProfiles(){options($('profileList'),state.profiles,current.company);$('profileDialog').showModal();setProfile($('profileList').value||state.profiles[0].id);}
function saveProfile(e){e.preventDefault();const p={id:profileId||ID()};for(const [name,k] of Object.entries({Label:'label',...customerMap}))p[k]=$('profile'+name).value.trim();if(!p.label||!p.name)return toast('Enter a profile name and company name.');
 const latest=load();const profiles=latest.profiles.some(x=>x.id===p.id)?latest.profiles.map(x=>x.id===p.id?p:x):[...latest.profiles,p];
 const logos={...latest.logos};p.logoId='';
 if(profileLogo){p.logoId=Object.keys(logos).find(id=>logos[id]===profileLogo)||ID();logos[p.logoId]=profileLogo;}
 const inv=current.number?current:{...current,company:p.id,sender:null};const next={...latest,profiles,logos,draft:inv};
 if(commit(next)){current=inv;$('profileDialog').close();paint();toast(inv.number?'Profile saved for future invoices. This invoice is unchanged.':'Company profile saved.');}
}
function paintProfileLogo(){
 renderLogo($('profileLogoPreview'),profileLogo);
 $('removeLogo').hidden=!profileLogo;
 $('profileLogoStatus').textContent=profileLogo?'Logo ready. Save the profile to keep it.':'No logo will appear on new invoices from this profile.';
}
async function loadProfileLogo(e){
 const file=e.target.files[0];if(!file)return;
 e.target.value='';
 const status=$('profileLogoStatus'),save=$('profileSave'),ticket=++logoTicket;
 if(!['image/png','image/jpeg','image/webp'].includes(file.type)||file.size>5*1024*1024){status.textContent='Choose a PNG, JPG or WebP image under 5 MB.';save.disabled=false;return;}
 save.disabled=true;status.textContent='Preparing logo…';
 const url=URL.createObjectURL(file);
 try {
  const img=new Image();img.src=url;await img.decode();
  if(ticket!==logoTicket)return;
  if(!img.naturalWidth||!img.naturalHeight)throw Error('Invalid image');
  const canvas=document.createElement('canvas');
  for(const [maxW,maxH,quality] of [[600,260,.9],[480,208,.82],[360,156,.75],[240,104,.7]]){
   const scale=Math.min(1,maxW/img.naturalWidth,maxH/img.naturalHeight);
   canvas.width=Math.max(1,Math.round(img.naturalWidth*scale));canvas.height=Math.max(1,Math.round(img.naturalHeight*scale));
   canvas.getContext('2d').drawImage(img,0,0,canvas.width,canvas.height);
   const data=canvas.toDataURL('image/webp',quality);
   if(validLogo(data)){profileLogo=data;paintProfileLogo();return;}
  }
  throw Error('Logo too large');
 }catch(e){if(ticket===logoTicket)status.textContent='Could not load that image. Try a smaller PNG, JPG or WebP.';}
 finally {URL.revokeObjectURL(url);if(ticket===logoTicket)save.disabled=false;}
}
function deleteProfile(){
 const latest=load();if(!profileId||latest.profiles.length<=1)return;
 if(!confirm('Delete this company profile? Saved invoices keep their sender details.'))return;
 const profiles=latest.profiles.filter(p=>p.id!==profileId);const inv=current.company===profileId&&!current.number?{...current,company:profiles[0].id,sender:null}:current;
 if(commit({...latest,profiles,draft:inv})){current=inv;options($('profileList'),profiles,profiles[0].id);setProfile(profiles[0].id);paintSender();preview();toast('Company profile deleted.');}
}
function paintHistory(){
 const list=Object.values(load().records).sort((a,b)=>b.date.localeCompare(a.date)||Number(b.number.split('/').pop())-Number(a.number.split('/').pop()));const root=$('historyList');
 if(!list.length){root.replaceChildren(el('p','No invoices yet. Start one to see it here.','history-empty'));return;}
 root.replaceChildren(...list.map(x=>{const row=el('div',undefined,'history-row'),head=el('div');head.append(el('strong',x.number),el('small',displayDate(x.date)));const client=el('div',x.customer.name||'Untitled customer');client.append(el('small',x.sender?.name||''));row.append(head,client,el('b',currency(total(x))));const actions=el('div',undefined,'history-actions');for(const [label,action] of [['Open','open'],['PDF','pdf'],['Delete','delete']]){const button=el('button',label,'button ghost small');button.type='button';button.dataset.action=action;button.dataset.num=x.number;button.setAttribute('aria-label',label+' '+x.number);actions.append(button);}row.append(actions);return row;}));
}
function validate(data){
 if(!data.number)return 'Click Start new to assign an invoice number.';
 if(!data.sender?.name?.trim())return 'Choose a sender company.';
 if(!data.customer.name.trim())return 'Enter the customer name.';
 const rows=rowsFor(data);if(!rows.length)return 'Add at least one work item.';
 for(const i of rows)if(!i.description.trim()||i.qty===''||i.rate===''||!/^\d+(?:\.\d{1,3})?$|^\.\d{1,3}$/.test(i.qty)||!/^\d+(?:\.\d{1,2})?$|^\.\d{1,2}$/.test(i.rate)||actual(i.qty)<=0||actual(i.qty)>999999||actual(i.rate)>99999999.99||(i.amount!==''&&(!/^\d+(?:\.\d{1,2})?$|^\.\d{1,2}$/.test(i.amount)||actual(i.amount)>999999999999.99)))return 'Complete every work item with a description, quantity and valid unit cost.';
 if(!Number.isSafeInteger(total(data)))return 'The invoice total is too large. Split the work into separate invoices.';
 return '';
}
function downloadBlob(blob,name){const url=URL.createObjectURL(blob), a=el('a');a.href=url;a.download=name;document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),30000);}
async function download(data,btn){
 const session=window.InvoiceMembers.session();const error=validate(data);if(error){toast(error);return;}
 if(btn)btn.disabled=true;
 try{if(!(await window.InvoiceMembers.flush()))throw Error('Save your changes before downloading this invoice.');const blob=await window.makeInvoicePDF(data,{currency,displayDate,rowsFor,cents,total,logoData:load().logos[data.sender?.logoId]});if(session!==window.InvoiceMembers.session()||!window.InvoiceMembers.active())return;downloadBlob(blob,data.number.replaceAll('/','-')+'.pdf');toast('PDF downloaded.');}catch(e){console.error(e);toast(e.message==='Save your changes before downloading this invoice.'?e.message:'Could not generate the PDF. Please try again.');}finally{if(btn)btn.disabled=false;}
}
$('startDate').value=today();
window.addEventListener('focus',()=>{if(!manualDate&&$('startDate').value!==today()){$('startDate').value=today();preview();}});
setInterval(()=>{if(!manualDate&&$('startDate').value!==today()){$('startDate').value=today();preview();}},30000);
$('startDate').addEventListener('change',()=>{manualDate=true;preview();});
$('startNew').addEventListener('click',startNew);
$('invoiceForm').addEventListener('submit',e=>e.preventDefault());
$('company').addEventListener('change',e=>{current.company=e.target.value;current.sender=current.number?senderParty(state.profiles.find(p=>p.id===current.company)??current.sender):null;paintSender();saveDraft();preview();});
for(const [alias,k] of Object.entries(customerMap))$('customer'+alias).addEventListener('input',e=>{current.customer[k]=e.target.value;saveDraft();preview();});
$('notes').addEventListener('input',e=>{current.notes=e.target.value;saveDraft();preview();});
$('items').addEventListener('input',e=>{const row=e.target.closest('.item-row');const item=current.items.find(x=>x.id===row?.dataset.id);if(!item||!e.target.dataset.field)return;item[e.target.dataset.field]=e.target.value;row.querySelector('.row-amount').placeholder=(calculatedCents(item)/100).toFixed(2);saveDraft();preview();});
$('items').addEventListener('click',e=>{const id=e.target.dataset.remove;if(!id)return;current.items=current.items.filter(i=>i.id!==id);makeRows();saveDraft();preview();$('addItem').focus();});
$('addItem').addEventListener('click',()=>{if(current.items.length>=400)return toast('This invoice already has 400 work items.');current.items.push(newRow());makeRows();saveDraft();$('items').lastElementChild.querySelector('textarea').focus();});
$('profiles').addEventListener('click',showProfiles);$('editSender').addEventListener('click',showProfiles);$('closeProfiles').addEventListener('click',()=>$('profileDialog').close());
$('profileList').addEventListener('change',e=>setProfile(e.target.value));$('newProfile').addEventListener('click',()=>{setProfile('');$('profileLabel').focus();});
$('applySenderLogo').addEventListener('click',()=>{
 const profile=state.profiles.find(p=>p.id===current.company);
 if(!current.number||!current.sender||!profile)return;
 current.sender={...current.sender,logoId:profile.logoId};
 paintSender();saveDraft();preview();
});
$('profileLogo').addEventListener('change',loadProfileLogo);
$('removeLogo').addEventListener('click',()=>{logoTicket++;profileLogo='';$('profileLogo').value='';$('profileSave').disabled=false;paintProfileLogo();});
$('profileForm').addEventListener('submit',saveProfile);$('deleteProfile').addEventListener('click',deleteProfile);
$('downloadPDF').addEventListener('click',e=>download(current,e.currentTarget));
for(const b of document.querySelectorAll('[data-view]'))b.addEventListener('click',()=>showView(b.dataset.view));
$('historyList').addEventListener('click',e=>{const {action,num}=e.target.dataset;if(!action)return;const latest=load(),data=latest.records[num];if(!data)return;
 if(action==='open'){current=data;saveDraft();showView('editor');paint();window.scrollTo(0,0);}
 if(action==='pdf')download(data,e.target);
 if(action==='delete'&&confirm('Delete '+num+' from invoice history? Its number will not be reused.')){delete latest.records[num];if(current.number===num)current=blank(state.profiles[0].id);latest.draft=current;if(commit(latest)){paint();paintHistory();toast('Invoice removed.');}}
});
$('backup').addEventListener('click',()=>{saveDraft();downloadBlob(new Blob([JSON.stringify(load(),null,2)],{type:'application/json'}),'shadowfax-invoices-'+today()+'.json');toast('Backup downloaded. Keep it private.');});
function mergeBackup(incoming, existing){
 const profiles=new Map(incoming.profiles.map(p=>[p.id,p]));
 const starter=defaultProfile();
 for(const p of existing.profiles){
  const isUntouchedStarter=p.id===starter.id&&Object.keys(starter).every(k=>p[k]===starter[k]);
  if(!isUntouchedStarter||!profiles.has(p.id))profiles.set(p.id,p);
 }
 const records={...incoming.records,...existing.records};
 const counters={...incoming.counters};
 for(const [k,n] of Object.entries(existing.counters))counters[k]=Math.max(n,counters[k]||0);
 const draft=records[incoming.draft.number]??incoming.draft;
 return {...incoming,profiles:[...profiles.values()],logos:{...incoming.logos,...existing.logos},records,counters,draft};
}
$('restore').addEventListener('click',()=>$('backupFile').click());
$('backupFile').addEventListener('change',async e=>{const input=e.target,f=input.files[0],session=window.InvoiceMembers.session();if(!f)return;try{if(f.size>4*1024*1024)throw Error('Backup is too large.');const next=cleanState(JSON.parse(await f.text()));if(session!==window.InvoiceMembers.session()||!window.InvoiceMembers.active())return;if(!confirm('Restore this backup into the signed-in account? Matching invoices stay as they are, but this account’s unsaved draft may be replaced.'))return;const merged=mergeBackup(next,load());if(commit(merged)){current=merged.draft;paint();if(view==='history')paintHistory();toast('Backup restored.');}}catch(e){toast('Could not restore this backup. Choose an Invoice Studio JSON file.');}finally{input.value='';}});
window.invoiceWorkspace={
 open(raw){state=raw===null?freshState():cleanState(raw);current=state.draft;manualDate=false;$('startDate').value=today();showView('editor');paint();},
 clear(){state=freshState();current=state.draft;profileId='';profileLogo='';logoTicket++;$('profileForm').reset();renderLogo($('profileLogoPreview'),'');$('senderSummary').textContent='';$('historyList').replaceChildren();$('backupFile').value='';$('toast').textContent='';$('toast').hidden=true;showView('editor');paint();},
 toast
};
paint();
