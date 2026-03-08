/* ═══════════════════════════════════════════════
   Diário do Fundador
   app.js · v3.0
   ═══════════════════════════════════════════════ */

/* ─── ESTADO GLOBAL ─────────────────────────── */
let entries     = JSON.parse(localStorage.getItem('ldf_entries')  || '[]');
let profile     = JSON.parse(localStorage.getItem('ldf_profile')  || '{}');
let currentId   = null;
let activeFilter = 'all';
let exportMode  = 'rich';
let selectedEntryIds = new Set();
const isMobile = () => window.innerWidth <= 768;
let passosView    = 'lista'; // 'lista' | 'matriz'
// Na primeira abertura a sidebar fica aberta; depois respeita o estado guardado
let sidebarCollapsed = localStorage.getItem('ldf_sidebar') !== null ? localStorage.getItem('ldf_sidebar') === '1' : false;
let focusMode        = false;

/* ─── WRITING TIME ──────────────────────────── */
let writingStartTime  = null;
let lastKeystrokeTime = null;
let pauseStartTime    = null;
let pauseTimer        = null;
const PAUSE_THRESHOLD    = 2000;  // 2s — pausa inicia imediatamente
const INDICATOR_TIMEOUT  = 2000;  // 2s — indicador apaga após última tecla
const AUTO_FOCUS_DELAY   = 10000; // 10s de escrita contínua → modo foco
let sessionPauses     = []; // [{start, end, duration}] — para exportação rica
let sessionKeystrokes = 0;
let autoFocusTimer    = null; // timer para auto-foco

/* ─── EISENHOWER CONFIG ─────────────────────── */
const Q_CONFIG = {
  q1: { label: 'Urgente + Importante',         sub: 'Faz agora',  short: 'Q1 · Urgente',  cls: 'q1' },
  q2: { label: 'Não Urgente + Importante',     sub: 'Planeia',    short: 'Q2 · Planeia',  cls: 'q2' },
  q3: { label: 'Urgente + Não Importante',     sub: 'Delega',     short: 'Q3 · Delega',   cls: 'q3' },
  q4: { label: 'Não Urgente + Não Importante', sub: 'Elimina',    short: 'Q4 · Elimina',  cls: 'q4' },
  '': { label: 'Sem prioridade',               sub: '',           short: 'Sem prioridade', cls: '' },
};

/* ─── HORIZONTE CONFIG ──────────────────────── */
const H_CONFIG = {
  semana:     { label: 'Esta Semana',      sub: 'Próximos 7 dias',    short: '🗓 Esta Semana',   cls: 'h-semana'  },
  trimestre:  { label: 'Este Trimestre',   sub: 'Próximos 90 dias',   short: '📅 Trimestre',     cls: 'h-trimestre' },
  visao:      { label: 'Visão de Produto', sub: 'Q3 e além',          short: '🔭 Visão',         cls: 'h-visao'   },
  '':         { label: 'Sem horizonte',    sub: '',                   short: '+ Horizonte',      cls: '' },
};

/* ─── LEMBRETES ─────────────────────────────── */
let remindersConfig = JSON.parse(localStorage.getItem('ldf_reminders') || JSON.stringify({
  active: false,
  intervalMin: 15,
  items: [
    'Estudos de caso e aprendizados',
    'Documentação e processos',
    'Próximos passos em aberto',
    'Notas de clientes e feedback',
  ]
}));
let reminderTimer        = null;
let reminderCountdown    = null;
let reminderSecondsLeft  = 0;
let reminderCurrentIndex = 0;
let reminderTempItems    = []; // cópia de trabalho no modal
const SECTIONS = {

  dump: () => `
    <div class="entry-section">
      <div class="entry-section-label">O que está na cabeça agora</div>
      <textarea class="entry-field" id="s-dump"
        placeholder="Despeja tudo. Sem filtro, sem julgamento..."
        oninput="saveEntry();trackKeystroke()" rows="8"></textarea>
    </div>
    <div class="entry-section">
      <div class="entry-section-label">Contexto — o que aconteceu</div>
      <textarea class="entry-field" id="s-context"
        placeholder="Que eventos ou conversas estão por trás destes pensamentos?"
        oninput="saveEntry()" rows="4"></textarea>
    </div>`,

  reflect: () => `
    <div class="entry-section">
      <div class="entry-section-label">Perguntas de reflexão</div>
      <div class="guided-block">
        <p class="guided-q">O que fiz hoje que me aproximou do que quero construir?</p>
        <textarea class="guided-a" id="s-r1" placeholder="Sê honesto, mesmo que a resposta seja 'nada'..." oninput="saveEntry()" rows="3"></textarea>
      </div>
      <div class="guided-block">
        <p class="guided-q">Que decisão tomei hoje — e porque a tomei desta forma?</p>
        <textarea class="guided-a" id="s-r2" placeholder="Reconstrói o raciocínio que te levou à decisão..." oninput="saveEntry()" rows="3"></textarea>
      </div>
      <div class="guided-block">
        <p class="guided-q">O que aprenderia se pudesse observar-me de fora hoje?</p>
        <textarea class="guided-a" id="s-r3" placeholder="Olha para ti como um observador externo..." oninput="saveEntry()" rows="3"></textarea>
      </div>
      <div class="guided-block">
        <p class="guided-q">O que estou a evitar? Porquê?</p>
        <textarea class="guided-a" id="s-r4" placeholder="A coisa que sabes que deves fazer mas continuas a adiar..." oninput="saveEntry()" rows="3"></textarea>
      </div>
    </div>`,

  vitoria: () => `
    <div class="entry-section">
      <div class="entry-section-label">Vitórias</div>
      <div class="momento-list" id="vitorias-list"></div>
      <button class="add-momento-btn" onclick="addMomento('vitoria')">+ Adicionar vitória</button>
    </div>
    <div class="entry-section">
      <div class="entry-section-label">Aprendizados</div>
      <div class="momento-list" id="aprendizados-list"></div>
      <button class="add-momento-btn" onclick="addMomento('aprendizado')">+ Adicionar aprendizado</button>
    </div>
    <div class="entry-section">
      <div class="entry-section-label">O que faria diferente</div>
      <textarea class="entry-field" id="s-diferente"
        placeholder="Com o que aprendeste, o que mudarias?" oninput="saveEntry()" rows="4"></textarea>
    </div>`,

  ideia: () => `
    <div class="entry-section">
      <div class="entry-section-label">A Ideia</div>
      <div class="guided-block">
        <p class="guided-q">Descreve a ideia — o que é, como funciona?</p>
        <textarea class="guided-a" id="s-i1" placeholder="Sem julgamento. Deixa fluir." oninput="saveEntry()" rows="4"></textarea>
      </div>
      <div class="guided-block">
        <p class="guided-q">Que problema resolve — e para quem?</p>
        <textarea class="guided-a" id="s-i2" placeholder="Sê específico sobre o problema e a pessoa que o tem..." oninput="saveEntry()" rows="3"></textarea>
      </div>
      <div class="guided-block">
        <p class="guided-q">O que despoletou esta ideia?</p>
        <textarea class="guided-a" id="s-i3" placeholder="Uma conversa, uma frustração, um padrão que observaste..." oninput="saveEntry()" rows="3"></textarea>
      </div>
      <div class="guided-block">
        <p class="guided-q">Quais são as principais hipóteses a validar?</p>
        <textarea class="guided-a" id="s-i4" placeholder="O que tens de provar para saber se esta ideia faz sentido?" oninput="saveEntry()" rows="3"></textarea>
      </div>
      <div class="guided-block">
        <p class="guided-q">Qual é o próximo passo de validação?</p>
        <textarea class="guided-a" id="s-i5" placeholder="Uma acção específica que podes fazer esta semana..." oninput="saveEntry()" rows="2"></textarea>
      </div>
    </div>`,

  passos: () => `
    <div class="entry-section">
      <div class="entry-section-label">Próximos passos</div>

      <div class="passos-view-toggle">
        <button class="pv-btn ${passosView==='lista'?'active':''}" onclick="setPassosView('lista')">☰ Lista</button>
        <button class="pv-btn ${passosView==='matriz'?'active':''}" onclick="setPassosView('matriz')">⊞ Matriz Eisenhower</button>
      </div>

      <div id="lista-view">
        <div class="passo-list" id="passos-list"></div>
        <button class="add-momento-btn" onclick="addPasso()">+ Adicionar passo</button>
      </div>

      <div id="matrix-view">
        <div class="matrix-axis">
          <div class="axis-label">← Urgente →</div>
          <div class="axis-label"></div>
        </div>
        <div class="eisenhower-grid" id="eisenhower-grid">
          <div class="e-quadrant q1" data-q="q1" ondragover="onQDragOver(event)" ondrop="onQDrop(event,'q1')">
            <div class="eq-header"><div class="eq-title q1">Q1 · Urgente + Importante</div><div class="eq-sub">Faz agora</div></div>
            <div class="eq-items" id="eq-q1"></div>
          </div>
          <div class="e-quadrant q2" data-q="q2" ondragover="onQDragOver(event)" ondrop="onQDrop(event,'q2')">
            <div class="eq-header"><div class="eq-title q2">Q2 · Não Urgente + Importante</div><div class="eq-sub">Planeia</div></div>
            <div class="eq-items" id="eq-q2"></div>
          </div>
          <div class="e-quadrant q3" data-q="q3" ondragover="onQDragOver(event)" ondrop="onQDrop(event,'q3')">
            <div class="eq-header"><div class="eq-title q3">Q3 · Urgente + Não Importante</div><div class="eq-sub">Delega</div></div>
            <div class="eq-items" id="eq-q3"></div>
          </div>
          <div class="e-quadrant q4" data-q="q4" ondragover="onQDragOver(event)" ondrop="onQDrop(event,'q4')">
            <div class="eq-header"><div class="eq-title q4">Q4 · Não Urgente + Não Importante</div><div class="eq-sub">Elimina</div></div>
            <div class="eq-items" id="eq-q4"></div>
          </div>
        </div>
      </div>
    </div>

    <div class="entry-section">
      <div class="entry-section-label">Raciocínio — porque estes passos</div>
      <textarea class="entry-field" id="s-p-why"
        placeholder="Qual é a lógica por trás destes próximos passos?" oninput="saveEntry()" rows="4"></textarea>
    </div>
    <div class="entry-section">
      <div class="entry-section-label">O que pode impedir</div>
      <textarea class="entry-field" id="s-p-block"
        placeholder="Antecipa os obstáculos. O que pode correr mal?" oninput="saveEntry()" rows="4"></textarea>
    </div>`,
};

