const API = window.location.origin.includes('file://')
  ? 'http://localhost:8000'
  : '';

let currentProjectId = null;
let sessionId = 'session_' + Math.random().toString(36).slice(2, 10);

// ─── Tabs ─────────────────────────────────────────────────────

function showTab(name) {
  document.querySelectorAll('.tab').forEach(t => t.classList.remove('active'));
  document.querySelectorAll('.nav-btn').forEach(b => b.classList.remove('active'));
  document.getElementById('tab-' + name).classList.add('active');
  document.querySelector(`[onclick="showTab('${name}')"]`).classList.add('active');

  if (name === 'dashboard') loadDashboard();
  if (name === 'projects') loadProjects();
  if (name === 'tasks') loadProjectsIntoSelect();
  if (name === 'chat') loadChatInfo();
}

// ─── Init ─────────────────────────────────────────────────────

window.onload = async () => {
  await loadLlmBadge();
  loadDashboard();
};

async function loadLlmBadge() {
  try {
    const info = await apiFetch('/api/llm/info');
    document.getElementById('llm-badge').textContent =
      `🤖 ${info.llm_provider === 'ollama' ? info.model : 'Claude'} · ${info.memory_provider}`;
  } catch {
    document.getElementById('llm-badge').textContent = '🤖 Offline';
  }
}

// ─── Dashboard ────────────────────────────────────────────────

async function loadDashboard() {
  try {
    const data = await apiFetch('/api/dashboard');
    document.getElementById('stat-total').textContent = data.total_projects;
    document.getElementById('stat-active').textContent = data.active_projects;
    document.getElementById('stat-done').textContent = data.completed_projects;
    document.getElementById('stat-delayed').textContent = data.delayed_tasks;

    const pct = data.resource_utilization.utilization_pct;
    document.getElementById('budget-bar').style.width = pct + '%';
    document.getElementById('budget-text').textContent =
      `₹${fmt(data.resource_utilization.budget_used)} used of ₹${fmt(data.resource_utilization.total_budget)} (${pct}%)`;

    renderTaskList('upcoming-list', data.upcoming_deadlines, 'upcoming');
    renderTaskList('delayed-list', data.delayed_tasks, 'delayed');
  } catch (e) {
    showError('stats-grid', 'Could not load dashboard. Is the server running?');
  }
}

function renderTaskList(containerId, tasks, type) {
  const el = document.getElementById(containerId);
  if (!tasks.length) { el.innerHTML = '<div class="task-meta" style="color:var(--text2)">None — all good!</div>'; return; }
  el.innerHTML = tasks.slice(0, 6).map(t => `
    <div class="task-item">
      <div>
        <div class="task-name">${esc(t.title)}</div>
        <div class="task-meta">${esc(t.project_name || '')} · Due ${t.due_date}</div>
      </div>
      ${badge(type === 'delayed' ? 'red' : 'yellow', t.status)}
    </div>`).join('');
}

// ─── Projects ─────────────────────────────────────────────────

async function loadProjects() {
  const grid = document.getElementById('projects-grid');
  grid.innerHTML = 'Loading…';
  try {
    const projects = await apiFetch('/api/projects');
    if (!projects.length) { grid.innerHTML = '<div style="color:var(--text2)">No projects yet. Create one!</div>'; return; }
    grid.innerHTML = projects.map(p => `
      <div class="project-card" onclick="viewProject(${p.id})">
        <div class="project-card-header">
          <div class="project-card-name">${esc(p.name)}</div>
          ${badge(statusColor(p.status), p.status)}
        </div>
        <div class="project-card-meta">
          ${esc(p.client_name)} · ${esc(p.location)}<br>
          ${p.start_date} → ${p.end_date}
        </div>
        <div class="project-card-footer">
          <span class="badge badge-gray">${p.project_type}</span>
          <span style="font-size:13px;color:var(--text2)">${p.completion_percentage}% done</span>
        </div>
        <div class="mini-progress" style="width:100%;margin-top:8px">
          <div class="mini-progress-fill" style="width:${p.completion_percentage}%"></div>
        </div>
      </div>`).join('');
  } catch (e) {
    grid.innerHTML = 'Error loading projects.';
  }
}

function viewProject(id) {
  currentProjectId = id;
  document.getElementById('task-project-select').value = id;
  showTab('tasks');
  loadTasksForProject();
}

function openProjectModal() {
  document.getElementById('project-modal').style.display = 'flex';
  document.getElementById('project-form').reset();
  const today = new Date().toISOString().split('T')[0];
  document.querySelector('[name=start_date]').value = today;
}

