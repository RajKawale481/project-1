const paths = {
  home:'<path d="m3 10 9-7 9 7v10h-6v-6H9v6H3z"/>',
  apps:'<rect x="3" y="3" width="7" height="7" rx="2"/><rect x="14" y="3" width="7" height="7" rx="2"/><rect x="3" y="14" width="7" height="7" rx="2"/><rect x="14" y="14" width="7" height="7" rx="2"/>',
  device:'<rect x="6" y="6" width="12" height="12" rx="2"/><rect x="9" y="9" width="6" height="6" rx="1"/><path d="M9 3v3m6-3v3M9 18v3m6-3v3M3 9h3m-3 6h3m12-6h3m-3 6h3"/>',
  notes:'<path d="M6 3h12a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2zM8 8h8M8 12h8M8 16h5"/>',
  tasks:'<rect x="3" y="4" width="18" height="16" rx="3"/><path d="m7 12 3 3 7-7"/>',
  files:'<path d="M3 7a2 2 0 0 1 2-2h5l2 3h7a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/>',
  calc:'<rect x="5" y="2" width="14" height="20" rx="3"/><path d="M8 6h8v4H8zM8 14h1m4 0h1m3 0h.1M8 18h1m4 0h1m3 0h.1"/>',
  voice:'<rect x="9" y="2" width="6" height="13" rx="3"/><path d="M5 11v1a7 7 0 0 0 14 0v-1m-7 8v3m-4 0h8"/>',
  settings:'<path d="m9 3-1 3-3 1-2 4 2 2v4l4 2 2-1 3 1 4-2v-4l2-2-2-4-3-1-1-3z"/><circle cx="12" cy="11" r="3"/>',
  clock:'<circle cx="12" cy="12" r="9"/><path d="M12 6v6l4 3"/>',
  back:'<path d="m14 5-7 7 7 7M7 12h14"/>',
  bolt:'<path d="m13 2-9 12h7l-1 8 10-13h-8z"/>'
};
const icon = name => '<svg viewBox="0 0 24 24" aria-hidden="true">' + paths[name] + '</svg>';
const apps = [
  ['notes','Notes','Write and save notes','#b4a4fa','#e4dcff'],
  ['tasks','Tasks','Track your to-do list','#80d7bb','#d1f5e8'],
  ['files','Files','Manage text files','#f7bd77','#ffe6bd'],
  ['calc','Calculator','Quick calculations','#f0a6bf','#ffe0e9'],
  ['voice','Assistant','Commands and speech','#8dbbf6','#d4e7ff'],
  ['clock','Clock','Time and countdown','#86cfdf','#d3f2f5'],
  ['device','Device','ESP32 information','#b2a5ef','#e5dfff'],
  ['settings','Settings','Workspace preferences','#a9b9d2','#e1e9f5']
];
const byId = id => document.getElementById(id);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const defaults = () => ({notes:[],tasks:[],files:[],settings:{theme:'light',speak:false},timerEnd:0});
let state = defaults(), info = null, page = 'home', selected = null, saving = false, led = false, loaded = false;
let calcValue = '', calcLeft = null, calcOp = null, calcFresh = false, assistantReply = '';
let toastTimer;
let notifiedEnd = 0;
let installedApps = [];
if (window.AndroidLauncher) {
  try { installedApps = JSON.parse(window.AndroidLauncher.list()).sort((a,b) => a.name.localeCompare(b.name)); }
  catch (_) { installedApps = []; }
}
function toast(message) {
  const el = byId('toast'); el.textContent = message; el.style.display = 'block';
  clearTimeout(toastTimer); toastTimer = setTimeout(() => el.style.display = 'none', 3000);
}
async function api(url, data) {
  if (window.ESPDESK_HOSTED_DEMO) {
    const key = 'espdesk-hosted-workspace-v1';
    if (url === 'info') {
      const size = new TextEncoder().encode(localStorage.getItem(key) || '').length;
      return {chip:'ESP32 demo',flash:4194304,heap:245760,used:size,total:1500000,led:true,demo:true,hosted:true};
    }
    if (url === 'state' && data === undefined) return {state:JSON.parse(localStorage.getItem(key) || 'null')};
    if (url === 'state') {
      const json=JSON.stringify(data);
      if (new TextEncoder().encode(json).length > 20000) throw Error('Workspace limit is 20 KB');
      localStorage.setItem(key,json); return {ok:true};
    }
    if (url === 'led') return {ok:true};
    throw Error('Unknown demo action');
  }
  const response = await fetch('/api/' + url, data === undefined ? {} : {method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(data)});
  const result = await response.json();
  if (!response.ok) throw Error(result.error || 'Request failed');
  return result;
}
async function save(next) {
  if (!loaded) { toast('Connect and load the workspace first'); return false; }
  if (saving) { toast('A save is already in progress'); return false; }
  saving = true;
  try { await api('state', next); state = next; applyTheme(); toast(info?.hosted ? 'Saved in this browser' : info?.demo ? 'Saved in demo mode' : 'Saved to ESP32'); return true; }
  catch (e) { toast(e.message); return false; }
  finally { saving = false; }
}
const copy = () => JSON.parse(JSON.stringify(state));
const newId = () => globalThis.crypto?.randomUUID?.() || Date.now().toString(36) + Math.random().toString(36).slice(2);
function applyTheme() {
  document.body.classList.toggle('light', state.settings?.theme !== 'dark');
  document.body.classList.toggle('dark', state.settings?.theme === 'dark');
}
function speak(message, force = false) {
  if (!force && !state.settings?.speak) return;
  if (window.DeskSpeech) {
    if (!window.DeskSpeech.speak(message)) toast('No local English speech voice is available');
    return;
  }
  if (!('speechSynthesis' in window)) { toast('Speech is unavailable in this browser'); return; }
  const voice = speechSynthesis.getVoices().find(v => v.localService && v.lang.startsWith('en'));
  if (!voice) { toast('No local English speech voice is available'); return; }
  speechSynthesis.cancel(); const utterance = new SpeechSynthesisUtterance(message); utterance.voice = voice; speechSynthesis.speak(utterance);
}
function go(target, item = null) {
  if (page !== target || selected !== item) history.pushState({page:target,selected:item},'', '#'+target);
  page = target; selected = item; render(); window.scrollTo(0,0);
}
function card(app) {
  const [id,name,desc,a,b] = app;
  return '<button class="appcard" data-open="' + id + '"><span class="appicon" style="background:linear-gradient(145deg,' + b + ',' + a + ')">' + icon(id) + '</span><span><span class="appname">' + name + '</span><div class="appdesc">' + desc + '</div></span></button>';
}
function installedCard(app, index) {
  return '<button class="appcard installed" data-launch="' + index + '"><span class="appicon"><img alt="" src="data:image/png;base64,' + esc(app.icon) + '"></span><span class="appname">' + esc(app.name) + '</span></button>';
}
function installedGrid() {
  return '<div class="grid">' + installedApps.map(installedCard).join('') + '</div>';
}
function head(title, description) {
  return '<div class="pagehead"><button class="back" data-back aria-label="Go back">' + icon('back') + '</button><div><h1>' + title + '</h1><p class="sub">' + description + '</p></div></div>';
}
function section(title, sub, action = '') {
  return '<div class="section-head"><div><h2>' + title + '</h2><p class="sub">' + sub + '</p></div>' + action + '</div>';
}
function render() {
  const main = byId('main');
  main.dataset.page=page;
  for (const [id, active] of [['homeNav',page==='home'],['appsNav',page==='apps'],['deviceNav',page==='device']]) {
    byId(id).classList.toggle('active',active);
    if (active) byId(id).setAttribute('aria-current','page'); else byId(id).removeAttribute('aria-current');
  }
  if (page === 'home') {
    const d = new Date();
    const date = d.toLocaleDateString(undefined,{weekday:'long',month:'long',day:'numeric'});
    const greeting = d.getHours() < 12 ? 'Good morning' : d.getHours() < 18 ? 'Good afternoon' : 'Good evening';
    main.innerHTML = '<section class="hero"><div class="orb" aria-hidden="true"></div><div class="hero-copy"><div class="eyebrow">Personal workspace</div><h1>' + greeting + '</h1><p>Your apps and data, powered by your ESP32.</p><div class="hero-meta"><span>' + esc(date) + '</span><span>' + (info ? (info.demo ? 'Demo workspace' : 'Device connected') : 'Device offline') + '</span></div></div></section>' +
      section('Your apps','Open an app to get started','<button class="textbtn" data-open="apps">All apps →</button>') + '<div class="grid">' + apps.map(card).join('') + '</div>' +
      (installedApps.length ? section('Android apps','Apps installed on this Android device','<button class="textbtn" data-open="apps">Browse →</button>') + installedGrid() : '');
  } else if (page === 'apps') {
    main.innerHTML = head('All apps','Workspace and Android applications') +
      '<input id="appSearch" type="search" placeholder="Search apps" aria-label="Search apps" style="width:100%;margin-bottom:18px"><div id="appResults"></div>';
    const results = () => {
      const query=byId('appSearch').value.trim().toLowerCase();
      const workspace=apps.filter(a => a[1].toLowerCase().includes(query));
      const android=installedApps.map((app,index)=>({app,index})).filter(x => x.app.name.toLowerCase().includes(query));
      byId('appResults').innerHTML = (workspace.length ? section('Workspace','Apps backed by ESPDesk') + '<div class="grid">' + workspace.map(card).join('') + '</div>' : '') +
        (android.length ? section('Android apps','Installed on this Android device') + '<div class="grid">' + android.map(x=>installedCard(x.app,x.index)).join('') + '</div>' : '') +
        (!workspace.length && !android.length ? '<p class="muted">No matching apps.</p>' : '');
    };
    byId('appSearch').oninput=results; results();
  } else if (page === 'notes' || page === 'files') renderDocuments(main, page);
  else if (page === 'tasks') renderTasks(main);
  else if (page === 'calc') renderCalc(main);
  else if (page === 'device') renderDevice(main);
  else if (page === 'settings') renderSettings(main);
  else if (page === 'clock') renderClock(main);
  else if (page === 'voice') renderAssistant(main);
}
function renderDocuments(main, kind) {
  const label = kind === 'notes' ? 'note' : 'file';
  const title = kind === 'notes' ? 'Notes' : 'Files';
  const list = state[kind] || [];
  const item = selected === 'new' ? {title:'',body:''} : list.find(x => x.id === selected);
  if (item) {
    main.innerHTML = head(title, 'Edit ' + label) + '<div class="panel"><label class="muted" for="docTitle">Title</label><input id="docTitle" maxlength="100" style="width:100%;margin:8px 0 14px" value="' + esc(item.title) + '"><label class="muted" for="docBody">Content</label><textarea id="docBody" maxlength="12000" style="margin:8px 0 14px">' + esc(item.body) + '</textarea><div class="row"><button class="primary" id="saveDoc">Save</button><button class="secondary" id="cancelDoc">Cancel</button>' + (kind==='files' ? '<button class="secondary" id="exportDoc">Export</button>' : '') + (selected !== 'new' ? '<button class="danger" id="deleteDoc">Delete</button>' : '') + '</div></div>';
    if (byId('exportDoc')) byId('exportDoc').onclick = () => download((byId('docTitle').value.trim() || 'file').replace(/[^a-zA-Z0-9_-]/g,'_') + '.txt',byId('docBody').value);
    byId('cancelDoc').onclick = () => go(kind);
    byId('saveDoc').onclick = async () => {
      const title = byId('docTitle').value.trim(), body = byId('docBody').value;
      if (!title) return toast('Enter a title');
      const next = copy(), entry = {id:selected === 'new' ? newId() : selected,title,body,updated:Date.now()};
      const index = next[kind].findIndex(x => x.id === entry.id);
      if (index < 0) next[kind].unshift(entry); else next[kind][index] = entry;
      if (await save(next)) go(kind);
    };
    if (byId('deleteDoc')) byId('deleteDoc').onclick = async () => {
      if (!confirm('Delete this ' + label + '?')) return;
      const next = copy(); next[kind] = next[kind].filter(x => x.id !== selected);
      if (await save(next)) go(kind);
    };
    return;
  }
  main.innerHTML = head(title, kind === 'notes' ? 'Notes stored on your workspace device' : 'Text files stored on your workspace device') +
    '<div class="panel"><div class="row between"><h3>Saved ' + kind + '</h3><button class="primary" id="newDoc">New ' + label + '</button></div>' +
    (list.length ? list.map(x => '<div class="listitem"><span class="navicon">' + icon(kind) + '</span><button class="textbtn grow truncate" style="text-align:left" data-doc="' + esc(x.id) + '">' + esc(x.title) + '</button><span class="muted">' + esc(new Date(x.updated).toLocaleDateString()) + '</span></div>').join('') : '<p class="muted">Nothing saved yet. Create your first ' + label + '.</p>') + '</div>';
  byId('newDoc').onclick = () => go(kind,'new');
  main.querySelectorAll('[data-doc]').forEach(el => el.onclick = () => go(kind,el.dataset.doc));
}
function renderTasks(main) {
  main.innerHTML = head('Tasks','Your to-do list') + '<div class="panel"><form id="taskForm" class="row"><input class="grow" id="taskInput" maxlength="160" placeholder="Add a task" required><button class="primary">Add</button></form><div id="taskList">' +
    state.tasks.map((t,i) => '<div class="listitem"><input type="checkbox" data-check="' + i + '" ' + (t.done?'checked':'') + ' aria-label="Complete task"><span class="grow" style="' + (t.done?'text-decoration:line-through;color:var(--muted)':'') + '">' + esc(t.text) + '</span><button class="danger" data-remove="' + i + '">Remove</button></div>').join('') + '</div>' + (!state.tasks.length?'<p class="muted" style="margin-top:16px">No tasks yet.</p>':'') + '</div>';
  byId('taskForm').onsubmit = async e => { e.preventDefault(); const text = byId('taskInput').value.trim(); if (!text) return; const next=copy(); next.tasks.push({text,done:false}); if(await save(next)) render(); };
  main.querySelectorAll('[data-check]').forEach(el => el.onchange = async () => {const next=copy(); next.tasks[+el.dataset.check].done=el.checked; await save(next); render();});
  main.querySelectorAll('[data-remove]').forEach(el => el.onclick = async () => {const next=copy(); next.tasks.splice(+el.dataset.remove,1); if(await save(next)) render();});
}
function renderCalc(main) {
  const keys = ['C','±','%','÷','7','8','9','×','4','5','6','−','1','2','3','+','0','.','⌫','='];
  main.innerHTML = head('Calculator','Basic arithmetic') + '<div class="panel calc"><div class="display" id="calcDisplay">' + esc(calcValue || '0') + '</div><div class="keys">' +
    keys.map(k => '<button class="' + (k==='='?'eq':['÷','×','−','+'].includes(k)?'op':'') + '" data-key="' + k + '">' + k + '</button>').join('') + '</div></div>';
  main.querySelectorAll('[data-key]').forEach(el => el.onclick = () => {
    const k = el.dataset.key;
    const evaluate = (a,b,op) => op==='+'?a+b:op==='−'?a-b:op==='×'?a*b:a/b;
    const format = n => Number.isFinite(n) ? String(Number(n.toPrecision(12))) : 'Error';
    if (k === 'C') { calcValue=''; calcLeft=null; calcOp=null; calcFresh=false; }
    else if (k === '±') calcValue = format(-Number(calcValue || 0));
    else if (k === '%') calcValue = format(Number(calcValue || 0)/100);
    else if (k === '⌫') calcValue = calcValue.slice(0,-1);
    else if (['÷','×','−','+','='].includes(k)) {
      if (calcOp && calcLeft !== null && !calcFresh) calcValue = format(evaluate(calcLeft,Number(calcValue || 0),calcOp));
      calcLeft = Number(calcValue || 0); calcOp = k==='='?null:k; calcFresh=true;
    } else {
      if (calcFresh || calcValue==='Error') { calcValue=''; calcFresh=false; }
      if (k !== '.' || !calcValue.includes('.')) calcValue += k==='.' && !calcValue ? '0.' : k;
      calcValue = calcValue.slice(0,18);
    }
    byId('calcDisplay').textContent = calcValue || '0';
  });
}
function renderDevice(main) {
  const used = info?.used || 0, total = info?.total || 0;
  const kb = n => (n/1024).toFixed(1) + ' KB';
  main.innerHTML = head('Device','Connected ESP32 workspace') +
    '<div class="panel"><div class="row between"><h3>Device overview</h3><button class="secondary" id="refreshDevice">Refresh</button></div>' +
    (info ? '<p class="muted">' + (info.demo?'Simulated device for testing':'USB serial connection') + '</p><div class="statgrid" style="margin-top:16px"><div class="stat"><span class="muted">Chip</span><strong>' + esc(info.chip) + '</strong></div><div class="stat"><span class="muted">Flash</span><strong>' + (info.flash/1048576).toFixed(0) + ' MB</strong></div><div class="stat"><span class="muted">Free heap</span><strong>' + kb(info.heap) + '</strong></div></div><p class="muted" style="margin-top:18px">Filesystem · ' + kb(used) + ' of ' + kb(total) + '</p><div class="meter"><i style="width:' + (total?Math.min(100,used/total*100):0) + '%"></i></div>' : '<p class="muted">Device unavailable. Check the USB connection and restart the bridge.</p>') + '</div>' +
    '<div class="panel"><h3>Board LED</h3><p class="muted">Controls the onboard LED when your board has a configured LED pin.</p><button class="primary" id="toggleLed" style="margin-top:12px" ' + (!info?'disabled':'') + '>' + (led?'Turn off':'Turn on') + '</button></div>';
  byId('refreshDevice').onclick = async () => { await connect(); render(); };
  byId('toggleLed').onclick = async () => {
    try { await api('led',{on:!led}); led=!led; render(); toast('LED ' + (led?'on':'off')); } catch(e) { toast(e.message); }
  };
}
function renderSettings(main) {
  main.innerHTML = head('Settings','Personalize your workspace') +
    '<div class="panel"><h3>Appearance</h3><div class="row"><button class="secondary" data-theme="dark">Dark</button><button class="secondary" data-theme="light">Light</button><span class="muted">Current: ' + esc(state.settings.theme) + '</span></div></div>' +
    '<div class="panel"><h3>Speech</h3><label class="row"><input type="checkbox" id="speakSetting" ' + (state.settings.speak?'checked':'') + '> Read assistant responses aloud</label><p class="muted">Uses an available local English system voice.</p></div>' +
    '<div class="panel"><h3>Workspace data</h3><p class="muted">Export a backup of your workspace to this computer.</p><button class="secondary" id="backup" style="margin-top:12px">Export backup</button></div>';
  main.querySelectorAll('[data-theme]').forEach(el => el.onclick = async () => {const next=copy(); next.settings.theme=el.dataset.theme; if(await save(next)) render();});
  byId('speakSetting').onchange = async e => {const next=copy(); next.settings.speak=e.target.checked; await save(next); render();};
  byId('backup').onclick = () => download('espdesk-backup.json',JSON.stringify(state,null,2),'application/json');
}
function download(name, content, type='text/plain') {
  if (window.DeskFiles) { window.DeskFiles.save(name,content,type); return; }
  const url=URL.createObjectURL(new Blob([content],{type}));
  const a=document.createElement('a'); a.href=url; a.download=name; a.click(); setTimeout(()=>URL.revokeObjectURL(url),1000);
}
function renderClock(main) {
  main.innerHTML = head('Clock','Local time and countdown') +
    '<div class="panel"><div class="display" id="clockTime" style="text-align:left"></div><p class="muted" id="clockDate"></p></div>' +
    '<div class="panel"><h3>Countdown</h3><div class="display" id="countdown" style="text-align:left"></div><form id="timerForm" class="row"><input id="minutes" type="number" min="1" max="1440" value="5" required aria-label="Minutes"><button class="primary">Start minutes</button><button type="button" class="secondary" id="stopTimer">Stop</button></form></div>';
  byId('timerForm').onsubmit = async e => {e.preventDefault(); const next=copy(); next.timerEnd=Date.now()+Number(byId('minutes').value)*60000; await save(next);};
  byId('stopTimer').onclick = async () => {const next=copy(); next.timerEnd=0; await save(next);};
  tick();
}
function renderAssistant(main) {
  main.innerHTML = head('Assistant','Run workspace commands and hear responses') +
    '<div class="panel"><h3>Command</h3><form id="commandForm" class="row"><input class="grow" id="command" placeholder="Try: open notes" maxlength="200" required><button class="primary">Run</button></form>' +
    '<p class="muted" style="margin-top:12px">Try “open notes”, “time”, “note your text”, “led on” or “led off”.</p>' +
    '<div class="panel"><p id="reply">' + esc(assistantReply || 'Ready for a command.') + '</p><button class="secondary" id="readReply" style="margin-top:12px">Read aloud</button></div></div>';
  byId('commandForm').onsubmit = async e => {
    e.preventDefault(); const input=byId('command').value.trim(), lower=input.toLowerCase();
    const match=apps.find(a => a[1].toLowerCase() === lower.replace(/^open\s+/,''));
    if (lower.startsWith('open ') && match) {assistantReply='Opening ' + match[1]; speak(assistantReply); go(match[0]); return;}
    if (lower==='time') assistantReply='It is ' + new Date().toLocaleTimeString();
    else if (lower.startsWith('note ') && input.length>5) {
      const next=copy(); next.notes.unshift({id:newId(),title:'Quick note',body:input.slice(5),updated:Date.now()});
      assistantReply=await save(next)?'Note saved.':'Could not save the note.';
    } else if (lower==='led on' || lower==='led off') {
      try {await api('led',{on:lower==='led on'}); led=lower==='led on'; assistantReply='LED ' + (led?'on.':'off.');} catch(e) {assistantReply=e.message;}
    } else assistantReply='Command not recognized. Use one of the examples above.';
    if (page==='voice') byId('reply').textContent=assistantReply;
    speak(assistantReply);
  };
  byId('readReply').onclick = () => speak(assistantReply || 'Ready for a command.',true);
}
function tick() {
  const now = new Date();
  if (state.timerEnd && now.getTime() >= state.timerEnd && notifiedEnd !== state.timerEnd) {
    notifiedEnd=state.timerEnd;
    if (now.getTime()-state.timerEnd < 5000) { toast('Countdown finished'); speak('Countdown finished'); }
  }
  byId('topTime').textContent=now.toLocaleTimeString(undefined,{hour:'2-digit',minute:'2-digit'});
  if (byId('clockTime')) {
    byId('clockTime').textContent=now.toLocaleTimeString();
    byId('clockDate').textContent=now.toLocaleDateString(undefined,{dateStyle:'full'});
    const seconds=Math.max(0,Math.ceil(((state.timerEnd || 0)-Date.now())/1000));
    byId('countdown').textContent=String(Math.floor(seconds/60)).padStart(2,'0') + ':' + String(seconds%60).padStart(2,'0');
  }
}
async function connect() {
  try {
    const result=await api('info');
    if (!loaded) {
      const data=await api('state');
      state={...defaults(),...(data.state || {}),settings:{...defaults().settings,...(data.state?.settings || {})}};
      loaded=true; applyTheme();
    }
    info=result;
    byId('connection').className='status live';
    byId('connection').innerHTML='<b></b> ' + (info.demo?'Demo mode':'ESP32 online');
  } catch(e) {
    info=null; loaded=false; byId('connection').className='status off'; byId('connection').innerHTML='<b></b> Offline';
    toast(e.message);
  }
}
byId('brand').onclick=()=>go('home');
function openSearch() { if (page !== 'apps') go('apps'); byId('appSearch')?.focus(); }
byId('searchLaunch').onclick=openSearch;
history.replaceState({page:'home',selected:null},'',location.pathname);
window.addEventListener('popstate',e => {
  page=e.state?.page || 'home'; selected=e.state?.selected || null; render(); window.scrollTo(0,0);
});
function back() { if (history.state && page !== 'home') history.back(); else go('home'); }
document.addEventListener('keydown',e => {
  if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase()==='k') { e.preventDefault(); openSearch(); }
  if (e.key==='Escape' && !['INPUT','TEXTAREA'].includes(document.activeElement?.tagName)) back();
});
byId('homeNav').onclick=()=>go('home');
byId('appsNav').onclick=()=>go('apps');
byId('deviceNav').onclick=()=>go('device');
byId('homeIcon').innerHTML=icon('home');
byId('appsIcon').innerHTML=icon('apps');
byId('deviceIcon').innerHTML=icon('device');
document.addEventListener('click',e => {
  if (e.target.closest('[data-back]')) { back(); return; }
  const launch=e.target.closest('[data-launch]');
  if (launch && window.AndroidLauncher) { window.AndroidLauncher.launch(installedApps[+launch.dataset.launch].component); return; }
  const el=e.target.closest('[data-open]'); if(el) go(el.dataset.open);
});
render(); tick(); setInterval(tick,1000);
connect().then(()=>{if(page==='home') render();});
setInterval(async () => {
  if (saving) return;
  const wasOnline=!!info;
  await connect();
  if (wasOnline !== !!info && (page==='home' || page==='device')) render();
},30000);