/* ─── SIDEBAR COLAPSÁVEL ────────────────────── */
let sidebarHideTimer = null;

function toggleSidebar() {
  sidebarCollapsed = !sidebarCollapsed;
  localStorage.setItem('ldf_sidebar', sidebarCollapsed ? '1' : '0');
  applySidebarState();
  setupSidebarHover();
}

function collapseSidebar() {
  if (sidebarCollapsed) return;
  sidebarCollapsed = true;
  localStorage.setItem('ldf_sidebar', '1');
  applySidebarState();
}

function expandSidebar() {
  if (!sidebarCollapsed) return;
  sidebarCollapsed = false;
  localStorage.setItem('ldf_sidebar', '0');
  applySidebarState();
}

function applySidebarState() {
  const app = document.getElementById('app');
  if (sidebarCollapsed) {
    app.classList.add('sidebar-collapsed');
  } else {
    app.classList.remove('sidebar-collapsed');
  }
  renderMiniSidebar();
  setupSidebarHover();
}

function setupSidebarHover() {
  const sidebar = document.getElementById('sidebar');
  if (!sidebar) return;
  sidebar.onmouseenter = () => {
    clearTimeout(sidebarHideTimer);
    if (sidebarCollapsed) expandSidebar();
  };
  sidebar.onmouseleave = () => {
    clearTimeout(sidebarHideTimer);
    sidebarHideTimer = setTimeout(() => collapseSidebar(), 5000);
  };
}

function renderMiniSidebar() {
  const mini = document.getElementById('sidebar-mini-list');
  if (!mini) return;
  const tEmoji = { dump:'🌀', reflect:'🪞', vitoria:'⚡', ideia:'💡', passos:'🗺' };
  mini.innerHTML = entries.slice(0, 30).map((e, i) => `
    <button class="mini-entry ${e.id===currentId?'active':''}"
      onclick="loadEntry('${e.id}')"
      title="R${i+1} · ${e.title||'Sem título'}">
      <span class="mini-entry-label">R${i+1}</span>
    </button>`).join('');
}

/* ─── MODO FOCO ──────────────────────────────── */
function enterFocus() {
  if (focusMode) return;
  focusMode = true;
  clearTimeout(autoFocusTimer);
  const app = document.getElementById('app');
  const fab = document.querySelector('.fab.hide-focus');
  app.classList.add('focus-mode');
  if (fab) fab.style.display = 'none';
  tourFoco();
  // Manter foco no campo activo
  setTimeout(() => {
    const active = document.activeElement;
    if (!active || (active.tagName !== 'TEXTAREA' && active.tagName !== 'INPUT')) {
      const target = document.getElementById('s-dump') || document.querySelector('.entry-field') || document.getElementById('e-title');
      if (target) target.focus();
    }
  }, 260);
}

function exitFocus() {
  if (!focusMode) return;
  focusMode = false;
  clearTimeout(autoFocusTimer);
  const app = document.getElementById('app');
  const fab = document.querySelector('.fab.hide-focus');
  app.classList.remove('focus-mode');
  if (fab) fab.style.display = 'flex';
}

function toggleFocus() {
  focusMode ? exitFocus() : enterFocus();
}

/* ─── INIT ──────────────────────────────────── */
function init() {
  const savedTheme = localStorage.getItem('ldf_theme') || 'dark';
  document.documentElement.setAttribute('data-theme', savedTheme);

  loadProfile();

  if (!localStorage.getItem('ldf_onboarded') && entries.length === 0) {
    showOnboarding();
  }

  // Lembretes
  updateReminderTopbarBtn();
  if (remindersConfig.active) startReminderSystem();

  if (isMobile()) {
    // Inicializar UI mobile separada
    mInit();
  } else {
    // Desktop
    renderSidebar();
    updateStats();
    if (entries.length > 0) loadEntry(entries[0].id);
    updateWritingIndicator('', 'Em pausa');
    document.getElementById('main').addEventListener('dblclick', e => {
      const tag = e.target?.tagName;
      if (tag === 'BUTTON' || tag === 'INPUT') return;
      toggleFocus();
    });
  }
}

/* ─── NOVA ENTRADA ──────────────────────────── */
function newEntry() {
  const e = {
    id: uuid(), createdAt: Date.now(), updatedAt: Date.now(),
    title: '', type: 'dump', estado: '',
    dump: '', context: '',
    r1: '', r2: '', r3: '', r4: '',
    vitorias: [], aprendizados: [], diferente: '',
    i1: '', i2: '', i3: '', i4: '', i5: '',
    passos: [], pWhy: '', pBlock: '',
    writingLog: [], // log de sessões de escrita
  };
  entries.unshift(e);
  save(); renderSidebar(); loadEntry(e.id);
  setTimeout(() => document.getElementById('e-title')?.focus(), 100);
  toast('Novo registo criado', 'success');
  // Tour contextual na primeira entrada
  if (entries.length === 1) tourTipos();
}

/* ─── CARREGAR ENTRADA ──────────────────────── */
function loadEntry(id) {
  const e = entries.find(x => x.id === id);
  if (!e) return;
  currentId = id;
  sessionPauses = [];
  sessionKeystrokes = 0;
  if (isMobile()) closeMobileDrawer();

  document.getElementById('empty-state').style.display = 'none';
  document.getElementById('entry-view').style.display = 'flex';
  document.getElementById('entry-date-display').textContent = formatDateTime(e.createdAt);
  document.getElementById('e-title').value = e.title || '';
  autoResize(document.getElementById('e-title'));

  document.querySelectorAll('.type-tab').forEach(t => {
    t.className = 'type-tab';
    if (t.dataset.type === e.type) t.classList.add(`active-${e.type}`);
  });
  document.querySelectorAll('.estado-opt').forEach(o => {
    o.classList.toggle('selected', o.dataset.val === e.estado);
  });

  renderSections(e);
  renderSidebar();
  updateStats();

  // Reset writing tracker
  writingStartTime = null; lastKeystrokeTime = null; pauseStartTime = null;
  clearTimeout(pauseTimer); clearTimeout(indicatorTimer); clearTimeout(autoFocusTimer);
  if (focusMode) exitFocus();
  updateWritingIndicator('', 'Em pausa');
  const wtb = document.getElementById('wtb');
  if (wtb) wtb.classList.remove('visible');
  renderPauseLog();
}

/* ─── RENDER SECÇÕES ────────────────────────── */
function renderSections(e) {
  const container = document.getElementById('dynamic-sections');
  container.innerHTML = SECTIONS[e.type]?.() || '';

  if (e.type === 'dump') {
    setVal('s-dump', e.dump); setVal('s-context', e.context);
  } else if (e.type === 'reflect') {
    setVal('s-r1', e.r1); setVal('s-r2', e.r2);
    setVal('s-r3', e.r3); setVal('s-r4', e.r4);
  } else if (e.type === 'vitoria') {
    renderMomentos('vitorias-list', e.vitorias || [], 'vitoria');
    renderMomentos('aprendizados-list', e.aprendizados || [], 'aprendizado');
    setVal('s-diferente', e.diferente);
  } else if (e.type === 'ideia') {
    setVal('s-i1', e.i1); setVal('s-i2', e.i2);
    setVal('s-i3', e.i3); setVal('s-i4', e.i4); setVal('s-i5', e.i5);
  } else if (e.type === 'passos') {
    setVal('s-p-why', e.pWhy); setVal('s-p-block', e.pBlock);
    applyPassosView();
  }

  container.querySelectorAll('textarea').forEach(t => {
    autoResize(t);
    t.addEventListener('input', () => autoResize(t));
  });
}

function setVal(id, val) {
  const el = document.getElementById(id);
  if (el) { el.value = val || ''; autoResize(el); }
}

/* ─── VISTA PASSOS ──────────────────────────── */
function setPassosView(view) {
  passosView = view;
  document.querySelectorAll('.pv-btn').forEach(b => b.classList.remove('active'));
  document.querySelectorAll('.pv-btn').forEach(b => {
    if ((view === 'lista' && b.textContent.includes('Lista')) ||
        (view === 'matriz' && b.textContent.includes('Matriz'))) {
      b.classList.add('active');
    }
  });
  applyPassosView();
}

function applyPassosView() {
  const listaEl  = document.getElementById('lista-view');
  const matrixEl = document.getElementById('matrix-view');
  if (!listaEl || !matrixEl) return;

  if (passosView === 'lista') {
    listaEl.style.display  = 'block';
    matrixEl.style.display = 'none';
    const e = entries.find(x => x.id === currentId);
    if (e) renderPassos(e.passos || []);
  } else {
    listaEl.style.display  = 'none';
    matrixEl.style.display = 'block';
    const e = entries.find(x => x.id === currentId);
    if (e) renderMatriz(e.passos || []);
    tourMatriz();
  }
}

/* ─── RENDER LISTA DE PASSOS ────────────────── */
let dragSrcIndex = null;