async function submitProject(e) {
  e.preventDefault();
  const form = e.target;
  const data = Object.fromEntries(new FormData(form));
  data.budget = parseFloat(data.budget);
  try {
    await apiFetch('/api/projects', 'POST', data);
    closeModal('project-modal');
    loadProjects();
    showTab('projects');
  } catch (err) {
    alert('Error creating project: ' + err.message);
  }
}

// ─── Tasks ────────────────────────────────────────────────────

async function loadProjectsIntoSelect() {
  const sel = document.getElementById('task-project-select');
  try {
    const projects = await apiFetch('/api/projects');
    sel.innerHTML = '<option value="">Select Project…</option>' +
      projects.map(p => `<option value="${p.id}">${esc(p.name)}</option>`).join('');
    if (currentProjectId) { sel.value = currentProjectId; loadTasksForProject(); }
  } catch {}
}

async function loadTasksForProject() {
  const sel = document.getElementById('task-project-select');
  const projectId = sel.value;
  currentProjectId = projectId || null;
  const tbody = document.getElementById('tasks-tbody');
  const healthPanel = document.getElementById('health-panel');

  if (!projectId) { tbody.innerHTML = ''; healthPanel.style.display = 'none'; return; }

  try {
    const [tasks, health] = await Promise.all([
      apiFetch(`/api/projects/${projectId}/tasks`),
      apiFetch(`/api/projects/${projectId}/health`)
    ]);

    tbody.innerHTML = tasks.map(t => `
      <tr>
        <td><strong>${esc(t.title)}</strong>${t.description ? `<br><span style="color:var(--text2);font-size:12px">${esc(t.description)}</span>` : ''}</td>
        <td>${t.assigned_to ? esc(t.assigned_to) : '<span style="color:var(--text2)">—</span>'}</td>
        <td>${t.due_date}</td>
        <td>${badge(priorityColor(t.priority), t.priority)}</td>
        <td>${badge(taskStatusColor(t.status), t.status)}</td>
        <td>
          <div class="mini-progress"><div class="mini-progress-fill" style="width:${t.completion_percentage}%"></div></div>
          <span style="font-size:11px;color:var(--text2);margin-left:6px">${t.completion_percentage}%</span>
        </td>
        <td>
          <button class="btn btn-sm btn-secondary" onclick="markComplete(${t.id})">✓ Done</button>
        </td>
      </tr>`).join('');

    // Health panel
    healthPanel.style.display = 'block';
    healthPanel.innerHTML = `
      <h2>Project Health — Score: <span style="color:${health.score > 70 ? 'var(--green)' : health.score > 40 ? 'var(--yellow)' : 'var(--red)'}">${health.score}/100</span>
        <span class="badge badge-${health.status === 'on_track' ? 'green' : health.status === 'at_risk' ? 'yellow' : 'red'}" style="margin-left:8px">${health.status}</span>
      </h2>
      <div style="margin-top:10px;color:var(--text2);font-size:13px">
        Completion: ${health.completion_rate}% (expected ${health.expected_rate}%) ·
        ${health.completed_tasks}/${health.total_tasks} tasks done ·
        ${health.delayed_tasks} delayed
      </div>
      ${health.issues.length ? `<div style="margin-top:10px">${health.issues.map(i => `<div style="color:var(--yellow);font-size:12px;margin-top:4px">⚠ ${esc(i)}</div>`).join('')}</div>` : ''}
    `;
  } catch (e) {
    tbody.innerHTML = `<tr><td colspan="7" style="color:var(--text2)">Error loading tasks.</td></tr>`;
  }
}

async function markComplete(taskId) {
  await apiFetch(`/api/tasks/${taskId}`, 'PATCH', { status: 'completed', completion_percentage: 100 });
  loadTasksForProject();
}

function openTaskModal() {
  if (!currentProjectId) { alert('Please select a project first.'); return; }
  document.getElementById('task-modal').style.display = 'flex';
  document.getElementById('task-form').reset();
  const today = new Date().toISOString().split('T')[0];
  document.querySelector('#task-form [name=start_date]').value = today;
}

async function submitTask(e) {
  e.preventDefault();
  const data = Object.fromEntries(new FormData(e.target));
  data.project_id = parseInt(currentProjectId);
  if (data.estimated_hours) data.estimated_hours = parseFloat(data.estimated_hours);
  data.dependencies = [];
  try {
    await apiFetch(`/api/projects/${currentProjectId}/tasks`, 'POST', data);
    closeModal('task-modal');
    loadTasksForProject();
  } catch (err) {
    alert('Error adding task: ' + err.message);
  }
}

// ─── Chat ─────────────────────────────────────────────────────

