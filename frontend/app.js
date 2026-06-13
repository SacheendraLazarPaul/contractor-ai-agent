'use strict';

const API = '';  // same origin
const SESSION_ID = 'web-' + Math.random().toString(36).slice(2, 10);

/* ============ HELPERS ============ */
function esc(s){
  if(s===null||s===undefined) return '';
  return String(s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
}
async function api(path, opts){
  const r = await fetch(API + path, Object.assign({headers:{'Content-Type':'application/json'}}, opts||{}));
  if(!r.ok){ let m='Request failed'; try{m=(await r.json()).detail||m;}catch(e){} throw new Error(m); }
  if(r.status===204) return null;
  return r.json();
}
function $(id){ return document.getElementById(id); }
function el(html){ const d=document.createElement('div'); d.innerHTML=html.trim(); return d.firstElementChild; }

function fmtINR(n){
  n = Number(n)||0;
  if(n>=1e7) return '₹'+(n/1e7).toFixed(1)+' Cr';
  if(n>=1e5) return '₹'+(n/1e5).toFixed(1)+' L';
  if(n>=1e3) return '₹'+(n/1e3).toFixed(0)+'K';
  return '₹'+n.toFixed(0);
}
function fmtDate(d){
  if(!d) return '—';
  const dt=new Date(d); if(isNaN(dt)) return esc(d);
  return dt.toLocaleDateString('en-IN',{day:'2-digit',month:'short',year:'numeric'});
}
function initials(name){
  if(!name) return '?';
  return name.trim().split(/\s+/).slice(0,2).map(w=>w[0].toUpperCase()).join('');
}
function statusClass(s){ return 'st-'+(s||'planning'); }
function statusLabel(s){ return (s||'').replace(/_/g,' ').replace(/\b\w/g,c=>c.toUpperCase()); }
function relTime(d){
  if(!d) return '';
  const dt=new Date(d), now=new Date(), diff=Math.round((dt-now)/86400000);
  if(diff<0) return Math.abs(diff)+'d overdue';
  if(diff===0) return 'today';
  if(diff===1) return 'tomorrow';
  return 'in '+diff+'d';
}

function toast(msg, type){
  const t=el(`<div class="toast ${type||''}">${esc(msg)}</div>`);
  $('toast-container').appendChild(t);
  setTimeout(()=>{ t.style.transition='.3s'; t.style.opacity='0'; t.style.transform='translateX(120%)'; setTimeout(()=>t.remove(),300); }, 3200);
}

function countUp(node, target){
  target=Number(target)||0; const dur=700, start=performance.now();
  function step(ts){ const p=Math.min((ts-start)/dur,1); node.textContent=Math.round(p*target); if(p<1) requestAnimationFrame(step); }
  requestAnimationFrame(step);
}

/* ============ STATE ============ */
const State = { settings:null, projects:[], dashboard:null, charts:{} };
const PAGE_META = {
  dashboard:['Dashboard','Welcome back, here is your project overview.'],
  projects:['Projects','Manage and track all your construction projects.'],
  'ai-scheduler':['AI Scheduler','Intelligent scheduling and optimization powered by AI.'],
  tasks:['Tasks','View and manage tasks per project.'],
  team:['Team & Resources','Manage your workforce across all sites.'],
  equipment:['Equipment','Track machinery, status and servicing.'],
  reports:['Reports & Analytics','Comprehensive insights across all projects.'],
  documents:['Documents','Upload and organize project documents.'],
  alerts:['Alerts','All notifications and project warnings.'],
  settings:['Settings','Manage company details and internet access.'],
  'project-detail':['Project Detail','']
};

/* ============ APP ============ */
const App = {
  async init(){
    this.wireShell();
    await this.loadSettings();
    this.navigate('dashboard');
  },

  wireShell(){
    document.querySelectorAll('.nav-item').forEach(n=>{
      n.addEventListener('click',e=>{ e.preventDefault(); App.navigate(n.dataset.page); });
    });
    $('hamburger').addEventListener('click',()=>$('sidebar').classList.toggle('open'));
    $('sidebarBackdrop').addEventListener('click',()=>$('sidebar').classList.remove('open'));
    $('onlineToggle').addEventListener('click',()=>App.toggleOnline());
    // dashboard AI
    $('dashAiSend').addEventListener('click',()=>App.sendChat('dashAiInput','dashAiMessages'));
    $('dashAiInput').addEventListener('keydown',e=>{ if(e.key==='Enter') App.sendChat('dashAiInput','dashAiMessages'); });
    $('dashAiChips').addEventListener('click',e=>{ const b=e.target.closest('.ai-chip'); if(b){$('dashAiInput').value=b.dataset.msg; App.sendChat('dashAiInput','dashAiMessages');} });
    // scheduler
    $('schedulerSend').addEventListener('click',()=>App.sendChat('schedulerInput','schedulerMessages'));
    $('schedulerInput').addEventListener('keydown',e=>{ if(e.key==='Enter') App.sendChat('schedulerInput','schedulerMessages'); });
    $('schedulerChips').addEventListener('click',e=>{ const b=e.target.closest('.ai-chip'); if(b){$('schedulerInput').value=b.dataset.msg; App.sendChat('schedulerInput','schedulerMessages');} });
    // quick actions
    $('qaProject').addEventListener('click',()=>App.openProjectModal());
    $('qaTask').addEventListener('click',()=>App.navigate('tasks'));
    $('qaUpload').addEventListener('click',()=>toast('Report upload coming soon','success'));
    $('qaScheduler').addEventListener('click',()=>App.navigate('ai-scheduler'));
    // projects
    $('newProjectBtn').addEventListener('click',()=>App.openProjectModal());
    $('projectSearch').addEventListener('input',()=>App.renderProjects());
    $('projectFilters').addEventListener('click',e=>{ const p=e.target.closest('.pill'); if(p){document.querySelectorAll('#projectFilters .pill').forEach(x=>x.classList.remove('active'));p.classList.add('active');App.renderProjects();} });
    $('backToProjects').addEventListener('click',()=>App.navigate('projects'));
    // team / equipment
    $('addWorkerBtn').addEventListener('click',()=>App.openWorkerModal());
    $('addEquipmentBtn').addEventListener('click',()=>App.openEquipmentModal());
    // tasks
    $('tasksProjectSelect').addEventListener('change',()=>App.renderTasksPage());
    $('tasksAddBtn').addEventListener('click',()=>{ const pid=$('tasksProjectSelect').value; if(pid) App.openTaskModal(Number(pid)); else toast('Select a project first','error'); });
    $('detailAddTask').addEventListener('click',()=>App.openTaskModal(App._currentProjectId));
    // reports / docs
    $('exportBtn').addEventListener('click',()=>toast('Report exported (demo)','success'));
    $('docUploadBtn').addEventListener('click',()=>toast('Document upload coming soon','success'));
    // settings
    $('settingsForm').addEventListener('submit',e=>{ e.preventDefault(); App.saveSettings(); });
    $('onlineModeSwitch').addEventListener('change',()=>App.setOnline($('onlineModeSwitch').checked));
    // modal
    $('modalClose').addEventListener('click',()=>App.closeModal());
    $('modalOverlay').addEventListener('click',e=>{ if(e.target===$('modalOverlay')) App.closeModal(); });
  },

  navigate(page){
    document.querySelectorAll('.page').forEach(p=>p.classList.add('hidden'));
    const node=$('page-'+page); if(node) node.classList.remove('hidden');
    document.querySelectorAll('.nav-item').forEach(n=>n.classList.toggle('active', n.dataset.page===page));
    const meta=PAGE_META[page]||['',''];
    $('pageTitle').textContent=meta[0]; $('pageSubtitle').textContent=meta[1];
    $('sidebar').classList.remove('open');
    if(page==='dashboard') this.loadDashboard();
    if(page==='projects') this.loadProjects();
    if(page==='ai-scheduler') this.initScheduler();
    if(page==='tasks') this.loadTasksPage();
    if(page==='team') this.loadTeam();
    if(page==='equipment') this.loadEquipment();
    if(page==='reports') this.loadReports();
    if(page==='alerts') this.loadAlerts();
  },

  /* ---------- SETTINGS / BRANDING ---------- */
  async loadSettings(){
    try{
      const s = await api('/api/settings');
      State.settings = s;
      this.applyBranding(s);
    }catch(e){ console.error(e); }
  },
  applyBranding(s){
    $('brandName').textContent = s.company_name ? s.company_name.split(' ')[0] : 'BuildCon';
    $('brandSub').textContent = 'Contractors';
    $('footerCompany').textContent = s.company_name||'';
    $('footerTag').textContent = s.tagline||'';
    $('footerExp').textContent = (s.experience_years||0)+'+ Years Experience';
    $('topbarName').textContent = s.owner_name||'';
    $('topbarRole').textContent = s.owner_role||'';
    $('topbarAvatar').textContent = initials(s.owner_name);
    this.reflectOnline(!!s.online_mode);
    // settings form
    ['company_name','owner_name','owner_role','tagline','experience_years','default_location'].forEach(k=>{
      const f=document.querySelector(`#settingsForm [name="${k}"]`); if(f) f.value = s[k]??'';
    });
    $('onlineModeSwitch').checked = !!s.online_mode;
  },
  reflectOnline(on){
    const tg=$('onlineToggle'); tg.classList.toggle('is-on',on); tg.classList.toggle('is-off',!on);
    [['aiOnlinePill'],['schedulerOnlinePill']].forEach(([id])=>{
      const p=$(id); if(!p) return;
      p.classList.toggle('is-off',!on);
      p.innerHTML = `<span class="online-dot"></span>${on?'Online':'Offline'}`;
    });
  },
  async toggleOnline(){ await this.setOnline(!(State.settings&&State.settings.online_mode)); },
  async setOnline(on){
    try{
      State.settings = await api('/api/settings',{method:'PATCH',body:JSON.stringify({online_mode:on})});
      this.reflectOnline(on);
      $('onlineModeSwitch').checked = on;
      toast('Internet access '+(on?'enabled':'disabled'),'success');
      if(!$('page-dashboard').classList.contains('hidden')) this.loadWeather();
    }catch(e){ toast(e.message,'error'); }
  },
  async saveSettings(){
    const fd=new FormData($('settingsForm')); const body={};
    fd.forEach((v,k)=>{ body[k] = k==='experience_years' ? Number(v) : v; });
    try{
      State.settings = await api('/api/settings',{method:'PATCH',body:JSON.stringify(body)});
      this.applyBranding(State.settings);
      toast('Settings saved','success');
    }catch(e){ toast(e.message,'error'); }
  },

  /* ---------- DASHBOARD ---------- */
  async loadDashboard(){
    $('kpiGrid').innerHTML = Array(4).fill('<div class="skeleton" style="height:130px"></div>').join('');
    $('ganttWrapper').innerHTML = '<div class="skeleton" style="height:200px"></div>';
    try{
      const [dash, projects] = await Promise.all([ api('/api/dashboard'), api('/api/projects') ]);
      State.dashboard = dash; State.projects = projects;
      this.renderKpis(dash, projects);
      this.renderGantt(projects);
      await this.renderTasksSummary(projects, dash);
      this.renderDashAlerts(dash, projects, 'dashAlertsList', false);
      this.renderProgressTable(projects);
      this.initDashAi();
      this.loadWeather();
      this.updateAlertBadge(dash, projects);
    }catch(e){ toast('Failed to load dashboard: '+e.message,'error'); }
  },
  renderKpis(dash, projects){
    const total = dash.total_projects||0;
    const active = dash.active_projects||0;
    const completed = dash.completed_projects||0;
    const onTrack = projects.filter(p=>p.status==='active'||p.status==='completed').length;
    const delayed = projects.filter(p=>p.status==='on_hold'||p.status==='cancelled').length
                   + (dash.delayed_tasks ? (Array.isArray(dash.delayed_tasks)?0:0) : 0);
    const delayedProj = projects.filter(p=>p.status==='on_hold').length;
    const pct = (n)=> total? Math.round(n/total*100) : 0;
    const cards=[
      {ic:'kpi-i-blue',svg:'<path d="M22 19a2 2 0 01-2 2H4a2 2 0 01-2-2V5a2 2 0 012-2h5l2 3h9a2 2 0 012 2z" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>',val:total,label:'Total Projects',meta:active+' Ongoing',mc:'var(--blue)'},
      {ic:'kpi-i-green',svg:'<polyline points="23 6 13.5 15.5 8.5 10.5 1 18" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/><polyline points="17 6 23 6 23 12" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>',val:onTrack,label:'On Track',meta:pct(onTrack)+'%',mc:'var(--green)'},
      {ic:'kpi-i-orange',svg:'<circle cx="12" cy="12" r="9" stroke="currentColor" stroke-width="2"/><path d="M12 7v5l3 2" stroke="currentColor" stroke-width="2" stroke-linecap="round"/>',val:delayedProj,label:'Delayed',meta:pct(delayedProj)+'%',mc:'var(--orange)'},
      {ic:'kpi-i-purple',svg:'<path d="M4 15s1-1 4-1 5 2 8 2 4-1 4-1V3s-1 1-4 1-5-2-8-2-4 1-4 1z" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/><line x1="4" y1="22" x2="4" y2="15" stroke="currentColor" stroke-width="2" stroke-linecap="round"/>',val:completed,label:'Completed',meta:pct(completed)+'%',mc:'var(--purple)'}
    ];
    $('kpiGrid').innerHTML='';
    cards.forEach(c=>{
      const n=el(`<div class="kpi-card">
        <div class="kpi-top">
          <div class="kpi-icon ${c.ic}"><svg viewBox="0 0 24 24" fill="none">${c.svg}</svg></div>
        </div>
        <div class="kpi-value">0</div>
        <div class="kpi-label">${esc(c.label)}</div>
        <div class="kpi-meta" style="color:${c.mc}">${esc(c.meta)}</div>
      </div>`);
      $('kpiGrid').appendChild(n);
      countUp(n.querySelector('.kpi-value'), c.val);
    });
  },
  renderGantt(projects){
    const wrap=$('ganttWrapper');
    if(!projects.length){ wrap.innerHTML='<div class="empty-state"><p>No projects to display on the timeline yet.</p></div>'; return; }
    const now=new Date(), year=now.getFullYear(), month=now.getMonth();
    const days=new Date(year,month+1,0).getDate();
    $('ganttMonthLabel').textContent=now.toLocaleDateString('en-IN',{month:'long',year:'numeric'});
    const colW=`minmax(0,1fr)`;
    const grid=`200px repeat(${days},${colW})`;
    let html=`<div class="gantt-head" style="grid-template-columns:${grid}">
      <div class="gantt-head-label">Project</div>`;
    for(let d=1;d<=days;d++){ const isToday=d===now.getDate(); html+=`<div class="gantt-day${isToday?' today':''}">${String(d).padStart(2,'0')}</div>`; }
    html+=`</div>`;
    const colorByStatus={active:'var(--green)',completed:'var(--purple)',planning:'var(--blue)',on_hold:'var(--orange)',cancelled:'var(--red)'};
    projects.forEach(p=>{
      const s=new Date(p.start_date), e=new Date(p.end_date);
      // clamp into this month
      const startDay = (s.getFullYear()<year||(s.getFullYear()===year&&s.getMonth()<month))?1:(s.getMonth()===month&&s.getFullYear()===year? s.getDate():null);
      const endDay = (e.getFullYear()>year||(e.getFullYear()===year&&e.getMonth()>month))?days:(e.getMonth()===month&&e.getFullYear()===year? e.getDate():null);
      let visible = !(e<new Date(year,month,1) || s>new Date(year,month,days));
      const sd = startDay||1, ed = endDay||days;
      const left=((sd-1)/days*100), width=Math.max(((ed-sd+1)/days*100),3);
      const col=colorByStatus[p.status]||'var(--blue)';
      html+=`<div class="gantt-row" style="grid-template-columns:${grid}">
        <div class="gantt-name">${esc(p.name)}</div>
        <div class="gantt-track" style="grid-column:2 / -1">`;
      if(visible) html+=`<div class="gantt-bar" style="left:${left}%;width:${width}%;background:${col}" title="${esc(p.name)} (${esc(p.start_date)} → ${esc(p.end_date)})">${esc(p.name)}</div>`;
      html+=`</div></div>`;
    });
    wrap.innerHTML=html;
    // today line over tracks
    const todayPct = ((now.getDate()-0.5)/days*100);
    const head=wrap.querySelector('.gantt-head');
    // overlay line using a wrapper relative element
    const overlay=el(`<div style="position:relative;height:0"></div>`);
    // simpler: add line to each track is heavy; add a single absolute line spanning rows
    wrap.style.position='relative';
    const rows=wrap.querySelectorAll('.gantt-track');
    rows.forEach(tr=>{
      const line=el(`<div class="gantt-today-line" style="left:${todayPct}%"></div>`);
      tr.appendChild(line);
    });
  },
  async renderTasksSummary(projects, dash){
    // aggregate tasks across projects
    let completed=0,inProgress=0,pending=0,overdue=0;
    const today=new Date().toISOString().slice(0,10);
    const all = await Promise.all(projects.map(p=>api('/api/projects/'+p.id+'/tasks').catch(()=>[])));
    all.flat().forEach(t=>{
      if(t.status==='completed') completed++;
      else if(t.due_date && t.due_date<today) overdue++;
      else if(t.status==='in_progress') inProgress++;
      else pending++;
    });
    const total=completed+inProgress+pending+overdue;
    $('donutTotal').textContent=total;
    const segs=[
      {name:'Completed',val:completed,color:'#16a34a'},
      {name:'In Progress',val:inProgress,color:'#2563eb'},
      {name:'Pending',val:pending,color:'#94a3b8'},
      {name:'Overdue',val:overdue,color:'#ef4444'}
    ];
    $('tasksLegend').innerHTML = segs.map(s=>`
      <div class="legend-row"><span class="legend-dot" style="background:${s.color}"></span>
      <span class="legend-name">${s.name}</span><span class="legend-val">${s.val}</span>
      <span class="legend-pct">${total?Math.round(s.val/total*100):0}%</span></div>`).join('');
    if(State.charts.tasksDonut) State.charts.tasksDonut.destroy();
    State.charts.tasksDonut = new Chart($('tasksDonut'),{
      type:'doughnut',
      data:{labels:segs.map(s=>s.name),datasets:[{data:segs.map(s=>s.val||0),backgroundColor:segs.map(s=>s.color),borderWidth:0}]},
      options:{cutout:'72%',plugins:{legend:{display:false}},responsive:true,maintainAspectRatio:false}
    });
  },
  buildAlerts(dash, projects){
    const alerts=[];
    (dash.delayed_tasks||[]).forEach(t=>alerts.push({type:'a-red',svg:'<path d="M10.29 3.86L1.82 18a2 2 0 001.71 3h16.94a2 2 0 001.71-3L13.71 3.86a2 2 0 00-3.42 0z" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/><line x1="12" y1="9" x2="12" y2="13" stroke="currentColor" stroke-width="2" stroke-linecap="round"/>',title:'Overdue: '+(t.title||'Task'),desc:(t.project_name||'')+' • due '+fmtDate(t.due_date),time:relTime(t.due_date)}));
    (dash.upcoming_deadlines||[]).forEach(t=>alerts.push({type:'a-orange',svg:'<circle cx="12" cy="12" r="9" stroke="currentColor" stroke-width="2"/><path d="M12 7v5l3 2" stroke="currentColor" stroke-width="2" stroke-linecap="round"/>',title:'Upcoming: '+(t.title||'Task'),desc:(t.project_name||'')+' • due '+fmtDate(t.due_date),time:relTime(t.due_date)}));
    projects.filter(p=>p.status==='on_hold').forEach(p=>alerts.push({type:'a-yellow',svg:'<rect x="6" y="4" width="4" height="16" rx="1" stroke="currentColor" stroke-width="2"/><rect x="14" y="4" width="4" height="16" rx="1" stroke="currentColor" stroke-width="2"/>',title:'On Hold: '+p.name,desc:esc(p.location||''),time:''}));
    return alerts;
  },
  renderDashAlerts(dash, projects, containerId, full){
    const alerts=this.buildAlerts(dash, projects);
    const c=$(containerId);
    if(!alerts.length){ c.innerHTML='<div class="empty-state" style="padding:24px"><p>All clear — no active alerts.</p></div>'; return; }
    const list = full?alerts:alerts.slice(0,4);
    c.innerHTML=list.map(a=>`<div class="alert-row">
      <div class="alert-ic ${a.type}"><svg viewBox="0 0 24 24" fill="none">${a.svg}</svg></div>
      <div style="flex:1"><div class="alert-title">${esc(a.title)}</div><div class="alert-desc">${esc(a.desc)}</div>${a.time?`<div class="alert-time">${esc(a.time)}</div>`:''}</div>
    </div>`).join('');
  },
  updateAlertBadge(dash, projects){
    const n=this.buildAlerts(dash, projects).length;
    const b=$('navAlertBadge'); b.textContent=n; b.style.display=n?'inline-block':'none';
    $('notifDot').style.display=n?'block':'none';
  },
  renderProgressTable(projects){
    const tb=$('progressTableBody');
    if(!projects.length){ tb.innerHTML='<tr><td colspan="6" class="text-muted" style="padding:24px;text-align:center">No projects yet.</td></tr>'; return; }
    const colorByStatus={active:'var(--green)',completed:'var(--purple)',planning:'var(--blue)',on_hold:'var(--orange)',cancelled:'var(--red)'};
    tb.innerHTML=projects.map(p=>{
      const pct=p.completion_percentage||0;
      return `<tr style="cursor:pointer" onclick="App.openProject(${p.id})">
        <td class="cell-bold">${esc(p.name)}</td>
        <td>${esc(p.location)}</td>
        <td>${fmtDate(p.start_date)}</td>
        <td>${fmtDate(p.end_date)}</td>
        <td><div class="bar-cell"><div class="bar-track"><div class="bar-fill" style="width:${pct}%;background:${colorByStatus[p.status]||'var(--blue)'}"></div></div><span>${pct}%</span></div></td>
        <td><span class="status-pill ${statusClass(p.status)}">${statusLabel(p.status)}</span></td>
      </tr>`;
    }).join('');
  },
  initDashAi(){
    if($('dashAiMessages').dataset.init) return;
    $('dashAiMessages').dataset.init='1';
    this.addBubble('dashAiMessages','bot',"Hi! I'm monitoring all your projects. Ask me about schedules, risks, or resources.");
  },

  /* ---------- WEATHER ---------- */
  async loadWeather(){
    const b=$('weatherBody'); b.innerHTML='<div class="skeleton" style="height:90px"></div>';
    try{
      const w=await api('/api/weather');
      if(w.online===false){ b.innerHTML=`<div class="weather-off">${esc(w.message||'Enable online mode for weather')}</div>`; return; }
      if(w.error){ b.innerHTML=`<div class="weather-off">${esc(w.error)}</div>`; return; }
      let html=`<div class="weather-now">
        <div class="weather-temp">${w.temp_c}°</div>
        <div><div class="weather-cond">${esc(w.description)} • ${esc(w.location)}</div>
        <div class="weather-meta">Feels ${w.feels_like_c}° · Humidity ${w.humidity}% · Wind ${w.wind_kmph}km/h</div></div>
      </div>`;
      if(w.forecast&&w.forecast.length){
        html+=`<div class="weather-forecast">`+w.forecast.slice(0,4).map(f=>{
          const dn=new Date(f.date).toLocaleDateString('en-IN',{weekday:'short'});
          return `<div class="wf-day"><div class="wf-name">${esc(dn)}</div><div class="wf-temp">${f.max_c}°/${f.min_c}°</div></div>`;
        }).join('')+`</div>`;
      }
      b.innerHTML=html;
    }catch(e){ b.innerHTML=`<div class="weather-off">Weather unavailable</div>`; }
  },

  /* ---------- AI CHAT ---------- */
  addBubble(containerId, who, text){
    const c=$(containerId);
    const b=el(`<div class="ai-bubble ${who}"></div>`); b.textContent=text;
    c.appendChild(b); c.scrollTop=c.scrollHeight; return b;
  },
  async sendChat(inputId, containerId){
    const input=$(inputId); const msg=input.value.trim(); if(!msg) return;
    input.value='';
    this.addBubble(containerId,'user',msg);
    const typing=el(`<div class="ai-bubble bot typing"><span></span><span></span><span></span></div>`);
    $(containerId).appendChild(typing); $(containerId).scrollTop=$(containerId).scrollHeight;
    try{
      const r=await api('/api/chat',{method:'POST',body:JSON.stringify({message:msg,session_id:SESSION_ID})});
      typing.remove();
      this.addBubble(containerId,'bot',r.reply||'(no response)');
      if(typeof r.online==='boolean'){ /* reflect if present */ }
    }catch(e){ typing.remove(); this.addBubble(containerId,'bot','Error: '+e.message); }
  },
  initScheduler(){
    if($('schedulerMessages').dataset.init) return;
    $('schedulerMessages').dataset.init='1';
    this.addBubble('schedulerMessages','bot','Welcome to the AI Scheduler. Pick a command above or ask me anything about scheduling, manpower, critical path, or risks.');
  },

  /* ---------- PROJECTS ---------- */
  async loadProjects(){
    $('projectsGrid').innerHTML=Array(4).fill('<div class="skeleton" style="height:220px"></div>').join('');
    try{ State.projects=await api('/api/projects'); this.renderProjects(); }
    catch(e){ toast('Failed to load projects','error'); }
  },
  renderProjects(){
    const q=($('projectSearch').value||'').toLowerCase();
    const filter=(document.querySelector('#projectFilters .pill.active')||{}).dataset?.filter||'all';
    let list=State.projects.filter(p=>{
      const m=!q||p.name.toLowerCase().includes(q)||(p.location||'').toLowerCase().includes(q)||(p.client_name||'').toLowerCase().includes(q);
      let f=true;
      if(filter==='active') f=p.status==='active';
      else if(filter==='planning') f=p.status==='planning';
      else if(filter==='completed') f=p.status==='completed';
      else if(filter==='delayed') f=p.status==='on_hold'||p.status==='cancelled';
      return m&&f;
    });
    const g=$('projectsGrid');
    if(!State.projects.length){
      g.innerHTML=`<div class="empty-state" style="grid-column:1/-1">
        <div class="empty-icon"><svg width="40" height="40" viewBox="0 0 24 24" fill="none"><path d="M22 19a2 2 0 01-2 2H4a2 2 0 01-2-2V5a2 2 0 012-2h5l2 3h9a2 2 0 012 2z" stroke="currentColor" stroke-width="1.8"/></svg></div>
        <h3>No projects yet</h3><p>Start by creating your first construction project.</p>
        <button class="btn btn-primary" onclick="App.openProjectModal()">Create your first project</button></div>`;
      return;
    }
    if(!list.length){ g.innerHTML='<div class="empty-state" style="grid-column:1/-1"><p>No projects match your filters.</p></div>'; return; }
    g.innerHTML=list.map(p=>{
      const pct=p.completion_percentage||0;
      return `<div class="project-card" onclick="App.openProject(${p.id})">
        <div class="pc-head">
          <div><div class="pc-name">${esc(p.name)}</div>
          <div class="pc-loc"><svg width="12" height="12" viewBox="0 0 24 24" fill="none"><path d="M21 10c0 7-9 13-9 13s-9-6-9-13a9 9 0 0118 0z" stroke="currentColor" stroke-width="2"/><circle cx="12" cy="10" r="3" stroke="currentColor" stroke-width="2"/></svg>${esc(p.location)}</div></div>
          <span class="status-pill ${statusClass(p.status)}">${statusLabel(p.status)}</span>
        </div>
        <div class="pc-meta">
          <div class="pc-meta-item"><div class="pc-meta-label">Start</div><div class="pc-meta-val">${fmtDate(p.start_date)}</div></div>
          <div class="pc-meta-item"><div class="pc-meta-label">End</div><div class="pc-meta-val">${fmtDate(p.end_date)}</div></div>
          <div class="pc-meta-item"><div class="pc-meta-label">Budget</div><div class="pc-meta-val">${fmtINR(p.budget)}</div></div>
          <div class="pc-meta-item"><div class="pc-meta-label">Type</div><div class="pc-meta-val">${esc(statusLabel(p.project_type))}</div></div>
        </div>
        <div class="pc-progress"><div class="pc-progress-top"><span class="text-muted">Progress</span><span class="cell-bold">${pct}%</span></div>
          <div class="bar-track"><div class="bar-fill" style="width:${pct}%;background:var(--blue)"></div></div></div>
        <div class="pc-foot"><span class="pc-client">${esc(p.client_name||'—')}</span><span class="prio-tag prio-${esc(p.priority||'medium')}">${esc(p.priority||'medium')}</span></div>
      </div>`;
    }).join('');
  },

  /* ---------- PROJECT DETAIL ---------- */
  async openProject(id){
    App._currentProjectId=id;
    this.navigate('project-detail');
    $('pageTitle').textContent='Project Detail';
    $('detailHealthRow').innerHTML=Array(4).fill('<div class="skeleton" style="height:100px"></div>').join('');
    $('detailTasksBody').innerHTML='<tr><td colspan="6" class="text-muted">Loading…</td></tr>';
    try{
      const [proj,health,tasks]=await Promise.all([
        api('/api/projects/'+id), api('/api/projects/'+id+'/health'), api('/api/projects/'+id+'/tasks')
      ]);
      $('pageTitle').textContent=proj.name;
      $('pageSubtitle').textContent=`${proj.location||''} • ${statusLabel(proj.project_type)}`;
      $('detailHealthRow').innerHTML=`
        <div class="health-card"><div class="health-label">Health Score</div><div class="health-value">${health.score||0}</div><span class="status-pill ${statusClass(health.status==='on_track'?'active':health.status)}">${statusLabel(health.status||'')}</span></div>
        <div class="health-card"><div class="health-label">Completion Rate</div><div class="health-value">${health.completion_rate||0}%</div><div class="bar-track" style="margin-top:8px"><div class="bar-fill" style="width:${health.completion_rate||0}%;background:var(--green)"></div></div></div>
        <div class="health-card"><div class="health-label">Delayed Tasks</div><div class="health-value danger">${health.delayed_tasks||0}</div></div>
        <div class="health-card"><div class="health-label">Tasks</div><div class="health-value">${health.completed_tasks||0}/${health.total_tasks||0}</div></div>`;
      this.renderDetailTasks(tasks);
      this.renderDetailDonut(tasks);
      this.renderMiniGantt(tasks);
    }catch(e){ toast('Failed to load project: '+e.message,'error'); }
  },
  renderDetailTasks(tasks){
    $('detailTaskCount').textContent=tasks.length+' tasks';
    const tb=$('detailTasksBody');
    if(!tasks.length){ tb.innerHTML='<tr><td colspan="6" class="text-muted" style="text-align:center;padding:24px">No tasks yet. Add the first one.</td></tr>'; return; }
    tb.innerHTML=tasks.map(t=>`<tr>
      <td class="cell-bold">${esc(t.title)}</td>
      <td>${esc(t.assigned_to||'—')}</td>
      <td><span class="status-pill ${statusClass(t.status)}">${statusLabel(t.status)}</span></td>
      <td><span class="prio-tag prio-${esc(t.priority||'medium')}">${esc(t.priority||'medium')}</span></td>
      <td>${fmtDate(t.due_date)}</td>
      <td><div class="bar-cell"><div class="bar-track"><div class="bar-fill" style="width:${t.completion_percentage||0}%;background:var(--blue)"></div></div><span>${t.completion_percentage||0}%</span></div></td>
    </tr>`).join('');
  },
  renderDetailDonut(tasks){
    const c={completed:0,in_progress:0,pending:0,delayed:0,blocked:0};
    tasks.forEach(t=>{ c[t.status]=(c[t.status]||0)+1; });
    if(State.charts.detailDonut) State.charts.detailDonut.destroy();
    State.charts.detailDonut=new Chart($('detailDonut'),{
      type:'doughnut',
      data:{labels:['Completed','In Progress','Pending','Delayed','Blocked'],
        datasets:[{data:[c.completed,c.in_progress,c.pending,c.delayed,c.blocked||0],backgroundColor:['#16a34a','#2563eb','#94a3b8','#f97316','#ef4444'],borderWidth:0}]},
      options:{cutout:'68%',plugins:{legend:{position:'bottom',labels:{boxWidth:10,font:{size:11}}}},responsive:true,maintainAspectRatio:false}
    });
  },
  renderMiniGantt(tasks){
    const wrap=$('detailMiniGantt');
    if(!tasks.length){ wrap.innerHTML='<p class="text-muted" style="padding:12px 0">No tasks to show.</p>'; return; }
    const dates=tasks.flatMap(t=>[new Date(t.start_date),new Date(t.due_date)]).filter(d=>!isNaN(d));
    const min=new Date(Math.min(...dates)), max=new Date(Math.max(...dates));
    const span=Math.max((max-min)/86400000,1);
    const colorByStatus={completed:'var(--green)',in_progress:'var(--blue)',pending:'var(--text-3)',delayed:'var(--orange)',blocked:'var(--red)'};
    wrap.innerHTML=tasks.map(t=>{
      const s=new Date(t.start_date),e=new Date(t.due_date);
      const left=((s-min)/86400000/span*100), width=Math.max((e-s)/86400000/span*100,4);
      return `<div class="gantt-row" style="grid-template-columns:140px 1fr">
        <div class="gantt-name">${esc(t.title)}</div>
        <div class="gantt-track"><div class="gantt-bar" style="left:${left}%;width:${width}%;background:${colorByStatus[t.status]||'var(--blue)'}"></div></div>
      </div>`;
    }).join('');
  },

  /* ---------- TASKS PAGE ---------- */
  async loadTasksPage(){
    try{
      if(!State.projects.length) State.projects=await api('/api/projects');
      const sel=$('tasksProjectSelect');
      if(!State.projects.length){
        sel.innerHTML='<option>No projects</option>';
        $('tasksPageBody').innerHTML='<div class="empty-state"><h3>No projects yet</h3><p>Create a project before adding tasks.</p><button class="btn btn-primary" onclick="App.openProjectModal()">New Project</button></div>';
        return;
      }
      sel.innerHTML=State.projects.map(p=>`<option value="${p.id}">${esc(p.name)}</option>`).join('');
      this.renderTasksPage();
    }catch(e){ toast('Failed to load tasks','error'); }
  },
  async renderTasksPage(){
    const pid=$('tasksProjectSelect').value; if(!pid) return;
    const body=$('tasksPageBody'); body.innerHTML='<div class="skeleton" style="height:80px"></div>';
    try{
      const tasks=await api('/api/projects/'+pid+'/tasks');
      if(!tasks.length){ body.innerHTML='<div class="empty-state"><h3>No tasks yet</h3><p>Add the first task for this project.</p><button class="btn btn-primary" onclick="App.openTaskModal('+pid+')">Add Task</button></div>'; return; }
      body.innerHTML='<div class="task-list">'+tasks.map(t=>`
        <div class="task-item">
          <div class="task-item-main"><div class="task-item-title">${esc(t.title)}</div>
          <div class="task-item-meta">${esc(t.assigned_to||'Unassigned')} • due ${fmtDate(t.due_date)} • ${t.completion_percentage||0}%</div></div>
          <span class="status-pill ${statusClass(t.status)}">${statusLabel(t.status)}</span>
        </div>`).join('')+'</div>';
    }catch(e){ toast('Failed to load tasks','error'); }
  },

  /* ---------- TEAM ---------- */
  async loadTeam(){
    $('workersGrid').innerHTML=Array(3).fill('<div class="skeleton" style="height:150px"></div>').join('');
    try{
      const workers=await api('/api/workers');
      const g=$('workersGrid');
      if(!workers.length){ g.innerHTML='<div class="empty-state" style="grid-column:1/-1"><div class="empty-icon"><svg width="40" height="40" viewBox="0 0 24 24" fill="none"><circle cx="9" cy="7" r="4" stroke="currentColor" stroke-width="1.8"/><path d="M17 21v-2a4 4 0 00-4-4H5a4 4 0 00-4 4v2" stroke="currentColor" stroke-width="1.8"/></svg></div><h3>No team members yet</h3><p>Add your first team member to get started.</p><button class="btn btn-primary" onclick="App.openWorkerModal()">Add Member</button></div>'; return; }
      const grads=['linear-gradient(135deg,#2563eb,#7c3aed)','linear-gradient(135deg,#16a34a,#0d9488)','linear-gradient(135deg,#f97316,#ef4444)','linear-gradient(135deg,#8b5cf6,#ec4899)'];
      g.innerHTML=workers.map((w,i)=>`<div class="worker-card">
        <button class="worker-del" onclick="App.deleteWorker(${w.id})" title="Remove"><svg width="15" height="15" viewBox="0 0 24 24" fill="none"><polyline points="3 6 5 6 21 6" stroke="currentColor" stroke-width="2"/><path d="M19 6v14a2 2 0 01-2 2H7a2 2 0 01-2-2V6m3 0V4a2 2 0 012-2h4a2 2 0 012 2v2" stroke="currentColor" stroke-width="2"/></svg></button>
        <div class="worker-top"><div class="worker-avatar" style="background:${grads[i%grads.length]}">${initials(w.name)}</div>
        <div><div class="worker-name">${esc(w.name)}</div><div class="worker-role">${esc(w.role)}</div></div></div>
        <div style="margin-bottom:8px"><span class="status-pill ${w.status==='active'?'st-active':'badge-leave status-pill'}">${statusLabel(w.status)}</span></div>
        <div class="worker-info"><span>${esc(w.assigned_project||'Unassigned')}</span><span>${esc(w.phone||'')}</span></div>
      </div>`).join('');
    }catch(e){ toast('Failed to load team','error'); }
  },
  async deleteWorker(id){
    if(!confirm('Remove this team member?')) return;
    try{ await api('/api/workers/'+id,{method:'DELETE'}); toast('Member removed','success'); this.loadTeam(); }
    catch(e){ toast(e.message,'error'); }
  },

  /* ---------- EQUIPMENT ---------- */
  async loadEquipment(){
    $('equipmentBody').innerHTML='<div class="skeleton" style="height:120px"></div>';
    try{
      const eq=await api('/api/equipment');
      const b=$('equipmentBody');
      if(!eq.length){ b.innerHTML='<div class="empty-state"><div class="empty-icon"><svg width="40" height="40" viewBox="0 0 24 24" fill="none"><path d="M14.7 6.3a4 4 0 00-5.6 5.6l-6.4 6.4 2 2 6.4-6.4a4 4 0 005.6-5.6l-2.6 2.6-2-2z" stroke="currentColor" stroke-width="1.8"/></svg></div><h3>No equipment yet</h3><p>Add machinery to track its status and servicing.</p><button class="btn btn-primary" onclick="App.openEquipmentModal()">Add Equipment</button></div>'; return; }
      b.innerHTML=`<div class="card"><div class="table-wrapper"><table class="data-table">
        <thead><tr><th>Equipment</th><th>Type</th><th>Status</th><th>Assigned</th><th>Location</th><th>Next Service</th><th></th></tr></thead>
        <tbody>${eq.map(e=>`<tr>
          <td class="cell-bold">${esc(e.name)}</td><td>${esc(e.equipment_type)}</td>
          <td><span class="status-pill ${e.status==='active'?'st-active':e.status==='service'?'st-delayed':'st-on_hold'}">${statusLabel(e.status)}</span></td>
          <td>${esc(e.assigned_project||'—')}</td><td>${esc(e.location||'—')}</td><td>${e.next_service?fmtDate(e.next_service):'—'}</td>
          <td><button class="worker-del" style="position:static" onclick="App.deleteEquipment(${e.id})"><svg width="14" height="14" viewBox="0 0 24 24" fill="none"><polyline points="3 6 5 6 21 6" stroke="currentColor" stroke-width="2"/><path d="M19 6v14a2 2 0 01-2 2H7a2 2 0 01-2-2V6" stroke="currentColor" stroke-width="2"/></svg></button></td>
        </tr>`).join('')}</tbody></table></div></div>`;
    }catch(e){ toast('Failed to load equipment','error'); }
  },
  async deleteEquipment(id){
    if(!confirm('Remove this equipment?')) return;
    try{ await api('/api/equipment/'+id,{method:'DELETE'}); toast('Equipment removed','success'); this.loadEquipment(); }
    catch(e){ toast(e.message,'error'); }
  },

  /* ---------- REPORTS ---------- */
  async loadReports(){
    try{
      const [projects,dash]=await Promise.all([api('/api/projects'),api('/api/dashboard')]);
      State.projects=projects;
      const avg=projects.length?Math.round(projects.reduce((a,p)=>a+(p.completion_percentage||0),0)/projects.length):0;
      const onTime=projects.length?Math.round(projects.filter(p=>p.status==='active'||p.status==='completed').length/projects.length*100):0;
      const totalBudget=projects.reduce((a,p)=>a+(p.budget||0),0);
      const kpis=[
        {label:'Avg Completion',val:avg+'%',c:'kpi-i-blue'},
        {label:'On-Time Rate',val:onTime+'%',c:'kpi-i-green'},
        {label:'Total Budget',val:fmtINR(totalBudget),c:'kpi-i-purple'},
        {label:'Projects Tracked',val:projects.length,c:'kpi-i-orange'}
      ];
      $('reportKpiGrid').innerHTML=kpis.map(k=>`<div class="kpi-card"><div class="kpi-value">${esc(k.val)}</div><div class="kpi-label">${esc(k.label)}</div></div>`).join('');
      // bar
      if(State.charts.reportBar) State.charts.reportBar.destroy();
      State.charts.reportBar=new Chart($('reportBar'),{type:'bar',
        data:{labels:projects.map(p=>p.name),datasets:[{label:'Completion %',data:projects.map(p=>p.completion_percentage||0),backgroundColor:'#2563eb',borderRadius:6}]},
        options:{plugins:{legend:{display:false}},scales:{y:{beginAtZero:true,max:100}},responsive:true,maintainAspectRatio:false}});
      // line trend (cumulative avg completion as a simple trend)
      if(State.charts.reportLine) State.charts.reportLine.destroy();
      State.charts.reportLine=new Chart($('reportLine'),{type:'line',
        data:{labels:projects.map((p,i)=>'P'+(i+1)),datasets:[{label:'Progress',data:projects.map(p=>p.completion_percentage||0),borderColor:'#16a34a',backgroundColor:'rgba(22,163,74,.1)',fill:true,tension:.4}]},
        options:{plugins:{legend:{display:false}},scales:{y:{beginAtZero:true,max:100}},responsive:true,maintainAspectRatio:false}});
      // budget donut
      if(State.charts.reportDonut) State.charts.reportDonut.destroy();
      State.charts.reportDonut=new Chart($('reportDonut'),{type:'doughnut',
        data:{labels:projects.map(p=>p.name),datasets:[{data:projects.map(p=>p.budget||0),backgroundColor:['#2563eb','#16a34a','#f97316','#8b5cf6','#ef4444','#eab308','#0d9488'],borderWidth:0}]},
        options:{cutout:'62%',plugins:{legend:{position:'bottom',labels:{boxWidth:10,font:{size:11}}}},responsive:true,maintainAspectRatio:false}});
    }catch(e){ toast('Failed to load reports','error'); }
  },

  /* ---------- ALERTS PAGE ---------- */
  async loadAlerts(){
    try{
      const [dash,projects]=await Promise.all([api('/api/dashboard'),api('/api/projects')]);
      this.renderDashAlerts(dash,projects,'allAlertsList',true);
      this.updateAlertBadge(dash,projects);
    }catch(e){ toast('Failed to load alerts','error'); }
  },

  /* ---------- MODALS ---------- */
  openModal(title, bodyHtml){
    $('modalTitle').textContent=title;
    $('modalBody').innerHTML=bodyHtml;
    $('modalOverlay').classList.remove('hidden');
  },
  closeModal(){ $('modalOverlay').classList.add('hidden'); },

  openProjectModal(){
    this.openModal('Create New Project',`<form id="mProjectForm" class="modal-form">
      <div class="form-row"><div class="form-group"><label class="form-label">Project Name *</label><input class="form-input" name="name" required></div>
      <div class="form-group"><label class="form-label">Type</label><select class="form-input" name="project_type"><option value="civil_road">Civil Road</option><option value="electrical">Electrical</option><option value="mixed">Mixed</option></select></div></div>
      <div class="form-row"><div class="form-group"><label class="form-label">Client *</label><input class="form-input" name="client_name" required></div>
      <div class="form-group"><label class="form-label">Location *</label><input class="form-input" name="location" required></div></div>
      <div class="form-row"><div class="form-group"><label class="form-label">Start Date *</label><input class="form-input" type="date" name="start_date" required></div>
      <div class="form-group"><label class="form-label">End Date *</label><input class="form-input" type="date" name="end_date" required></div></div>
      <div class="form-row"><div class="form-group"><label class="form-label">Budget (₹) *</label><input class="form-input" type="number" name="budget" required></div>
      <div class="form-group"><label class="form-label">Priority</label><select class="form-input" name="priority"><option value="medium">Medium</option><option value="high">High</option><option value="critical">Critical</option><option value="low">Low</option></select></div></div>
      <div class="form-group"><label class="form-label">Description</label><input class="form-input" name="description"></div>
      <div class="modal-actions"><button type="button" class="btn btn-light" onclick="App.closeModal()">Cancel</button><button type="submit" class="btn btn-primary">Create Project</button></div>
    </form>`);
    $('mProjectForm').addEventListener('submit',async e=>{
      e.preventDefault();
      const fd=new FormData(e.target),body={};
      fd.forEach((v,k)=>body[k]=v); body.budget=Number(body.budget);
      try{ await api('/api/projects',{method:'POST',body:JSON.stringify(body)}); this.closeModal(); toast('Project created','success'); this.loadProjects(); }
      catch(err){ toast(err.message,'error'); }
    });
  },

  async openTaskModal(projectId){
    if(!projectId){ toast('No project selected','error'); return; }
    this.openModal('Add Task',`<form id="mTaskForm" class="modal-form">
      <div class="form-group"><label class="form-label">Title *</label><input class="form-input" name="title" required></div>
      <div class="form-row"><div class="form-group"><label class="form-label">Assigned To</label><input class="form-input" name="assigned_to"></div>
      <div class="form-group"><label class="form-label">Priority</label><select class="form-input" name="priority"><option value="medium">Medium</option><option value="high">High</option><option value="critical">Critical</option><option value="low">Low</option></select></div></div>
      <div class="form-row"><div class="form-group"><label class="form-label">Start Date *</label><input class="form-input" type="date" name="start_date" required></div>
      <div class="form-group"><label class="form-label">Due Date *</label><input class="form-input" type="date" name="due_date" required></div></div>
      <div class="form-group"><label class="form-label">Description</label><input class="form-input" name="description"></div>
      <div class="modal-actions"><button type="button" class="btn btn-light" onclick="App.closeModal()">Cancel</button><button type="submit" class="btn btn-primary">Add Task</button></div>
    </form>`);
    $('mTaskForm').addEventListener('submit',async e=>{
      e.preventDefault();
      const fd=new FormData(e.target),body={dependencies:[]};
      fd.forEach((v,k)=>body[k]=v); body.project_id=projectId;
      try{
        await api('/api/projects/'+projectId+'/tasks',{method:'POST',body:JSON.stringify(body)});
        this.closeModal(); toast('Task added','success');
        if(App._currentProjectId===projectId && !$('page-project-detail').classList.contains('hidden')) this.openProject(projectId);
        if(!$('page-tasks').classList.contains('hidden')) this.renderTasksPage();
      }catch(err){ toast(err.message,'error'); }
    });
  },

  openWorkerModal(){
    const opts='<option value="">Unassigned</option>'+State.projects.map(p=>`<option value="${p.id}">${esc(p.name)}</option>`).join('');
    this.openModal('Add Team Member',`<form id="mWorkerForm" class="modal-form">
      <div class="form-row"><div class="form-group"><label class="form-label">Name *</label><input class="form-input" name="name" required></div>
      <div class="form-group"><label class="form-label">Role *</label><input class="form-input" name="role" required></div></div>
      <div class="form-row"><div class="form-group"><label class="form-label">Phone</label><input class="form-input" name="phone"></div>
      <div class="form-group"><label class="form-label">Status</label><select class="form-input" name="status"><option value="active">Active</option><option value="on_leave">On Leave</option></select></div></div>
      <div class="form-group"><label class="form-label">Assigned Project</label><select class="form-input" name="assigned_project_id">${opts}</select></div>
      <div class="modal-actions"><button type="button" class="btn btn-light" onclick="App.closeModal()">Cancel</button><button type="submit" class="btn btn-primary">Add Member</button></div>
    </form>`);
    if(!State.projects.length) api('/api/projects').then(p=>{State.projects=p;});
    $('mWorkerForm').addEventListener('submit',async e=>{
      e.preventDefault();
      const fd=new FormData(e.target),body={};
      fd.forEach((v,k)=>body[k]=v||null);
      body.assigned_project_id=body.assigned_project_id?Number(body.assigned_project_id):null;
      try{ await api('/api/workers',{method:'POST',body:JSON.stringify(body)}); this.closeModal(); toast('Member added','success'); this.loadTeam(); }
      catch(err){ toast(err.message,'error'); }
    });
  },

  openEquipmentModal(){
    const opts='<option value="">Unassigned</option>'+State.projects.map(p=>`<option value="${p.id}">${esc(p.name)}</option>`).join('');
    this.openModal('Add Equipment',`<form id="mEqForm" class="modal-form">
      <div class="form-row"><div class="form-group"><label class="form-label">Name *</label><input class="form-input" name="name" required></div>
      <div class="form-group"><label class="form-label">Type *</label><input class="form-input" name="equipment_type" required></div></div>
      <div class="form-row"><div class="form-group"><label class="form-label">Status</label><select class="form-input" name="status"><option value="idle">Idle</option><option value="active">Active</option><option value="service">In Service</option></select></div>
      <div class="form-group"><label class="form-label">Location</label><input class="form-input" name="location"></div></div>
      <div class="form-row"><div class="form-group"><label class="form-label">Next Service</label><input class="form-input" type="date" name="next_service"></div>
      <div class="form-group"><label class="form-label">Assigned Project</label><select class="form-input" name="assigned_project_id">${opts}</select></div></div>
      <div class="modal-actions"><button type="button" class="btn btn-light" onclick="App.closeModal()">Cancel</button><button type="submit" class="btn btn-primary">Add Equipment</button></div>
    </form>`);
    if(!State.projects.length) api('/api/projects').then(p=>{State.projects=p;});
    $('mEqForm').addEventListener('submit',async e=>{
      e.preventDefault();
      const fd=new FormData(e.target),body={};
      fd.forEach((v,k)=>body[k]=v||null);
      body.assigned_project_id=body.assigned_project_id?Number(body.assigned_project_id):null;
      try{ await api('/api/equipment',{method:'POST',body:JSON.stringify(body)}); this.closeModal(); toast('Equipment added','success'); this.loadEquipment(); }
      catch(err){ toast(err.message,'error'); }
    });
  }
};

document.addEventListener('DOMContentLoaded',()=>App.init());
window.App=App;