function renderPassos(passos) {
  const c = document.getElementById('passos-list');
  if (!c) return;
  c.innerHTML = '';
  (passos || []).forEach((p, i) => {
    const qInfo      = Q_CONFIG[p.quadrant || ''];
    const hInfo      = H_CONFIG[p.horizonte || ''];
    const badgeCls   = p.quadrant  ? `badge-${p.quadrant}`  : 'badge-none';
    const hBadgeCls  = p.horizonte ? `badge-h-${p.horizonte}` : 'badge-none';
    const badgeLabel = p.quadrant  ? qInfo.short  : '+ Prioridade';
    const hLabel     = p.horizonte ? hInfo.short  : '+ Horizonte';

    const div = document.createElement('div');
    div.className = `passo-item ${p.done ? 'done' : ''}`;
    div.draggable = true;
    div.dataset.index = i;
    div.innerHTML = `
      <span class="drag-handle" title="Arrastar para reordenar">⠿</span>
      <button class="passo-check" onclick="togglePasso(${i})">${p.done ? '✓' : ''}</button>
      <textarea class="passo-text"
        oninput="updatePasso(${i},'text',this.value);autoResize(this)"
        rows="1">${p.text || ''}</textarea>
      <div style="display:flex;flex-direction:column;gap:3px;flex-shrink:0">
        <button class="passo-q-badge ${badgeCls}" onclick="toggleQPicker(event,${i},'q')">${badgeLabel}</button>
        <button class="passo-q-badge ${hBadgeCls}" onclick="toggleQPicker(event,${i},'h')">${hLabel}</button>
      </div>
      <button class="passo-del" onclick="removePasso(${i})">×</button>
      <div class="q-picker" id="qpicker-${i}">
        <div style="padding:6px 10px 4px;font-family:'Syne',sans-serif;font-size:9px;font-weight:700;letter-spacing:1.5px;text-transform:uppercase;color:var(--muted)">Prioridade</div>
        ${Object.entries(Q_CONFIG).filter(([k])=>k).map(([k,v])=>`
          <div class="q-opt" onclick="setPassoQuadrant(${i},'${k}')">
            <div class="q-opt-dot" style="background:var(--${k}c)"></div>
            <div class="q-opt-body">
              <div class="q-opt-label">${v.label}</div>
              <div class="q-opt-desc">${v.sub}</div>
            </div>
          </div>`).join('')}
        <div class="q-opt" onclick="setPassoQuadrant(${i},'')">
          <div class="q-opt-dot" style="background:var(--muted)"></div>
          <div class="q-opt-body"><div class="q-opt-label">Sem prioridade</div></div>
        </div>
      </div>
      <div class="q-picker" id="hpicker-${i}">
        <div style="padding:6px 10px 4px;font-family:'Syne',sans-serif;font-size:9px;font-weight:700;letter-spacing:1.5px;text-transform:uppercase;color:var(--muted)">Horizonte</div>
        ${Object.entries(H_CONFIG).filter(([k])=>k).map(([k,v])=>`
          <div class="q-opt" onclick="setPassoHorizonte(${i},'${k}')">
            <div class="q-opt-dot" style="background:var(--h-${k}-c,var(--muted))"></div>
            <div class="q-opt-body">
              <div class="q-opt-label">${v.label}</div>
              <div class="q-opt-desc">${v.sub}</div>
            </div>
          </div>`).join('')}
        <div class="q-opt" onclick="setPassoHorizonte(${i},'')">
          <div class="q-opt-dot" style="background:var(--muted)"></div>
          <div class="q-opt-body"><div class="q-opt-label">Sem horizonte</div></div>
        </div>
      </div>`;
    c.appendChild(div);
    const ta = div.querySelector('textarea');
    if (ta) autoResize(ta);

    // Drag events
    div.addEventListener('dragstart', e => {
      dragSrcIndex = i;
      div.classList.add('dragging');
      e.dataTransfer.effectAllowed = 'move';
    });
    div.addEventListener('dragend', () => div.classList.remove('dragging'));
    div.addEventListener('dragover', e => {
      e.preventDefault();
      div.classList.add('drag-over');
    });
    div.addEventListener('dragleave', () => div.classList.remove('drag-over'));
    div.addEventListener('drop', e => {
      e.preventDefault();
      div.classList.remove('drag-over');
      if (dragSrcIndex === null || dragSrcIndex === i) return;
      const entry = entries.find(x => x.id === currentId);
      const moved = entry.passos.splice(dragSrcIndex, 1)[0];
      entry.passos.splice(i, 0, moved);
      dragSrcIndex = null;
      save();
      renderPassos(entry.passos);
    });
  });
}

/* ─── QUADRANTE PICKER ──────────────────────── */
function toggleQPicker(evt, idx, tipo) {
  evt.stopPropagation();
  const pickerId = tipo === 'h' ? `hpicker-${idx}` : `qpicker-${idx}`;
  document.querySelectorAll('.q-picker').forEach(p => {
    if (p.id !== pickerId) p.classList.remove('open');
  });
  document.getElementById(pickerId)?.classList.toggle('open');
}

document.addEventListener('click', () => {
  document.querySelectorAll('.q-picker').forEach(p => p.classList.remove('open'));
});

function setPassoQuadrant(i, q) {
  const e = entries.find(x => x.id === currentId);
  if (!e?.passos?.[i]) return;
  e.passos[i].quadrant = q;
  save(); renderPassos(e.passos);
  if (passosView === 'matriz') renderMatriz(e.passos);
  document.querySelectorAll('.q-picker').forEach(p => p.classList.remove('open'));
}

function setPassoHorizonte(i, h) {
  const e = entries.find(x => x.id === currentId);
  if (!e?.passos?.[i]) return;
  e.passos[i].horizonte = h;
  save(); renderPassos(e.passos);
  document.querySelectorAll('.q-picker').forEach(p => p.classList.remove('open'));
}

/* ─── RENDER MATRIZ EISENHOWER ──────────────── */
let dragQSrcIdx = null;

function renderMatriz(passos) {
  ['q1','q2','q3','q4'].forEach(q => {
    const c = document.getElementById(`eq-${q}`);
    if (!c) return;
    const items = passos.filter((p, i) => (p.quadrant || '') === q);
    if (items.length === 0) {
      c.innerHTML = `<div class="eq-empty">Sem passos aqui</div>`;
      return;
    }
    c.innerHTML = '';
    items.forEach(p => {
      const realIdx = passos.indexOf(p);
      const div = document.createElement('div');
      div.className = `eq-item ${p.done ? 'done' : ''}`;
      div.draggable = true;
      div.dataset.index = realIdx;
      div.innerHTML = `
        <button class="eq-check" onclick="togglePasso(${realIdx})">${p.done ? '✓' : ''}</button>
        <span class="eq-text">${p.text || '(sem texto)'}</span>`;
      c.appendChild(div);

      div.addEventListener('dragstart', e => {
        dragQSrcIdx = realIdx;
        div.classList.add('dragging');
        e.dataTransfer.effectAllowed = 'move';
      });
      div.addEventListener('dragend', () => div.classList.remove('dragging'));
    });
  });
}

function onQDragOver(e) { e.preventDefault(); }

function onQDrop(e, targetQ) {
  e.preventDefault();
  if (dragQSrcIdx === null) return;
  const entry = entries.find(x => x.id === currentId);
  if (!entry?.passos?.[dragQSrcIdx]) return;
  entry.passos[dragQSrcIdx].quadrant = targetQ;
  dragQSrcIdx = null;
  save();
  renderMatriz(entry.passos);
  renderPassos(entry.passos); // sincronizar lista
}

/* ─── PASSOS CRUD ───────────────────────────── */
function addPasso() {
  if (!currentId) return;
  const e = entries.find(x => x.id === currentId);
  if (!e.passos) e.passos = [];
  e.passos.push({ text: '', done: false, quadrant: '', horizonte: '' });
  renderPassos(e.passos);
  if (passosView === 'matriz') renderMatriz(e.passos);
  save();
}

function togglePasso(i) {
  if (!currentId) return;
  const e = entries.find(x => x.id === currentId);
  if (e.passos?.[i]) e.passos[i].done = !e.passos[i].done;
  renderPassos(e.passos);
  if (passosView === 'matriz') renderMatriz(e.passos);
  save();
}

function updatePasso(i, field, val) {
  if (!currentId) return;
  const e = entries.find(x => x.id === currentId);
  if (e.passos?.[i]) e.passos[i][field] = val;
  save();
}

function removePasso(i) {
  if (!currentId) return;
  const e = entries.find(x => x.id === currentId);
  e.passos.splice(i, 1);
  renderPassos(e.passos);
  if (passosView === 'matriz') renderMatriz(e.passos);
  save();
}

/* ─── MOMENTOS ──────────────────────────────── */
function renderMomentos(containerId, items, type) {
  const c = document.getElementById(containerId);
  if (!c) return;
  c.innerHTML = '';
  (items || []).forEach((item, i) => {
    const icon = type === 'vitoria' ? '⚡' : '📖';
    const div = document.createElement('div');
    div.className = 'momento-card';
    div.innerHTML = `
      <span class="momento-icon">${icon}</span>
      <div style="flex:1">
        <textarea class="momento-text"
          oninput="updateMomento('${type}',${i},this.value);autoResize(this)"
          rows="2">${item}</textarea>
      </div>
      <button class="momento-del" onclick="removeMomento('${type}',${i})">×</button>`;
    c.appendChild(div);
    const ta = div.querySelector('textarea');
    if (ta) autoResize(ta);
  });
}

function addMomento(type) {
  if (!currentId) return;
  const e = entries.find(x => x.id === currentId);
  const key = type === 'vitoria' ? 'vitorias' : 'aprendizados';
  if (!e[key]) e[key] = [];
  e[key].push('');
  renderMomentos(type === 'vitoria' ? 'vitorias-list' : 'aprendizados-list', e[key], type);
  save(); updateStats();
}

function updateMomento(type, i, val) {
  if (!currentId) return;
  const e = entries.find(x => x.id === currentId);
  const key = type === 'vitoria' ? 'vitorias' : 'aprendizados';
  if (e[key]) e[key][i] = val;
  save();
}