async function loadChatInfo() {
  try {
    const info = await apiFetch('/api/llm/info');
    document.getElementById('chat-llm-info').innerHTML =
      `LLM: <strong>${info.llm_provider === 'ollama' ? info.model + ' (local)' : info.model}</strong> ·
       Memory: <strong>${info.memory_provider}</strong> · ${info.cost || ''}`;
    await loadMemoryPanel();
  } catch {}
}

async function loadMemoryPanel() {
  const panel = document.getElementById('memory-panel');
  try {
    const memories = await apiFetch(`/api/chat/history/${sessionId}?limit=5`);
    if (!memories.length) { panel.textContent = 'No memories yet.'; return; }
    panel.innerHTML = memories.map(m =>
      `<div style="margin-bottom:6px"><span style="color:${m.role === 'user' ? 'var(--accent)' : 'var(--green)'};font-weight:600">${m.role}:</span> ${esc(m.content.slice(0, 80))}…</div>`
    ).join('');
  } catch { panel.textContent = 'Memory unavailable.'; }
}

async function sendMessage() {
  const input = document.getElementById('chat-input');
  const msg = input.value.trim();
  if (!msg) return;
  input.value = '';
  appendMsg('user', msg);
  appendTyping();
  try {
    const res = await apiFetch('/api/chat', 'POST', { message: msg, session_id: sessionId });
    removeTyping();
    appendMsg('assistant', res.reply);
    if (res.suggestions?.length) updateSuggestions(res.suggestions);
    await loadMemoryPanel();
  } catch (e) {
    removeTyping();
    appendMsg('assistant', '⚠ Could not reach the server. Is the backend running?');
  }
}

function appendMsg(role, content) {
  const box = document.getElementById('chat-messages');
  const time = new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
  const div = document.createElement('div');
  div.className = `msg msg-${role}`;
  div.innerHTML = `
    <div class="msg-bubble">${esc(content)}</div>
    <div class="msg-time">${time}</div>`;
  box.appendChild(div);
  box.scrollTop = box.scrollHeight;
}

function appendTyping() {
  const box = document.getElementById('chat-messages');
  const div = document.createElement('div');
  div.className = 'msg msg-assistant';
  div.id = 'typing-indicator';
  div.innerHTML = '<div class="msg-bubble typing">Thinking…</div>';
  box.appendChild(div);
  box.scrollTop = box.scrollHeight;
}

function removeTyping() {
  document.getElementById('typing-indicator')?.remove();
}

function updateSuggestions(suggestions) {
  const container = document.getElementById('suggestions');
  container.innerHTML = suggestions.map(s =>
    `<button class="suggestion-btn" onclick="sendQuick('${esc(s)}')">${esc(s)}</button>`
  ).join('');
}

function sendQuick(msg) {
  document.getElementById('chat-input').value = msg;
  sendMessage();
}

function handleChatKey(e) {
  if (e.key === 'Enter' && !e.shiftKey) {
    e.preventDefault();
    sendMessage();
  }
}

// ─── Modals ───────────────────────────────────────────────────

function closeModal(id) {
  document.getElementById(id).style.display = 'none';
}

// close on backdrop click
document.addEventListener('click', e => {
  if (e.target.classList.contains('modal-overlay')) e.target.style.display = 'none';
});

// ─── API Helper ───────────────────────────────────────────────

async function apiFetch(path, method = 'GET', body = null) {
  const opts = {
    method,
    headers: { 'Content-Type': 'application/json' },
  };
  if (body) opts.body = JSON.stringify(body);
  const res = await fetch(API + path, opts);
  if (!res.ok) {
    const err = await res.json().catch(() => ({ detail: res.statusText }));
    throw new Error(err.detail || res.statusText);
  }
  return res.json();
}

// ─── Helpers ──────────────────────────────────────────────────

function esc(s) {
  return String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

function fmt(n) {
  return Number(n || 0).toLocaleString('en-IN');
}

function badge(color, text) {
  return `<span class="badge badge-${color}">${esc(text)}</span>`;
}

function statusColor(s) {
  return { planning: 'gray', active: 'blue', on_hold: 'yellow', completed: 'green', cancelled: 'red' }[s] || 'gray';
}

function priorityColor(p) {
  return { low: 'gray', medium: 'blue', high: 'yellow', critical: 'red' }[p] || 'gray';
}

function taskStatusColor(s) {
  return { pending: 'gray', in_progress: 'blue', completed: 'green', delayed: 'red', blocked: 'yellow' }[s] || 'gray';
}

function showError(containerId, msg) {
  const el = document.getElementById(containerId);
  if (el) el.innerHTML = `<div style="color:var(--red);grid-column:1/-1">${esc(msg)}</div>`;
}
