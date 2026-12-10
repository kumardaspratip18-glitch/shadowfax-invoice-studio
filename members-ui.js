const by=id=>document.getElementById(id);
const el=(id,txt)=>{by(id).textContent=txt;};
const sessionKey='invoice-members-changed';
const MIN=12;
const network=(init={})=>fetch('/api/workspace',{...init,credentials:'same-origin',cache:'no-store'});
function apiError(res,data){return Object.assign(new Error(data?.error||'Could not reach your workspace.'),{status:res.status});}
async function result(res){const data=await res.json().catch(()=>null);if(!res.ok||!data)throw apiError(res,data);return data;}
export function setupMembers(auth){
 let owner=null,revision=null,pending=null,inflight=null,timer,blocked=false,mode='login',busy=false,epoch=0;
 const stage=by('memberGate'), app=by('memberWorkspace'), form=by('memberForm'), pass=by('memberPassword'), name=by('memberName'), emailInput=by('memberEmail');
 function message(text,kind='info'){const status=by('memberMessage');status.textContent=text;status.dataset.kind=kind;}
 function setMode(next){
  mode=next;pass.value='';pass.type='password';el('memberShow','Show');by('memberShow').setAttribute('aria-pressed','false');message('');
  const login=next==='login',signup=next==='signup',recovery=next==='recovery',reset=next==='reset';
  el('memberTitle',login?'Welcome back':signup?'Create your account':recovery?'Reset your password':'Choose a new password');
  el('memberIntro',login?'Log in to pick up where you left off.':signup?'Your invoices and sender profiles start in a separate workspace.':recovery?'We’ll email a link if this address has an account.':'Use at least 12 characters for your new password.');
  el('memberSubmit',login?'Log In':signup?'Create Account':recovery?'Send reset link':'Save new password');
  by('memberModes').hidden=reset;
  by('memberLoginMode').setAttribute('aria-pressed',String(login));
  by('memberSignupMode').setAttribute('aria-pressed',String(signup));
  by('memberForgot').hidden=!login;
  by('memberNameField').hidden=!signup;name.required=signup;name.disabled=!signup;
  if(!signup)name.value='';
  name.setCustomValidity('');
  by('memberEmailField').hidden=reset;emailInput.required=!reset;emailInput.disabled=reset;
  by('memberPasswordField').hidden=recovery;pass.required=!recovery;pass.disabled=recovery;
  by('memberPasswordHint').hidden=!(signup||reset);
  pass.minLength=signup||reset?MIN:0;pass.autocomplete=login?'current-password':'new-password';
  form.dataset.mode=next;
  form.getAnimations().forEach(a=>a.cancel());
  if(!matchMedia('(prefers-reduced-motion: reduce)').matches)form.animate([{opacity:.65,transform:'translateY(6px)'},{opacity:1,transform:'none'}],{duration:210,easing:'ease-out'});
 }
 function syncStatus(text,{retry=false,reload=false}={}){el('memberSync',text);by('memberRetry').hidden=!retry;by('memberReload').hidden=!reload;}
 function sharedSignal(){try{localStorage.setItem(sessionKey,crypto.randomUUID());}catch{}}
 function hide({signal=false}={}){
  epoch++;clearTimeout(timer);owner=null;revision=null;pending=null;blocked=false;
  by('profileDialog').close();app.hidden=true;stage.hidden=false;el('memberEmailCurrent','');el('memberSync','');
  window.invoiceWorkspace.clear();by('memberEmail').value='';setMode('login');if(signal)sharedSignal();
 }
 async function open(){
  const wanted=epoch;const info=await result(await network());
  if(wanted!==epoch)throw new Error('Session changed. Please sign in again.');
  if(!info.owner||!info.email)throw new Error('Could not confirm the signed-in account.');
  window.invoiceWorkspace.open(info.state);owner=info.owner;revision=info.revision;pending=null;blocked=false;
  el('memberEmailCurrent',info.email);syncStatus('Saved to your account');
  stage.hidden=true;app.hidden=false;by('pageTitle').focus();
 }
 async function drain(){
  clearTimeout(timer);
  if(inflight){await inflight;return pending&&!blocked?drain():!pending;}
  if(!pending)return true;
  if(!owner||blocked)return false;
  const job=pending,key=owner,stamp=epoch;
  syncStatus('Saving changes…');
  inflight=(async()=>{
   try{
    const data=await result(await network({method:'PUT',headers:{'content-type':'application/json','X-Workspace-Owner':key},body:JSON.stringify({state:job,revision}),signal:AbortSignal.timeout(15000)}));
    if(stamp!==epoch)return;
    revision=data.revision;if(pending===job)pending=null;
    syncStatus(pending?'Changes waiting to save…':'Saved to your account');
   }catch(e){
    if(stamp!==epoch)return;
    blocked=e.status===409||e.status===401||e.status===403;
    if(e.status===409)syncStatus('Changed on another device. Export unsaved edits before reloading.',{reload:true});
    else if(blocked)syncStatus('Session changed. Export unsaved edits, then sign in again.',{reload:true});
    else syncStatus(e.message||'Could not save your changes.',{retry:true});
   }
  })();
  await inflight;inflight=null;
  return !pending;
 }
 window.InvoiceMembers={
  save(data){if(!owner)return false;pending=structuredClone(data);clearTimeout(timer);if(!blocked){syncStatus('Changes waiting to save…');timer=setTimeout(drain,550);}return true;},
  async flush(){if(!owner)return false;let attempts=0;while(pending&&attempts++<3){const job=pending;if(await drain())break;if(blocked||pending===job)return false;}return !pending;},
  session(){return epoch;},
  active(){return Boolean(owner);},
  async reserve(data){
   if(!owner||blocked||pending||inflight)return false;
   const key=owner, stamp=epoch;
   syncStatus('Assigning invoice number…');
   try {
    const now=await result(await network({method:'PUT',headers:{'content-type':'application/json','X-Workspace-Owner':key},body:JSON.stringify({state:data,revision}),signal:AbortSignal.timeout(15000)}));
    if(stamp!==epoch)return false;
    revision=now.revision;syncStatus('Saved to your account');return true;
   } catch(e) {
    if(stamp!==epoch)return false;
    if(e.status===413){syncStatus('Workspace is too large to sync. Export a backup.');return false;}
    blocked=true;syncStatus('Number not confirmed. Reload to check the saved invoice.',{reload:true});return false;
   }
  }
 };
 window.addEventListener('beforeunload',e=>{if(pending){e.preventDefault();e.returnValue='';}});
 window.addEventListener('storage',e=>{
  if(e.key!==sessionKey||!owner)return;
  // Hide data promptly on shared browsers; never persist a previous member's draft.
  const unsaved=Boolean(pending);hide();message(unsaved?'Session changed in another tab. Unsaved edits in this tab were not uploaded.':'Your session changed in another tab. Sign in to continue.');
 });
 window.addEventListener('pageshow',async e=>{
  if(!e.persisted||!owner)return;
  const unsaved=Boolean(pending);hide();
  if(unsaved){message('Sign in again. Unsaved changes were not uploaded.');return;}
  try{if(await auth.getUser())await open();}catch{message('Please sign in again.','error');}
 });
 by('memberRetry').addEventListener('click',()=>window.InvoiceMembers.flush());
 by('memberReload').addEventListener('click',async()=>{if(pending&&!confirm('Reload and discard unsaved changes in this tab? Export a backup first if you need them.'))return;pending=null;hide();try{if(await auth.getUser())await open();}catch{message('Please sign in again.','error');}});
 by('memberLogout').addEventListener('click',async()=>{
  const btn=by('memberLogout');btn.disabled=true;app.inert=true;
  try{
   if(pending&&!(await window.InvoiceMembers.flush())&&!confirm('Some changes couldn’t be saved. Sign out anyway and discard unsaved edits? Cancel to export a backup first.'))return;
   await auth.logout();hide({signal:true});message('You’re signed out.');
  }catch{syncStatus('Sign-out didn’t finish. Please try again.');}
  finally{btn.disabled=false;app.inert=false;}
 });
 for(const [id,next] of [['memberLoginMode','login'],['memberSignupMode','signup']]){
  by(id).addEventListener('click',()=>{if(mode!==next)setMode(next);});
 }
 name.addEventListener('input',()=>name.setCustomValidity(''));
 by('memberForgot').addEventListener('click',()=>setMode('recovery'));
 by('memberShow').addEventListener('click',()=>{
  const show=pass.type==='password';pass.type=show?'text':'password';
  el('memberShow',show?'Hide':'Show');by('memberShow').setAttribute('aria-pressed',String(show));
 });
 function authError(e,action){
  if(e.status===429)return 'Too many attempts. Please wait before trying again.';
  if(action==='login')return 'Couldn’t sign in. Check your email and password, and confirm your email if you just signed up.';
  if(action==='signup')return 'Couldn’t create an account. If you already registered this email, try signing in or resetting your password.';
  if(action==='reset')return 'Couldn’t reset your password. Request a new reset link and try again.';
  return 'Couldn’t send a reset request. Please try again.';
 }
 form.addEventListener('submit',async e=>{
  e.preventDefault();if(busy)return;
  const fullName=name.value.trim();
  if(mode==='signup'&&!fullName){
   name.setCustomValidity('Enter your full name.');name.reportValidity();return;
  }
  let focusAfter;
  busy=true;form.inert=true;by('memberSubmit').disabled=true;message('Working…');
  const action=mode,email=by('memberEmail').value.trim(),password=pass.value;
  try{
   if(action==='signup'){
    await auth.signup(email,password,{full_name:fullName});
    setMode('login');emailInput.value=email;focusAfter=pass;
    message('Check your inbox to confirm your email, then log in with this email and the password you just chose.');
   }else if(action==='recovery'){
    await auth.requestPasswordRecovery(email);
    setMode('login');message('If there’s an account for that address, a password reset link is on its way.');
   }else if(action==='reset'){
    await auth.updateUser({password});pass.value='';
    await auth.logout();sharedSignal();setMode('login');message('Password updated. Sign in with your new password.');
   }else{
    await auth.login(email,password);pass.value='';
    await open();sharedSignal();message('');
   }
  }catch(e){
   pass.value='';
   if(action==='login'&&e.status>=500)message(e.message,'error');
   else if(action==='recovery'&&(e.status===404||e.status===400)){setMode('login');message('If there’s an account for that address, a password reset link is on its way.');}
   else message(authError(e,action),'error');
  }finally{form.inert=false;by('memberSubmit').disabled=false;busy=false;focusAfter?.focus();}
 });
 (async()=>{
  setMode('login');form.inert=true;by('memberSubmit').disabled=true;message('Checking your session…');
  try{
   const callback=await auth.handleAuthCallback();
   if(callback?.type==='recovery'){setMode('reset');return;}
   if(callback?.type==='confirmation'){
    await auth.logout();sharedSignal();
    emailInput.value=callback.user?.email||'';
    message('Email confirmed. Log in with the password you chose to open your workspace.');
    return;
   }
   if(callback?.type==='invite'){message('This workspace uses email signup. Create an account to continue.');return;}
   if(callback?.user||await auth.getUser())await open();else message('');
  }catch{message('Could not open your workspace. Sign in again or retry in a moment.','error');}
  finally{form.inert=false;by('memberSubmit').disabled=false;}
 })();
}