function removeMomento(type, i) {
  if (!currentId) return;
  const e = entries.find(x => x.id === currentId);
  const key = type === 'vitoria' ? 'vitorias' : 'aprendizados';
  e[key].splice(i, 1);
  renderMomentos(type === 'vitoria' ? 'vitorias-list' : 'aprendizados-list', e[key], type);
  save();
}

/* ─── GRAVAR ENTRADA ────────────────────────── */
function saveEntry() {
  if (!currentId) return;
  const e = entries.find(x => x.id === currentId);
  if (!e) return;
  e.title    = document.getElementById('e-title')?.value || '';
  e.updatedAt = Date.now();
  if (e.type === 'dump')    { e.dump = val('s-dump'); e.context = val('s-context'); }
  if (e.type === 'reflect') { e.r1=val('s-r1'); e.r2=val('s-r2'); e.r3=val('s-r3'); e.r4=val('s-r4'); }
  if (e.type === 'vitoria') { e.diferente = val('s-diferente'); }
  if (e.type === 'ideia')   { e.i1=val('s-i1'); e.i2=val('s-i2'); e.i3=val('s-i3'); e.i4=val('s-i4'); e.i5=val('s-i5'); }
  if (e.type === 'passos')  { e.pWhy=val('s-p-why'); e.pBlock=val('s-p-block'); }
  save(); renderSidebar();
}

function val(id) { return document.getElementById(id)?.value || ''; }

/* ─── TIPO & ESTADO ─────────────────────────── */
function setType(btn) {
  if (!currentId) return;
  const e = entries.find(x => x.id === currentId);
  e.type = btn.dataset.type;
  document.querySelectorAll('.type-tab').forEach(t => {
    t.className = 'type-tab';
    if (t.dataset.type === e.type) t.classList.add(`active-${e.type}`);
  });
  renderSections(e); save(); renderSidebar();
}

function setEstado(btn) {
  if (!currentId) return;
  const e = entries.find(x => x.id === currentId);
  e.estado = e.estado === btn.dataset.val ? '' : btn.dataset.val;
  document.querySelectorAll('.estado-opt').forEach(o => {
    o.classList.toggle('selected', o.dataset.val === e.estado);
  });
  save();
}

/* ─── ELIMINAR ──────────────────────────────── */
function deleteCurrentEntry() {
  if (!currentId) return;
  if (!confirm('Eliminar este registo?')) return;
  entries = entries.filter(e => e.id !== currentId);
  currentId = null; save(); renderSidebar(); updateStats();
  if (entries.length > 0) loadEntry(entries[0].id);
  else {
    document.getElementById('entry-view').style.display = 'none';
    document.getElementById('empty-state').style.display = 'flex';
  }
  toast('Registo eliminado');
}

/* ─── SIDEBAR ───────────────────────────────── */
function renderSidebar() {
  const list = document.getElementById('entry-list');
  let filtered = entries;
  if (activeFilter !== 'all') filtered = filtered.filter(e => e.type === activeFilter);
  const sv = document.querySelector('.search-box')?.value?.toLowerCase() || '';
  if (sv) filtered = filtered.filter(e =>
    (e.title||'').toLowerCase().includes(sv) ||
    (e.dump||'').toLowerCase().includes(sv) ||
    (e.i1||'').toLowerCase().includes(sv)
  );
  if (!filtered.length) { list.innerHTML = `<div class="sidebar-empty">Nenhum registo encontrado.</div>`; return; }
  const tL = { dump:'Tira tudo fora', reflect:'Reflexão', vitoria:'Vitória', ideia:'Ideia', passos:'Passos' };
  list.innerHTML = filtered.map(e => `
    <div class="entry-card ${e.id===currentId?'active':''}" onclick="loadEntry('${e.id}')">
      <div class="ec-date">${formatDate(e.createdAt)}</div>
      <div class="ec-title">${e.title||'Sem título'}</div>
      <div class="ec-preview">${getPreview(e)}</div>
      <div class="ec-meta">
        <div class="ec-tags">
          <span class="ec-tag tag-${e.type}">${tL[e.type]||e.type}</span>
          ${e.estado?`<span class="ec-tag tag-dump">${e.estado}</span>`:''}
        </div>
        <span class="ec-time">${formatTime(e.createdAt)}</span>
      </div>
    </div>`).join('');
  renderMiniSidebar();
}

function getPreview(e) {
  const t = e.dump||e.r1||e.i1||(e.vitorias?.[0])||(e.passos?.[0]?.text)||'';
  return t ? t.substring(0,60)+(t.length>60?'...':'') : '—';
}
function filterEntries() { renderSidebar(); }
function setFilter(btn, filter) {
  activeFilter = filter;
  document.querySelectorAll('.filter-chip').forEach(c => c.classList.remove('active'));
  btn.classList.add('active');
  renderSidebar();
}

/* ─── STATS ─────────────────────────────────── */
function updateStats() {
  document.getElementById('stat-entries').textContent = entries.length;
  const days = new Set(entries.map(e => new Date(e.createdAt).toDateString())).size;
  document.getElementById('stat-days').textContent = days;
  document.getElementById('stat-vitorias').textContent = entries.filter(e => e.type==='vitoria').length;
  document.getElementById('stat-ideias').textContent   = entries.filter(e => e.type==='ideia').length;
  const m = Math.floor(parseInt(localStorage.getItem('ldf_totalWriting')||'0')/60000);
  document.getElementById('stat-tempo').textContent = m<60 ? m+'m' : Math.floor(m/60)+'h'+(m%60)+'m';
}

/* ─── WRITING TIME TRACKING ─────────────────── */
let indicatorTimer = null; // timer separado para o indicador visual

function trackKeystroke() {
  const now = Date.now();
  if (!writingStartTime) writingStartTime = now;
  sessionKeystrokes++;

  // Se havia uma pausa activa, registar o retorno
  if (pauseStartTime) {
    const pauseDur = now - pauseStartTime;
    const pause = { start: pauseStartTime, end: now, duration: pauseDur };
    sessionPauses.push(pause);
    pauseStartTime = null;

    // Inserir timestamp automático no cursor ao retornar
    insertTimestampAuto(pauseDur);

    // Registar no log do registo actual
    logPauseToEntry(pause);
  }

  lastKeystrokeTime = now;

  // Timer da pausa (2s após última tecla → inicia pausa)
  clearTimeout(pauseTimer);
  pauseTimer = setTimeout(() => {
    pauseStartTime = Date.now();
  }, PAUSE_THRESHOLD);

  // Auto-foco: 10s de escrita contínua → entra em modo foco
  if (!focusMode) {
    clearTimeout(autoFocusTimer);
    autoFocusTimer = setTimeout(() => {
      if (!focusMode) enterFocus();
    }, AUTO_FOCUS_DELAY);
  }

  // Acumular tempo de escrita activa (1 tick por keystroke, max 2s)
  const totalMs = parseInt(localStorage.getItem('ldf_totalWriting')||'0') + Math.min(2000, now - (lastKeystrokeTime||now));
  localStorage.setItem('ldf_totalWriting', totalMs);
  updateStats();
}

function logPauseToEntry(pause) {
  if (!currentId) return;
  const e = entries.find(x => x.id === currentId);
  if (!e) return;
  if (!e.pauseLog) e.pauseLog = [];
  e.pauseLog.push(pause);
  save();
  renderPauseLog();
}

function renderPauseLog() {
  const container = document.getElementById('pause-log-list');
  if (!container) return;
  const e = entries.find(x => x.id === currentId);
  const log = e?.pauseLog || [];
  if (!log.length) {
    container.innerHTML = '<div class="pause-log-empty">Nenhuma pausa registada ainda.</div>';
    return;
  }
  container.innerHTML = log.map((p, i) => `
    <div class="pause-log-item">
      <span class="pli-num">${i+1}</span>
      <span class="pli-time">${formatTime(p.start)}</span>
      <span class="pli-arrow">→</span>
      <span class="pli-time">${formatTime(p.end)}</span>
      <span class="pli-dur">${formatDuration(p.duration)}</span>
    </div>`).join('');
}

function insertTimestampAuto(pauseDuration) {
  // Guardar timestamp no pauseLog do registo — NÃO inserir no textarea
  // O timestamp aparece apenas no documento exportado para IA
  if (!currentId) return;
  const e = entries.find(x => x.id === currentId);
  if (!e) return;
  const now = new Date();
  const hms = now.toLocaleTimeString('pt', { hour:'2-digit', minute:'2-digit', second:'2-digit' });
  // Já gravado pelo logPauseToEntry — apenas enriquecer com o timestamp formatado
  if (!e.pauseLog) e.pauseLog = [];
  const last = e.pauseLog[e.pauseLog.length - 1];
  if (last && !last.ts) last.ts = hms;
  save();
}

function showAtsBanner() {} // removido — timestamps silenciosos

function updateWritingIndicator() {} // removido — sem feedback visual de escrita

function updateWritingBanner() {} // removido

/* ─── TEMA ──────────────────────────────────── */
function toggleTheme() {
  const html = document.documentElement;
  const isDark = html.getAttribute('data-theme') === 'dark';
  html.setAttribute('data-theme', isDark ? 'light' : 'dark');
  localStorage.setItem('ldf_theme', isDark ? 'light' : 'dark');
}

/* ─── PERFIL ────────────────────────────────── */
function loadProfile() {
  if (profile.nome) {
    const ini = profile.nome.split(' ').map(w=>w[0]).join('').toUpperCase().slice(0,2);
    const pi = document.getElementById('profile-initials');
    const pa = document.getElementById('pm-avatar-initials');
    if (pi) pi.textContent = ini;
    if (pa) pa.textContent = ini;
    const pn = document.getElementById('pm-nome'); if (pn) pn.value = profile.nome || '';
    const pp = document.getElementById('pm-papel'); if (pp) pp.value = profile.papel || '';
    const pj = document.getElementById('pm-projeto'); if (pj) pj.value = profile.projeto || '';
    if (profile.avatar) setAvatarImg(profile.avatar);
  }
  // Actualizar topbar com nome + papel
  const nameEl = document.getElementById('topbar-name');
  const roleEl = document.getElementById('topbar-role');
  if (nameEl) nameEl.textContent = profile.nome || 'Diário do Fundador';
  if (roleEl) roleEl.textContent = profile.papel ? profile.papel : '';
}

function updateProfilePreview() {
  const nome = document.getElementById('pm-nome').value;
  const ini = nome ? nome.split(' ').map(w=>w[0]).join('').toUpperCase().slice(0,2) : '?';
  document.getElementById('pm-avatar-initials').textContent = ini;
}

function handleAvatarUpload(input) {
  const file = input.files[0];
  if (!file) return;
  const reader = new FileReader();
  reader.onload = e => { profile.avatar = e.target.result; setAvatarImg(e.target.result); };
  reader.readAsDataURL(file);
}

function setAvatarImg(src) {
  ['profile-btn','pm-avatar-preview'].forEach(id => {
    const el = document.getElementById(id);
    if (el) el.innerHTML = `<img src="${src}" alt="avatar">`;
  });
}

function saveProfile() {
  profile.nome    = document.getElementById('pm-nome').value;
  profile.papel   = document.getElementById('pm-papel').value;
  profile.projeto = document.getElementById('pm-projeto')?.value || '';
  localStorage.setItem('ldf_profile', JSON.stringify(profile));
  loadProfile();
  if (isMobile()) mUpdateHeader();
  closeModal('modal-profile');
  toast('Perfil guardado', 'success');
}

/* ─── ONBOARDING ────────────────────────────── */
function showOnboarding() { document.getElementById('onboarding').style.display = 'flex'; }
function nextObStep(step) {
  document.querySelectorAll('.ob-step').forEach(s => s.classList.remove('active'));
  document.getElementById('ob'+step).classList.add('active');
}
function finishOnboarding() {
  document.getElementById('onboarding').style.display = 'none';
  localStorage.setItem('ldf_onboarded','1');
  openModal('modal-profile');
}

/* ─── TOURS CONTEXTUAIS (Driver.js) ─────────── */
const TOUR_KEYS = {
  tipos:     'ldf_tour_tipos',
  export:    'ldf_tour_export',
  foco:      'ldf_tour_foco',
  matriz:    'ldf_tour_matriz',
  lembretes: 'ldf_tour_lembretes',
};

function tourDone(key) {
  return !!localStorage.getItem(TOUR_KEYS[key]);
}
function markTourDone(key) {
  localStorage.setItem(TOUR_KEYS[key], '1');
}

function makeDriver() {
  return new window.driver.js.driver({
    animate: true,
    smoothScroll: true,
    overlayColor: 'rgba(0,0,0,0.72)',
    stagePadding: 6,
    stageRadius: 10,
    popoverClass: 'ldf-popover',
    nextBtnText: 'Próximo →',
    prevBtnText: '← Anterior',
    doneBtnText: 'Entendido ✦',
    showProgress: false,
  });
}

/* Tour: tipos de registo — dispara no 1º registo criado */
function tourTipos() {
  if (tourDone('tipos')) return;
  markTourDone('tipos');
  setTimeout(() => {
    const d = makeDriver();
    d.setSteps([
      {
        element: '.type-tabs',
        popover: {
          title: '5 tipos de registo',
          description: 'Cada tipo estrutura o teu pensamento de forma diferente. <strong>Tira tudo fora</strong> é o ponto de partida — descarrega a mente sem filtro. Depois podes reflectir, registar vitórias, capturar ideias ou planear próximos passos.',
          side: 'bottom', align: 'start',
        }
      },
      {
        element: '.estado-strip',
        popover: {
          title: 'Estado de energia',
          description: 'Marca como te sentes agora. Este dado vai para a exportação — a IA consegue correlacionar o teu estado com a qualidade das decisões ao longo do tempo.',
          side: 'bottom', align: 'start',
        }
      },
    ]);
    d.drive();
  }, 600);
}

/* Tour: exportar — dispara na 1ª abertura do modal */
function tourExport() {
  if (tourDone('export')) return;
  markTourDone('export');
  setTimeout(() => {
    const d = makeDriver();
    d.setSteps([
      {
        element: '.export-selector',
        popover: {
          title: 'Selecciona o contexto',
          description: 'Todos os registos estão seleccionados por defeito. Desmarca os que não quer incluir. Quanto mais contexto deres à IA, melhores as análises.',
          side: 'right', align: 'start',
        }
      },
      {
        element: '.export-right',
        popover: {
          title: 'Documento estruturado para IA',
          description: 'O documento gerado inclui metadados de sessão, estado de energia, tipo de pensamento e padrões de pausa — tudo o que a IA precisa para te ajudar a ver padrões que a mente não vê.',
          side: 'left', align: 'start',
        }
      },
      {
        element: '.modal-actions .btn-primary',
        popover: {
          title: 'Copia e cola na IA',
          description: 'Copia o documento e cola directamente no ChatGPT, Claude ou qualquer outra IA. Pede análise de padrões, identificação de bloqueios, ou próximos passos com base no teu histórico.',
          side: 'top', align: 'end',
        }
      },
    ]);
    d.drive();
  }, 400);
}

/* Tour: modo foco — dispara na 1ª entrada */
function tourFoco() {
  if (tourDone('foco')) return;
  markTourDone('foco');
  setTimeout(() => {
    const d = makeDriver();
    d.setSteps([
      {
        popover: {
          title: '◎ Modo Foco activado',
          description: 'Tudo desapareceu — só o texto. Activa automaticamente após 10 segundos de escrita contínua, ou com duplo clique na área de escrita.<br><br>Para sair: <strong>duplo clique</strong> ou tecla <strong>Esc</strong>.',
          side: 'over',
        }
      },
    ]);
    d.drive();
  }, 300);
}

/* Tour: matriz Eisenhower — dispara ao mudar para vista matriz */
function tourMatriz() {
  if (tourDone('matriz')) return;
  markTourDone('matriz');
  setTimeout(() => {
    const d = makeDriver();
    d.setSteps([
      {
        element: '.eisenhower-grid',
        popover: {
          title: 'Matriz Eisenhower',
          description: 'Organiza os teus próximos passos por urgência e importância. <strong>Arrasta</strong> os cartões entre quadrantes para re-priorizar.',
          side: 'top', align: 'center',
        }
      },
      {
        element: '.e-quadrant.q1',
        popover: {
          title: 'Q1 · Faz agora',
          description: 'Urgente e importante. São os incêndios do dia — resolve primeiro, mas analisa porque continuam a aparecer.',
          side: 'right',
        }
      },
      {
        element: '.e-quadrant.q2',
        popover: {
          title: 'Q2 · Planeia',
          description: 'Importante mas não urgente. É onde o crescimento real acontece. Protege este quadrante — é o mais valioso para um fundador.',
          side: 'left',
        }
      },
    ]);
    d.drive();
  }, 400);
}

/* Tour: lembretes — dispara na 1ª abertura do modal */
function tourLembretes() {
  if (tourDone('lembretes')) return;
  markTourDone('lembretes');
  setTimeout(() => {
    const d = makeDriver();
    d.setSteps([
      {
        element: '#modal-reminders .modal',
        popover: {
          title: '🔔 Lembretes periódicos',
          description: 'À medida que o teu projecto cresce, manter contexto de tudo torna-se cognitivamente desgastante. Define os elementos críticos que precisas de verificar regularmente — o app lembra-te automaticamente.',
          side: 'left', align: 'start',
        }
      },
      {
        element: '.reminder-interval-row',
        popover: {
          title: 'Intervalo adaptado ao teu ritmo',
          description: 'Com mudanças rápidas no teu projecto, 15 minutos garante que te manténs actualizado sem interromper o fluxo de trabalho.',
          side: 'bottom',
        }
      },
    ]);
    d.drive();
  }, 500);
}
function openExport() {
  // Seleccionar todos por defeito
  selectedEntryIds = new Set(entries.map(e => e.id));
  renderExportEntryList();
  generateExportPreview();
  openModal('modal-export');
  tourExport();
}

function setExportTab() {} // removido — formato único

function renderExportEntryList() {
  const list = document.getElementById('export-entry-list');
  if (!list) return;
  const tL = { dump:'Tira tudo fora', reflect:'Reflexão', vitoria:'Vitória', ideia:'Ideia', passos:'Passos' };
  list.innerHTML = entries.map(e => `
    <label class="export-entry-item ${selectedEntryIds.has(e.id) ? 'selected' : ''}">
      <input type="checkbox" class="export-entry-cb" value="${e.id}"
        ${selectedEntryIds.has(e.id) ? 'checked' : ''}
        onchange="toggleExportEntry('${e.id}', this.checked)">
      <div class="export-entry-info">
        <span class="export-entry-title">${e.title || 'Sem título'}</span>
        <span class="export-entry-meta">
          <span class="ec-tag tag-${e.type}">${tL[e.type]||e.type}</span>
          <span class="export-entry-date">${formatDate(e.createdAt)}</span>
        </span>
      </div>
    </label>`).join('');
  updateSelAllBtn();
}

function toggleExportEntry(id, checked) {
  if (checked) selectedEntryIds.add(id);
  else selectedEntryIds.delete(id);
  document.getElementById('export-entry-list')?.querySelectorAll('.export-entry-item').forEach(label => {
    label.classList.toggle('selected', label.querySelector('input')?.checked);
  });
  updateSelAllBtn();
  generateExportPreview();
}

function toggleSelectAllEntries() {
  const allSelected = entries.length > 0 && entries.every(e => selectedEntryIds.has(e.id));
  if (allSelected) selectedEntryIds.clear();
  else entries.forEach(e => selectedEntryIds.add(e.id));
  renderExportEntryList();
  generateExportPreview();
}

function updateSelAllBtn() {
  const btn = document.getElementById('sel-all-btn');
  if (!btn) return;
  const allSelected = entries.length > 0 && entries.every(e => selectedEntryIds.has(e.id));
  btn.textContent = allSelected ? 'Desseleccionar todos' : 'Seleccionar todos';
}

function setExportQtyAll() {} // mantido por compatibilidade

function generateExportPreview() {
  const preview = document.getElementById('export-preview');
  const metaPanel = document.getElementById('export-meta-panel');
  if (!preview) return;

  const toExport = entries.filter(e => selectedEntryIds.has(e.id));

  if (!toExport.length) {
    preview.textContent = 'Nenhum registo seleccionado.';
    if (metaPanel) metaPanel.style.display = 'none';
    return;
  }

  // Sempre formato rico — documento único com todos os registos seleccionados
  preview.textContent = generateRichDocument(toExport);
  if (metaPanel) metaPanel.style.display = 'none';
}

function generateMetaPanel() { return ''; } // removido — sem painel separado

/* Documento único rico para IA — todos os registos seleccionados */
function generateRichDocument(entries_arr) {
  const sep  = '═'.repeat(60);
  const sep2 = '─'.repeat(60);
  const now  = Date.now();

  const lines = [
    sep,
    '# Diário do Fundador',
    '# Formato Rico para Análise por IA · v5.0',
    sep, '',
    '## INSTRUÇÕES PARA A IA',
    'Diário de um fundador em tempo real. Cada registo inclui metadados de sessão,',
    'estado de energia, tipo de pensamento e conteúdo estruturado.',
    'Timestamps [HH:MM:SS] no texto marcam retomas após pausas — revelam padrão cognitivo.',
    '', sep2,
    '## PERFIL DO FUNDADOR', sep2,
    `Nome:     ${profile.nome || '—'}`,
    `Papel:    ${profile.papel || '—'}`,
    `Projecto: ${profile.projeto || '—'}`,
    '', sep2,
    `## DIÁRIO · ${entries_arr.length} registo(s) · Exportado ${formatDateTime(now)}`,
    sep2, '',
  ];

  entries_arr.forEach((e, i) => {
    lines.push(...generateRichEntryBlock(e, i + 1, entries_arr.length));
    lines.push('');
  });

  lines.push(sep, '## FIM DO DIÁRIO', sep);
  return lines.join('\n');
}

/* Bloco de um único registo dentro do documento */
function generateRichEntryBlock(e, num, total) {
  const sep2 = '─'.repeat(60);
  const lines = [
    `### REGISTO ${num}/${total}  ·  [${e.type.toUpperCase()}]  ·  ${formatDateTime(e.createdAt)}`,
    sep2,
    `Título:         ${e.title || 'Sem título'}`,
    `Estado energia: ${e.estado || '—'}`,
    `Actualizado:    ${formatDateTime(e.updatedAt)}`,
  ];

  // Metadados de pausa do próprio registo (gravados no pauseLog)
  const pauseLog = e.pauseLog || [];
  if (pauseLog.length) {
    const totalPauseMs = pauseLog.reduce((s, p) => s + p.duration, 0);
    lines.push(`Pausas:         ${pauseLog.length} · Tempo em pausa: ${formatDuration(totalPauseMs)}`);
    lines.push('Padrão de pausas:');
    pauseLog.forEach((p, i) => {
      const ts = p.ts ? `[${p.ts}]` : `[${formatTime(p.end)}]`;
      lines.push(`  Pausa ${i+1}: ${ts} · duração ${formatDuration(p.duration)}`);
    });
  }

  lines.push('');

  if (e.type === 'dump') {
    if (e.dump)    lines.push('TIRA TUDO FORA', e.dump, '');
    if (e.context) lines.push('CONTEXTO', e.context, '');
  } else if (e.type === 'reflect') {
    lines.push('REFLEXÃO');
    if (e.r1) lines.push('', 'O que fiz que me aproximou:', e.r1);
    if (e.r2) lines.push('', 'Decisão e raciocínio:', e.r2);
    if (e.r3) lines.push('', 'Observação de fora:', e.r3);
    if (e.r4) lines.push('', 'O que estou a evitar:', e.r4);
    lines.push('');
  } else if (e.type === 'vitoria') {
    if (e.vitorias?.length)     lines.push('VITÓRIAS', ...e.vitorias.map((v,i)=>`  ${i+1}. ${v}`), '');
    if (e.aprendizados?.length) lines.push('APRENDIZADOS', ...e.aprendizados.map((a,i)=>`  ${i+1}. ${a}`), '');
    if (e.diferente)            lines.push('O QUE FARIA DIFERENTE', e.diferente, '');
  } else if (e.type === 'ideia') {
    lines.push('IDEIA');
    if (e.i1) lines.push('', 'A ideia:', e.i1);
    if (e.i2) lines.push('', 'Problema e público:', e.i2);
    if (e.i3) lines.push('', 'Origem:', e.i3);
    if (e.i4) lines.push('', 'Hipóteses:', e.i4);
    if (e.i5) lines.push('', 'Próximo passo:', e.i5);
    lines.push('');
  } else if (e.type === 'passos') {
    if (e.passos?.length) {
      const byQ = { q1:[],q2:[],q3:[],q4:[],'':[]} ;
      e.passos.forEach(p=>(byQ[p.quadrant||'']||byQ['']).push(p));
      lines.push('PRÓXIMOS PASSOS');
      Object.entries(byQ).forEach(([q,ps])=>{
        if(!ps.length) return;
        lines.push('', `  [${q?Q_CONFIG[q].label:'Sem prioridade'}]`);
        ps.forEach(p=>lines.push(`    ${p.done?'✓':'○'} ${p.text}${p.horizonte?' · '+H_CONFIG[p.horizonte].label:''}`));
      });
      lines.push('');
    }
    if (e.pWhy)   lines.push('RACIOCÍNIO', e.pWhy, '');
    if (e.pBlock) lines.push('O QUE PODE IMPEDIR', e.pBlock, '');
  }

  return lines;
}

function generateRichText(e, allEntries) {
  // Mantido para compatibilidade — delega para o novo sistema
  if (!e) return '';
  return generateRichDocument(allEntries?.length ? allEntries : [e]);
}

function generateEntryText(e) {
  if (!e) return '';
  const pLine = profile.nome ? `Fundador: ${profile.nome}${profile.papel?' · '+profile.papel:''}` : '';
  const lines = [
    'Diário do Fundador', '═'.repeat(50),
    ...(pLine?[pLine]:[]),
    `Data: ${formatDateTime(e.createdAt)}`,
    `Tipo: ${e.type.toUpperCase()}`,
    `Estado de energia: ${e.estado||'—'}`,
    `Título: ${e.title||'Sem título'}`,
    '─'.repeat(50),
  ];
  if (e.type==='dump') {
    lines.push(`\nTIRA TUDO FORA\n${e.dump||'—'}`);
    if (e.context) lines.push(`\nCONTEXTO\n${e.context}`);
  } else if (e.type==='reflect') {
    lines.push('\nREFLEXÃO');
    if (e.r1) lines.push(`\nO que fiz que me aproximou:\n${e.r1}`);
    if (e.r2) lines.push(`\nDecisão e raciocínio:\n${e.r2}`);
    if (e.r3) lines.push(`\nObservação de fora:\n${e.r3}`);
    if (e.r4) lines.push(`\nO que estou a evitar:\n${e.r4}`);
  } else if (e.type==='vitoria') {
    if (e.vitorias?.length)    lines.push(`\nVITÓRIAS\n${e.vitorias.map((v,i)=>`${i+1}. ${v}`).join('\n')}`);
    if (e.aprendizados?.length) lines.push(`\nAPRENDIZADOS\n${e.aprendizados.map((a,i)=>`${i+1}. ${a}`).join('\n')}`);
    if (e.diferente)            lines.push(`\nO QUE FARIA DIFERENTE\n${e.diferente}`);
  } else if (e.type==='ideia') {
    lines.push('\nIDEIA');
    if (e.i1) lines.push(`\nA ideia:\n${e.i1}`);
    if (e.i2) lines.push(`\nProblema e público:\n${e.i2}`);
    if (e.i3) lines.push(`\nOrigem:\n${e.i3}`);
    if (e.i4) lines.push(`\nHipóteses:\n${e.i4}`);
    if (e.i5) lines.push(`\nPróximo passo:\n${e.i5}`);
  } else if (e.type==='passos') {
    if (e.passos?.length) {
      const byQ = { q1:[], q2:[], q3:[], q4:[], '':[] };
      e.passos.forEach(p => (byQ[p.quadrant||'']||byQ['']).push(p));
      lines.push('\nPRÓXIMOS PASSOS');
      Object.entries(byQ).forEach(([q, ps]) => {
        if (!ps.length) return;
        const label = q ? Q_CONFIG[q].label : 'Sem prioridade';
        lines.push(`\n[${label}]`);
        ps.forEach(p => {
          const h = p.horizonte ? ` · ${H_CONFIG[p.horizonte].label}` : '';
          lines.push(`  ${p.done?'✓':'○'} ${p.text}${h}`);
        });
      });
    }
    if (e.pWhy)  lines.push(`\nRACIOCÍNIO\n${e.pWhy}`);
    if (e.pBlock) lines.push(`\nO QUE PODE IMPEDIR\n${e.pBlock}`);
  }
  lines.push(`\n${'═'.repeat(50)}`);
  return lines.join('\n');
}

function generateAllText(arr) { return arr.map(generateEntryText).join('\n\n\n'); }
function generateSummaryText(arr) {
  const lines = ['RESUMO — DIÁRIO DO FUNDADOR', `Gerado: ${formatDateTime(Date.now())}`, `Total: ${arr.length} registos`, '═'.repeat(50), ''];
  arr.forEach((e,i) => {
    lines.push(`${i+1}. [${e.type.toUpperCase()}] ${e.title||'Sem título'} — ${formatDate(e.createdAt)}`);
    const p = getPreview(e); if (p&&p!=='—') lines.push(`   ${p}`);
    lines.push('');
  });
  return lines.join('\n');
}
function copyExport() {
  navigator.clipboard.writeText(document.getElementById('export-preview').textContent)
    .then(() => toast('Copiado!','success'));
}

/* ─── HELPERS ───────────────────────────────── */
function uuid()    { return Date.now().toString(36) + Math.random().toString(36).slice(2); }
function save()    { localStorage.setItem('ldf_entries', JSON.stringify(entries)); }
function formatDate(ts)     { return new Date(ts).toLocaleDateString('pt',{day:'2-digit',month:'short',year:'numeric'}); }
function formatDateTime(ts) { return new Date(ts).toLocaleString('pt',{day:'2-digit',month:'short',year:'numeric',hour:'2-digit',minute:'2-digit'}); }
function formatTime(ts)     { return new Date(ts).toLocaleTimeString('pt',{hour:'2-digit',minute:'2-digit'}); }
function formatDuration(ms) { const s=Math.floor(ms/1000); if(s<60) return `${s}s`; const m=Math.floor(s/60); if(m<60) return `${m}m ${s%60}s`; return `${Math.floor(m/60)}h ${m%60}m`; }
function autoResize(el) { if(!el) return; el.style.height='auto'; el.style.height=el.scrollHeight+'px'; }
function openModal(id)  { const el=document.getElementById(id); el.classList.add('open'); el.addEventListener('click',e=>{if(e.target===el)closeModal(id);},{once:true}); }
function closeModal(id) { document.getElementById(id).classList.remove('open'); }
function toast(msg, type='') {
  const t=document.getElementById('toast'); t.textContent=msg; t.className=`show ${type}`;
  clearTimeout(t._t); t._t=setTimeout(()=>t.className='',2400);
}

/* ─── ATALHOS DE TECLADO ────────────────────── */
document.addEventListener('keydown', e => {
  if (e.key==='Escape') {
    if (focusMode) { exitFocus(); return; }
    ['modal-export','modal-profile'].forEach(closeModal);
  }
  if ((e.metaKey||e.ctrlKey) && e.key==='n') { e.preventDefault(); newEntry(); }
});

/* ─── SISTEMA DE LEMBRETES ──────────────────── */
function startReminderSystem() {
  stopReminderSystem();
  if (!remindersConfig.active || !remindersConfig.items.length) return;
  const ms = remindersConfig.intervalMin * 60 * 1000;
  reminderSecondsLeft = remindersConfig.intervalMin * 60;
  startReminderCountdown();
  reminderTimer = setTimeout(function tick() {
    fireReminder();
    reminderSecondsLeft = remindersConfig.intervalMin * 60;
    startReminderCountdown();
    reminderTimer = setTimeout(tick, ms);
  }, ms);
}

function stopReminderSystem() {
  clearTimeout(reminderTimer);
  clearInterval(reminderCountdown);
  reminderTimer = null;
  reminderCountdown = null;
}

function startReminderCountdown() {
  clearInterval(reminderCountdown);
  reminderCountdown = setInterval(() => {
    reminderSecondsLeft = Math.max(0, reminderSecondsLeft - 1);
    updateReminderTimerDisplay();
  }, 1000);
}

function updateReminderTimerDisplay() {
  const el = document.getElementById('rb-timer');
  if (!el) return;
  const m = Math.floor(reminderSecondsLeft / 60);
  const s = reminderSecondsLeft % 60;
  el.textContent = `${String(m).padStart(2,'0')}:${String(s).padStart(2,'0')}`;
}

function fireReminder() {
  const items = remindersConfig.items.filter(i => i.trim());
  if (!items.length) return;
  reminderCurrentIndex = (reminderCurrentIndex + 1) % items.length;
  const item = items[reminderCurrentIndex];
  const el = document.getElementById('rb-text');
  const banner = document.getElementById('reminder-banner');
  if (el) el.textContent = item;
  if (banner) {
    banner.style.display = 'block';
    // pequena animação
    banner.classList.remove('rb-in');
    void banner.offsetWidth;
    banner.classList.add('rb-in');
  }
  updateReminderTimerDisplay();
}

function dismissReminder() {
  const banner = document.getElementById('reminder-banner');
  if (banner) banner.style.display = 'none';
}

function snoozeReminder() {
  dismissReminder();
  reminderSecondsLeft += 5 * 60;
  updateReminderTimerDisplay();
  toast('Lembrete adiado 5 minutos');
}

function updateReminderTopbarBtn() {
  const btn = document.getElementById('reminder-topbar-btn');
  if (!btn) return;
  btn.style.opacity = remindersConfig.active ? '1' : '0.45';
  btn.title = remindersConfig.active
    ? `Lembretes activos · a cada ${remindersConfig.intervalMin}m`
    : 'Lembretes (inactivos)';
}

/* Modal de lembretes */
function openRemindersModal() {
  reminderTempItems = [...remindersConfig.items];
  renderReminderModal();
  openModal('modal-reminders');
}

function renderReminderModal() {
  // estado activo
  const btn = document.getElementById('reminder-toggle-btn');
  const state = document.getElementById('reminder-toggle-state');
  if (btn && state) {
    state.textContent = remindersConfig.active ? 'ON' : 'OFF';
    btn.classList.toggle('on', remindersConfig.active);
  }
  // intervalo
  document.querySelectorAll('.ri-btn').forEach(b => {
    b.classList.toggle('active', parseInt(b.textContent) === remindersConfig.intervalMin ||
      (b.textContent === '1h' && remindersConfig.intervalMin === 60));
  });
  // lista
  const list = document.getElementById('reminder-items-list');
  if (!list) return;
  list.innerHTML = '';
  reminderTempItems.forEach((item, i) => {
    const div = document.createElement('div');
    div.className = 'reminder-item-row';
    div.innerHTML = `
      <span class="reminder-item-num">${i+1}</span>
      <input class="pm-input reminder-item-input" type="text" value="${item.replace(/"/g,'&quot;')}"
        oninput="reminderTempItems[${i}]=this.value" placeholder="Ex: Estudos de caso...">
      <button class="passo-del" onclick="removeReminderItem(${i})">×</button>`;
    list.appendChild(div);
  });
}

function toggleReminders() {
  remindersConfig.active = !remindersConfig.active;
  renderReminderModal();
}

function setReminderInterval(btn, min) {
  remindersConfig.intervalMin = min;
  document.querySelectorAll('.ri-btn').forEach(b => b.classList.remove('active'));
  btn.classList.add('active');
}

function addReminderItem() {
  reminderTempItems.push('');
  renderReminderModal();
  // foco no último input
  setTimeout(() => {
    const inputs = document.querySelectorAll('.reminder-item-input');
    if (inputs.length) inputs[inputs.length-1].focus();
  }, 50);
}

function removeReminderItem(i) {
  reminderTempItems.splice(i, 1);
  renderReminderModal();
}

function saveReminders() {
  remindersConfig.items = reminderTempItems.filter(i => i.trim());
  localStorage.setItem('ldf_reminders', JSON.stringify(remindersConfig));
  closeModal('modal-reminders');
  updateReminderTopbarBtn();
  if (remindersConfig.active) {
    startReminderSystem();
    toast('Lembretes activados ✓', 'success');
  } else {
    stopReminderSystem();
    dismissReminder();
    toast('Lembretes desactivados');
  }
}

/* ─── MOBILE DRAWER (legacy stubs) ─────────── */
function openMobileDrawer()  { }
function closeMobileDrawer() { }

/* ═══════ MOBILE UI ══════════════════════════ */
let mCurrentId = null, mActiveFilter = 'all', mMetaOpen = false;
let mSelectedIds = new Set(), mSearchQuery = '';
const mTypeLabels = { dump:'Tira tudo fora', reflect:'Reflexão', vitoria:'Vitória', ideia:'Ideia', passos:'Passos' };

function mInit() {
  if (!isMobile()) return;
  document.getElementById('m-app').style.display = 'flex';
  mUpdateHeader();
  if (entries.length > 0) mLoadEntry(entries[0].id);
  mGoTo('write');
  mRenderList();
  mSelectedIds = new Set(entries.map(e => e.id));
}

function mGoTo(screen) {
  document.querySelectorAll('.m-screen').forEach(s => s.classList.remove('m-screen-active'));
  document.getElementById('m-' + screen).classList.add('m-screen-active');
  document.querySelectorAll('.m-nav-btn').forEach(b => b.classList.remove('m-nav-active'));
  const btn = document.getElementById('m-nav-' + screen);
  if (btn) btn.classList.add('m-nav-active');
  if (screen === 'list')   mRenderList();
  if (screen === 'export') mRenderExport();
}

function mNewEntry() {
  const e = {
    id: uuid(), createdAt: Date.now(), updatedAt: Date.now(),
    title: '', type: 'dump', estado: '',
    dump: '', context: '', r1:'',r2:'',r3:'',r4:'',
    vitorias:[], aprendizados:[], diferente:'',
    i1:'',i2:'',i3:'',i4:'',i5:'',
    passos:[], pWhy:'', pBlock:'',
    writingLog:[], pauseLog:[],
  };
  entries.unshift(e);
  save();
  mLoadEntry(e.id);
  mGoTo('write');
  setTimeout(() => document.getElementById('m-title')?.focus(), 150);
  if (entries.length === 1) tourTipos();
}

function mLoadEntry(id) {
  const e = entries.find(x => x.id === id);
  if (!e) return;
  mCurrentId = id; currentId = id;
  document.getElementById('m-empty').style.display = 'none';
  document.getElementById('m-editor').style.display = 'flex';
  document.getElementById('m-delete-btn').style.display = '';
  const titleEl = document.getElementById('m-title');
  titleEl.value = e.title || '';
  mAutoResize(titleEl);
  document.getElementById('m-entry-date').textContent = formatDateTime(e.createdAt);
  document.querySelectorAll('.m-type-chip').forEach(c => {
    c.className = 'm-type-chip';
    if (c.dataset.type === e.type) c.classList.add('active-' + e.type);
  });
  mRenderContent(e);
  document.querySelectorAll('.m-estado-btn').forEach(b => {
    b.classList.toggle('selected', b.dataset.val === e.estado);
  });
  mUpdateHeader();
}

function mRenderContent(e) {
  const c = document.getElementById('m-content');
  c.innerHTML = SECTIONS[e.type]?.() || '';
  if (e.type === 'dump') { mSetVal('s-dump', e.dump); mSetVal('s-context', e.context); }
  else if (e.type === 'reflect') { mSetVal('s-r1',e.r1);mSetVal('s-r2',e.r2);mSetVal('s-r3',e.r3);mSetVal('s-r4',e.r4); }
  else if (e.type === 'vitoria') { renderMomentos('vitorias-list',e.vitorias||[],'vitoria'); renderMomentos('aprendizados-list',e.aprendizados||[],'aprendizado'); mSetVal('s-diferente',e.diferente); }
  else if (e.type === 'ideia') { mSetVal('s-i1',e.i1);mSetVal('s-i2',e.i2);mSetVal('s-i3',e.i3);mSetVal('s-i4',e.i4);mSetVal('s-i5',e.i5); }
  else if (e.type === 'passos') { mSetVal('s-p-why',e.pWhy);mSetVal('s-p-block',e.pBlock); applyPassosView(); }
  c.querySelectorAll('textarea').forEach(t => {
    mAutoResize(t);
    t.addEventListener('input', () => { mAutoResize(t); mSave(); trackKeystroke(); });
  });
}

function mSetVal(id, v) { const el=document.getElementById(id); if(el){el.value=v||'';mAutoResize(el);} }
function mAutoResize(el) { if(!el)return; el.style.height='auto'; el.style.height=el.scrollHeight+'px'; }

function mSaveTitle() {
  if (!mCurrentId) return;
  const e = entries.find(x => x.id === mCurrentId);
  if (!e) return;
  e.title = document.getElementById('m-title').value||'';
  e.updatedAt = Date.now(); save();
}

function mSave() {
  if (!mCurrentId) return;
  const e = entries.find(x => x.id === mCurrentId);
  if (!e) return;
  e.updatedAt = Date.now();
  if (e.type==='dump')    { e.dump=val('s-dump'); e.context=val('s-context'); }
  if (e.type==='reflect') { e.r1=val('s-r1');e.r2=val('s-r2');e.r3=val('s-r3');e.r4=val('s-r4'); }
  if (e.type==='vitoria') { e.diferente=val('s-diferente'); }
  if (e.type==='ideia')   { e.i1=val('s-i1');e.i2=val('s-i2');e.i3=val('s-i3');e.i4=val('s-i4');e.i5=val('s-i5'); }
  if (e.type==='passos')  { e.pWhy=val('s-p-why');e.pBlock=val('s-p-block'); }
  save();
}

function mSetType(chip) {
  if (!mCurrentId) return;
  const e = entries.find(x => x.id === mCurrentId);
  if (!e) return;
  e.type = chip.dataset.type;
  document.querySelectorAll('.m-type-chip').forEach(c => { c.className='m-type-chip'; if(c.dataset.type===e.type)c.classList.add('active-'+e.type); });
  mRenderContent(e); save();
}

function mSetEstado(btn) {
  if (!mCurrentId) return;
  const e = entries.find(x => x.id === mCurrentId);
  if (!e) return;
  e.estado = e.estado === btn.dataset.val ? '' : btn.dataset.val;
  document.querySelectorAll('.m-estado-btn').forEach(b => b.classList.toggle('selected', b.dataset.val === e.estado));
  save();
}

function mToggleMeta() {
  mMetaOpen = !mMetaOpen;
  document.getElementById('m-meta-body').classList.toggle('open', mMetaOpen);
  document.getElementById('m-meta-toggle-label').textContent = mMetaOpen ? 'Estado de energia ▴' : 'Estado de energia ▾';
}

function mDeleteEntry() {
  if (!mCurrentId) return;
  if (!confirm('Eliminar este registo?')) return;
  entries = entries.filter(e => e.id !== mCurrentId);
  mCurrentId = null; currentId = null; save();
  if (entries.length > 0) { mLoadEntry(entries[0].id); }
  else { document.getElementById('m-empty').style.display=''; document.getElementById('m-editor').style.display='none'; document.getElementById('m-delete-btn').style.display='none'; }
  toast('Registo eliminado');
}

function mUpdateHeader() {
  const el = document.getElementById('m-avatar-display');
  if (!el) return;
  if (profile.avatar) el.innerHTML = `<img src="${profile.avatar}" style="width:100%;height:100%;object-fit:cover;border-radius:50%">`;
  else if (profile.nome) el.textContent = profile.nome.split(' ').map(w=>w[0]).join('').substring(0,2).toUpperCase();
  else el.textContent = '✦';
}

function mOpenSettings() { openModal('modal-profile'); }

function mRenderList() {
  const list = document.getElementById('m-entry-list');
  const stats = document.getElementById('m-stats-row');
  let filtered = entries;
  if (mActiveFilter !== 'all') filtered = filtered.filter(e => e.type === mActiveFilter);
  if (mSearchQuery) { const q=mSearchQuery.toLowerCase(); filtered=filtered.filter(e=>(e.title||'').toLowerCase().includes(q)||(e.dump||'').toLowerCase().includes(q)); }
  if (stats) stats.textContent = `${entries.length} registos · ${new Set(entries.map(e=>new Date(e.createdAt).toDateString())).size} dias`;
  if (!filtered.length) { list.innerHTML='<div class="m-list-empty">Nenhum registo encontrado.</div>'; return; }
  list.innerHTML = filtered.map(e => `
    <div class="m-entry-card ${e.id===mCurrentId?'m-active':''}" onclick="mSelectEntry('${e.id}')">
      <div class="m-card-top"><div class="m-card-title">${e.title||'Sem título'}</div><div class="m-card-time">${formatTime(e.createdAt)}</div></div>
      <div class="m-card-preview">${getPreview(e)||'—'}</div>
      <div class="m-card-footer"><span class="m-card-tag m-tag-${e.type}">${mTypeLabels[e.type]}</span><span class="m-card-date">${formatDate(e.createdAt)}</span></div>
    </div>`).join('');
}

function mSelectEntry(id) { mLoadEntry(id); mGoTo('write'); }
function mFilterEntries(q) { mSearchQuery = q; mRenderList(); }
function mSetFilter(btn, filter) {
  mActiveFilter = filter;
  document.querySelectorAll('.m-filter-chip').forEach(c => c.classList.remove('active'));
  btn.classList.add('active'); mRenderList();
}

function mRenderExport() {
  mSelectedIds = new Set(entries.map(e => e.id));
  const list = document.getElementById('m-export-list');
  const count = document.getElementById('m-export-count');
  if (count) count.textContent = `${mSelectedIds.size} de ${entries.length} registos`;
  if (!list) return;
  list.innerHTML = entries.map(e => `
    <div class="m-export-item selected" id="mexp-${e.id}" onclick="mToggleExportItem('${e.id}')">
      <div class="m-export-check">✓</div>
      <div class="m-export-info">
        <div class="m-export-title">${e.title||'Sem título'}</div>
        <div class="m-export-meta">${mTypeLabels[e.type]} · ${formatDate(e.createdAt)}</div>
      </div>
    </div>`).join('');
}

function mToggleExportItem(id) {
  const el = document.getElementById('mexp-' + id);
  if (mSelectedIds.has(id)) { mSelectedIds.delete(id); el.classList.remove('selected'); }
  else { mSelectedIds.add(id); el.classList.add('selected'); }
  const count = document.getElementById('m-export-count');
  if (count) count.textContent = `${mSelectedIds.size} de ${entries.length} registos`;
  const btn = document.getElementById('m-sel-all-btn');
  if (btn) btn.textContent = mSelectedIds.size === entries.length ? 'Desseleccionar todos' : 'Seleccionar todos';
}

function mToggleSelAll() {
  const allSel = mSelectedIds.size === entries.length;
  if (allSel) { mSelectedIds.clear(); document.querySelectorAll('.m-export-item').forEach(el=>el.classList.remove('selected')); }
  else { entries.forEach(e=>mSelectedIds.add(e.id)); document.querySelectorAll('.m-export-item').forEach(el=>el.classList.add('selected')); }
  const count = document.getElementById('m-export-count');
  if (count) count.textContent = `${mSelectedIds.size} de ${entries.length} registos`;
  const btn = document.getElementById('m-sel-all-btn');
  if (btn) btn.textContent = !allSel ? 'Desseleccionar todos' : 'Seleccionar todos';
}

function mCopyExport() {
  const toExport = entries.filter(e => mSelectedIds.has(e.id));
  if (!toExport.length) { toast('Nenhum registo seleccionado', 'warn'); return; }
  const doc = generateRichDocument(toExport);
  const doCopy = () => {
    const ta = document.createElement('textarea'); ta.value=doc; ta.style.cssText='position:fixed;opacity:0';
    document.body.appendChild(ta); ta.select(); document.execCommand('copy'); document.body.removeChild(ta);
    toast(`${toExport.length} registos copiados ✦`, 'success');
  };
  if (navigator.clipboard) navigator.clipboard.writeText(doc).then(()=>toast(`${toExport.length} registos copiados ✦`,'success')).catch(doCopy);
  else doCopy();
}

/* ─── ARRANQUE ──────────────────────────────── */

init();
