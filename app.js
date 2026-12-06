import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';

// Preserved Supabase & CEO Configuration
const SUPABASE_URL = 'https://njyzzfoukultcomdcnzm.supabase.co';
const SUPABASE_ANON_KEY = 'sb_publishable_tqQCXc7i0Sr-jIdGlBrweA_7iYF0Jfe';
const CEO_EMAIL = 'andriesejane8@gmail.com';

const configured =
  typeof SUPABASE_URL === 'string' &&
  SUPABASE_URL.startsWith('https://') &&
  !SUPABASE_URL.includes('PASTE_') &&
  typeof SUPABASE_ANON_KEY === 'string' &&
  SUPABASE_ANON_KEY.length > 20;

let supabase = null;
try {
  if (configured) {
    supabase = createClient(SUPABASE_URL, SUPABASE_ANON_KEY);
  }
} catch (_initErr) {
  supabase = null;
}

const $ = id => document.getElementById(id);
const content = $('content');

let authMode = 'signin';
let user = null;
let profile = null;
let isDemoSession = false;
let currentView = 'dashboard';
let activeSubjectFilter = 'all';
let activeSubtopicFilter = 'All';
let activePortal = localStorage.getItem('sejane-active-portal') || 'electrical';
const PORTAL_SUBJECTS = { electrical: ['Math', 'ESAS', 'EE'] };
let pendingFriendRequests = [];

// Real-time online presence & exact Last Active tracker
let onlineUserIds = new Set();
let lastSeenMap = new Map();
let presenceChannel = null;
let lastActiveTicker = null;
let presenceRefreshTimer = null;
let heartbeatTimer = null;

function lastSeenStorageKey() {
  return 'sejane-last-seen-timestamps-v1';
}

function loadStoredLastSeen() {
  try {
    const raw = JSON.parse(localStorage.getItem(lastSeenStorageKey()) || '{}');
    Object.entries(raw).forEach(([uid, ts]) => {
      if (ts && (!lastSeenMap.has(uid) || ts > lastSeenMap.get(uid))) {
        lastSeenMap.set(uid, ts);
      }
    });
  } catch (_) {}
}

function recordUserLastSeen(uid, isoTs = new Date().toISOString()) {
  if (!uid) return;
  const prev = lastSeenMap.get(uid);
  if (!prev || isoTs > prev) {
    lastSeenMap.set(uid, isoTs);
    try {
      const obj = Object.fromEntries(lastSeenMap.entries());
      localStorage.setItem(lastSeenStorageKey(), JSON.stringify(obj));
    } catch (_) {}
  }
}

function formatLastActiveText(uid) {
  if (!uid) return 'Offline';
  if (isUserOnline(uid)) return '● Active now';
  const ts = lastSeenMap.get(uid);
  if (!ts) return '○ Last active: no recent session';
  const diffSec = Math.max(1, Math.floor((Date.now() - new Date(ts).getTime()) / 1000));
  if (diffSec < 60) {
    return `Active ${diffSec} second${diffSec === 1 ? '' : 's'} ago`;
  }
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) {
    return `Active ${diffMin} minute${diffMin === 1 ? '' : 's'} ago`;
  }
  const diffHr = Math.floor(diffMin / 60);
  if (diffHr < 24) {
    const remMin = diffMin % 60;
    const remSec = diffSec % 60;
    if (diffHr === 1 && remMin > 0) {
      return `Active 1 hour, ${remMin}m ${remSec}s ago`;
    }
    return `Active ${diffHr} hour${diffHr === 1 ? '' : 's'} ago`;
  }
  const diffDays = Math.floor(diffHr / 24);
  if (diffDays < 30) {
    return `Active ${diffDays} day${diffDays === 1 ? '' : 's'} ago`;
  }
  return `Last active ${new Date(ts).toLocaleDateString()}`;
}

function seedDefaultLastSeen() {
  loadStoredLastSeen();
  const seeds = {
    'ceo-sejane-id': new Date(Date.now() - 45 * 1000).toISOString(),
    'peer-01': new Date(Date.now() - 7 * 60 * 1000).toISOString(),
    'peer-02': new Date(Date.now() - 3 * 3600 * 1000).toISOString(),
    'peer-03': new Date(Date.now() - 1 * 3600 * 1000 - 14 * 60 * 1000 - 22 * 1000).toISOString(),
    'peer-04': new Date(Date.now() - 2 * 86400 * 1000).toISOString()
  };
  Object.entries(seeds).forEach(([uid, ts]) => {
    if (!lastSeenMap.has(uid)) lastSeenMap.set(uid, ts);
  });
}
seedDefaultLastSeen();

// Calendar state
let calYear = new Date().getFullYear();
let calMonth = new Date().getMonth();
let selectedCalDate = new Date().toISOString().slice(0, 10);

// Subject -> Subtopics segregation (Math, ESAS, EE)
const SUBJECT_SUBTOPICS = {
  Math: [
    'Algebra',
    'Trigonometry',
    'Geometry',
    'Analytic Geometry',
    'Differential Calculus',
    'Integral Calculus',
    'Differential Equations',
    'Probability & Statistics',
    'Engineering Data Analysis',
    'Advanced Engineering Math'
  ],
  ESAS: [
    'Engineering Mechanics',
    'Strength of Materials',
    'Thermodynamics',
    'Fluid Mechanics',
    'Engineering Economics',
    'Engineering Management',
    'Physics & Chemistry',
    'PEC & Electrical Safety',
    'Computer Fundamentals'
  ],
  MSTC: ['Algebra', 'Trigonometry', 'Analytic Geometry', 'Differential Calculus', 'Integral Calculus', 'Differential Equations', 'Probability & Statistics', 'Engineering Mathematics'],
  HGE: ['General Chemistry', 'Physics', 'Engineering Mechanics', 'Geology', 'Hydraulics', 'Environmental Science'],
  PSAD: ['Structural Analysis', 'Reinforced Concrete Design', 'Steel Design', 'Timber Design', 'Foundation Engineering', 'Highway Engineering', 'Construction Methods'],
  EE: [
    'DC Circuits',
    'AC Circuits & Phasors',
    'Transformers',
    'DC Machines',
    'AC Machines & Induction Motors',
    'Power Systems & Transmission',
    'Protection & Switchgear',
    'Electronics & Power Electronics',
    'Illumination & Wiring'
  ]
};

let banks = [];
let friends = [];
let allPeople = [];
let selectedFriend = null;
let selectedGroupId = null;
let chatGroups = [];
let callSignalChannel = null;
let callSignalReady = null;
const callOutboundChannels = new Map();
let activeCall = null;
let pendingCallOffer = null;
let pendingCallIce = [];
const pendingCallIceById = new Map();
let activeBank = null;
let quizQuestions = [];
let quizIndex = 0;
let quizAnswers = {};
let quizChecked = {};
let isPracticing = false;
let isMistakesReview = false;
let chatTimer = null;
let unreadPollTimer = null;
let membershipCheckTimer = null;
let challengeTimer = null;
let challengeBoardTimer = null;
let challengeSession = null;
let selectedTeamMembers = [];
let unreadSenders = [];
let hasUnreadAnnouncements = false;
let hasUnreadCommunity = false;

const SEED_BANKS = [
  {
    id: 'demo-bank-ee-1',
    owner_id: 'ceo-sejane-id',
    title: 'Sejane CEO Official EE Set 01 — Power & Circuits',
    subject: 'EE',
    subtopic: 'AC Circuits & Phasors',
    is_public: true,
    profiles: { display_name: 'Engr. Jan Andrie G. Sejane', role: 'ceo' },
    questions: [
      {
        id: 'q-ee-1',
        bank_id: 'demo-bank-ee-1',
        question_text: 'In a balanced three-phase Y-connected system with line voltage V_L, what is the phase voltage V_ph?',
        choice_a: 'V_L',
        choice_b: 'V_L / sqrt(3)',
        choice_c: 'sqrt(3) * V_L',
        choice_d: 'V_L / 3',
        correct_answer: 'B',
        explanation: 'For a wye (Y) connection, V_ph = V_L / sqrt(3).'
      },
      {
        id: 'q-ee-2',
        bank_id: 'demo-bank-ee-1',
        question_text: 'What is the synchronous speed of a 6-pole induction motor operating on a 60 Hz power system?',
        choice_a: '900 rpm',
        choice_b: '1000 rpm',
        choice_c: '1200 rpm',
        choice_d: '1800 rpm',
        correct_answer: 'C',
        explanation: 'N_s = 120 * f / P = 120 * 60 / 6 = 1200 rpm.'
      }
    ]
  },
  {
    id: 'demo-bank-math-1',
    owner_id: 'ceo-sejane-id',
    title: 'Sejane CEO Math — Algebra & Transforms',
    subject: 'Math',
    subtopic: 'Algebra',
    is_public: true,
    profiles: { display_name: 'Engr. Jan Andrie G. Sejane', role: 'ceo' },
    questions: [
      {
        id: 'q-math-1',
        bank_id: 'demo-bank-math-1',
        question_text: 'If log_2(x) + log_2(x - 2) = 3, what is the value of x?',
        choice_a: '2',
        choice_b: '4',
        choice_c: '6',
        choice_d: '8',
        correct_answer: 'B',
        explanation: 'log_2(x(x-2)) = 3 => x^2 - 2x - 8 = 0 => (x-4)(x+2) = 0 => x = 4.'
      }
    ]
  },
  {
    id: 'demo-bank-math-2',
    owner_id: 'ceo-sejane-id',
    title: 'Sejane CEO Math — Trigonometry Identities',
    subject: 'Math',
    subtopic: 'Trigonometry',
    is_public: true,
    profiles: { display_name: 'Engr. Jan Andrie G. Sejane', role: 'ceo' },
    questions: [
      {
        id: 'q-math-2',
        bank_id: 'demo-bank-math-2',
        question_text: 'Simplify sin(2A) / (1 + cos(2A)).',
        choice_a: 'cot(A)',
        choice_b: 'tan(A)',
        choice_c: 'sec(A)',
        choice_d: 'csc(A)',
        correct_answer: 'B',
        explanation: '2 sin(A) cos(A) / (2 cos^2(A)) = sin(A)/cos(A) = tan(A).'
      }
    ]
  },
  {
    id: 'demo-bank-esas-1',
    owner_id: 'ceo-sejane-id',
    title: 'Sejane CEO ESAS — Thermodynamics & Laws',
    subject: 'ESAS',
    subtopic: 'Thermodynamics',
    is_public: true,
    profiles: { display_name: 'Engr. Jan Andrie G. Sejane', role: 'ceo' },
    questions: [
      {
        id: 'q-esas-1',
        bank_id: 'demo-bank-esas-1',
        question_text: 'Which law of thermodynamics defines absolute temperature and states that entropy of an isolated system never decreases?',
        choice_a: 'Zeroth Law',
        choice_b: 'First Law',
        choice_c: 'Second Law',
        choice_d: 'Third Law',
        correct_answer: 'C',
        explanation: 'The Second Law introduces entropy (dS >= dQ / T).'
      }
    ]
  }
];

const SEED_PEOPLE = [
  { id: 'ceo-sejane-id', display_name: 'Engr. Jan Andrie G. Sejane', nickname: 'CEO Sejane', avatar_url: '2x2.webp', role: 'ceo' },
  { id: 'peer-01', display_name: 'Mikaela Santos', nickname: 'Mika', avatar_url: '', role: 'reviewee' },
  { id: 'peer-02', display_name: 'Carlos Mendoza', nickname: 'Caloy', avatar_url: '', role: 'reviewee' },
  { id: 'peer-03', display_name: 'Rhea Villanueva', nickname: 'Rhea', avatar_url: '', role: 'reviewee' },
  { id: 'peer-04', display_name: 'Marco Reyes', nickname: 'Marco', avatar_url: '', role: 'reviewee' }
];

let demoMessages = [
  {
    id: 'm1',
    sender_id: 'ceo-sejane-id',
    receiver_id: 'demo-user-id',
    body: 'Welcome to Sejane REE Study Network! Check out the Math, ESAS, and EE banks.',
    created_at: new Date(Date.now() - 120000).toISOString()
  },
  {
    id: 'm2',
    sender_id: 'peer-01',
    receiver_id: 'demo-user-id',
    body: 'Join a 1v1 or Team Challenge later for AC Circuits!',
    created_at: new Date(Date.now() - 30000).toISOString()
  }
];

let demoResources = [
  {
    id: 'res-demo-1',
    title: 'Complete EE Formulas & Phasor Cheat Sheet (PDF)',
    subject: 'EE',
    file_name: 'SEJANE_EE_Formulas_2026.pdf',
    file_url: '#',
    created_at: new Date().toISOString()
  }
];

let demoCommunityMessages = [
  {
    id: 'cm-1',
    sender_id: 'ceo-sejane-id',
    body: 'Good luck to all REE reviewees! Share your questions or formulas here.',
    created_at: new Date(Date.now() - 360000).toISOString(),
    profiles: { display_name: 'Engr. Jan Andrie G. Sejane', avatar_url: '2x2.webp', role: 'ceo' }
  }
];
let demoCommunityReactions = [
  { message_id: 'cm-1', user_id: 'peer-01', emoji: '🔥' }
];
let demoPrivateReactions = [];
let demoAnnouncementReactions = [];
let demoChallenges = [];
let demoOrganization = { background: '', members: [] };

function toast(msg) {
  const t = $('toast');
  if (!t) return;
  t.textContent = msg;
  t.classList.add('show');
  clearTimeout(toast._timer);
  toast._timer = setTimeout(() => t.classList.remove('show'), 3200);
}

function esc(s = '') {
  return String(s).replace(/[&<>"']/g, c => ({
    '&': '&amp;',
    '<': '&lt;',
    '>': '&gt;',
    '"': '&quot;',
    "'": '&#39;'
  }[c]));
}


/* Reusable image crop dialog for profile photos, covers, stories and posts. */
async function cropImageFile(file, aspectRatio = 1) {
  if (!file || !file.type?.startsWith('image/')) return file;
  const objectUrl = URL.createObjectURL(file);
  return new Promise(resolve => {
    const overlay = document.createElement('div');
    overlay.className = 'image-crop-backdrop';
    const vw = Math.min(340, Math.max(240, window.innerWidth - 64));
    const vh = Math.round(vw / aspectRatio);
    overlay.innerHTML = `<div class="image-crop-dialog" role="dialog" aria-modal="true">
      <h3>Adjust your photo</h3><p class="muted">Drag the image to choose which part appears. Use zoom to adjust the framing.</p>
      <div class="image-crop-viewport" style="width:${vw}px;height:${vh}px"><img class="image-crop-source" alt="Crop preview" draggable="false"></div>
      <label class="image-crop-zoom">Zoom <input type="range" min="1" max="3" step="0.01" value="1"></label>
      <div class="image-crop-actions"><button type="button" class="secondary" data-crop-cancel>Cancel</button><button type="button" class="primary" data-crop-save>Use this photo</button></div>
    </div>`;
    document.body.appendChild(overlay);
    const img = overlay.querySelector('.image-crop-source');
    const viewport = overlay.querySelector('.image-crop-viewport');
    const zoom = overlay.querySelector('input[type="range"]');
    let base = 1, scale = 1, left = 0, top = 0, dragging = false, sx = 0, sy = 0, sl = 0, st = 0, settled = false;
    const finish = result => {
      if (settled) return;
      settled = true; overlay.remove(); URL.revokeObjectURL(objectUrl); resolve(result);
    };
    const clamp = () => {
      const w = img.naturalWidth * base * scale, h = img.naturalHeight * base * scale;
      left = Math.min(0, Math.max(vw - w, left)); top = Math.min(0, Math.max(vh - h, top));
      img.style.width = `${w}px`; img.style.height = `${h}px`; img.style.left = `${left}px`; img.style.top = `${top}px`;
    };
    img.onload = () => { base = Math.max(vw / img.naturalWidth, vh / img.naturalHeight); left = (vw - img.naturalWidth * base) / 2; top = (vh - img.naturalHeight * base) / 2; clamp(); };
    img.src = objectUrl;
    zoom.oninput = () => {
      const old = scale; scale = Number(zoom.value);
      left = vw / 2 - (vw / 2 - left) * (scale / old);
      top = vh / 2 - (vh / 2 - top) * (scale / old); clamp();
    };
    viewport.onpointerdown = e => { dragging = true; sx = e.clientX; sy = e.clientY; sl = left; st = top; viewport.setPointerCapture?.(e.pointerId); };
    viewport.onpointermove = e => { if (!dragging) return; left = sl + e.clientX - sx; top = st + e.clientY - sy; clamp(); };
    viewport.onpointerup = viewport.onpointercancel = () => { dragging = false; };
    overlay.querySelector('[data-crop-cancel]').onclick = () => finish(null);
    overlay.querySelector('[data-crop-save]').onclick = () => {
      const factor = base * scale, cropX = Math.max(0, -left / factor), cropY = Math.max(0, -top / factor);
      const cropW = Math.min(img.naturalWidth - cropX, vw / factor), cropH = Math.min(img.naturalHeight - cropY, vh / factor);
      const canvas = document.createElement('canvas'); canvas.width = vw * 2; canvas.height = vh * 2;
      canvas.getContext('2d').drawImage(img, cropX, cropY, cropW, cropH, 0, 0, canvas.width, canvas.height);
      canvas.toBlob(blob => {
        if (!blob) return finish(null);
        const type = file.type === 'image/png' ? 'image/png' : 'image/jpeg';
        finish(new File([blob], `cropped-${Date.now()}.${type === 'image/png' ? 'png' : 'jpg'}`, { type }));
      }, file.type === 'image/png' ? 'image/png' : 'image/jpeg', 0.92);
    };
  });
}

function isCeoAccount(email, role) {
  return role === 'ceo' || (email && email.toLowerCase() === CEO_EMAIL.toLowerCase());
}

function ceoBadge(flag) {
  return flag
    ? `<span style="margin-left:6px;font-size:10px;padding:2px 7px;border-radius:999px;background:rgba(245,158,11,0.16);color:#f59e0b;border:1px solid rgba(245,158,11,0.45);font-weight:700">👑 CEO</span>`
    : '';
}

function avatarHTML(person, size = 36) {
  const url = person?.avatar_url || '';
  const name = person?.display_name || 'R';
  if (url) {
    return `<img class="user-avatar" src="${esc(url)}" alt="${esc(name)}" style="width:${size}px;height:${size}px" onerror="this.style.display='none'">`;
  }
  return `<span class="user-avatar avatar-fallback" style="width:${size}px;height:${size}px">${esc(name.slice(0, 1).toUpperCase())}</span>`;
}

function isUserOnline(uid) {
  if (!uid) return false;
  if (user && uid === user.id) return true;
  return onlineUserIds.has(uid);
}

async function heartbeatLastSeen() {
  if (!user) return;
  const nowIso = new Date().toISOString();
  recordUserLastSeen(user.id, nowIso);
  if (!isDemoSession && supabase) {
    try {
      await supabase.from('profiles').update({ last_seen_at: nowIso }).eq('id', user.id);
    } catch (_) {}
  }
}

function startLastActiveTicker() {
  if (lastActiveTicker) clearInterval(lastActiveTicker);
  lastActiveTicker = setInterval(() => {
    if (currentView === 'chat') updateChatPresenceIndicators();
    document.querySelectorAll('[data-last-active-uid]').forEach(el => {
      const uid = el.dataset.lastActiveUid;
      const active = isUserOnline(uid);
      el.textContent = formatLastActiveText(uid);
      el.style.color = active ? '#22c55e' : '#94a3b8';
    });
  }, 1000);
}

function setupPresence() {
  if (presenceChannel && supabase) {
    try { supabase.removeChannel(presenceChannel); } catch (_e) {}
    presenceChannel = null;
  }
  if (presenceRefreshTimer) clearInterval(presenceRefreshTimer);
  if (heartbeatTimer) clearInterval(heartbeatTimer);
  onlineUserIds = new Set(user ? [user.id] : []);
  if (user) recordUserLastSeen(user.id);
  startLastActiveTicker();
  if (isDemoSession || !supabase || !user) return;

  heartbeatLastSeen();
  heartbeatTimer = setInterval(heartbeatLastSeen, 30000);
  presenceRefreshTimer = setInterval(refreshPresenceDirectory, 30000);
  presenceChannel = supabase.channel('sejane-online-presence', { config: { presence: { key: user.id } } });
  presenceChannel
    .on('presence', { event: 'sync' }, () => {
      const state = presenceChannel.presenceState();
      const next = new Set([user.id]);
      Object.keys(state).forEach(k => next.add(k));
      onlineUserIds = next;
      if (currentView === 'chat') updateChatPresenceIndicators();
      if (currentView === 'friends') renderAllRevieweesPresence();
    })
    .on('presence', { event: 'join' }, ({ key }) => {
      if (key) onlineUserIds.add(key);
      if (currentView === 'chat') updateChatPresenceIndicators();
      if (currentView === 'friends') renderAllRevieweesPresence();
    })
    .on('presence', { event: 'leave' }, ({ key }) => {
      if (key && key !== user.id) onlineUserIds.delete(key);
      // Never assign another member this browser's timestamp on leave.
      if (currentView === 'chat') updateChatPresenceIndicators();
      if (currentView === 'friends') renderAllRevieweesPresence();
    })
    .subscribe(async status => {
      if (status === 'SUBSCRIBED') await presenceChannel.track({ user_id: user.id, online_at: new Date().toISOString() });
    });
}

async function refreshPresenceDirectory() {
  if (!supabase || isDemoSession || !user) return;
  try {
    const { data, error } = await fetchDirectoryWithLastSeen(cols =>
      supabase.from('reviewee_directory').select(cols).neq('id', user.id).limit(200)
    );
    if (error || !data) return;
    allPeople = data;
    if (currentView === 'friends') renderAllRevieweesPresence(data);
    document.querySelectorAll('[data-last-active-uid]').forEach(el => {
      el.textContent = formatLastActiveText(el.dataset.lastActiveUid);
    });
  } catch (_) {}
}
function updateChatPresenceIndicators() {
  document.querySelectorAll('[data-presence-uid]').forEach(el => {
    const uid = el.dataset.presenceUid;
    const active = isUserOnline(uid);
    el.classList.toggle('hidden', !active);
  });
  document.querySelectorAll('[data-presence-label]').forEach(el => {
    const uid = el.dataset.presenceLabel;
    const active = isUserOnline(uid);
    el.textContent = formatLastActiveText(uid);
    el.style.color = active ? '#22c55e' : '#94a3b8';
  });
  document.querySelectorAll('[data-thread-preview-uid]').forEach(el => {
    const uid = el.dataset.threadPreviewUid;
    if (el.dataset.isUnread === 'true') return;
    const nick = el.dataset.nickname;
    el.textContent = nick ? `@${nick} · ${formatLastActiveText(uid)}` : formatLastActiveText(uid);
  });
}

function subjectLogoSVG(subject = 'EE', sizeClass = 'subject-logo-md') {
  const norm = (subject || 'EE').toUpperCase();
  const variantClass =
    norm === 'MATH' ? 'subject-logo-math' :
    norm === 'ESAS' ? 'subject-logo-esas' :
    'subject-logo-ee';

  if (norm === 'MATH') {
    return `<span class="subject-logo-box ${sizeClass} ${variantClass}" aria-hidden="true" title="Mathematics">
      <svg viewBox="0 0 28 28" width="72%" height="72%" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
        <path d="M4 22h20M7 24V5"/>
        <path d="M16 7c-2.2 0-3 1.5-3 4.5v5c0 3-.8 4.5-3 4.5"/>
        <polyline points="16 18 22 9"/>
        <polygon points="19.5 9 22 9 22 11.5" fill="currentColor"/>
      </svg>
    </span>`;
  }
  if (norm === 'ESAS') {
    return `<span class="subject-logo-box ${sizeClass} ${variantClass}" aria-hidden="true" title="ESAS">
      <svg viewBox="0 0 28 28" width="72%" height="72%" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round">
        <circle cx="14" cy="14" r="2.4" fill="currentColor"/>
        <ellipse cx="14" cy="14" rx="10.5" ry="4.5" transform="rotate(-28 14 14)"/>
        <ellipse cx="14" cy="14" rx="10.5" ry="4.5" transform="rotate(28 14 14)"/>
      </svg>
    </span>`;
  }
  return `<span class="subject-logo-box ${sizeClass} ${variantClass}" aria-hidden="true" title="Electrical Engineering">
    <svg viewBox="0 0 28 28" width="72%" height="72%" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
      <path d="M3 15c2.2-6 4.4-6 6.6 0s4.4 6 6.6 0 4.4-6 6.6 0 1.4 2.2 2.2 2.5"/>
      <circle cx="8" cy="8" r="2"/>
      <path d="M17 6l5 3-5 3"/>
    </svg>
  </span>`;
}

/* ============================================================
   FACEBOOK-STYLE NAVIGATION
   ============================================================ */
function navigateToView(view, pushHistory = true) {
  currentView = view;
  document.querySelectorAll('.navitem').forEach(item => {
    item.classList.toggle('active', item.dataset.view === view);
  });

  if (pushHistory && window.location.hash !== `#${view}`) {
    window.history.pushState({ view }, '', `#${view}`);
  }

  if (view === 'chat') {
    markAllMessagesRead();
    if (!selectedFriend && friends.length) {
      selectedFriend = friends[0].sender_id === user.id
        ? friends[0].receiver_id
        : friends[0].sender_id;
    }
  }

  render();
  restorePageDraft();
  window.scrollTo({ top: 0, behavior: 'smooth' });
}
window.navigateToView = navigateToView;

window.addEventListener('popstate', e => {
  if (!user) return;

  // Bulk Import is a temporary editor state. If the browser/tab lifecycle
  // causes a history transition while it is open, immediately restore it
  // instead of dropping the user back to the Question Banks list.
  if (activeBulkImportBankId) {
    const bankId = activeBulkImportBankId;
    setTimeout(() => {
      if (banks.some(b => b.id === bankId)) {
        window.bulkImportModal(bankId, true);
        if (window.location.hash !== '#banks?bulk=1') {
          window.history.pushState({ view: 'banks', bulkImport: true, bankId }, '', '#banks?bulk=1');
        }
        bulkImportHistoryPushed = true;
      }
    }, 0);
    return;
  }

  // Do not let browser Back unexpectedly close an active MCQ session.
  if (isPracticing) {
    window.history.pushState({ view: currentView, practice: true }, '', window.location.href);
    return;
  }
  const view = e.state?.view || window.location.hash.replace('#', '').split('?')[0] || 'dashboard';
  navigateToView(view, false);
});

$('nav').addEventListener('click', e => {
  const button = e.target.closest('.navitem[data-view]');
  if (!button) return;
  navigateToView(button.dataset.view);
});

if ($('menuBarBtn')) {
  $('menuBarBtn').onclick = () => {
    navigateToView('menu');
  };
}

function renderMenuHub() {
  const unreadCount = unreadSenders.reduce((sum, s) => sum + s.count, 0);
  const unreadLabel = unreadSenders.length
    ? `New message from ${unreadSenders.map(s => s.sender_name).join(', ')}`
    : 'Private Messenger & Group Chats';

  const items = [
    ...(isCeoAccount(user?.email, profile?.role) ? [{ view: 'admin', ico: '👑', title: 'CEO · Member Activity', desc: 'View registered reviewees, sign-up dates & recent logins' }] : []),
    { view: 'about', ico: 'ℹ', title: 'About', desc: 'Organization background, leadership and member profiles' },
    { view: 'dashboard', ico: '▦', title: 'Control Dashboard', desc: 'Overview, stats, board exam countdown & timer' },
    { view: 'banks', ico: '▤', title: 'Question Banks', desc: 'Browse subject banks for the selected engineering portal' },
    { view: 'friends', ico: '♧', title: 'Reviewees & Friends', desc: 'Find reviewees, accept requests & connect' },
    { view: 'chat', ico: '💬', title: 'Messages (Messenger)', desc: unreadLabel, badge: unreadCount },
    { view: 'community', ico: '💬', title: 'Community Chat', desc: 'Live reviewee channel chat, photos & reactions', dot: hasUnreadCommunity },
    { view: 'games', ico: '📝', title: 'Quiz Challenge Arena', desc: '1v1 and Team Quiz Challenges using public question banks', badge: Number($('navGamesBadge')?.textContent || 0) },
    { view: 'wall', ico: '📰', title: 'Community Wall', desc: 'Post status updates, comment and react with reviewees' },
    { view: 'profile', ico: '◎', title: 'My Student Profile', desc: 'Edit your name, gender, birthday, address, school & photo' },
    { view: 'study', ico: '◷', title: 'Study Tools & Calendar', desc: 'Pomodoro timer, schedule & personal calendar' },
    { view: 'journal', ico: '▤', title: 'Study Journal & Notes', desc: 'Organize personal notes by title and topic' },
    { view: 'announcements', ico: '✉', title: 'Announcements', desc: 'Official updates from the review center', dot: hasUnreadAnnouncements },
    { view: 'resources', ico: '🎓', title: 'Lectures, Videos & Resources', desc: 'Upload lectures, videos, PDFs and review materials for students' },
    { view: 'settings', ico: '⚙', title: 'Theme & Settings', desc: 'Appearance skins & board exam target date' },
    { view: 'mediahub', ico: '🎵', title: 'Music & Video Hub', desc: 'Play audio and video lessons' },
    { view: 'calculator', ico: '🧮', title: 'Scientific Calculator', desc: 'Scientific functions, trigonometry, logarithms and memory' }
  ];

  content.innerHTML = `<div class="card">
    <div style="display:flex;justify-content:space-between;align-items:center;gap:12px;flex-wrap:wrap;margin-bottom:8px">
      <div>
        <h2>☰ Menu Navigation Hub</h2>
        <p class="muted">Select any section below to open its dedicated workspace page.</p>
      </div>
      <button type="button" class="primary" onclick="window.navigateToView('dashboard')">← Back to Dashboard</button>
    </div>
    <div class="fb-menu-grid">
      ${items.map(it => `
        <button type="button" class="fb-menu-tile" onclick="window.navigateToView('${it.view}')">
          <div class="fb-menu-tile-ico">${it.ico}</div>
          <div style="min-width:0;flex:1">
            <div class="fb-menu-tile-title">${esc(it.title)}</div>
            <div class="fb-menu-tile-desc">${esc(it.desc)}</div>
          </div>
          ${it.badge ? `<span class="nav-red-badge">${it.badge}</span>` : ''}${it.dot ? '<span class="menu-notification-dot" title="Unread notifications"></span>' : ''}
        </button>
      `).join('')}
    </div>
  </div>`;
}

/* ============================================================
   AUTH & SESSION MANAGEMENT
   ============================================================ */
function setAuthMode(mode) {
  authMode = mode;
  $('signinTab').classList.toggle('selected', mode === 'signin');
  $('signupTab').classList.toggle('selected', mode === 'signup');
  $('nameField').classList.toggle('hidden', mode !== 'signup');
  $('authSubmit').textContent = mode === 'signin' ? 'Energize Session (Sign in)' : 'Create account';
  $('authMessage').textContent = '';
}

$('signinTab').onclick = () => setAuthMode('signin');
$('signupTab').onclick = () => setAuthMode('signup');

function activateDemoSession(customName = 'Jan Andrie Sejane (Preview)') {
  isDemoSession = true;
  user = { id: 'demo-user-id', email: 'reviewee.preview@sejaneree.local' };
  profile = {
    id: 'demo-user-id',
    display_name: customName,
    nickname: 'Reviewee',
    gender: '',
    birthday: '',
    location: '',
    school: '',
    avatar_url: '',
    role: 'reviewee'
  };
  startApp(user);
  toast('Preview Study Mode energized. All features are interactive!');
}

function showEmailConfirmationMessage(email, includeResend = true) {
  const message = $('authMessage');
  message.textContent =
    'Please confirm your email using the link sent to your inbox. After confirmation, your account will remain pending until the CEO approves your membership request.';
  if (!includeResend) return;

  const resend = document.createElement('button');
  resend.type = 'button';
  resend.className = 'primary';
  resend.style.cssText = 'display:block;margin:10px auto 0;';
  resend.textContent = 'Resend confirmation email';
  resend.addEventListener('click', async () => {
    resend.disabled = true;
    resend.textContent = 'Sending…';
    try {
      const { error } = await supabase.auth.resend({ type: 'signup', email });
      if (error) throw error;
      message.firstChild.textContent = 'Confirmation email sent! Check your Gmail Inbox and Spam folder.';
      resend.textContent = 'Email sent';
    } catch (err) {
      message.firstChild.textContent = `Could not resend yet: ${err.message}`;
      resend.disabled = false;
      resend.textContent = 'Try resending confirmation email';
    }
  });
  message.appendChild(resend);
}

$('authForm').addEventListener('submit', async e => {
  e.preventDefault();
  const email = $('email').value.trim();
  const password = $('password').value;
  $('authMessage').textContent = '';

  if (!supabase) {
    $('authMessage').textContent = 'Supabase is not configured or unreachable; Preview Mode is available below.';
    return;
  }

  try {
    isDemoSession = false;
    if (authMode === 'signup') {
      const display_name = $('displayName').value.trim() || email.split('@')[0];
      const { data, error } = await supabase.auth.signUp({
        email,
        password,
        options: { data: { display_name } }
      });
      if (error) throw error;
      if (data.session) {
        $('authMessage').textContent = 'Registration submitted. Your account will remain locked until the CEO approves your membership request.';
      } else {
        showEmailConfirmationMessage(email, true);
      }
    } else {
      const { error } = await supabase.auth.signInWithPassword({ email, password });
      if (error) throw error;
    }
  } catch (err) {
    const authError = `${err.code || ''} ${err.message || ''}`.toLowerCase();
    if (authError.includes('email_not_confirmed') || authError.includes('email not confirmed')) {
      showEmailConfirmationMessage(email, true);
    } else {
      $('authMessage').textContent = `${err.message} — Or launch Preview Mode below.`;
    }
  }
});

$('logoutBtn').onclick = async () => {
  try {
    if (presenceChannel && supabase) await supabase.removeChannel(presenceChannel);
    if (!isDemoSession && supabase) await supabase.auth.signOut();
  } catch (_err) {}
  presenceChannel = null;
  onlineUserIds = new Set();
  if (chatTimer) clearInterval(chatTimer);
  if (unreadPollTimer) clearInterval(unreadPollTimer);
  if (membershipCheckTimer) clearInterval(membershipCheckTimer);
  membershipCheckTimer = null;
  if (challengeTimer) clearInterval(challengeTimer);
  isDemoSession = false;
  user = null;
  profile = null;
  showAuth();
};

function showAuth() {
  $('authView').classList.remove('hidden');
  $('appView').classList.add('hidden');
  $('nav').classList.add('hidden');
  $('logoutBtn').classList.add('hidden');
  if ($('menuBarBtn')) $('menuBarBtn').classList.add('hidden');
  if ($('topbarMsgAlert')) $('topbarMsgAlert').classList.add('hidden');
  $('userTag').textContent = '';
  if ($('profileMini')) $('profileMini').innerHTML = '';
}

async function startApp(u) {
  // Fail closed: the website UI is shown only after the database confirms approval.
  if (!isDemoSession && supabase && u?.email?.toLowerCase() !== CEO_EMAIL.toLowerCase()) {
    let membership;
    try {
      const { data, error } = await supabase.rpc('get_my_membership_status');
      if (error) throw error;
      membership = data;
    } catch (err) {
      await supabase.auth.signOut();
      user = null; profile = null; showAuth();
      $('authMessage').textContent = `Membership approval is not configured. Ask the CEO to run sejane_membership_approval.sql. Details: ${err.message}`;
      return;
    }
    if (membership !== 'approved') {
      await supabase.auth.signOut();
      user = null; profile = null; showAuth();
      $('authMessage').textContent = membership === 'rejected'
        ? 'Your membership request was not approved. Please contact the CEO for assistance.'
        : 'Your registration has been received. Your account is PENDING CEO APPROVAL. You can sign in after the CEO approves your request.';
      return;
    }
  }
  user = u;
  if (membershipCheckTimer) clearInterval(membershipCheckTimer);
  membershipCheckTimer = null;
  if (!isDemoSession && supabase && u?.email?.toLowerCase() !== CEO_EMAIL.toLowerCase()) {
    membershipCheckTimer = setInterval(async () => {
      try {
        const { data, error } = await supabase.rpc('get_my_membership_status');
        if (error || data === 'approved') return;
        clearInterval(membershipCheckTimer);
        membershipCheckTimer = null;
        await supabase.auth.signOut();
        user = null; profile = null;
        showAuth();
        $('authMessage').textContent = data === 'rejected'
          ? 'Your membership access has been revoked by the CEO.'
          : 'Your membership is awaiting CEO approval. Please contact the CEO.';
      } catch (_) {}
    }, 30000);
  }
  $('authView').classList.add('hidden');
  $('appView').classList.remove('hidden');
  $('nav').classList.remove('hidden');
  $('logoutBtn').classList.remove('hidden');
  if ($('menuBarBtn')) $('menuBarBtn').classList.remove('hidden');
  $('userTag').textContent = u.email;

  await loadProfile();
  setupPhoneNotifications();
  setupPresence();
  setupCallSignaling();
  await loadBanks();
  restorePracticeSession();
  await loadFriends();
  await checkUnreadMessages();
  await checkChallengeNotifications();

  if (unreadPollTimer) clearInterval(unreadPollTimer);
  unreadPollTimer = setInterval(() => {
    checkUnreadMessages();
    checkChallengeNotifications();
  }, 5000);

  // IMPORTANT: the hash can contain a temporary Bulk Import state such as
  // #banks?bulk=1. Never use the raw query string as currentView because
  // render() only accepts the actual view name ("banks").
  const rawHash = window.location.hash.replace(/^#/, '');
  const hashView = rawHash.split('?')[0];
  if (hashView && Object.prototype.hasOwnProperty.call({
    menu:1, admin:1, dashboard:1, banks:1, friends:1, chat:1,
    profile:1, study:1, resources:1, community:1, games:1, wall:1,
    settings:1, journal:1, announcements:1, about:1, mediahub:1, calculator:1
  }, hashView)) {
    currentView = hashView;
  }

  // Restore the exact Bulk Import editor after a tab/page lifecycle refresh.
  // This is what makes Alt+Tab safe even if the local dev server/browser
  // silently recreates the document while the tab is away.
  let restoredBulkBankId = null;
  try {
    const saved = JSON.parse(sessionStorage.getItem(`sejane-bulk-open-${user?.id || 'guest'}`) || 'null');
    if (saved?.bankId && banks.some(b => b.id === saved.bankId)) {
      restoredBulkBankId = saved.bankId;
      activeBulkImportBankId = saved.bankId;
    }
  } catch (_) {}

  if (isPracticing) {
    renderQuiz();
  } else if (restoredBulkBankId && (currentView === 'banks' || rawHash.startsWith('banks?bulk=1'))) {
    render();
    window.bulkImportModal(restoredBulkBankId, true);
  } else {
    render();
  }
  restorePageDraft();
}

async function loadProfile() {
  const fallbackName =
    user?.user_metadata?.display_name ||
    user?.email?.split('@')[0] ||
    'REE Reviewee';

  if (isDemoSession || !supabase) {
    profile = profile || {
      id: user.id,
      display_name: fallbackName,
      nickname: '',
      location: '',
      school: '',
      birthday: '',
      gender: '',
      avatar_url: '',
      role: 'reviewee'
    };
  } else {
    try {
      const { data, error } = await supabase
        .from('profiles')
        .select('*')
        .eq('id', user.id)
        .maybeSingle();

      if (error) throw error;
      if (data) {
        profile = data;
      } else {
        const initial = {
          id: user.id,
          display_name: fallbackName,
          nickname: '',
          location: '',
          school: '',
          birthday: null,
          gender: '',
          avatar_url: '',
          role: user.email?.toLowerCase() === CEO_EMAIL.toLowerCase() ? 'ceo' : 'reviewee'
        };
        const { data: created, error: insertError } = await supabase
          .from('profiles')
          .upsert(initial, { onConflict: 'id' })
          .select()
          .single();
        if (insertError) throw insertError;
        profile = created;
      }
    } catch (_err) {
      profile = profile || { id: user.id, display_name: fallbackName, role: 'reviewee' };
    }
  }

  const ceo = isCeoAccount(user?.email, profile?.role);
  const profileMini = $('profileMini');
  if (profileMini) profileMini.innerHTML = `
    <div style="display:flex;align-items:center;gap:9px;margin:8px 0">
      ${avatarHTML(profile, 34)}
      <div class="profile-line">
        Signed in as <b>${esc(profile?.display_name || user.email)}</b>
        ${ceoBadge(ceo)}
      </div>
    </div>`;

  if (ceo) {
    $('userTag').innerHTML = `${esc(user.email)}${ceoBadge(true)}`;
  }
}

async function loadBanks() {
  if (isDemoSession || !supabase) {
    if (!banks.length) {
      banks = SEED_BANKS.map(b => ({ ...b, questions: [...b.questions] }));
    }
    return;
  }

  try {
    const { data, error } = await supabase
      .from('question_banks')
      .select('*, questions(id)')
      .order('created_at', { ascending: false });
    if (error) throw error;

    const { data: profs } = await supabase.from('profiles').select('id, display_name, avatar_url, role');
    const profMap = new Map((profs || []).map(p => [p.id, p]));

    banks = (data || []).map(b => ({
      ...b,
      subtopic: b.subtopic || 'General',
      profiles: profMap.get(b.owner_id) || { display_name: 'Reviewee', role: 'reviewee' }
    }));
  } catch (_err) {
    if (!banks.length) {
      banks = SEED_BANKS.map(b => ({ ...b, questions: [...b.questions] }));
    }
  }
}

async function fetchDirectoryWithLastSeen(builderFn) {
  const res = await builderFn('id,display_name,nickname,avatar_url,cover_url,bio,school,role,last_seen_at');
  if (!res.error && res.data) {
    // Server timestamps are authoritative and are different for every member.
    res.data.forEach(p => {
      if (p.last_seen_at && Number.isFinite(new Date(p.last_seen_at).getTime())) lastSeenMap.set(p.id, p.last_seen_at);
      else lastSeenMap.delete(p.id);
    });
    try { localStorage.setItem(lastSeenStorageKey(), JSON.stringify(Object.fromEntries(lastSeenMap.entries()))); } catch (_) {}
    return res;
  }
  return await builderFn('id,display_name,nickname,avatar_url,cover_url,bio,school,role');
}

async function loadFriends() {
  if (isDemoSession || !supabase) {
    friends = [
      { id: 'fr-1', sender_id: 'ceo-sejane-id', receiver_id: user.id, status: 'accepted' },
      { id: 'fr-2', sender_id: user.id, receiver_id: 'peer-01', status: 'accepted' },
      { id: 'fr-3', sender_id: user.id, receiver_id: 'peer-02', status: 'accepted' },
      { id: 'fr-4', sender_id: user.id, receiver_id: 'peer-03', status: 'accepted' }
    ];
    allPeople = SEED_PEOPLE;
    pendingFriendRequests = [];
    return;
  }

  try {
    const { data } = await supabase
      .from('friend_requests')
      .select('*')
      .or(`sender_id.eq.${user.id},receiver_id.eq.${user.id}`)
      .eq('status', 'accepted');
    friends = data || [];
    const { data: pending } = await supabase.from('friend_requests').select('id,sender_id,receiver_id,status').or(`sender_id.eq.${user.id},receiver_id.eq.${user.id}`).eq('status','pending');
    pendingFriendRequests = pending || [];

    const { data: profs } = await fetchDirectoryWithLastSeen(cols =>
      supabase.from('reviewee_directory').select(cols).neq('id', user.id).limit(200)
    );
    allPeople = profs || [];
  } catch (_err) {
    friends = [];
  }
}

/* ============================================================
   RED DOT UNREAD MESSAGE TRACKING
   ============================================================ */
function lastReadStorageKey() {
  return `sejane-msg-last-read-${user?.id || 'demo'}`;
}

function getLastReadMap() {
  try {
    return JSON.parse(localStorage.getItem(lastReadStorageKey()) || '{}');
  } catch {
    return {};
  }
}

function markThreadRead(senderId) {
  if (!senderId) return;
  const map = getLastReadMap();
  map[senderId] = new Date().toISOString();
  localStorage.setItem(lastReadStorageKey(), JSON.stringify(map));
  checkUnreadMessages();
}

function markAllMessagesRead() {
  if (selectedFriend) markThreadRead(selectedFriend);
}

let lastBrowserNotifiedUnread = 0;
async function checkUnreadMessages() {
  if (!user) return;
  const lastReadMap = getLastReadMap();
  const countsBySender = new Map();

  if (isDemoSession || !supabase) {
    demoMessages.forEach(m => {
      if (m.receiver_id === user.id && m.sender_id !== user.id) {
        const lastSeen = lastReadMap[m.sender_id] || '1970-01-01T00:00:00.000Z';
        if (m.created_at > lastSeen && !(currentView === 'chat' && selectedFriend === m.sender_id)) {
          countsBySender.set(m.sender_id, (countsBySender.get(m.sender_id) || 0) + 1);
        }
      }
    });
  } else {
    try {
      const { data } = await supabase
        .from('messages')
        .select('id, sender_id, created_at')
        .eq('receiver_id', user.id)
        .order('created_at', { ascending: false })
        .limit(100);

      (data || []).forEach(m => {
        const lastSeen = lastReadMap[m.sender_id] || '1970-01-01T00:00:00.000Z';
        if (m.created_at > lastSeen && !(currentView === 'chat' && selectedFriend === m.sender_id)) {
          countsBySender.set(m.sender_id, (countsBySender.get(m.sender_id) || 0) + 1);
        }
      });
    } catch (_err) {}
  }

  unreadSenders = [];
  for (const [sid, count] of countsBySender.entries()) {
    const person = allPeople.find(p => p.id === sid) || SEED_PEOPLE.find(p => p.id === sid);
    unreadSenders.push({
      sender_id: sid,
      sender_name: person?.display_name || 'Someone',
      count
    });
  }

  const totalUnread = unreadSenders.reduce((sum, s) => sum + s.count, 0);
  if (totalUnread > lastBrowserNotifiedUnread && document.visibilityState === 'visible' && 'Notification' in window && Notification.permission === 'granted') {
    try { new Notification('Sejane Study Hub · New message', { body: unreadSenders.map(s => `${s.sender_name}: ${s.count} unread`).join(' · ') }); } catch (_) {}
  }
  lastBrowserNotifiedUnread = totalUnread;
  const badge = $('navMsgBadge');
  if (badge) {
    if (totalUnread > 0) {
      badge.textContent = totalUnread;
      badge.classList.remove('hidden');
    } else {
      badge.classList.add('hidden');
    }
  }

  const alertBtn = $('topbarMsgAlert');
  const alertText = $('topbarMsgAlertText');
  if (alertBtn && alertText) {
    if (unreadSenders.length > 0) {
      const names = unreadSenders.map(s => s.sender_name).join(', ');
      alertText.textContent = `New message from ${names}`;
      alertBtn.classList.remove('hidden');
      alertBtn.onclick = () => {
        selectedFriend = unreadSenders[0].sender_id;
        navigateToView('chat');
      };
    } else {
      alertBtn.classList.add('hidden');
    }
  }
  refreshSectionNotificationDots();
}

function notificationSeenKey(kind) { return `sejane-${kind}-seen-${user?.id || 'guest'}`; }
function getSeenNotificationIds(kind) { try { return new Set(JSON.parse(localStorage.getItem(notificationSeenKey(kind)) || '[]').map(String)); } catch { return new Set(); } }
function setSeenNotificationIds(kind, ids) { try { localStorage.setItem(notificationSeenKey(kind), JSON.stringify([...ids].slice(-250))); } catch (_) {} }
function paintNotificationDot(id, visible) { const el = $(id); if (el) el.classList.toggle('hidden', !visible); }
async function refreshSectionNotificationDots() {
  if (!user || !supabase || isDemoSession) return;
  try {
    const { data: announcements } = await supabase.from('announcements').select('id').order('created_at', { ascending: false }).limit(50);
    const announcementIds = (announcements || []).map(x => String(x.id));
    const seenAnnouncements = getSeenNotificationIds('announcements');
    hasUnreadAnnouncements = announcementIds.some(id => !seenAnnouncements.has(id));
  } catch (_) {}
  try {
    const { data: community } = await supabase.from('community_messages').select('id,sender_id').neq('sender_id', user.id).order('created_at', { ascending: false }).limit(50);
    const communityIds = (community || []).map(x => String(x.id));
    const seenCommunity = getSeenNotificationIds('community');
    hasUnreadCommunity = communityIds.some(id => !seenCommunity.has(id));
  } catch (_) {}
  paintNotificationDot('navAnnouncementsDot', hasUnreadAnnouncements);
  paintNotificationDot('navCommunityDot', hasUnreadCommunity);
}
function markSectionNotificationsRead(kind, rows) {
  const ids = getSeenNotificationIds(kind);
  (rows || []).forEach(row => { if (row?.id != null) ids.add(String(row.id)); });
  setSeenNotificationIds(kind, ids);
  if (kind === 'announcements') hasUnreadAnnouncements = false;
  if (kind === 'community') hasUnreadCommunity = false;
  paintNotificationDot(kind === 'announcements' ? 'navAnnouncementsDot' : 'navCommunityDot', false);
}

async function checkChallengeNotifications() {
  if (!user) return;
  const badge = $('navGamesBadge');
  if (!badge) return;

  let activeCount = 0;
  if (isDemoSession || !supabase) {
    activeCount = demoChallenges.filter(c =>
      !['completed', 'declined', 'cancelled'].includes(c.status) &&
      (c.opponent_id === user.id || c.mode === 'open' || c.mode === 'team')
    ).length;
  } else {
    try {
      const { data } = await supabase
        .from('challenges')
        .select('id, challenger_id, opponent_id, status, challenger_finished, opponent_finished')
        .or(`challenger_id.eq.${user.id},opponent_id.eq.${user.id}`)
        .in('status', ['pending', 'accepted', 'active']);

      activeCount = (data || []).filter(c => {
        if (c.status === 'pending' && c.opponent_id === user.id) return true;
        const myDone = c.challenger_id === user.id ? c.challenger_finished : c.opponent_finished;
        return !myDone && c.opponent_id === user.id;
      }).length;
    } catch (_err) {}
  }

  if (activeCount > 0) {
    badge.textContent = activeCount;
    badge.classList.remove('hidden');
  } else {
    badge.classList.add('hidden');
  }
}

/* ============================================================
   MAIN ROUTER
   ============================================================ */
function render() {
  const titles = {
    menu: 'Menu navigation hub',
    admin: 'CEO member activity',
    dashboard: 'Your study dashboard',
    banks: 'Question Banks',
    friends: 'Reviewees & friends',
    chat: 'Messages (Messenger)',
    profile: 'My student profile',
    study: 'Study tools & calendar',
    resources: 'Lectures, videos & resources',
    community: 'Community Chat',
    games: 'Multiplayer Games Arena',
    wall: 'Community Wall',
    settings: 'Theme & settings',
    journal: 'Study Journal & Notes',
    announcements: 'Announcements',
    about: 'About Sejane REE Review and Study Hub', mediahub: 'Music & Video Hub', calculator: 'Scientific Calculator'
  };

  $('pageTitle').textContent = titles[currentView] || 'Study dashboard';

  const views = {
    menu: renderMenuHub,
    admin: renderCeoAdmin,
    dashboard: renderDashboard,
    banks: renderBanks,
    friends: renderFriends,
    chat: renderChat,
    profile: renderProfile,
    study: renderStudyTools,
    resources: renderResources,
    community: renderCommunity,
    games: renderGamesArena,
    wall: renderCommunityWall,
    settings: renderSettings,
    journal: renderJournal,
    announcements: renderAnnouncements,
    about: renderAboutPage, mediahub: renderMediaHub, calculator: renderScientificCalculator
  };
  (views[currentView] || renderDashboard)();
  content.classList.remove('view-pop-in');
  void content.offsetWidth;
  content.classList.add('view-pop-in');
}

function totalQuestionCount() {
  return banks.reduce((sum, b) => sum + (b.questions?.length || 0), 0);
}

/* ============================================================
   DASHBOARD VIEW
   ============================================================ */
function renderDashboard() {
  const ceo = isCeoAccount(user?.email, profile?.role);
  const portalSubjectsForStats = PORTAL_SUBJECTS[activePortal] || PORTAL_SUBJECTS.electrical;
  const portalBanks = banks.filter(b => portalSubjectsForStats.some(subject => subject.toLowerCase() === (b.subject || '').toLowerCase()));
  const ceoBanks = portalBanks.filter(b => b.is_public && b.profiles?.role === 'ceo');
  const publicBanks = portalBanks.filter(b => b.is_public);
  const myBanks = portalBanks.filter(b => b.owner_id === user.id);

  const quickStartText = ceo
    ? `As CEO (<b>${esc(CEO_EMAIL)}</b>), you can create <b>Public</b> question banks organized by subject and topic (Algebra, Trigonometry, Geometry, etc.) for all reviewees.`
    : `Practice any <b>Public</b> question bank from the CEO or fellow reviewees, and publish your own bank for the community to practice.`;

  const portalSubjects = PORTAL_SUBJECTS[activePortal] || PORTAL_SUBJECTS.electrical;
  const portalSubjectCards = portalSubjects.map(subject => {
    const details = {
      Math: ['MATHEMATICS', 'ALGEBRA • TRIGO • GEOMETRY • CALCULUS', 'Algebra, Trigonometry, Geometry and Calculus.'],
      ESAS: ['ESAS', 'MECHANICS • THERMO • FLUIDS • PEC', 'Mechanics, Thermodynamics, Fluid Mechanics and Economics.'],
      EE: ['ELECTRICAL ENGINEERING', 'CIRCUITS • MACHINES • POWER SYSTEMS', 'Circuits, Transformers, Electrical Machines and Power Systems.'],
      MSTC: ['MATHEMATICS, SCIENCE & TECHNOLOGY', 'MSTC', 'Mathematics, science and technology subjects for Civil Engineering.'],
      HGE: ['HYDRAULICS & GEOTECHNICAL ENGINEERING', 'HGE', 'Hydraulics, soil mechanics and geotechnical engineering.'],
      PSAD: ['PRINCIPLES & STRUCTURAL ANALYSIS / DESIGN', 'PSAD', 'Structural analysis and design subjects.']
    }[subject];
    return `<div class="card span-4 subject-card"><div class="subject-card-head">${subjectLogoSVG(subject, 'subject-logo-lg')}<div><h3>${details[0]}</h3><div class="subject-card-sub">${details[1]}</div></div></div><p style="margin:10px 0 14px;color:#94a3b8;font-size:13px">${details[2]}</p><button type="button" class="primary" onclick="window.subjectBanks('${subject}')">${subjectLogoSVG(subject, 'subject-logo-sm')}<span>Explore ${subject} Topics</span></button></div>`;
  }).join('');

  content.innerHTML = `<div class="card" style="margin-bottom:16px"><div style="display:flex;justify-content:space-between;align-items:center;gap:12px;flex-wrap:wrap"><div><h2>SEJANE REELE REVIEW AND STUDY HUB</h2><p class="muted">Electrical Engineering review, practice, collaboration and study tools in one workspace.</p></div></div><div class="content-grid">
    <div class="card span-4">
      <span class="muted">CEO &amp; PUBLIC BANKS</span>
      <div class="mono" style="font-size:28px;font-weight:800;margin:6px 0;color:#00f0ff">${publicBanks.length}</div>
      <span class="muted">${ceoBanks.length} Official CEO Banks · ${myBanks.length} Yours</span>
    </div>
    <div class="card span-4">
      <span class="muted">QUESTIONS AVAILABLE</span>
      <div class="mono" style="font-size:28px;font-weight:800;margin:6px 0;color:#f59e0b">${portalBanks.reduce((sum, bank) => sum + (bank.questions?.length || 0), 0)}</div>
      <span class="muted">Question banks in Electrical Engineering</span>
    </div>
    <div class="card span-4">
      <span class="muted">FRIENDS &amp; TEAMMATES</span>
      <div class="mono" style="font-size:28px;font-weight:800;margin:6px 0;color:#10b981">${friends.length}</div>
      <span class="muted">Ready for 1v1 &amp; Team Arena</span>
    </div>

    ${portalSubjectCards}

    <div class="card span-8">
      <div style="display:flex;justify-content:space-between;align-items:center;gap:10px;flex-wrap:wrap;margin-bottom:14px">
        <h2>Question Banks by Topic</h2>
        <button type="button" class="primary" onclick="window.newBank()">+ Create bank</button>
      </div>
      <details class="bank-accordion" open>
        <summary><span>📚 Browse question banks by topic</span><small>${portalBanks.length} bank${portalBanks.length === 1 ? '' : 's'}</small></summary>
        ${bankListHTML(portalBanks.slice(0, 12))}
      </details>
    </div>

    <div class="card span-4">
      <h2>Quick actions</h2>
      <p class="muted" style="margin:8px 0 14px;font-size:13px;line-height:1.5">${quickStartText}</p>
      <button type="button" class="primary full" style="margin-bottom:8px" onclick="window.newBank()">+ Create question bank</button>
      <button type="button" class="primary full" style="background:linear-gradient(135deg,#d97706,#f59e0b);color:#090d16;box-shadow:0 0 18px rgba(245,158,11,0.3)" onclick="window.navigateToView('community')">⚔ Enter Game Challenge Arena</button>
    </div>
  </div>`;
  renderFeatureDashboardExtras();
}

/* ============================================================
   SEGREGATED QUESTION BANKS
   ============================================================ */
function bankListHTML(list) {
  if (!list.length) {
    return `<div class="bank-list-scroll"><div class="empty">No question banks found in this topic yet. Create one or switch topics.</div></div>`;
  }
  return `<div class="bank-list-scroll">${list.map(b => {
    const isOwner = b.owner_id === user.id || isCeoAccount(user?.email, profile?.role);
    const author = esc(b.profiles?.display_name || 'Reviewee');
    const authorIsCeo = b.profiles?.role === 'ceo';
    const subj = b.subject || 'EE';
    const subtopic = b.subtopic || 'General';

    return `<div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:12px;padding:12px 0;border-bottom:1px solid rgba(56,189,248,0.15)">
      <div style="display:flex;align-items:center;gap:12px;min-width:0;flex:1">
        ${subjectLogoSVG(subj, 'subject-logo-md')}
        <div style="min-width:0">
          <div style="font-weight:700;font-size:15px;display:flex;align-items:center;flex-wrap:wrap;gap:6px">
            <span>${esc(b.title)}</span>
            <span style="font-size:10px;padding:2px 8px;border-radius:999px;background:rgba(245,158,11,0.16);color:#fbbf24;border:1px solid rgba(245,158,11,0.4)">${esc(subtopic)}</span>
            ${b.is_public
              ? `<span style="font-size:10px;padding:2px 7px;border-radius:999px;background:rgba(0,240,255,0.15);color:#00f0ff;border:1px solid rgba(0,240,255,0.4)">PUBLIC (CEO)</span>`
              : `<span style="font-size:10px;padding:2px 7px;border-radius:999px;background:rgba(148,163,184,0.15);color:#94a3b8">PERSONAL ACCOUNT</span>`}
          </div>
          <div class="muted" style="font-size:12px;margin-top:3px">
            <span class="mono" style="color:#e2e8f0;font-weight:600">${esc(subj)} › ${esc(subtopic)}</span> · <b>${b.questions?.length || 0} questions</b> · By ${b.owner_id === user.id ? 'You' : author}${ceoBadge(authorIsCeo)}
          </div>
        </div>
      </div>
      <div style="display:flex;gap:6px;flex-wrap:wrap">
        <button type="button" class="primary" style="padding:7px 12px;font-size:12px" onclick="window.practiceBank('${b.id}')">▶ Practice</button>
        ${isOwner ? `
          <button type="button" class="primary" style="padding:7px 12px;font-size:12px;background:linear-gradient(135deg,#059669,#10b981);color:#04110b;box-shadow:none" onclick="window.addQuestion('${b.id}')">+ Add MCQ</button>
          <button type="button" class="primary" style="padding:7px 12px;font-size:12px;background:linear-gradient(135deg,#d97706,#f59e0b);color:#090d16;box-shadow:none" onclick="window.bulkImportModal('${b.id}')">⚡ Bulk Import</button>
          <button type="button" class="primary manage-mcq-btn" style="padding:7px 10px;font-size:12px;background:linear-gradient(135deg,#0369a1,#06b6d4);color:#ffffff;border:1px solid rgba(103,232,249,0.75);box-shadow:0 0 16px rgba(6,182,212,0.32);font-weight:800;text-shadow:0 1px 2px rgba(0,0,0,0.35)" onclick="window.manageBankQuestions('${b.id}')">Manage MCQs</button>
          <button type="button" class="primary" style="padding:7px 10px;font-size:12px;background:rgba(255,255,255,0.12);color:#fff;box-shadow:none" onclick="window.editBank('${b.id}')">Edit</button>
          <button type="button" class="chat-delete-btn" style="padding:7px 10px;font-size:12px;font-weight:700" onclick="window.deleteBank('${b.id}')">🗑 Delete</button>
        ` : ''}
      </div>
    </div>`;
  }).join('')}</div>`;
}

window.deleteBank = async id => {
  const bank = banks.find(b => b.id === id);
  if (!bank) return;
  if (!confirm(`Delete "${bank.title}" and all its questions? This cannot be undone.`)) return;

  if (isDemoSession || !supabase) {
    banks = banks.filter(b => b.id !== id);
    toast('Question bank deleted.');
    render();
    return;
  }

  try {
    await supabase.from('questions').delete().eq('bank_id', id);
    const { error } = await supabase.from('question_banks').delete().eq('id', id);
    if (error) throw error;
    banks = banks.filter(b => b.id !== id);
    toast('Question bank deleted.');
    render();
  } catch (err) {
    toast(`Could not delete bank: ${err.message}`);
  }
};

window.manageBankQuestions = async id => {
  const bank = banks.find(b => b.id === id);
  if (!bank) return;
  let qs = bank.questions || [];
  if (!isDemoSession && supabase) {
    const { data, error } = await supabase.from('questions').select('*').eq('bank_id', id).order('created_at');
    if (error) return toast(error.message);
    qs = data || [];
  }
  content.innerHTML = `<div class="card" style="max-width:820px;margin:0 auto">
    <div style="display:flex;justify-content:space-between;align-items:center;gap:10px;flex-wrap:wrap;margin-bottom:14px">
      <div>
        <h2>Manage Questions — "${esc(bank.title)}"</h2>
        <p class="muted">${qs.length} question(s) in this bank</p>
      </div>
      <div style="display:flex;gap:8px">
        <button type="button" class="primary" onclick="window.addQuestion('${bank.id}')">+ Add MCQ</button>
        <button type="button" class="logout" style="width:auto" onclick="window.backBanks()">Back</button>
      </div>
    </div>
    ${qs.length ? qs.map((q, idx) => `
      <div style="padding:12px;border:1px solid var(--border-hv);border-radius:12px;margin-bottom:10px;display:flex;justify-content:space-between;gap:12px;align-items:flex-start">
        <div style="min-width:0;flex:1">
          <div style="font-weight:700">Q${idx + 1}. ${esc(q.question_text)}</div>
          <div class="muted" style="margin-top:4px">Answer: <b style="color:#10b981">${esc(q.correct_answer)}</b> · ${esc(q['choice_' + (q.correct_answer || 'a').toLowerCase()] || '')}</div>
        </div>
        <button type="button" class="chat-delete-btn" onclick="window.deleteSingleQuestion('${bank.id}','${q.id}')">Remove</button>
      </div>
    `).join('') : '<div class="empty">No questions in this bank yet.</div>'}
  </div>`;
};

window.deleteSingleQuestion = async (bankId, questionId) => {
  if (!confirm('Remove this question from the bank?')) return;
  if (isDemoSession || !supabase) {
    const bank = banks.find(b => b.id === bankId);
    if (bank) bank.questions = (bank.questions || []).filter(q => q.id !== questionId);
    toast('Question removed.');
    return window.manageBankQuestions(bankId);
  }
  const { error } = await supabase.from('questions').delete().eq('id', questionId);
  if (error) return toast(error.message);
  await loadBanks();
  toast('Question removed.');
  window.manageBankQuestions(bankId);
};

function renderBanks() {
  const portalSubjects = PORTAL_SUBJECTS[activePortal] || PORTAL_SUBJECTS.electrical;
  const myOnly = window.myBankOnly === true;
  let filtered = myOnly
    ? banks.filter(b => b.owner_id === user?.id)
    : banks.filter(b => b.is_public && portalSubjects.some(subject => subject.toLowerCase() === (b.subject || '').toLowerCase()));
  if (activeSubjectFilter !== 'all') {
    filtered = filtered.filter(b => (b.subject || '').toLowerCase() === activeSubjectFilter.toLowerCase());
    if (activeSubtopicFilter && activeSubtopicFilter !== 'All') {
      filtered = filtered.filter(b => (b.subtopic || 'General') === activeSubtopicFilter);
    }
  }

  const subtopics = activeSubjectFilter !== 'all' ? (SUBJECT_SUBTOPICS[activeSubjectFilter] || []) : [];

  content.innerHTML = `<div class="card">
    <div style="display:flex;justify-content:space-between;align-items:center;gap:10px;flex-wrap:wrap;margin-bottom:14px">
      <div>
        <h2>Question Bank Library</h2>
        <p class="muted">Browse public banks or open your private collection in My MCQ Bank.</p>
      </div>
      <button type="button" class="primary" onclick="window.newBank()">+ New bank</button>
    </div>

    <div style="display:flex;gap:8px;margin-bottom:12px;flex-wrap:wrap">
      <button type="button" class="filter-pill ${!myOnly ? 'active-filter' : ''}" onclick="window.showPublicBanks()">🌐 Public Bank</button>
      <button type="button" class="filter-pill ${myOnly ? 'active-filter' : ''}" onclick="window.showMyBanks()">📁 My MCQ Bank</button>
    </div>
    <div style="display:flex;gap:8px;margin-bottom:12px;flex-wrap:wrap">
      <button type="button" class="filter-pill ${activeSubjectFilter === 'all' ? 'active-filter' : ''}" onclick="window.subjectBanks('all')"><span>All Subjects</span></button>
      ${portalSubjects.map(subject => `<button type="button" class="filter-pill ${activeSubjectFilter === subject ? 'active-filter' : ''}" onclick="window.subjectBanks('${subject}')">${subjectLogoSVG(subject, 'subject-logo-sm')}<span>${subject}</span></button>`).join('')}
    </div>

    ${subtopics.length ? `
      <div class="subtopic-bar">
        <button type="button" class="subtopic-chip ${activeSubtopicFilter === 'All' ? 'active' : ''}" onclick="window.setSubtopicFilter('All')">All ${esc(activeSubjectFilter)} Topics</button>
        ${subtopics.map(st => `
          <button type="button" class="subtopic-chip ${activeSubtopicFilter === st ? 'active' : ''}" onclick="window.setSubtopicFilter('${esc(st)}')">${esc(st)}</button>
        `).join('')}
      </div>
    ` : ''}

    <details class="bank-accordion" open>
      <summary><span>${myOnly ? '📁 My MCQ Bank' : '📚 Public Question Banks'} · ${activeSubjectFilter === 'all' ? 'All Subjects' : activeSubjectFilter} ${activeSubtopicFilter !== 'All' ? `› ${activeSubtopicFilter}` : ''}</span><small>${filtered.length} bank${filtered.length === 1 ? '' : 's'}</small></summary>
      <div id="bankList">${bankListHTML(filtered)}</div>
    </details>
  </div>`;
}

window.myBankOnly = false;
window.showPublicBanks = () => { window.myBankOnly = false; renderBanks(); };
window.showMyBanks = () => { window.myBankOnly = true; activeSubjectFilter = 'all'; activeSubtopicFilter = 'All'; renderBanks(); };

window.subjectBanks = subject => {
  activeSubjectFilter = subject;
  activeSubtopicFilter = 'All';
  currentView = 'banks';
  document.querySelectorAll('.navitem').forEach(x => x.classList.toggle('active', x.dataset.view === 'banks'));
  renderBanks();
};

window.setSubtopicFilter = st => {
  activeSubtopicFilter = st;
  renderBanks();
};

window.newBank = () => bankModal();
window.editBank = id => bankModal(banks.find(b => b.id === id));

function bankModal(bank = null) {
  const ceo = isCeoAccount(user?.email, profile?.role);
  const defaultSubject = bank?.subject || (activeSubjectFilter !== 'all' ? activeSubjectFilter : (PORTAL_SUBJECTS[activePortal] || PORTAL_SUBJECTS.electrical)[0]);
  const defaultSubtopic = bank?.subtopic || (SUBJECT_SUBTOPICS[defaultSubject]?.[0] || '');
  const defaultPublic = bank ? Boolean(bank.is_public) : false;
  const allPresetTopics = [...new Set(Object.values(SUBJECT_SUBTOPICS).flat())];
  const availableSubjects = [...new Set([...PORTAL_SUBJECTS.electrical, 'Pre-Board', 'Mock Exam'])];

  content.innerHTML = `<div class="card" style="max-width:640px;margin:0 auto">
    <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:14px">
      <h2>${bank ? 'Edit Question Bank' : 'Create Question Bank'}</h2>
      <button type="button" class="logout" style="width:auto" onclick="window.backBanks()">Cancel</button>
    </div>
    <form id="bankForm">
      <label>Bank Title
        <input id="bankTitle" value="${esc(bank?.title || '')}" placeholder="e.g., Custom Circuit Analysis / Refresher Set" required>
      </label>
      <div class="two-col-grid" style="gap:12px">
        <label>Subject (Choose or Type Any Subject)
          <input id="bankSubject" list="subjectOptionsList" value="${esc(defaultSubject)}" placeholder="e.g. Math, ESAS, EE, or Custom" required>
          <datalist id="subjectOptionsList">
            ${availableSubjects.map(subject => `<option value="${subject}">`).join('')}
          </datalist>
        </label>
        <label>Topic / Sub-category (Choose or Type Any Topic)
          <input id="bankSubtopic" list="subtopicOptionsList" value="${esc(defaultSubtopic)}" placeholder="Type any topic name..." required>
          <datalist id="subtopicOptionsList">
            ${allPresetTopics.map(st => `<option value="${esc(st)}">`).join('')}
          </datalist>
        </label>
      </div>
      <label style="display:flex;align-items:center;gap:10px;cursor:pointer;margin-top:6px">
        <input type="checkbox" id="bankPublic" style="width:auto;margin:0" ${defaultPublic ? 'checked' : ''}>
        <span>Publish to <b>Public Question Bank</b> (Visible to all reviewees &amp; Challenge Arena)</span>
      </label>
      <div style="padding:10px 12px;border-radius:10px;background:rgba(56,189,248,0.08);border:1px solid rgba(56,189,248,0.25);font-size:12px;color:#cbd5e1;margin-top:6px">
        🔒 <b>Private by default:</b> Your bank stays in My MCQ Bank. Turn on Public Question Bank only when you want to share it with reviewees.
      </div>
      <div style="display:flex;gap:10px;margin-top:16px">
        <button type="submit" class="primary">${bank ? 'Save Changes' : 'Create Bank'}</button>
        <button type="button" class="primary" style="background:rgba(255,255,255,0.12);color:#fff;box-shadow:none" onclick="window.backBanks()">Back</button>
      </div>
    </form>
  </div>`;

  $('bankForm').onsubmit = async e => {
    e.preventDefault();
    const title = $('bankTitle').value.trim();
    const subject = $('bankSubject').value.trim() || 'General';
    const subtopic = $('bankSubtopic').value.trim() || 'General';
    const is_public = Boolean($('bankPublic')?.checked);
    if (!title) return;

    if (isDemoSession || !supabase) {
      if (bank) {
        bank.title = title;
        bank.subject = subject;
        bank.subtopic = subtopic;
        bank.is_public = is_public;
        toast('Bank updated in preview mode.');
      } else {
        banks.unshift({
          id: 'demo-bank-' + Date.now(),
          owner_id: user.id,
          title,
          subject,
          subtopic,
          is_public,
          profiles: { display_name: profile?.display_name || 'Reviewee', role: profile?.role || 'reviewee' },
          questions: []
        });
        toast('Question bank created!');
      }
      currentView = 'banks';
      renderBanks();
      return;
    }

    try {
      if (bank) {
        const { error } = await supabase
          .from('question_banks')
          .update({ title, subject, subtopic, is_public })
          .eq('id', bank.id);
        if (error) throw error;
        toast('Question bank updated!');
      } else {
        const { error } = await supabase
          .from('question_banks')
          .insert({ owner_id: user.id, title, subject, subtopic, is_public });
        if (error) throw error;
        toast('Question bank created! Add MCQs now.');
      }
      await loadBanks();
      currentView = 'banks';
      renderBanks();
    } catch (err) {
      toast(err.message);
    }
  };
}

window.addQuestion = id => questionModal(banks.find(b => b.id === id));

function questionModal(bank) {
  if (!bank) return;
  const ceo = isCeoAccount(user?.email, profile?.role);
  content.innerHTML = `<div class="card" style="max-width:720px;margin:0 auto">
    <div style="display:flex;justify-content:space-between;align-items:center;gap:12px;margin-bottom:14px">
      <div style="display:flex;align-items:center;gap:10px">
        ${subjectLogoSVG(bank.subject, 'subject-logo-md')}
        <div>
          <h2>+ Add MCQ to "${esc(bank.title)}"</h2>
          <small class="muted">${esc(bank.subject)} › ${esc(bank.subtopic || 'General')}</small>
        </div>
      </div>
      <button type="button" class="logout" style="width:auto" onclick="window.backBanks()">Done / Back</button>
    </div>
    <form id="singleMcqForm">
      <label>Question Text<textarea id="mcqQ" rows="3" placeholder="Enter question..." required></textarea></label>
      <div class="two-col-grid" style="gap:10px">
        <label>Choice A<input id="mcqA" required></label>
        <label>Choice B<input id="mcqB" required></label>
        <label>Choice C<input id="mcqC" required></label>
        <label>Choice D<input id="mcqD" required></label>
      </div>
      <label>Correct Answer
        <select id="mcqCorrect">
          <option value="A">A</option>
          <option value="B">B</option>
          <option value="C">C</option>
          <option value="D">D</option>
        </select>
      </label>
      <label>Step-by-step Solution / Explanation<textarea id="mcqExp" rows="3" placeholder="Formula and solution..."></textarea></label>
      <div style="display:flex;gap:10px;margin-top:10px;flex-wrap:wrap">
        <button type="submit" class="primary">Save &amp; Add Another Question</button>
        <button type="button" class="primary" style="background:rgba(255,255,255,0.12);color:#fff;box-shadow:none" onclick="window.backBanks()">Finish</button>
      </div>
    </form>
  </div>`;

  $('singleMcqForm').onsubmit = async e => {
    e.preventDefault();
    const payload = {
      id: 'q-' + Date.now() + '-' + Math.random().toString(36).slice(2, 6),
      bank_id: bank.id,
      question_text: $('mcqQ').value.trim(),
      choice_a: $('mcqA').value.trim(),
      choice_b: $('mcqB').value.trim(),
      choice_c: $('mcqC').value.trim(),
      choice_d: $('mcqD').value.trim(),
      correct_answer: $('mcqCorrect').value,
      explanation: $('mcqExp').value.trim()
    };

    if (isDemoSession || !supabase) {
      bank.questions = bank.questions || [];
      bank.questions.push(payload);
      toast('Saved in preview mode! Ready for next question.');
      $('singleMcqForm').reset();
      return;
    }

    try {
      const { id: _omitId, ...dbPayload } = payload;
      const { error } = await supabase.from('questions').insert(dbPayload);
      if (error) throw error;
      toast('Saved! Ready for next question.');
      $('singleMcqForm').reset();
      await loadBanks();
    } catch (err) {
      toast(err.message);
    }
  };
}

let activeBulkImportBankId = null;
let bulkImportHistoryPushed = false;

function saveBulkImportState() {
  try {
    const bulk = $('bulkText');
    sessionStorage.setItem(`sejane-bulk-open-${user?.id || 'guest'}`, JSON.stringify({
      bankId: activeBulkImportBankId,
      text: bulk?.value || '',
      savedAt: Date.now()
    }));
  } catch (_) {}
}

function clearBulkImportState() {
  activeBulkImportBankId = null;
  bulkImportHistoryPushed = false;
  try { sessionStorage.removeItem(`sejane-bulk-open-${user?.id || 'guest'}`); } catch (_) {}
}

window.bulkImportModal = (id, restoring = false) => {
  const bank = banks.find(b => b.id === id);
  if (!bank) return;
  activeBulkImportBankId = id;
  if (!restoring && window.location.hash === '#banks' && !bulkImportHistoryPushed) {
    window.history.pushState({ view: 'banks', bulkImport: true, bankId: id }, '', '#banks?bulk=1');
    bulkImportHistoryPushed = true;
  }
  if (!bank) return;
  const ceo = isCeoAccount(user?.email, profile?.role);
  content.innerHTML = `<div class="card" style="max-width:820px;margin:0 auto">
    <div style="display:flex;justify-content:space-between;align-items:center;gap:12px;margin-bottom:12px">
      <div style="display:flex;align-items:center;gap:10px">
        ${subjectLogoSVG(bank.subject, 'subject-logo-md')}
        <h2>⚡ Bulk Import MCQs — "${esc(bank.title)}"</h2>
      </div>
      <button type="button" class="logout" style="width:auto" onclick="window.backBanks()">Cancel</button>
    </div>
    <p style="font-size:13px;color:#94a3b8;margin-bottom:10px">
      Paste questions (1 question per line) using this exact format:<br>
      <code style="color:#00f0ff">Question | Choice A | Choice B | Choice C | Choice D | CorrectLetter | Explanation</code>
    </p>
    <textarea id="bulkText" rows="10" placeholder="What is the unit of inductance? | Farad | Henry | Ohm | Tesla | B | Inductance is measured in Henries (H)."></textarea>
    <button type="button" class="primary full" style="margin-top:12px" id="runBulkBtn">Upload All Questions</button>
  </div>`;

  try {
    const saved = JSON.parse(sessionStorage.getItem(`sejane-bulk-open-${user?.id || 'guest'}`) || 'null');
    if (saved && saved.bankId === id && saved.text) $('bulkText').value = saved.text;
  } catch (_) {}

  $('bulkText').addEventListener('input', saveBulkImportState);
  saveBulkImportState();

  $('runBulkBtn').onclick = async () => {
    const lines = $('bulkText').value.split('\n').map(l => l.trim()).filter(Boolean);
    const rows = [];
    for (const line of lines) {
      const parts = line.split('|').map(p => p.trim());
      if (parts.length < 6) continue;
      const ans = parts[5].toUpperCase();
      if (!['A', 'B', 'C', 'D'].includes(ans)) continue;
      rows.push({
        id: 'q-bulk-' + Date.now() + '-' + Math.random().toString(36).slice(2, 7),
        bank_id: bank.id,
        question_text: parts[0],
        choice_a: parts[1],
        choice_b: parts[2],
        choice_c: parts[3],
        choice_d: parts[4],
        correct_answer: ans,
        explanation: parts[6] || ''
      });
    }

    if (!rows.length) {
      toast('No valid lines found.');
      return;
    }

    if (isDemoSession || !supabase) {
      bank.questions = (bank.questions || []).concat(rows);
      toast(`Imported ${rows.length} questions!`);
      await window.backBanks();
      return;
    }

    try {
      const dbRows = rows.map(({ id: _omitId, ...rest }) => rest);
      const { error } = await supabase.from('questions').insert(dbRows);
      if (error) throw error;
      toast(`Successfully uploaded ${rows.length} questions!`);
      await loadBanks();
      await window.backBanks();
    } catch (err) {
      toast(err.message);
    }
  };
};

function practiceStorageKey() {
  return `sejane-active-practice-${user?.id || 'guest'}`;
}

function savePracticeSession() {
  if (!isPracticing || !activeBank || !quizQuestions.length) return;
  try {
    const snapshot = JSON.stringify({
      bankId: activeBank.id,
      questions: quizQuestions,
      index: quizIndex,
      answers: quizAnswers,
      checked: quizChecked,
      mistakesReview: isMistakesReview,
      savedAt: Date.now()
    });
    // sessionStorage is fast for the current tab; localStorage survives tab discard/reload.
    sessionStorage.setItem(practiceStorageKey(), snapshot);
    localStorage.setItem(practiceStorageKey(), snapshot);
  } catch (_err) {}
}

function clearPracticeSession() {
  try { sessionStorage.removeItem(practiceStorageKey()); } catch (_err) {}
  try { localStorage.removeItem(practiceStorageKey()); } catch (_err) {}
}

function restorePracticeSession() {
  try {
    // Prefer the current-tab copy, then fall back to the durable copy after reload/tab discard.
    const raw = sessionStorage.getItem(practiceStorageKey()) || localStorage.getItem(practiceStorageKey());
    if (!raw) return;
    const saved = JSON.parse(raw);
    const bank = banks.find(b => b.id === saved.bankId);
    if (!bank || !Array.isArray(saved.questions) || !saved.questions.length) {
      clearPracticeSession();
      return;
    }
    activeBank = bank;
    quizQuestions = saved.questions;
    quizIndex = Math.min(Math.max(Number(saved.index) || 0, 0), quizQuestions.length - 1);
    quizAnswers = saved.answers || {};
    quizChecked = saved.checked || {};
    isMistakesReview = Boolean(saved.mistakesReview);
    // Synchronize both stores immediately so the restored position remains durable.
    sessionStorage.setItem(practiceStorageKey(), raw);
    localStorage.setItem(practiceStorageKey(), raw);
    isPracticing = true;
    currentView = 'banks';
  } catch (_err) {
    clearPracticeSession();
  }
}

function seenPracticeStorageKey(bankId) {
  return `sejane-seen-practice-${user?.id || 'guest'}-${bankId}`;
}

function getSeenPracticeIds(bankId) {
  try {
    return new Set(JSON.parse(localStorage.getItem(seenPracticeStorageKey(bankId)) || '[]'));
  } catch {
    return new Set();
  }
}

function markPracticeQuestionSeen(bankId, questionId) {
  if (!bankId || !questionId) return;
  const seen = getSeenPracticeIds(bankId);
  seen.add(String(questionId));
  localStorage.setItem(seenPracticeStorageKey(bankId), JSON.stringify([...seen]));
}

function resetSeenPracticeIds(bankId) {
  localStorage.removeItem(seenPracticeStorageKey(bankId));
}

function shuffleArray(arr) {
  const copy = [...arr];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

window.practiceBank = async id => {
  const b = banks.find(x => x.id === id);
  if (!b) return;

  let loadedQuestions = [];
  if (isDemoSession || !supabase) {
    loadedQuestions = b.questions || [];
  } else {
    try {
      const { data, error } = await supabase.from('questions').select('*').eq('bank_id', id);
      if (error) throw error;
      loadedQuestions = data || [];
    } catch (err) {
      toast(err.message);
      return;
    }
  }

  if (!loadedQuestions.length) {
    toast('This bank has no questions yet.');
    return;
  }

  // Non-repeating random queue: exclude questions already answered in previous practice rounds
  // until every single question in the bank has been exhausted, then start a fresh shuffled cycle.
  let seenIds = getSeenPracticeIds(id);
  let remaining = loadedQuestions.filter(q => !seenIds.has(String(q.id)));
  if (!remaining.length) {
    resetSeenPracticeIds(id);
    seenIds = new Set();
    remaining = [...loadedQuestions];
    toast('🎉 All questions have been used. A new randomized cycle has started.');
  } else if (seenIds.size > 0) {
    toast(`Continuing unseen random questions (${remaining.length} of ${loadedQuestions.length} left bago maulit).`);
  }

  loadedQuestions = shuffleArray(remaining);

  activeBank = b;
  isMistakesReview = false;
  quizQuestions = loadedQuestions;
  quizIndex = 0;
  quizAnswers = {};
  quizChecked = {};
  isPracticing = true;
  window.history.pushState({ view: currentView, practice: true }, '', window.location.href);
  savePracticeSession();
  renderQuiz();
};

function renderQuiz() {
  const q = quizQuestions[quizIndex];
  if (!q) return;
  const answered = Boolean(quizChecked[quizIndex]);
  const selected = quizAnswers[quizIndex];
  const checkedIndices = Object.keys(quizChecked).filter(k => quizChecked[k]).map(Number);
  const correctCount = checkedIndices.filter(i => quizAnswers[i] === quizQuestions[i]?.correct_answer).length;
  const wrongCount = checkedIndices.length - correctCount;
  const accuracyPct = checkedIndices.length ? Math.round((correctCount / checkedIndices.length) * 100) : 0;
  const progressPct = Math.round((checkedIndices.length / quizQuestions.length) * 100);
  const wrongQuestionIndices = checkedIndices.filter(i => quizAnswers[i] !== quizQuestions[i]?.correct_answer);

  content.innerHTML = `<div class="card">
    <div style="display:flex;justify-content:space-between;align-items:center;gap:12px;flex-wrap:wrap">
      <div style="display:flex;align-items:center;gap:12px">
        ${subjectLogoSVG(activeBank.subject, 'subject-logo-lg')}
        <div>
          <span class="mono" style="color:#00f0ff;font-size:12px;font-weight:700">${esc(activeBank.subject)} › ${esc(activeBank.subtopic || 'General')} · ${esc(activeBank.title)}</span>
          <h2 style="margin-top:4px">${isMistakesReview ? 'Mistakes Review' : 'Practice mode'}</h2>
        </div>
      </div>
      <button type="button" class="logout" style="width:auto" onclick="window.backBanks()">Exit practice</button>
    </div>

    <div class="game-hud" style="margin:14px 0 10px">
      <div class="game-hud-box">
        <div class="game-hud-label">CORRECT</div>
        <div class="game-hud-val" style="color:#10b981">✓ ${correctCount}</div>
      </div>
      <div class="game-hud-box">
        <div class="game-hud-label">WRONG</div>
        <div class="game-hud-val" style="color:#f43f5e">✗ ${wrongCount}</div>
      </div>
      <div class="game-hud-box">
        <div class="game-hud-label">ACCURACY</div>
        <div class="game-hud-val" style="color:#00f0ff">${accuracyPct}%</div>
      </div>
      <div class="game-hud-box">
        <div class="game-hud-label">PROGRESS</div>
        <div class="game-hud-val" style="color:#f59e0b">${checkedIndices.length} / ${quizQuestions.length}</div>
      </div>
    </div>

    <div class="challenge-progress" style="margin-bottom:10px" title="${progressPct}% completed">
      <div style="width:${progressPct}%"></div>
    </div>

    <div style="display:flex;justify-content:space-between;margin:8px 0 14px;font-size:13px;color:#94a3b8">
      <span>Question ${quizIndex + 1} of ${quizQuestions.length} (No-Repeat Random Deck)</span>
      <span>${quizQuestions.length - checkedIndices.length} remaining · ${progressPct}% done</span>
    </div>
    <div class="practice-workspace">
      <section class="practice-question-pane">
        <div style="font-size:16px;font-weight:600;margin:14px 0;line-height:1.5">${esc(q.question_text)}</div>
        <div id="choices" style="display:flex;flex-direction:column;gap:8px;margin-bottom:14px">
          ${['A', 'B', 'C', 'D'].map(l => {
            const val = q['choice_' + l.toLowerCase()];
            const isCorrectChoice = answered && l === q.correct_answer;
            const isWrongChoice = answered && l === selected && selected !== q.correct_answer;
            const border = isCorrectChoice ? '#10b981' : isWrongChoice ? '#f43f5e' : 'rgba(56,189,248,0.25)';
            const background = isCorrectChoice ? 'rgba(16,185,129,0.16)' : isWrongChoice ? 'rgba(244,63,94,0.14)' : 'rgba(5,10,22,0.8)';
            return `<label style="display:flex;align-items:center;gap:10px;padding:11px 14px;border-radius:10px;border:1px solid ${border};background:${background};cursor:${answered ? 'default' : 'pointer'}">
              <input type="radio" name="choice" value="${l}" style="width:auto;margin:0" ${selected === l ? 'checked' : ''} ${answered ? 'disabled' : `onchange="window.checkAnswer('${l}')"`}>
              <b>${l}.</b> <span>${esc(val)}</span>
              ${isCorrectChoice ? '<strong style="margin-left:auto;color:#10b981">✓ Correct</strong>' : ''}
              ${isWrongChoice ? '<strong style="margin-left:auto;color:#f43f5e">✗ Your answer</strong>' : ''}
            </label>`;
          }).join('')}
        </div>
        ${answered ? feedbackHTML(q, selected) : `<p class="muted" style="font-size:12px;margin:8px 0">Select an option to immediately reveal the correct answer and explanation.</p>`}
        <div style="display:flex;gap:10px;margin-top:18px;flex-wrap:wrap">
          <button type="button" class="primary" style="background:rgba(255,255,255,0.12);color:#fff;box-shadow:none" ${quizIndex === 0 ? 'disabled' : ''} onclick="window.quizPrev()">← Previous</button>
          <button type="button" class="primary" onclick="window.quizNext()">${quizIndex === quizQuestions.length - 1 ? 'Finish' : 'Next question →'}</button>
        </div>
      </section>
      <aside class="practice-mistakes-panel" aria-live="polite">
        <div class="practice-mistakes-heading">
          <div><strong>⚠ Mistakes to Review</strong><small>Updates while you practice</small></div>
          <span class="practice-mistake-count">${wrongQuestionIndices.length}</span>
        </div>
        ${wrongQuestionIndices.length ? `<div class="practice-mistakes-list">
          ${wrongQuestionIndices.map((i, n) => {
            const missed = quizQuestions[i];
            const yourAnswer = quizAnswers[i];
            const correctAnswer = missed.correct_answer;
            return `<button type="button" class="practice-mistake-item ${i === quizIndex ? 'active' : ''}" onclick="window.jumpToQuestion(${i})">
              <span class="practice-mistake-number">Q${i + 1}</span>
              <span class="practice-mistake-copy">
                <b>${esc((missed.question_text || 'Question').slice(0, 105))}${(missed.question_text || '').length > 105 ? '…' : ''}</b>
                <small>Your answer: ${esc(yourAnswer)} · Correct: ${esc(correctAnswer)}</small>
              </span>
              <span class="practice-mistake-arrow">↗</span>
            </button>`;
          }).join('')}
        </div><p class="practice-mistakes-hint">Select any item to revisit its correct answer and explanation.</p>` : `<div class="practice-no-mistakes">✓ No mistakes yet. Keep going!</div>`}
      </aside>
    </div>
  </div>`;
}

function feedbackHTML(q, selected) {
  const isCorrect = selected === q.correct_answer;
  return `<div style="margin-top:14px;padding:14px;border-radius:12px;border:1px solid ${isCorrect ? '#10b981' : '#f43f5e'};background:${isCorrect ? 'rgba(16,185,129,0.12)' : 'rgba(244,63,94,0.12)'}">
    <b>${isCorrect ? '✓ Correct!' : '✗ Not quite.'}</b><br>
    Correct answer: <b>${q.correct_answer}</b> — ${esc(q['choice_' + String(q.correct_answer || '').toLowerCase()])}
    <hr style="border-color:rgba(255,255,255,0.1);margin:8px 0">
    <b>Explanation / Solution:</b><br>${esc(q.explanation || 'No explanation provided for this question.')}
  </div>`;
}

window.checkAnswer = choice => {
  if (quizChecked[quizIndex]) return;
  const v = choice || document.querySelector('input[name=choice]:checked')?.value;
  if (!v) return toast('Select an answer first.');
  quizAnswers[quizIndex] = v;
  quizChecked[quizIndex] = true;
  const currentQ = quizQuestions[quizIndex];
  if (activeBank?.id && currentQ?.id) {
    markPracticeQuestionSeen(activeBank.id, currentQ.id);
  }
  savePracticeSession();
  renderQuiz();
};
window.jumpToQuestion = index => {
  const target = Number(index);
  if (!Number.isInteger(target) || target < 0 || target >= quizQuestions.length) return;
  quizIndex = target;
  savePracticeSession();
  renderQuiz();
};
window.quizPrev = () => {
  if (quizIndex > 0) {
    quizIndex--;
    savePracticeSession();
    renderQuiz();
  }
};
window.quizNext = () => {
  if (quizIndex < quizQuestions.length - 1) {
    quizIndex++;
    savePracticeSession();
    renderQuiz();
  } else {
    const correct = quizQuestions.filter((q, i) => Boolean(quizChecked[i]) && quizAnswers[i] === q.correct_answer).length;
    const wrongQuestions = quizQuestions.filter((q, i) => Boolean(quizChecked[i]) && quizAnswers[i] !== q.correct_answer);
    const wrong = wrongQuestions.length;
    const skipped = quizQuestions.length - correct - wrong;
    const pct = quizQuestions.length ? Math.round((correct / quizQuestions.length) * 100) : 0;
    const wasMistakesReview = isMistakesReview;
    content.innerHTML = `<div class="card">
      <h2>${wasMistakesReview ? 'Mistakes Review Completed' : 'Practice Session Completed'}</h2>
      <div class="mono" style="font-size:32px;font-weight:800;color:#00f0ff;margin:10px 0">${correct} / ${quizQuestions.length} (${pct}%)</div>
      <div style="display:flex;gap:16px;margin-bottom:16px;font-size:15px;flex-wrap:wrap">
        <span style="color:#10b981;font-weight:800">✓ Correct: ${correct}</span>
        <span style="color:#f43f5e;font-weight:800">✗ Incorrect: ${wrong}</span>
        ${skipped ? `<span class="muted">Not answered: ${skipped}</span>` : ''}
      </div>
      ${!wasMistakesReview && wrongQuestions.length ? `<div class="card" style="margin:12px 0;border:1px solid rgba(244,63,94,.45)"><h3>⚠ Your mistakes are ready</h3><p class="muted">Answer only the ${wrongQuestions.length} question${wrongQuestions.length === 1 ? '' : 's'} you got wrong. This is a separate round from your regular practice.</p><button type="button" class="primary" onclick="window.startMistakesReview()">↻ Answer My Mistakes (${wrongQuestions.length})</button></div>` : ''}
      ${!wasMistakesReview && !wrongQuestions.length ? '<p style="color:#10b981;font-weight:700">Excellent! You got every question right. No mistakes to review.</p>' : ''}
      ${wasMistakesReview && wrongQuestions.length ? `<button type="button" class="primary" onclick="window.retryMistakesReview()">↻ Retry Incorrect Questions (${wrongQuestions.length})</button>` : ''}
      <div style="display:flex;gap:10px;flex-wrap:wrap;margin-top:12px">
        ${wasMistakesReview ? '' : `<button type="button" class="primary" style="background:rgba(255,255,255,0.15);color:#fff;box-shadow:none" onclick="window.reviewAll()">Review original answers</button>`}
        <button type="button" class="primary" onclick="window.practiceBank('${esc(activeBank.id)}')">▶ Practice Next Unseen Set</button>
        <button type="button" class="primary" style="background:rgba(255,255,255,0.12);color:#fff;box-shadow:none" onclick="window.backBanks()">Return to banks</button>
      </div>
    </div>`;
  }
};
window.startMistakesReview = () => {
  const missed = quizQuestions.filter((q, i) => quizAnswers[i] !== q.correct_answer);
  if (!missed.length) return toast('No incorrect answers to review.');
  quizQuestions = shuffleArray(missed);
  quizIndex = 0; quizAnswers = {}; quizChecked = {}; isMistakesReview = true;
  savePracticeSession(); renderQuiz();
};
window.retryMistakesReview = () => window.startMistakesReview();
window.reviewAll = () => {
  quizIndex = 0;
  savePracticeSession();
  renderQuiz();
};
window.backBanks = async () => {
  isPracticing = false;
  isMistakesReview = false;
  clearPracticeSession();
  clearBulkImportState();
  // Remove only the temporary Bulk Import history entry, never the real page history.
  if (window.location.hash === '#banks?bulk=1' && window.history.state?.bulkImport) {
    window.history.back();
  }
  await loadBanks();
  navigateToView('banks', false);
};

/* ============================================================
   MESSENGER-STYLE PRIVATE MESSAGES
   - Fixed-height chat box (does not stretch screen when long)
   - Real-time "Active now" indicator only when truly online
   ============================================================ */

/* ============================================================
   UNSEND MESSAGE FOR YOU & FOR EVERYONE (PRIVATE & COMMUNITY)
   ============================================================ */
const UNSENT_EVERYONE_MARKER = '__SEJANE_UNSENT_EVERYONE__';

function hiddenMessagesStorageKey(scope = 'private') {
  return `sejane-hidden-${scope}-msgs-${user?.id || 'guest'}`;
}

function getHiddenMessageIds(scope = 'private') {
  try {
    return new Set(JSON.parse(localStorage.getItem(hiddenMessagesStorageKey(scope)) || '[]'));
  } catch {
    return new Set();
  }
}

function hideMessageForMe(scope, msgId) {
  const set = getHiddenMessageIds(scope);
  set.add(String(msgId));
  localStorage.setItem(hiddenMessagesStorageKey(scope), JSON.stringify([...set]));
}

function isMessageUnsentForEveryone(m) {
  return Boolean(m?.is_unsent) || m?.body === UNSENT_EVERYONE_MARKER;
}

window.openUnsendChoiceModal = (scope, msgId, isMine) => {
  const existing = document.getElementById('unsendChoiceModal');
  if (existing) existing.remove();

  const modal = document.createElement('div');
  modal.id = 'unsendChoiceModal';
  modal.className = 'unsend-modal-backdrop';
  modal.innerHTML = `
    <div class="unsend-modal-card">
      <h3 style="font-size:17px;margin-bottom:6px">Who do you want to unsend this message for?</h3>
      <p class="muted" style="margin-bottom:14px">Choose whether to remove this message only from your screen or unsend it for everyone.</p>
      <div style="display:flex;flex-direction:column;gap:9px">
        ${isMine ? `
          <button type="button" class="primary full" style="background:linear-gradient(135deg,#e11d48,#f43f5e);color:#fff" id="confirmUnsendEveryone">
            🌐 Unsend for Everyone
          </button>
        ` : ''}
        <button type="button" class="secondary full" style="padding:10px 14px" id="confirmUnsendForYou">
          🙈 Unsend for You (Remove from my view)
        </button>
        <button type="button" class="logout full" id="cancelUnsendModal">Cancel</button>
      </div>
    </div>
  `;
  document.body.appendChild(modal);

  modal.onclick = e => {
    if (e.target === modal) modal.remove();
  };
  $('cancelUnsendModal').onclick = () => modal.remove();

  $('confirmUnsendForYou').onclick = async () => {
    modal.remove();
    hideMessageForMe(scope, msgId);
    toast('Message removed for you.');
    if (scope === 'private') await loadMessages(false);
    else await loadCommunityChat(false);
  };

  if (isMine && $('confirmUnsendEveryone')) {
    $('confirmUnsendEveryone').onclick = async () => {
      modal.remove();
      await executeUnsendForEveryone(scope, msgId);
    };
  }
};

async function executeUnsendForEveryone(scope, msgId) {
  if (scope === 'private') {
    if (isDemoSession || !supabase) {
      const target = demoMessages.find(m => String(m.id) === String(msgId));
      if (target) {
        target.body = UNSENT_EVERYONE_MARKER;
        target.is_unsent = true;
        target.attachment_url = null;
        target.attachment_name = null;
      }
      await loadMessages(false);
      toast('Message unsent for everyone.');
      return;
    }
    const { error } = await supabase
      .from('messages')
      .update({
        body: UNSENT_EVERYONE_MARKER,
        attachment_url: null,
        attachment_name: null,
        attachment_type: null
      })
      .eq('id', msgId)
      .eq('sender_id', user.id);
    if (error) return toast(`Could not unsend for everyone: ${error.message}`);
    await loadMessages(false);
    toast('Message unsent for everyone.');
  } else {
    if (isDemoSession || !supabase) {
      const target = demoCommunityMessages.find(m => String(m.id) === String(msgId));
      if (target) {
        target.body = UNSENT_EVERYONE_MARKER;
        target.is_unsent = true;
        target.attachment_url = null;
        target.attachment_name = null;
      }
      await loadCommunityChat(false);
      toast('Community message unsent for everyone.');
      return;
    }
    const { error } = await supabase
      .from('community_messages')
      .update({
        body: UNSENT_EVERYONE_MARKER,
        attachment_url: null,
        attachment_name: null,
        attachment_type: null
      })
      .eq('id', msgId)
      .eq('sender_id', user.id);
    if (error) return toast(`Could not unsend for everyone: ${error.message}`);
    await loadCommunityChat(false);
    toast('Community message unsent for everyone.');
  }
}

window.openChat = id => {
  selectedGroupId = null;
  selectedFriend = id;
  markThreadRead(id);
  navigateToView('chat');
};
window.openGroupChat = id => { selectedFriend = null; selectedGroupId = id; navigateToView('chat'); };

async function renderChat() {
  if (chatTimer) clearInterval(chatTimer);
  chatGroups = [];
  if (!isDemoSession && supabase && user) {
    const { data: memberships } = await supabase.from('chat_group_members').select('group_id, chat_groups(id,name,created_by)').eq('user_id', user.id);
    chatGroups = (memberships || []).map(x => x.chat_groups).filter(Boolean);
  }
  const friendIds = friends.map(f => f.sender_id === user.id ? f.receiver_id : f.sender_id);
  const unreadIds = unreadSenders.map(u => u.sender_id);
  const combinedIds = [...new Set([...unreadIds, ...friendIds, ...(selectedFriend ? [selectedFriend] : [])])];

  let people = [];
  if (isDemoSession || !supabase) {
    people = SEED_PEOPLE.filter(p => combinedIds.includes(p.id) || p.id !== user.id);
  } else if (combinedIds.length) {
    const { data } = await fetchDirectoryWithLastSeen(cols =>
      supabase.from('reviewee_directory').select(cols).in('id', combinedIds)
    );
    people = data || [];
  }

  if (!selectedFriend && !selectedGroupId && people.length) {
    selectedFriend = people[0].id;
  }
  if (selectedFriend) {
    markThreadRead(selectedFriend);
  }

  const activePerson = people.find(p => p.id === selectedFriend);
  const activeOnline = activePerson ? isUserOnline(activePerson.id) : false;

  content.innerHTML = `<div class="messenger-shell" id="messengerShell">
    <aside class="messenger-sidebar">
      <div class="messenger-sidebar-head">
        <h2 style="font-size:18px">Chats</h2>
        <p class="muted" style="margin-top:2px">Private messages & group conversations</p>
        <button type="button" class="primary" style="margin-top:10px;width:100%" onclick="window.createChatGroup()">＋ Create Group Chat</button>
      </div>
      <div class="messenger-thread-list">
        <div class="chat-list-section-label">DIRECT MESSAGES</div>
        ${people.map(p => {
          const isUnread = unreadSenders.some(u => u.sender_id === p.id);
          const isSelected = p.id === selectedFriend;
          const online = isUserOnline(p.id);
          return `<button type="button" class="messenger-thread-item ${isSelected ? 'active' : ''} ${isUnread ? 'unread' : ''}" onclick="window.openChat('${p.id}')">
            <div class="messenger-avatar-wrap">
              ${avatarHTML(p, 44)}
              <span class="messenger-online-dot ${online ? '' : 'hidden'}" data-presence-uid="${esc(p.id)}"></span>
            </div>
            <div class="messenger-thread-meta">
              <div class="messenger-thread-name">${esc(p.display_name || 'Reviewee')}${ceoBadge(p.role === 'ceo')}</div>
              <div class="messenger-thread-preview" data-thread-preview-uid="${esc(p.id)}" data-is-unread="${isUnread}" data-nickname="${esc(p.nickname || '')}">${isUnread ? '🔴 Sent you a new message' : (p.nickname ? `@${esc(p.nickname)} · ${formatLastActiveText(p.id)}` : formatLastActiveText(p.id))}</div>
            </div>
            ${isUnread ? `<span class="messenger-unread-dot" title="Unread message"></span>` : ''}
          </button>`;
        }).join('') || '<div class="muted" style="padding:12px">Add friends first to start chatting.</div>'}
        ${chatGroups.length ? '<div class="chat-list-section-label">GROUP CHATS</div>' : ''}
        ${chatGroups.map(g => `<button type="button" class="messenger-thread-item ${selectedGroupId === g.id ? 'active' : ''}" onclick="window.openGroupChat('${esc(g.id)}')"><div class="messenger-group-avatar">👥</div><div class="messenger-thread-meta"><div class="messenger-thread-name">${esc(g.name)}</div><div class="messenger-thread-preview">Group conversation</div></div></button>`).join('')}
      </div>
    </aside>

    <section class="messenger-main">
      <div class="messenger-header">
        ${selectedGroupId ? `<div class="messenger-header-user"><div class="messenger-group-avatar">👥</div><div><div style="font-weight:800;font-size:15px;color:#fff">${esc(chatGroups.find(g => g.id === selectedGroupId)?.name || 'Group Chat')}</div><div style="font-size:11.5px;color:#94a3b8">Group conversation</div></div></div>` : activePerson ? `
          <div class="messenger-header-user">
            <div class="messenger-avatar-wrap">
              ${avatarHTML(activePerson, 42)}
              <span class="messenger-online-dot ${activeOnline ? '' : 'hidden'}" data-presence-uid="${esc(activePerson.id)}"></span>
            </div>
            <div>
              <div style="font-weight:800;font-size:15px;color:#fff">${esc(activePerson.display_name || 'Reviewee')}${ceoBadge(activePerson.role === 'ceo')}</div>
              <div style="font-size:11.5px;color:${activeOnline ? '#22c55e' : '#94a3b8'}" data-presence-label="${esc(activePerson.id)}">
                ${formatLastActiveText(activePerson.id)}
              </div>
            </div>
          </div>
          <div style="display:flex;gap:6px;flex-wrap:wrap">
            <button type="button" class="secondary" style="padding:6px 10px;border-radius:8px;border:1px solid var(--border-hv);background:var(--bg-panel);color:var(--cyan)" onclick="window.startVoiceVideoCall('audio')">📞 Call</button>
            <button type="button" class="secondary" style="padding:6px 10px;border-radius:8px;border:1px solid var(--border-hv);background:var(--bg-panel);color:var(--cyan)" onclick="window.startVoiceVideoCall('video')">🎥 Video</button>
            <button type="button" class="secondary" style="padding:6px 10px;border-radius:8px;border:1px solid var(--border-hv);background:var(--bg-panel);color:var(--cyan)" onclick="window.viewRevieweeProfile('${esc(activePerson.id)}', 'chat')">👤 View Profile</button>
            <button type="button" class="secondary" style="padding:6px 10px;border-radius:8px;border:1px solid var(--border-hv);background:var(--bg-panel);color:var(--cyan)" onclick="window.openChatTheme()">🎨 Color</button>
          </div>
        ` : `<div style="font-weight:700">Select a conversation</div>`}
      </div>

      <div id="messages" class="messenger-messages"></div>

      <div id="chatImgPreviewBar" class="messenger-img-preview hidden"></div>

      <form id="sendForm" class="messenger-composer">
        <label class="chat-upload" title="Send picture or image">
          🖼️ Photo
          <input id="chatAttachment" type="file" accept="*/*">
        </label>
        <input id="messageInput" type="text" placeholder="Aa — Type a message or attach an image…" autocomplete="off" ${(!selectedFriend && !selectedGroupId) ? 'disabled' : ''}>
        <button type="submit" class="primary" ${(!selectedFriend && !selectedGroupId) ? 'disabled' : ''}>Send ➤</button>
      </form>
    </section>
  </div>`;

  const key = `sejane-chat-theme-${user?.id}-${selectedFriend}`;
  let cfg = {};
  try { cfg = JSON.parse(localStorage.getItem(key) || '{}'); } catch {}
  $('messengerShell')?.style.setProperty('--chat-accent', cfg.color || '#0084ff');

  $('chatAttachment').onchange = () => {
    const file = $('chatAttachment').files?.[0];
    const bar = $('chatImgPreviewBar');
    if (!file || !bar) return;
    bar.classList.remove('hidden');
    bar.innerHTML = `<span>📎 Ready to send: <b>${esc(file.name)}</b></span>
      <button type="button" class="chat-delete-btn" id="clearChatFileBtn">Remove</button>`;
    $('clearChatFileBtn').onclick = () => {
      $('chatAttachment').value = '';
      bar.classList.add('hidden');
      bar.innerHTML = '';
    };
  };

  if (selectedFriend || selectedGroupId) {
    await loadMessages(true);
    if (!isDemoSession && supabase) {
      chatTimer = setInterval(() => loadMessages(false), 3500);
    }
  }

  $('sendForm').onsubmit = async e => {
    e.preventDefault();
    const msg = $('messageInput').value.trim();
    const file = $('chatAttachment').files?.[0] || null;
    if ((!selectedFriend && !selectedGroupId) || (!msg && !file)) return;

    if (selectedGroupId) {
      if (isDemoSession || !supabase) return toast('Group chats need the live Supabase database setup.');
      let groupBody = msg;
      if (file) {
        const safeName = (file.name || 'file').replace(/[^a-zA-Z0-9._-]/g, '_');
        const path = `${user.id}/groups/${selectedGroupId}/${Date.now()}-${safeName}`;
        const { error: uploadError } = await supabase.storage.from('chat-files').upload(path, file, { upsert: false, contentType: file.type || 'application/octet-stream' });
        if (uploadError) return toast(`File upload failed: ${uploadError.message}`);
        const fileUrl = supabase.storage.from('chat-files').getPublicUrl(path).data?.publicUrl || '';
        groupBody += `${groupBody ? '\n' : ''}📎 ${file.name}: ${fileUrl}`;
      }
      const { error: groupSendError } = await supabase.from('chat_group_messages').insert({ group_id: selectedGroupId, sender_id: user.id, body: groupBody || '' });
      if (groupSendError) return toast(`Could not send group message: ${groupSendError.message}`);
      $('messageInput').value = ''; $('chatAttachment').value = ''; $('chatImgPreviewBar').classList.add('hidden');
      await loadMessages(true); return;
    }

    if (isDemoSession || !supabase) {
      demoMessages.push({
        id: 'm-' + Date.now(),
        sender_id: user.id,
        receiver_id: selectedFriend,
        body: msg,
        created_at: new Date().toISOString(),
        attachment_name: file?.name || '',
        attachment_type: file?.type || '',
        attachment_url: file ? URL.createObjectURL(file) : ''
      });
      $('messageInput').value = '';
      $('chatAttachment').value = '';
      $('chatImgPreviewBar').classList.add('hidden');
      loadMessages(true);
      return;
    }

    let attachment_url = null, attachment_name = null, attachment_type = null, attachment_size = null;
    if (file) {
      const safeName = (file.name || 'image').replace(/[^a-zA-Z0-9._-]/g, '_');
      const path = `${user.id}/private/${selectedFriend}/${Date.now()}-${safeName}`;
      const { error: up } = await supabase.storage
        .from('chat-files')
        .upload(path, file, { upsert: false, contentType: file.type || 'application/octet-stream' });
      if (up) return toast(`Image upload failed: ${up.message}`);

      const { data: url } = supabase.storage.from('chat-files').getPublicUrl(path);
      attachment_url = url?.publicUrl || null;
      attachment_name = file.name;
      attachment_type = file.type || 'image/png';
      attachment_size = file.size;
    }

    const { error } = await supabase.from('messages').insert({
      sender_id: user.id,
      receiver_id: selectedFriend,
      body: msg || (file ? '📷 Sent an image' : ''),
      attachment_url,
      attachment_name,
      attachment_type,
      attachment_size
    });

    if (error) return toast(error.message);
    $('messageInput').value = '';
    $('chatAttachment').value = '';
    $('chatImgPreviewBar').classList.add('hidden');
    loadMessages(true);
  };
}

window.createChatGroup = async () => {
  if (isDemoSession || !supabase) return toast('Sign in with a live account to create a group chat.');
  let friendRows = [];
  const friendIds = [...new Set(friends.map(f => f.sender_id === user.id ? f.receiver_id : f.sender_id))];
  if (friendIds.length) {
    const { data } = await supabase.from('reviewee_directory').select('id,display_name,nickname,avatar_url').in('id', friendIds);
    friendRows = data || [];
  }
  if (!friendRows.length) return toast('Add friends first before creating a group.');
  const modal = document.createElement('div'); modal.className = 'unsend-modal-backdrop'; modal.id = 'createGroupModal';
  modal.innerHTML = `<div class="unsend-modal-card group-create-card"><h3>Create a Group Chat</h3><p class="muted">Choose a name and select friends to invite.</p><input id="newGroupName" maxlength="60" placeholder="Group name" class="group-name-input"><div class="group-friend-picker">${friendRows.map(p => `<label><input type="checkbox" value="${esc(p.id)}"><span>${esc(p.display_name || p.nickname || 'Reviewee')}</span></label>`).join('')}</div><div class="group-modal-actions"><button class="secondary" id="cancelCreateGroup">Cancel</button><button class="primary" id="confirmCreateGroup">Create Group</button></div></div>`;
  document.body.appendChild(modal);
  $('cancelCreateGroup').onclick = () => modal.remove();
  $('confirmCreateGroup').onclick = async () => {
    const name = $('newGroupName').value.trim();
    const selected = [...modal.querySelectorAll('input[type="checkbox"]:checked')].map(x => x.value);
    if (!name) return toast('Enter a group name.');
    if (!selected.length) return toast('Select at least one friend.');
    const { data: group, error } = await supabase.from('chat_groups').insert({ name, created_by: user.id }).select('id,name,created_by').single();
    if (error) return toast(`Could not create group: ${error.message}`);
    const members = [user.id, ...selected].map(user_id => ({ group_id: group.id, user_id }));
    const { error: memberError } = await supabase.from('chat_group_members').insert(members);
    if (memberError) { toast(`Group created, but adding members failed: ${memberError.message}`); return; }
    modal.remove(); selectedFriend = null; selectedGroupId = group.id; toast('Group chat created!'); await renderChat();
  };
};

window.openChatTheme = () => {
  const key = `sejane-chat-theme-${user?.id}-${selectedFriend}`;
  let cfg = {};
  try { cfg = JSON.parse(localStorage.getItem(key) || '{}'); } catch {}
  const colors = ['#0084ff', '#00f0ff', '#10b981', '#f59e0b', '#ec4899', '#8b5cf6'];
  const choice = prompt('Choose Messenger bubble color:\n1 Messenger Blue\n2 Cyan\n3 Emerald\n4 Amber\n5 Pink\n6 Violet', '1');
  const c = colors[(Number(choice) || 1) - 1] || colors[0];
  localStorage.setItem(key, JSON.stringify({ ...cfg, color: c }));
  $('messengerShell')?.style.setProperty('--chat-accent', c);
};

async function loadMessages(forceScroll = false) {
  if ((!selectedFriend && !selectedGroupId) || !$('messages')) return;
  const box = $('messages');
  const prevScrollTop = box.scrollTop;
  const prevScrollHeight = box.scrollHeight;
  const wasNearBottom = prevScrollHeight - prevScrollTop - box.clientHeight < 90;

  let thread = [];
  let reactions = [];
  let profilesMap = new Map();

  if (selectedGroupId) {
    const { data, error } = await supabase.from('chat_group_messages').select('*, profiles(display_name,avatar_url,role)').eq('group_id', selectedGroupId).order('created_at', { ascending: true }).limit(150);
    if (error) { box.innerHTML = `<div class="muted">${esc(error.message)}<br>Run the group chat SQL setup file first.</div>`; return; }
    thread = data || [];
    thread.forEach(m => profilesMap.set(m.sender_id, m.profiles || { display_name: 'Member' }));
  } else if (isDemoSession || !supabase) {
    thread = demoMessages.filter(m =>
      (m.sender_id === user.id && m.receiver_id === selectedFriend) ||
      (m.sender_id === selectedFriend && m.receiver_id === user.id)
    );
    reactions = demoPrivateReactions;
    const friendProf = SEED_PEOPLE.find(p => p.id === selectedFriend) || { display_name: 'Friend' };
    profilesMap.set(selectedFriend, friendProf);
    profilesMap.set(user.id, profile || { display_name: 'You' });
  } else {
    try {
      const { data, error } = await supabase
        .from('messages')
        .select('*')
        .or(`and(sender_id.eq.${user.id},receiver_id.eq.${selectedFriend}),and(sender_id.eq.${selectedFriend},receiver_id.eq.${user.id})`)
        .order('created_at')
        .limit(100);
      if (error) { toast(error.message); return; }
      thread = data || [];
      const messageIds = thread.map(m => m.id);
      const ids = [...new Set(thread.map(x => x.sender_id))];
      if (ids.length) {
        const { data: ps } = await supabase.from('profiles').select('id, display_name, avatar_url, role').in('id', ids);
        profilesMap = new Map((ps || []).map(p => [p.id, p]));
      }
      if (messageIds.length) {
        const { data: rs, error: reactionError } = await supabase
          .from('message_reactions').select('message_id,user_id,emoji').in('message_id', messageIds);
        if (!reactionError) reactions = rs || [];
      }
      markThreadRead(selectedFriend);
    } catch (err) { toast(err.message); return; }
  }

  const hiddenPrivate = getHiddenMessageIds('private');
  thread.forEach(m => {
    if (m.sender_id && m.created_at) recordUserLastSeen(m.sender_id, m.created_at);
  });
  const visibleThread = thread.filter(m => !hiddenPrivate.has(String(m.id)));
  const nextHtml = visibleThread.map(m => renderMessengerBubble(
    m,
    profilesMap.get(m.sender_id) || (m.sender_id === user.id ? profile : { display_name: 'Reviewee' }),
    reactions.filter(r => r.message_id === m.id)
  )).join('');

  if (box.innerHTML !== nextHtml) {
    box.innerHTML = nextHtml;
    if (forceScroll || wasNearBottom) {
      box.scrollTop = box.scrollHeight;
    } else {
      box.scrollTop = prevScrollTop;
    }
  } else if (forceScroll) {
    box.scrollTop = box.scrollHeight;
  }

  box.onclick = async e => {
    const unsend = e.target.closest('[data-msg-unsend]');
    if (unsend) {
      window.openUnsendChoiceModal('private', unsend.dataset.msgUnsend, unsend.dataset.isMine === 'true');
      return;
    }
    const btn = e.target.closest('.private-message-reaction[data-msg-id]');
    if (!btn) return;
    e.preventDefault();
    e.stopPropagation();
    await togglePrivateMessageReaction(btn.dataset.msgId, btn.dataset.emoji);
  };
}

window.unsendMessage = async messageId => {
  if (!messageId) return;
  if (!confirm('Unsend this message for everyone in this conversation?')) return;
  if (isDemoSession || !supabase) {
    demoMessages = demoMessages.filter(m => m.id !== messageId);
    await loadMessages(true);
    toast('Message unsent.');
    return;
  }
  const { error } = await supabase.from('messages').delete().eq('id', messageId).eq('sender_id', user.id);
  if (error) return toast(`Could not unsend message: ${error.message}`);
  await loadMessages(true);
  toast('Message unsent.');
};

async function togglePrivateMessageReaction(messageId, emoji) {
  if (isDemoSession || !supabase) {
    const idx = demoPrivateReactions.findIndex(r => r.message_id === messageId && r.user_id === user.id && r.emoji === emoji);
    if (idx >= 0) demoPrivateReactions.splice(idx, 1);
    else demoPrivateReactions.push({ message_id: messageId, user_id: user.id, emoji });
    await loadMessages();
    return;
  }
  try {
    const { data: existing, error: findError } = await supabase.from('message_reactions')
      .select('id').eq('message_id', messageId).eq('user_id', user.id).eq('emoji', emoji).maybeSingle();
    if (findError) throw findError;
    if (existing) {
      const { error } = await supabase.from('message_reactions').delete().eq('id', existing.id);
      if (error) throw error;
    } else {
      const { error } = await supabase.from('message_reactions').insert({ message_id: messageId, user_id: user.id, emoji });
      if (error) throw error;
    }
    await loadMessages();
  } catch (err) { toast(`Reaction not saved: ${err.message}`); }
}

function formatMessageBody(value) {
  const raw = String(value || '');
  return esc(raw).replace(/(https?:\/\/[^\s<]+)/g, '<a href="$1" target="_blank" rel="noopener noreferrer">$1</a>').replace(/\n/g, '<br>');
}

function renderMessengerBubble(m, p, reactions = []) {
  const mine = m.sender_id === user.id;
  const unsentAll = isMessageUnsentForEveryone(m);
  if (unsentAll) {
    return `<div class="msg-row ${mine ? 'mine' : ''}">
      ${!mine ? avatarHTML(p, 32) : ''}
      <div>
        ${!mine ? `<div style="font-size:11px;color:#94a3b8;margin:0 0 3px 6px">${esc(p.display_name || 'Reviewee')}</div>` : ''}
        <div class="msg-unsent-pill">🚫 ${mine ? 'You unsent a message' : `${esc(p.display_name || 'User')} unsent a message`}</div>
        <div class="msg-action-bar" style="justify-content:${mine ? 'flex-end' : 'flex-start'}">
          <button type="button" class="unsend-choice-btn" data-msg-unsend="${esc(m.id)}" data-is-mine="false">Remove for you</button>
          <span style="font-size:10px;color:#64748b">${new Date(m.created_at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}</span>
        </div>
      </div>
    </div>`;
  }

  const isImage = (m.attachment_type || '').startsWith('image/') || /\.(png|jpg|jpeg|webp|gif)$/i.test(m.attachment_url || '');
  const isVideo = (m.attachment_type || '').startsWith('video/') || /\.(mp4|webm|mov|m4v)$/i.test(m.attachment_name || m.attachment_url || '');
  const attachment = m.attachment_url
    ? (isImage
        ? `<img class="chat-attachment-image" src="${esc(m.attachment_url)}" alt="Shared image" loading="lazy">`
        : isVideo ? `<video controls preload="metadata" style="max-width:280px;width:100%;border-radius:10px" src="${esc(m.attachment_url)}"></video>` : `<a class="file-chip" href="${esc(m.attachment_url)}" target="_blank" rel="noopener">📎 ${esc(m.attachment_name || 'Download file')}</a>`)
    : '';
  const reactionBar = ['👍','❤️','😂','🔥','👏'].map(emoji => {
    const group = reactions.filter(r => r.emoji === emoji);
    const selected = group.some(r => r.user_id === user.id);
    return `<button type="button" class="message-reaction private-message-reaction ${selected ? 'selected' : ''}" data-msg-id="${esc(m.id)}" data-emoji="${emoji}" aria-label="React ${emoji}">${emoji} <span>${group.length || ''}</span></button>`;
  }).join('');

  return `<div class="msg-row ${mine ? 'mine' : ''}">
    ${!mine ? avatarHTML(p, 32) : ''}
    <div>
      ${!mine ? `<div style="font-size:11px;color:#94a3b8;margin:0 0 3px 6px">${esc(p.display_name || 'Reviewee')}</div>` : ''}
      <div class="msg-bubble-fb">
        ${m.body && m.body !== '📷 Sent an image' ? `<div>${formatMessageBody(m.body)}</div>` : ''}
        ${attachment}
      </div>
      <div class="message-reactions" style="margin-top:4px">${reactionBar}</div>
      <div class="msg-action-bar" style="justify-content:${mine ? 'flex-end' : 'flex-start'}">
        <button type="button" class="unsend-choice-btn" data-msg-unsend="${esc(m.id)}" data-is-mine="${mine}">${mine ? 'Unsend' : 'Remove for you'}</button>
        <span style="font-size:10px;color:#64748b">${new Date(m.created_at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}</span>
      </div>
    </div>
  </div>`;
}

/* ============================================================
   COMMUNITY WALL — STATUS POSTS, COMMENTS & REACTIONS
   ============================================================ */
let demoWallPosts = [];
let demoWallComments = [];
let demoWallReactions = [];
let demoWallCommentReactions = [];
let wallReplyTarget = null;

function commentReactionsStorageKey() {
  return 'sejane-wall-comment-reactions-v1';
}

function getLocalCommentReactions() {
  try {
    return JSON.parse(localStorage.getItem(commentReactionsStorageKey()) || '[]');
  } catch {
    return [];
  }
}

function saveLocalCommentReactions(list) {
  localStorage.setItem(commentReactionsStorageKey(), JSON.stringify(list));
}

async function renderCommunityWall() {
  content.innerHTML = `<div class="feature-page">
    <section class="card" style="max-width:900px;margin:0 auto 16px">
      <div style="display:flex;align-items:center;gap:12px;margin-bottom:12px">${avatarHTML(profile,44)}<div><h2 style="margin:0">Community Wall</h2><p class="muted">Share your review journey, milestones, questions and study updates.</p></div></div>
      <section id="wallStories" class="wall-stories" aria-label="Stories" style="margin:0 0 18px;padding:12px;border:1px solid var(--border-hv);border-radius:14px;background:var(--bg-panel)">
        <div class="muted">Loading stories…</div>
      </section>
      <form id="wallPostForm">
        <label for="wallPostText">What's on your mind?</label>
        <textarea id="wallPostText" rows="3" maxlength="3000" placeholder="Write a status update…" required></textarea>
        <label class="muted" for="wallPostMedia">Attach photo or video (photos can be cropped)</label><input id="wallPostMedia" type="file" accept="image/*,video/mp4,video/webm,video/quicktime"><div id="wallMediaPreview" class="wall-upload-preview"></div><div style="display:flex;justify-content:flex-end;margin-top:10px"><button class="primary" type="submit">✍️ Publish Post</button></div>
      </form>
    </section>
    <section id="wallFeed" style="max-width:900px;margin:0 auto">Loading community posts…</section>
  </div>`;
  $('wallPostForm').onsubmit = createWallPost;
  $('wallPostMedia').onchange = async e => {
    const input = e.target, file = input.files?.[0];
    input._croppedFile = null;
    const preview = $('wallMediaPreview');
    if (!file) { preview.innerHTML = ''; return; }
    let chosen = file;
    if (file.type.startsWith('image/')) {
      chosen = await cropImageFile(file, 4 / 3);
      if (!chosen) { input.value = ''; preview.innerHTML = ''; return; }
      input._croppedFile = chosen;
    }
    const url = URL.createObjectURL(chosen);
    preview.innerHTML = chosen.type.startsWith('video/')
      ? `<video controls playsinline preload="metadata" src="${url}"></video>`
      : `<img src="${url}" alt="Cropped post preview">`;
  };
  await Promise.all([loadCommunityWall(), loadWallStories()]);
}

async function createWallPost(e) {
  e.preventDefault();
  const body = $('wallPostText')?.value.trim();
  const wallInput = $('wallPostMedia');
  const mediaFile = wallInput?._croppedFile || wallInput?.files?.[0];
  if (!body && !mediaFile) return;
  let media_url = '', media_type = '';
  if (mediaFile) {
    if (mediaFile.size > 50 * 1024 * 1024) return toast('Media must be 50 MB or smaller.');
    media_type = mediaFile.type.startsWith('video/') ? 'video' : 'image';
    if (isDemoSession || !supabase) media_url = URL.createObjectURL(mediaFile);
    else {
      const ext = (mediaFile.name.split('.').pop() || 'bin').toLowerCase();
      const path = `wall/${user.id}/${Date.now()}.${ext}`;
      const { error: uploadError } = await supabase.storage.from('community-media').upload(path, mediaFile, { upsert: false, contentType: mediaFile.type });
      if (uploadError) return toast(`Media upload failed: ${uploadError.message}. Create the community-media bucket.`);
      media_url = supabase.storage.from('community-media').getPublicUrl(path).data.publicUrl;
    }
  }
  if (isDemoSession || !supabase) {
    demoWallPosts.unshift({ id: `demo-wall-${Date.now()}`, author_id: user.id, body, media_url, media_type, created_at: new Date().toISOString(), profiles: profile });
    $('wallPostText').value = '';
    if ($('wallPostMedia')) { $('wallPostMedia').value = ''; $('wallPostMedia')._croppedFile = null; }
    if ($('wallMediaPreview')) $('wallMediaPreview').innerHTML = '';
    return loadCommunityWall();
  }
  const { error } = await supabase.from('wall_posts').insert({ author_id: user.id, body, media_url, media_type });
  if (error) return toast(`Post could not be published: ${error.message}`);
  $('wallPostText').value = '';
  if ($('wallPostMedia')) { $('wallPostMedia').value = ''; $('wallPostMedia')._croppedFile = null; }
  if ($('wallMediaPreview')) $('wallMediaPreview').innerHTML = '';
  toast('Your post is now on the Community Wall.');
  await loadCommunityWall();
}

async function loadCommunityWall() {
  const feed = $('wallFeed');
  if (!feed) return;
  let posts = [], comments = [], reactions = [], commentReactions = getLocalCommentReactions();
  if (isDemoSession || !supabase) {
    posts = demoWallPosts; comments = demoWallComments; reactions = demoWallReactions;
  } else {
    const { data, error } = await supabase.from('wall_posts')
      .select('id,author_id,body,media_url,media_type,created_at,profiles:profiles!wall_posts_author_id_fkey(id,display_name,avatar_url,role)')
      .order('created_at', { ascending: false }).limit(100);
    if (error) { feed.innerHTML = `<div class="card muted">${esc(error.message)}<br>Run the Community Wall SQL migration to enable posts.</div>`; return; }
    posts = data || [];
    const ids = posts.map(p => p.id);
    if (ids.length) {
      const [c, r] = await Promise.all([
        supabase.from('wall_comments').select('id,post_id,author_id,body,created_at,profiles:profiles!wall_comments_author_id_fkey(id,display_name,avatar_url,role)').in('post_id', ids).order('created_at'),
        supabase.from('wall_reactions').select('post_id,user_id,emoji').in('post_id', ids)
      ]);
      if (!c.error) comments = c.data || [];
      if (!r.error) reactions = r.data || [];
      const commentIds = comments.map(cm => cm.id);
      if (commentIds.length) {
        const cr = await supabase.from('wall_comment_reactions').select('comment_id,user_id,emoji').in('comment_id', commentIds);
        if (!cr.error && Array.isArray(cr.data)) commentReactions = cr.data;
      }
    }
  }
  feed.innerHTML = posts.map(post => {
    const mine = post.author_id === user.id;
    const postComments = comments.filter(c => c.post_id === post.id);
    const postReactions = reactions.filter(r => r.post_id === post.id);
    const reactionButtons = ['👍','❤️','😂','🔥','👏'].map(emoji => {
      const group = postReactions.filter(r => r.emoji === emoji);
      const selected = group.some(r => r.user_id === user.id);
      return `<button type="button" class="message-reaction ${selected ? 'selected' : ''}" data-wall-react="${esc(post.id)}" data-emoji="${emoji}">${emoji} <span>${group.length || ''}</span></button>`;
    }).join('');
    return `<article class="card" style="margin:0 0 14px">
      <div style="display:flex;align-items:center;gap:10px"><button type="button" class="wall-author-link" data-wall-profile="${esc(post.author_id)}">${avatarHTML(post.profiles || (mine ? profile : null),38)}<span><b>${esc(post.profiles?.display_name || profile?.display_name || 'Reviewee')}</b>${ceoBadge(post.profiles?.role === 'ceo')}</span></button><div style="min-width:0;flex:1"><small class="muted" style="display:block">${new Date(post.created_at).toLocaleString()}</small></div>${mine ? `<button type="button" class="secondary" data-wall-delete="${esc(post.id)}" style="padding:6px 10px">Delete</button>` : ''}</div>
      <p style="white-space:pre-wrap;overflow-wrap:anywhere;margin:14px 0">${esc(post.body || '')}</p>
      ${post.media_url ? (post.media_type === 'video' ? `<video class="wall-media" controls playsinline preload="auto" src="${esc(post.media_url)}"></video>` : `<img class="wall-media" loading="lazy" src="${esc(post.media_url)}" alt="Post attachment">`) : ''}
      <div class="message-reactions" style="margin-bottom:8px">${reactionButtons}</div>
      <div class="wall-share-row"><button type="button" class="secondary" data-wall-share="${esc(post.id)}" style="padding:7px 12px">↗ Share post</button></div>
      <div style="border-top:1px solid var(--border-hv);padding-top:10px">
        ${postComments.map(c => {
          const isCommentMine = c.author_id === user.id;
          const isPostOwner = post.author_id === user.id;
          const canDeleteComment = isCommentMine || isPostOwner;
          const isReplyItem = String(c.body || '').startsWith('↩ Reply to ');
          const cReacts = commentReactions.filter(cr => String(cr.comment_id) === String(c.id));
          const cReactionBar = ['👍','❤️','😂','🔥','👏'].map(emoji => {
            const grp = cReacts.filter(cr => cr.emoji === emoji);
            const sel = grp.some(cr => cr.user_id === user.id);
            return `<button type="button" class="wall-comment-react ${sel ? 'selected' : ''}" data-wall-comment-react="${esc(c.id)}" data-emoji="${emoji}">${emoji} <span>${grp.length || ''}</span></button>`;
          }).join('');
          return `<div style="display:flex;gap:8px;margin:8px 0;align-items:flex-start;${isReplyItem ? 'margin-left:26px;' : ''}">
            <div>${avatarHTML(c.profiles,28)}</div>
            <div style="background:var(--bg-panel);border-radius:12px;padding:8px 11px;min-width:0;flex:1;border:1px solid rgba(148,163,184,0.14)">
              <div style="display:flex;justify-content:space-between;align-items:center;gap:8px">
                <div><button type="button" class="wall-comment-author" data-wall-profile="${esc(c.author_id)}"><b>${esc(c.profiles?.display_name || 'Reviewee')}</b>${ceoBadge(c.profiles?.role === 'ceo')}</button></div>
                ${canDeleteComment ? `<button type="button" class="wall-comment-del-btn" data-wall-comment-delete="${esc(c.id)}" data-wall-post-id="${esc(post.id)}" title="${isCommentMine ? 'Delete your comment' : 'Delete comment on your post'}">🗑 Delete</button>` : ''}
              </div>
              <div style="white-space:pre-wrap;overflow-wrap:anywhere;margin-top:3px">${esc(c.body)}</div>
              <small class="muted">${new Date(c.created_at).toLocaleString()}</small>
              <div class="wall-comment-actions">
                ${cReactionBar}
                <button type="button" class="secondary wall-reply-btn" data-wall-reply="${esc(c.id)}" data-wall-reply-name="${esc(c.profiles?.display_name || 'Reviewee')}" data-wall-reply-post="${esc(post.id)}">↩ Reply</button>
              </div>
            </div>
          </div>`;
        }).join('')}
        <form data-wall-comment-form="${esc(post.id)}" style="display:flex;gap:8px;margin-top:10px;align-items:center"><input name="comment" maxlength="1000" placeholder="Write a comment…" required style="min-width:0;flex:1"><button class="secondary" type="button" data-wall-clear-reply style="display:none">Cancel reply</button><button class="primary" type="submit">Comment</button></form>
      </div>
    </article>`;
  }).join('') || '<div class="card muted">No posts yet. Be the first to share an update!</div>';

  feed.onclick = async e => {
    const profileLink = e.target.closest('[data-wall-profile]');
    if (profileLink) {
      const profileId = profileLink.dataset.wallProfile;
      if (profileId) await window.viewRevieweeProfile(profileId, 'wall');
      return;
    }
    const share = e.target.closest('[data-wall-share]');
    if (share) {
      const post = posts.find(p => String(p.id) === String(share.dataset.wallShare));
      if (!post) return;
      const shareText = `${post.profiles?.display_name || 'Reviewee'} shared a post on SEJANE REELE REVIEW AND STUDY HUB\n\n${post.body || ''}${post.media_url ? `\n${post.media_url}` : ''}`;
      if (navigator.share) {
        try { await navigator.share({ title: 'Community Wall post', text: shareText, url: window.location.href }); }
        catch (err) { if (err.name !== 'AbortError') toast('Could not open the share sheet.'); }
      } else if (navigator.clipboard?.writeText) {
        try { await navigator.clipboard.writeText(`${shareText}\n\n${window.location.href}`); toast('Post text and link copied.'); }
        catch { toast('Sharing is not available in this browser.'); }
      } else toast('Sharing is not supported by this browser.');
      return;
    }
    const react = e.target.closest('[data-wall-react]');
    if (react) return toggleWallReaction(react.dataset.wallReact, react.dataset.emoji);
    const cReact = e.target.closest('[data-wall-comment-react]');
    if (cReact) return toggleWallCommentReaction(cReact.dataset.wallCommentReact, cReact.dataset.emoji);
    const delComment = e.target.closest('[data-wall-comment-delete]');
    if (delComment && confirm('Delete this comment?')) {
      return deleteWallComment(delComment.dataset.wallCommentDelete, delComment.dataset.wallPostId);
    }
    const reply = e.target.closest('[data-wall-reply]');
    if (reply) {
      wallReplyTarget = { id: reply.dataset.wallReply, postId: reply.dataset.wallReplyPost, name: reply.dataset.wallReplyName };
      const form = feed.querySelector(`[data-wall-comment-form="${CSS.escape(reply.dataset.wallReplyPost)}"]`);
      if (form) {
        const input = form.querySelector('input[name="comment"]');
        const cancel = form.querySelector('[data-wall-clear-reply]');
        if (input) { input.placeholder = `Reply to ${reply.dataset.wallReplyName}…`; input.focus(); }
        if (cancel) cancel.style.display = 'inline-flex';
      }
      return;
    }
    const clearReply = e.target.closest('[data-wall-clear-reply]');
    if (clearReply) {
      wallReplyTarget = null;
      const form = clearReply.closest('[data-wall-comment-form]');
      if (form) { form.querySelector('input[name="comment"]').placeholder = 'Write a comment…'; clearReply.style.display = 'none'; }
      return;
    }
    const del = e.target.closest('[data-wall-delete]');
    if (del && confirm('Delete this post? Its comments and reactions will also be removed.')) await deleteWallPost(del.dataset.wallDelete);
  };
  feed.onsubmit = async e => {
    const form = e.target.closest('[data-wall-comment-form]');
    if (!form) return;
    e.preventDefault();
    const body = new FormData(form).get('comment')?.toString().trim();
    if (!body) return;
    const postId = form.dataset.wallCommentForm;
    const replyPrefix = wallReplyTarget && wallReplyTarget.postId === postId ? `↩ Reply to ${wallReplyTarget.name}: ` : '';
    const finalBody = replyPrefix + body;
    if (isDemoSession || !supabase) demoWallComments.push({ id: `demo-comment-${Date.now()}`, post_id: postId, author_id: user.id, body: finalBody, created_at: new Date().toISOString(), profiles: profile });
    else {
      const { error } = await supabase.from('wall_comments').insert({ post_id: postId, author_id: user.id, body: finalBody });
      if (error) return toast(`Comment could not be saved: ${error.message}`);
    }
    wallReplyTarget = null;
    await loadCommunityWall();
  };
}

async function toggleWallReaction(postId, emoji) {
  if (isDemoSession || !supabase) {
    const i = demoWallReactions.findIndex(r => r.post_id === postId && r.user_id === user.id && r.emoji === emoji);
    if (i >= 0) demoWallReactions.splice(i, 1); else demoWallReactions.push({ post_id: postId, user_id: user.id, emoji });
    return loadCommunityWall();
  }
  const { data: existing, error: findError } = await supabase.from('wall_reactions').select('post_id').eq('post_id', postId).eq('user_id', user.id).eq('emoji', emoji).maybeSingle();
  if (findError) return toast(findError.message);
  if (existing) {
    const { error } = await supabase.from('wall_reactions').delete().eq('post_id', postId).eq('user_id', user.id).eq('emoji', emoji);
    if (error) return toast(error.message);
  } else {
    const { error } = await supabase.from('wall_reactions').insert({ post_id: postId, user_id: user.id, emoji });
    if (error) return toast(error.message);
  }
  await loadCommunityWall();
}


async function toggleWallCommentReaction(commentId, emoji) {
  const local = getLocalCommentReactions();
  const idx = local.findIndex(r => String(r.comment_id) === String(commentId) && r.user_id === user.id && r.emoji === emoji);
  if (idx >= 0) local.splice(idx, 1);
  else local.push({ comment_id: commentId, user_id: user.id, emoji });
  saveLocalCommentReactions(local);

  if (!isDemoSession && supabase) {
    try {
      const { data: existing } = await supabase
        .from('wall_comment_reactions')
        .select('comment_id')
        .eq('comment_id', commentId)
        .eq('user_id', user.id)
        .eq('emoji', emoji)
        .maybeSingle();
      if (existing) {
        await supabase.from('wall_comment_reactions').delete().eq('comment_id', commentId).eq('user_id', user.id).eq('emoji', emoji);
      } else {
        await supabase.from('wall_comment_reactions').insert({ comment_id: commentId, user_id: user.id, emoji });
      }
    } catch (_) {}
  }
  await loadCommunityWall();
}

async function deleteWallComment(commentId, postId) {
  if (isDemoSession || !supabase) {
    demoWallComments = demoWallComments.filter(c => String(c.id) !== String(commentId));
    toast('Comment deleted.');
    return loadCommunityWall();
  }
  const { error } = await supabase.from('wall_comments').delete().eq('id', commentId);
  if (error) return toast(`Could not delete comment: ${error.message}`);
  toast('Comment deleted.');
  await loadCommunityWall();
}

async function deleteWallPost(postId) {
  if (isDemoSession || !supabase) demoWallPosts = demoWallPosts.filter(p => p.id !== postId);
  else {
    const { error } = await supabase.from('wall_posts').delete().eq('id', postId).eq('author_id', user.id);
    if (error) return toast(error.message);
  }
  await loadCommunityWall();
}

/* ============================================================
   1:1 VOICE & VIDEO CALLS (WebRTC + Supabase Broadcast signaling)
   ============================================================ */
const callIceServers = [{ urls: 'stun:stun.l.google.com:19302' }, { urls: 'stun:stun1.l.google.com:19302' }];
async function getCallOutboundChannel(peerId) {
  if (!supabase || !peerId) throw new Error('Supabase Realtime is unavailable.');
  if (callOutboundChannels.has(peerId)) return callOutboundChannels.get(peerId);
  const channel = supabase.channel(`sejane-call-${peerId}`, { config: { broadcast: { ack: true, self: false } } });
  const ready = new Promise((resolve, reject) => {
    const timeout = setTimeout(() => reject(new Error('Call signaling timed out. Check that Supabase Realtime is enabled.')), 12000);
    channel.subscribe(status => {
      if (status === 'SUBSCRIBED') { clearTimeout(timeout); resolve(channel); }
      else if (['CHANNEL_ERROR', 'TIMED_OUT', 'CLOSED'].includes(status)) { clearTimeout(timeout); reject(new Error(`Call signaling channel: ${status}`)); }
    });
  });
  callOutboundChannels.set(peerId, ready);
  try { return await ready; }
  catch (err) { callOutboundChannels.delete(peerId); try { await supabase.removeChannel(channel); } catch (_) {} throw err; }
}
async function callSignalTarget(peerId, payload) {
  const channel = await getCallOutboundChannel(peerId);
  const result = await channel.send({ type: 'broadcast', event: 'signal', payload: { ...payload, from: user.id, fromName: profile?.display_name || 'Reviewee' } });
  if (result !== 'ok') throw new Error(`Could not send call signal (${result}).`);
}
function setupCallSignaling() {
  if (!supabase || !user || isDemoSession) return;
  if (callSignalChannel) supabase.removeChannel(callSignalChannel);
  callSignalChannel = supabase.channel(`sejane-call-${user.id}`, { config: { broadcast: { ack: true, self: false } } })
    .on('broadcast', { event: 'signal' }, ({ payload }) => handleCallSignal(payload || {}));
  callSignalReady = new Promise((resolve, reject) => {
    const timeout = setTimeout(() => reject(new Error('Could not connect to Supabase Realtime.')), 12000);
    callSignalChannel.subscribe(status => {
      if (status === 'SUBSCRIBED') { clearTimeout(timeout); resolve(true); }
      else if (['CHANNEL_ERROR', 'TIMED_OUT', 'CLOSED'].includes(status)) { clearTimeout(timeout); reject(new Error(`Call listener: ${status}`)); }
    });
  });
  callSignalReady.catch(err => console.error('[SEJANE calls]', err));
}
function ensureCallWindow() {
  let modal = $('sejaneCallWindow'); if (modal) return modal;
  modal = document.createElement('div'); modal.id = 'sejaneCallWindow'; modal.className = 'call-overlay';
  modal.innerHTML = `<div class="call-window"><div class="call-window-head"><strong id="callWindowTitle">SEJANE Call</strong><span id="callWindowStatus">Connecting…</span></div><div class="call-video-stage"><video id="callRemoteVideo" autoplay muted playsinline></video><audio id="callRemoteAudio" autoplay></audio><video id="callLocalVideo" autoplay muted playsinline></video><div id="callAudioAvatar">📞</div></div><div class="call-controls"><button id="callMuteBtn" type="button">🎙️ Mute</button><button id="callCameraBtn" type="button">📷 Camera off</button><button id="callEndBtn" type="button" class="call-end-btn">☎ End</button></div></div>`;
  document.body.appendChild(modal);
  $('callEndBtn').onclick = () => endActiveCall(true);
  $('callMuteBtn').onclick = () => { const t = activeCall?.stream?.getAudioTracks?.()[0]; if (t) { t.enabled = !t.enabled; $('callMuteBtn').textContent = t.enabled ? '🎙️ Mute' : '🔇 Unmute'; } };
  $('callCameraBtn').onclick = () => { const t = activeCall?.stream?.getVideoTracks?.()[0]; if (t) { t.enabled = !t.enabled; $('callCameraBtn').textContent = t.enabled ? '📷 Camera off' : '📷 Camera on'; } };
  return modal;
}
async function makePeerConnection(peerId, media) {
  const pc = new RTCPeerConnection({ iceServers: callIceServers });
  const remoteStream = new MediaStream();
  pc.ontrack = async e => {
    if (e.track && !remoteStream.getTracks().some(t => t.id === e.track.id)) remoteStream.addTrack(e.track);
    const remoteVideo = $('callRemoteVideo');
    const remoteAudio = $('callRemoteAudio');
    if (remoteVideo) {
      remoteVideo.srcObject = remoteStream;
      remoteVideo.muted = true; // Remote sound is played by the dedicated audio element below.
      remoteVideo.style.display = media === 'video' ? 'block' : 'none';
      try { await remoteVideo.play(); } catch (err) { console.warn('[SEJANE remote video autoplay]', err); }
    }
    if (remoteAudio) {
      remoteAudio.srcObject = remoteStream;
      try { await remoteAudio.play(); } catch (err) { console.warn('[SEJANE remote audio autoplay]', err); }
    }
    if ($('callAudioAvatar')) $('callAudioAvatar').style.display = media === 'audio' ? 'grid' : 'none';
  };
  pc.onicecandidate = e => {
    if (e.candidate) callSignalTarget(peerId, { type: 'ice', callId: activeCall?.callId, candidate: e.candidate })
      .catch(err => { console.error('[SEJANE ICE]', err); if ($('callWindowStatus')) $('callWindowStatus').textContent = 'Connection signaling error'; });
  };
  pc.onconnectionstatechange = () => {
    if (!activeCall || activeCall.pc !== pc) return;
    if (pc.connectionState === 'connected') $('callWindowStatus').textContent = 'Connected';
    else if (['failed','disconnected','closed'].includes(pc.connectionState)) $('callWindowStatus').textContent = `Call ${pc.connectionState}`;
  };
  pc.oniceconnectionstatechange = () => {
    if (!activeCall || activeCall.pc !== pc) return;
    if (pc.iceConnectionState === 'checking') $('callWindowStatus').textContent = 'Finding a secure connection…';
    if (pc.iceConnectionState === 'failed') $('callWindowStatus').textContent = 'Network connection failed (TURN relay may be needed)';
  };
  return { pc, remoteStream };
}
window.startVoiceVideoCall = async media => {
  if (isDemoSession) return toast('Calls are unavailable in Preview Mode. Sign in using a real SEJANE account.');
  if (!supabase || !user) return toast('Please sign in to your live SEJANE account first.');
  if (!selectedFriend || selectedGroupId) return toast('Open a one-to-one friend conversation to call.');
  if (!navigator.mediaDevices?.getUserMedia || !window.RTCPeerConnection) return toast('This browser does not support voice/video calling.');
  if (activeCall) return toast('You are already in a call.');
  try {
    if (callSignalReady) await callSignalReady; else setupCallSignaling();
    if (callSignalReady) await callSignalReady;
    const stream = await navigator.mediaDevices.getUserMedia({ audio: true, video: media === 'video' });
    const { pc, remoteStream } = await makePeerConnection(selectedFriend, media);
    stream.getTracks().forEach(t => pc.addTrack(t, stream));
    activeCall = { peerId: selectedFriend, media, stream, remoteStream, pc, callId: crypto.randomUUID(), direction: 'outgoing', pendingIce: [] };
    ensureCallWindow(); $('callWindowTitle').textContent = media === 'video' ? 'Video call' : 'Voice call'; $('callWindowStatus').textContent = 'Calling…'; $('callLocalVideo').srcObject = stream; $('callLocalVideo').style.display = media === 'video' ? 'block' : 'none'; $('callRemoteVideo').style.display = media === 'video' ? 'block' : 'none'; $('callAudioAvatar').style.display = media === 'audio' ? 'grid' : 'none';
    const offer = await pc.createOffer(); await pc.setLocalDescription(offer);
    await callSignalTarget(selectedFriend, { type: 'offer', callId: activeCall.callId, media, sdp: offer });
  } catch (err) { await endActiveCall(false); toast(`Could not start call: ${err.message}`); }
};
async function handleCallSignal(signal) {
  if (!signal || signal.from === user?.id) return;

  if (signal.type === 'ice' && signal.candidate && (!activeCall || signal.callId !== activeCall.callId)) {
    if (signal.callId && pendingCallOffer?.callId === signal.callId) {
      pendingCallIce.push(signal.candidate);
    } else if (signal.callId) {
      const queued = pendingCallIceById.get(signal.callId) || [];
      queued.push(signal.candidate);
      pendingCallIceById.set(signal.callId, queued);
    }
    return;
  }

  if (signal.type === 'offer') {
    if (activeCall) {
      callSignalTarget(signal.from, { type: 'busy', callId: signal.callId }).catch(console.error);
      return;
    }
    pendingCallOffer = signal;
    pendingCallIce = pendingCallIceById.get(signal.callId) || [];
    pendingCallIceById.delete(signal.callId);
    const previous = $('incomingCallModal');
    previous?.remove();
    const modal = document.createElement('div');
    modal.id = 'incomingCallModal';
    modal.className = 'call-overlay';
    modal.innerHTML = `<div class="call-window incoming-call-card"><div style="font-size:42px">${signal.media === 'video' ? '🎥' : '📞'}</div><h2>${esc(signal.fromName || 'Friend')}</h2><p>Incoming ${signal.media === 'video' ? 'video' : 'voice'} call</p><div class="call-controls"><button id="acceptIncomingCall" class="primary">Accept</button><button id="rejectIncomingCall" class="call-end-btn">Decline</button></div></div>`;
    document.body.appendChild(modal);
    $('acceptIncomingCall').onclick = () => acceptIncomingCall();
    $('rejectIncomingCall').onclick = () => {
      callSignalTarget(signal.from, { type: 'reject', callId: signal.callId }).catch(console.error);
      modal.remove();
      pendingCallOffer = null;
      pendingCallIce = [];
      pendingCallIceById.delete(signal.callId);
    };
    return;
  }

  if (!activeCall || signal.callId !== activeCall.callId) return;
  if (signal.type === 'answer') {
    await activeCall.pc.setRemoteDescription(new RTCSessionDescription(signal.sdp));
    for (const c of (activeCall.pendingIce || [])) {
      try { await activeCall.pc.addIceCandidate(new RTCIceCandidate(c)); } catch (err) { console.warn('[SEJANE queued ICE]', err); }
    }
    activeCall.pendingIce = [];
    $('callWindowStatus').textContent = 'Connecting…';
  }
  if (signal.type === 'ice' && signal.candidate) {
    if (!activeCall.pc.remoteDescription) (activeCall.pendingIce ||= []).push(signal.candidate);
    else {
      try { await activeCall.pc.addIceCandidate(new RTCIceCandidate(signal.candidate)); }
      catch (err) { console.warn('[SEJANE ICE candidate]', err); }
    }
  }
  if (signal.type === 'hangup' || signal.type === 'reject') {
    await endActiveCall(false);
    toast(signal.type === 'reject' ? 'Call declined.' : 'Call ended.');
  }
  if (signal.type === 'busy') {
    await endActiveCall(false);
    toast('Friend is currently in another call.');
  }
}
async function acceptIncomingCall() {
  const offer = pendingCallOffer; if (!offer) return;
  $('incomingCallModal')?.remove();
  try {
    const stream = await navigator.mediaDevices.getUserMedia({ audio: true, video: offer.media === 'video' });
    const { pc, remoteStream } = await makePeerConnection(offer.from, offer.media);
    stream.getTracks().forEach(t => pc.addTrack(t, stream));
    activeCall = { peerId: offer.from, media: offer.media, stream, remoteStream, pc, callId: offer.callId, direction: 'incoming', pendingIce: [] };
    ensureCallWindow(); $('callWindowTitle').textContent = offer.media === 'video' ? 'Video call' : 'Voice call'; $('callWindowStatus').textContent = 'Connecting…'; $('callLocalVideo').srcObject = stream; $('callLocalVideo').style.display = offer.media === 'video' ? 'block' : 'none'; $('callRemoteVideo').style.display = offer.media === 'video' ? 'block' : 'none'; $('callAudioAvatar').style.display = offer.media === 'audio' ? 'grid' : 'none';
    await pc.setRemoteDescription(new RTCSessionDescription(offer.sdp));
    for (const c of pendingCallIce) { try { await pc.addIceCandidate(new RTCIceCandidate(c)); } catch (err) { console.warn('[SEJANE incoming ICE]', err); } }
    pendingCallIce = [];
    const answer = await pc.createAnswer();
    await pc.setLocalDescription(answer);
    await callSignalTarget(offer.from, { type: 'answer', callId: offer.callId, sdp: answer });
    pendingCallOffer = null;
  } catch (err) { toast(`Could not answer call: ${err.message}`); await endActiveCall(false); }
}
async function endActiveCall(notifyPeer = true) {
  if (activeCall) {
    if (notifyPeer) callSignalTarget(activeCall.peerId, { type: 'hangup', callId: activeCall.callId }).catch(console.error);
    try { activeCall.pc?.close(); } catch (_) {}
    activeCall.stream?.getTracks?.().forEach(t => t.stop()); activeCall.remoteStream?.getTracks?.().forEach(t => t.stop());
  }
  if (activeCall?.callId) pendingCallIceById.delete(activeCall.callId);
  activeCall = null; pendingCallIce = [];
  const remoteAudio = $('callRemoteAudio');
  if (remoteAudio) { remoteAudio.pause(); remoteAudio.srcObject = null; }
  $('sejaneCallWindow')?.remove();
}

/* ============================================================
   COMMUNITY LIVE CHAT & GAME CHALLENGE ARENA
   ============================================================ */
function renderCommunity() {
  content.innerHTML = `<div class="feature-page">
    <div class="card">
      <div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:10px;margin-bottom:10px">
        <div>
          <div class="feature-card-title" style="margin-bottom:4px">COMMUNITY CHANNEL LIVE CHAT</div>
          <h2>💬 Community Chat</h2>
          <p class="muted" style="margin-top:2px">Share study tips, formulas, videos, and files of any type with the community.</p>
        </div>
        <button type="button" class="primary" style="background:linear-gradient(135deg,#d97706,#f59e0b);color:#090d16" onclick="window.navigateToView('games')">📝 Open Quiz Challenges →</button>
      </div>
      <div id="communityChatFeed" class="community-chat-feed" style="height:430px">Loading chat…</div>
      <form id="communityChatForm" class="community-chat-form">
        <input id="communityChatInput" maxlength="4000" placeholder="Message the community channel…" autocomplete="off">
        <label class="chat-upload">📎 Attach any file<input id="communityChatFile" type="file" accept="*/*"></label>
        <button class="primary" type="submit">Send</button>
      </form>
    </div>
  </div>`;

  $('communityChatForm').onsubmit = sendCommunityChat;
  loadCommunityChat(true);
}

function renderTeamRosterChips() {
  const box = $('teamRosterDisplay');
  if (!box) return;
  box.innerHTML = selectedTeamMembers.map((m, idx) => `
    <span class="team-member-chip">
      <span>🛡️ ${esc(m.display_name)}</span>
      ${idx > 0 ? `<button type="button" style="border:0;background:transparent;color:#fca5a5;font-weight:900;cursor:pointer" onclick="window.removeTeammate('${m.id}')">×</button>` : '<small>(Captain)</small>'}
    </span>
  `).join('');
}

window.removeTeammate = id => {
  selectedTeamMembers = selectedTeamMembers.filter(m => m.id !== id);
  renderTeamRosterChips();
};

async function loadCommunityChat(forceScroll = false) {
  const el = $('communityChatFeed');
  if (!el) return;
  const prevScrollTop = el.scrollTop;
  const wasNearBottom = el.scrollHeight - el.scrollTop - el.clientHeight < 90;

  let messages = [];
  let reactions = [];

  if (isDemoSession || !supabase) {
    messages = demoCommunityMessages;
    reactions = demoCommunityReactions;
  } else {
    const { data, error } = await supabase
      .from('community_messages')
      .select('*, profiles(display_name, avatar_url, role)')
      .order('created_at', { ascending: true })
      .limit(150);
    if (error) {
      el.innerHTML = `<div class="muted">${esc(error.message)}</div>`;
      return;
    }
    messages = data || [];
    if (currentView === 'community') markSectionNotificationsRead('community', messages.filter(m => m.sender_id !== user.id));
    const ids = messages.map(m => m.id);
    if (ids.length) {
      const rr = await supabase
        .from('community_message_reactions')
        .select('message_id, user_id, emoji')
        .in('message_id', ids);
      if (!rr.error) reactions = rr.data || [];
    }
  }

  const reactionUserIds = [...new Set(reactions.map(r => r.user_id).filter(Boolean))];
  let reactionNames = new Map();
  if (isDemoSession || !supabase) {
    reactionNames = new Map(reactionUserIds.map(id => [id,
      (allPeople.find(p => p.id === id) || SEED_PEOPLE.find(p => p.id === id))?.display_name || (id === user.id ? profile?.display_name : 'Member') || 'Member'
    ]));
  } else if (reactionUserIds.length) {
    const { data: people } = await supabase.from('profiles').select('id,display_name').in('id', reactionUserIds);
    reactionNames = new Map((people || []).map(p => [p.id, p.display_name || 'Member']));
  }

  const hiddenComm = getHiddenMessageIds('community');
  messages.forEach(m => {
    if (m.sender_id && m.created_at) recordUserLastSeen(m.sender_id, m.created_at);
  });
  const visibleCommMessages = messages.filter(m => !hiddenComm.has(String(m.id)));

  el.innerHTML = visibleCommMessages.map(m => {
    const mine = m.sender_id === user.id;
    const unsentAll = isMessageUnsentForEveryone(m);
    if (unsentAll) {
      return `<div class="chat-message ${mine ? 'mine' : ''}">
        <div class="chat-avatar">${avatarHTML(m.profiles, 32)}</div>
        <div style="min-width:0;max-width:82%">
          <div class="chat-name"><button type="button" class="community-dm-link" onclick="window.openChat('${esc(m.sender_id)}')">${esc(m.profiles?.display_name || 'Member')} · Message privately</button>${ceoBadge(m.profiles?.role === 'ceo')}</div>
          <div class="msg-unsent-pill">🚫 ${mine ? 'You unsent a message' : `${esc(m.profiles?.display_name || 'Member')} unsent a message`}</div>
          <div class="msg-action-bar" style="justify-content:${mine ? 'flex-end' : 'flex-start'}">
            <button type="button" class="unsend-choice-btn" data-comm-unsend="${esc(m.id)}" data-is-mine="false">Remove for you</button>
            <small>${new Date(m.created_at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}</small>
          </div>
        </div>
      </div>`;
    }

    const msgReacts = reactions.filter(r => r.message_id === m.id);
    const reactionBar = ['👍', '❤️', '😂', '🔥', '👏'].map(emoji => {
      const group = msgReacts.filter(r => (r.emoji || r.reaction) === emoji);
      const selected = group.some(r => r.user_id === user.id);
      const names = group.map(r => reactionNames.get(r.user_id) || 'Member');
      const who = names.length ? `<small class="reaction-names" style="display:block;font-size:10px;opacity:.78;max-width:180px;white-space:normal">${esc(names.join(', '))}</small>` : '';
      return `<button type="button" class="message-reaction ${selected ? 'selected' : ''}" data-msg-id="${esc(m.id)}" data-emoji="${emoji}" title="${esc(names.join(', ') || 'Be the first to react')}">
        ${emoji} <span>${group.length || ''}</span>${who}
      </button>`;
    }).join('');

    const isCommunityVideo = (m.attachment_type || '').startsWith('video/') || /\.(mp4|webm|mov|m4v)$/i.test(m.attachment_name || m.attachment_url || '');
    const attachment = m.attachment_url
      ? ((m.attachment_type || '').startsWith('image/')
          ? `<img class="chat-attachment-image" src="${esc(m.attachment_url)}" alt="attachment" loading="lazy">`
          : isCommunityVideo ? `<video controls preload="metadata" style="max-width:280px;width:100%;border-radius:10px" src="${esc(m.attachment_url)}"></video>` : `<a class="file-chip" href="${esc(m.attachment_url)}" target="_blank" rel="noopener">📎 ${esc(m.attachment_name || 'Download')}</a>`)
      : '';

    return `<div class="chat-message ${mine ? 'mine' : ''}">
      <div class="chat-avatar">${avatarHTML(m.profiles, 32)}</div>
      <div style="min-width:0;max-width:82%">
        <div class="chat-name"><button type="button" class="community-dm-link" onclick="window.openChat('${esc(m.sender_id)}')">${esc(m.profiles?.display_name || 'Member')} · Message privately</button>${ceoBadge(m.profiles?.role === 'ceo')} · <span data-last-active-uid="${esc(m.sender_id)}" style="color:${isUserOnline(m.sender_id) ? '#22c55e' : '#94a3b8'}">${formatLastActiveText(m.sender_id)}</span></div>
        <div class="chat-bubble">
          ${formatMessageBody(m.body || '')}
          ${attachment ? `<div class="chat-attachment">${attachment}</div>` : ''}
        </div>
        <div class="message-reactions">${reactionBar}</div>
        <div class="msg-action-bar" style="justify-content:${mine ? 'flex-end' : 'flex-start'}">
          <button type="button" class="unsend-choice-btn" data-comm-unsend="${esc(m.id)}" data-is-mine="${mine}">${mine ? 'Unsend' : 'Remove for you'}</button>
          <small>${new Date(m.created_at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}</small>
        </div>
      </div>
    </div>`;
  }).join('') || '<div class="muted">No messages yet. Start the conversation!</div>';

  el.onclick = async e => {
    const unsend = e.target.closest('[data-comm-unsend]');
    if (unsend) {
      window.openUnsendChoiceModal('community', unsend.dataset.commUnsend, unsend.dataset.isMine === 'true');
      return;
    }
    const btn = e.target.closest('.message-reaction[data-msg-id]');
    if (!btn) return;
    e.preventDefault();
    e.stopPropagation();
    const messageId = btn.dataset.msgId;
    const reaction = btn.dataset.emoji;
    await toggleCommunityReaction(messageId, reaction);
  };

  if (forceScroll || wasNearBottom) {
    el.scrollTop = el.scrollHeight;
  } else {
    el.scrollTop = prevScrollTop;
  }
}

async function toggleCommunityReaction(messageId, reaction) {
  if (isDemoSession || !supabase) {
    const idx = demoCommunityReactions.findIndex(
      r => r.message_id === messageId && r.user_id === user.id && (r.emoji || r.reaction) === reaction
    );
    if (idx >= 0) demoCommunityReactions.splice(idx, 1);
    else demoCommunityReactions.push({ message_id: messageId, user_id: user.id, emoji: reaction });
    loadCommunityChat();
    return;
  }

  try {
    const { data: existing } = await supabase
      .from('community_message_reactions')
      .select('message_id')
      .eq('message_id', messageId)
      .eq('user_id', user.id)
      .eq('emoji', reaction)
      .maybeSingle();

    if (existing) {
      await supabase
        .from('community_message_reactions')
        .delete()
        .eq('message_id', messageId)
        .eq('user_id', user.id)
        .eq('emoji', reaction);
    } else {
      await supabase
        .from('community_message_reactions')
        .insert({ message_id: messageId, user_id: user.id, emoji: reaction });
    }
    loadCommunityChat();
  } catch (err) {
    toast(err.message);
  }
}

async function sendCommunityChat(e) {
  e.preventDefault();
  const body = $('communityChatInput')?.value.trim() || '';
  const file = $('communityChatFile')?.files?.[0] || null;
  if (!body && !file) return;

  if (isDemoSession || !supabase) {
    demoCommunityMessages.push({
      id: 'cm-' + Date.now(),
      sender_id: user.id,
      body,
      created_at: new Date().toISOString(),
      attachment_url: file ? URL.createObjectURL(file) : '',
      attachment_name: file?.name || '',
      attachment_type: file?.type || '',
      profiles: profile
    });
    $('communityChatInput').value = '';
    $('communityChatFile').value = '';
    loadCommunityChat(true);
    return;
  }

  let attachment_url = null, attachment_name = null, attachment_type = null, attachment_size = null;
  if (file) {
    const safe = (file.name || 'file').replace(/[^a-zA-Z0-9._-]/g, '_');
    const path = `${user.id}/community-chat/${Date.now()}-${safe}`;
    const { error } = await supabase.storage.from('community-files').upload(path, file, { upsert: false, contentType: file.type });
    if (error) return toast(error.message);
    const { data: url } = supabase.storage.from('community-files').getPublicUrl(path);
    attachment_url = url.publicUrl;
    attachment_name = file.name;
    attachment_type = file.type;
    attachment_size = file.size;
  }

  const { error } = await supabase.from('community_messages').insert({
    sender_id: user.id,
    body,
    attachment_url,
    attachment_name,
    attachment_type,
    attachment_size
  });
  if (error) return toast(error.message);
  $('communityChatInput').value = '';
  $('communityChatFile').value = '';
  loadCommunityChat(true);
}


/* ============================================================
   1v1 CHESS ARENA ENGINE (REAL CHESS RULES + DUAL CHESS CLOCKS)
   ============================================================ */
let chessState = null;
let chessClockInterval = null;

const CHESS_UNICODE = {
  wK: '♔', wQ: '♕', wR: '♖', wB: '♗', wN: '♘', wP: '♙',
  bK: '♚', bQ: '♛', bR: '♜', bB: '♝', bN: '♞', bP: '♟'
};

function createInitialChessBoard() {
  return [
    ['bR','bN','bB','bQ','bK','bB','bN','bR'],
    ['bP','bP','bP','bP','bP','bP','bP','bP'],
    [null,null,null,null,null,null,null,null],
    [null,null,null,null,null,null,null,null],
    [null,null,null,null,null,null,null,null],
    [null,null,null,null,null,null,null,null],
    ['wP','wP','wP','wP','wP','wP','wP','wP'],
    ['wR','wN','wB','wQ','wK','wB','wN','wR']
  ];
}

function formatChessClock(sec) {
  const s = Math.max(0, Math.floor(sec));
  const m = Math.floor(s / 60);
  const rem = s % 60;
  return `${String(m).padStart(2, '0')}:${String(rem).padStart(2, '0')}`;
}

function inBounds(r, c) { return r >= 0 && r < 8 && c >= 0 && c < 8; }

function rawMovesForPiece(board, r, c, epTarget, castling) {
  const p = board[r][c];
  if (!p) return [];
  const color = p[0];
  const type = p[1];
  const opp = color === 'w' ? 'b' : 'w';
  const moves = [];

  const slide = dirs => {
    for (const [dr, dc] of dirs) {
      let nr = r + dr, nc = c + dc;
      while (inBounds(nr, nc)) {
        const target = board[nr][nc];
        if (!target) {
          moves.push({ to: [nr, nc] });
        } else {
          if (target[0] === opp) moves.push({ to: [nr, nc] });
          break;
        }
        nr += dr; nc += dc;
      }
    }
  };

  if (type === 'P') {
    const dir = color === 'w' ? -1 : 1;
    const startRow = color === 'w' ? 6 : 1;
    if (inBounds(r + dir, c) && !board[r + dir][c]) {
      moves.push({ to: [r + dir, c] });
      if (r === startRow && !board[r + 2 * dir][c]) {
        moves.push({ to: [r + 2 * dir, c], doublePawn: true });
      }
    }
    for (const dc of [-1, 1]) {
      const nr = r + dir, nc = c + dc;
      if (!inBounds(nr, nc)) continue;
      if (board[nr][nc] && board[nr][nc][0] === opp) {
        moves.push({ to: [nr, nc] });
      } else if (epTarget && epTarget[0] === nr && epTarget[1] === nc) {
        moves.push({ to: [nr, nc], enPassant: true });
      }
    }
  } else if (type === 'N') {
    for (const [dr, dc] of [[-2,-1],[-2,1],[-1,-2],[-1,2],[1,-2],[1,2],[2,-1],[2,1]]) {
      const nr = r + dr, nc = c + dc;
      if (inBounds(nr, nc) && (!board[nr][nc] || board[nr][nc][0] === opp)) moves.push({ to: [nr, nc] });
    }
  } else if (type === 'B') {
    slide([[-1,-1],[-1,1],[1,-1],[1,1]]);
  } else if (type === 'R') {
    slide([[-1,0],[1,0],[0,-1],[0,1]]);
  } else if (type === 'Q') {
    slide([[-1,-1],[-1,1],[1,-1],[1,1],[-1,0],[1,0],[0,-1],[0,1]]);
  } else if (type === 'K') {
    for (let dr = -1; dr <= 1; dr++) {
      for (let dc = -1; dc <= 1; dc++) {
        if (!dr && !dc) continue;
        const nr = r + dr, nc = c + dc;
        if (inBounds(nr, nc) && (!board[nr][nc] || board[nr][nc][0] === opp)) moves.push({ to: [nr, nc] });
      }
    }
    if (castling) {
      const row = color === 'w' ? 7 : 0;
      if (r === row && c === 4) {
        if (castling[color + 'K'] && !board[row][5] && !board[row][6] && board[row][7] === color + 'R') {
          moves.push({ to: [row, 6], castle: 'K' });
        }
        if (castling[color + 'Q'] && !board[row][3] && !board[row][2] && !board[row][1] && board[row][0] === color + 'R') {
          moves.push({ to: [row, 2], castle: 'Q' });
        }
      }
    }
  }
  return moves;
}

function isKingInCheck(board, color) {
  let kr = -1, kc = -1;
  for (let r = 0; r < 8; r++) {
    for (let c = 0; c < 8; c++) {
      if (board[r][c] === color + 'K') { kr = r; kc = c; }
    }
  }
  const opp = color === 'w' ? 'b' : 'w';
  for (let r = 0; r < 8; r++) {
    for (let c = 0; c < 8; c++) {
      if (board[r][c]?.[0] === opp) {
        const attacks = rawMovesForPiece(board, r, c, null, null);
        if (attacks.some(m => m.to[0] === kr && m.to[1] === kc)) return true;
      }
    }
  }
  return false;
}

function applyChessMove(board, from, move) {
  const next = board.map(row => [...row]);
  const [fr, fc] = from;
  const [tr, tc] = move.to;
  const piece = next[fr][fc];
  next[tr][tc] = piece;
  next[fr][fc] = null;
  if (move.enPassant) next[fr][tc] = null;
  if (move.castle === 'K') { next[tr][5] = next[tr][7]; next[tr][7] = null; }
  if (move.castle === 'Q') { next[tr][3] = next[tr][0]; next[tr][0] = null; }
  if (piece === 'wP' && tr === 0) next[tr][tc] = 'wQ';
  if (piece === 'bP' && tr === 7) next[tr][tc] = 'bQ';
  return next;
}

function legalMovesForSquare(state, r, c) {
  const piece = state.board[r][c];
  if (!piece || piece[0] !== state.turn) return [];
  const raw = rawMovesForPiece(state.board, r, c, state.epTarget, state.castling);
  return raw.filter(m => {
    if (m.castle) {
      if (isKingInCheck(state.board, state.turn)) return false;
      const stepCol = m.castle === 'K' ? 5 : 3;
      const midBoard = applyChessMove(state.board, [r, c], { to: [r, stepCol] });
      if (isKingInCheck(midBoard, state.turn)) return false;
    }
    const after = applyChessMove(state.board, [r, c], m);
    return !isKingInCheck(after, state.turn);
  });
}

function hasAnyLegalMove(state, color) {
  for (let r = 0; r < 8; r++) {
    for (let c = 0; c < 8; c++) {
      if (state.board[r][c]?.[0] === color) {
        const temp = { ...state, turn: color };
        if (legalMovesForSquare(temp, r, c).length > 0) return true;
      }
    }
  }
  return false;
}

window.startChessChallenge = () => {
  const oppId = $('chessOpponent')?.value;
  const vsBot = !oppId || oppId === 'bot';
  const oppObj = vsBot
    ? { id: 'bot', display_name: 'Substation Chess Bot (AI)' }
    : (allPeople.find(p => p.id === oppId) || SEED_PEOPLE.find(p => p.id === oppId) || { id: oppId, display_name: 'Opponent' });

  const baseSeconds = Number($('chessTimeControl')?.value || 300);
  const increment = Number($('chessIncrement')?.value || 2);

  if (chessClockInterval) clearInterval(chessClockInterval);
  chessState = {
    whiteName: profile?.display_name || 'You',
    blackName: oppObj.display_name,
    vsBot,
    board: createInitialChessBoard(),
    turn: 'w',
    selected: null,
    legalTargets: [],
    whiteTime: baseSeconds,
    blackTime: baseSeconds,
    increment,
    epTarget: null,
    castling: { wK: true, wQ: true, bK: true, bQ: true },
    moves: [],
    capturedByW: [],
    capturedByB: [],
    statusText: 'White to move'
  };

  renderChessArena();
  chessClockInterval = setInterval(() => {
    if (!chessState || chessState.gameOver) return;
    if (chessState.turn === 'w') {
      chessState.whiteTime -= 1;
      if (chessState.whiteTime <= 0) {
        chessState.whiteTime = 0;
        chessState.gameOver = true;
        chessState.statusText = `⏱ Time out! ${chessState.blackName} wins on time.`;
      }
    } else {
      chessState.blackTime -= 1;
      if (chessState.blackTime <= 0) {
        chessState.blackTime = 0;
        chessState.gameOver = true;
        chessState.statusText = `⏱ Time out! ${chessState.whiteName} wins on time.`;
      }
    }
    const wEl = $('chessWhiteClock');
    const bEl = $('chessBlackClock');
    if (wEl) wEl.textContent = formatChessClock(chessState.whiteTime);
    if (bEl) bEl.textContent = formatChessClock(chessState.blackTime);
    if (chessState.gameOver) {
      clearInterval(chessClockInterval);
      renderChessArena();
    }
  }, 1000);
};

function renderChessArena() {
  const host = $('chessArenaContainer');
  if (!host || !chessState) return;
  const s = chessState;
  const legalSet = new Set(s.legalTargets.map(m => `${m.to[0]},${m.to[1]}`));

  host.innerHTML = `<div class="chess-match-box">
    <div class="chess-player-bar ${s.turn === 'b' && !s.gameOver ? 'active-turn' : ''}">
      <div><b>♚ ${esc(s.blackName)} (Black)</b><div class="muted">${s.capturedByB.map(p => CHESS_UNICODE[p]).join(' ')}</div></div>
      <div id="chessBlackClock" class="chess-clock">${formatChessClock(s.blackTime)}</div>
    </div>

    <div class="chess-board" role="grid" aria-label="1v1 Chess Board">
      ${s.board.map((row, r) => row.map((piece, c) => {
        const dark = (r + c) % 2 === 1;
        const isSel = s.selected && s.selected[0] === r && s.selected[1] === c;
        const isTarget = legalSet.has(`${r},${c}`);
        return `<button type="button" class="chess-sq ${dark ? 'dark' : 'light'} ${isSel ? 'selected' : ''} ${isTarget ? 'target' : ''}" onclick="window.onChessSquareClick(${r},${c})">
          ${piece ? `<span class="chess-piece ${piece[0] === 'w' ? 'white-p' : 'black-p'}">${CHESS_UNICODE[piece]}</span>` : (isTarget ? '<span class="chess-dot"></span>' : '')}
        </button>`;
      }).join('')).join('')}
    </div>

    <div class="chess-player-bar ${s.turn === 'w' && !s.gameOver ? 'active-turn' : ''}">
      <div><b>♔ ${esc(s.whiteName)} (White)</b><div class="muted">${s.capturedByW.map(p => CHESS_UNICODE[p]).join(' ')}</div></div>
      <div id="chessWhiteClock" class="chess-clock">${formatChessClock(s.whiteTime)}</div>
    </div>

    <div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:8px;margin-top:10px">
      <span class="mono" style="color:var(--cyan);font-weight:700">${esc(s.statusText)}</span>
      <div style="display:flex;gap:8px">
        <button type="button" class="secondary" style="padding:6px 12px;border-radius:8px" onclick="window.resignChessMatch()">🏳 Resign</button>
        <button type="button" class="primary" style="padding:6px 12px" onclick="window.startChessChallenge()">↻ New Game</button>
      </div>
    </div>
    ${s.moves.length ? `<div class="muted" style="margin-top:8px;max-height:60px;overflow:auto">Moves: ${esc(s.moves.join(' · '))}</div>` : ''}
  </div>`;
}

window.resignChessMatch = () => {
  if (!chessState || chessState.gameOver) return;
  chessState.gameOver = true;
  clearInterval(chessClockInterval);
  chessState.statusText = `🏳 ${chessState.turn === 'w' ? chessState.whiteName : chessState.blackName} resigned.`;
  renderChessArena();
};

window.onChessSquareClick = (r, c) => {
  const s = chessState;
  if (!s || s.gameOver) return;
  if (s.vsBot && s.turn === 'b') return;

  const chosenMove = s.legalTargets.find(m => m.to[0] === r && m.to[1] === c);
  if (s.selected && chosenMove) {
    executeChessTurn(s.selected, chosenMove);
    if (s.vsBot && !s.gameOver && s.turn === 'b') {
      setTimeout(runBotChessMove, 450);
    }
    return;
  }

  const piece = s.board[r][c];
  if (piece && piece[0] === s.turn) {
    s.selected = [r, c];
    s.legalTargets = legalMovesForSquare(s, r, c);
  } else {
    s.selected = null;
    s.legalTargets = [];
  }
  renderChessArena();
};

function executeChessTurn(from, move) {
  const s = chessState;
  const [fr, fc] = from;
  const [tr, tc] = move.to;
  const moving = s.board[fr][fc];
  const captured = move.enPassant ? s.board[fr][tc] : s.board[tr][tc];
  if (captured) {
    if (s.turn === 'w') s.capturedByW.push(captured);
    else s.capturedByB.push(captured);
  }

  if (moving === 'wK') { s.castling.wK = false; s.castling.wQ = false; }
  if (moving === 'bK') { s.castling.bK = false; s.castling.bQ = false; }
  if (moving === 'wR' && fr === 7 && fc === 0) s.castling.wQ = false;
  if (moving === 'wR' && fr === 7 && fc === 7) s.castling.wK = false;
  if (moving === 'bR' && fr === 0 && fc === 0) s.castling.bQ = false;
  if (moving === 'bR' && fr === 0 && fc === 7) s.castling.bK = false;

  s.epTarget = move.doublePawn ? [(fr + tr) / 2, fc] : null;
  s.board = applyChessMove(s.board, from, move);

  const files = 'abcdefgh';
  s.moves.push(`${files[fc]}${8 - fr}→${files[tc]}${8 - tr}`);

  if (s.turn === 'w') { s.whiteTime += s.increment; s.turn = 'b'; }
  else { s.blackTime += s.increment; s.turn = 'w'; }

  s.selected = null;
  s.legalTargets = [];

  const inCheck = isKingInCheck(s.board, s.turn);
  const anyMove = hasAnyLegalMove(s, s.turn);
  if (!anyMove) {
    s.gameOver = true;
    clearInterval(chessClockInterval);
    if (inCheck) {
      const winner = s.turn === 'w' ? s.blackName : s.whiteName;
      s.statusText = `🏆 Checkmate! ${winner} wins!`;
    } else {
      s.statusText = '🤝 Stalemate! Match drawn.';
    }
  } else {
    const sideLabel = s.turn === 'w' ? 'White' : 'Black';
    s.statusText = inCheck ? `⚠️ Check! ${sideLabel} to move` : `${sideLabel} to move`;
  }
  renderChessArena();
}

function runBotChessMove() {
  const s = chessState;
  if (!s || s.gameOver || s.turn !== 'b') return;
  const all = [];
  for (let r = 0; r < 8; r++) {
    for (let c = 0; c < 8; c++) {
      if (s.board[r][c]?.[0] === 'b') {
        for (const m of legalMovesForSquare(s, r, c)) {
          const target = s.board[m.to[0]][m.to[1]];
          const val = target ? ({ P: 1, N: 3, B: 3, R: 5, Q: 9 }[target[1]] || 0) : 0;
          all.push({ from: [r, c], move: m, score: val * 10 + Math.random() });
        }
      }
    }
  }
  if (!all.length) return;
  all.sort((a, b) => b.score - a.score);
  executeChessTurn(all[0].from, all[0].move);
}

/* ============================================================
   GAME-STYLE CHALLENGE ARENA
   ============================================================ */
function peopleListForChallengeInvites() {
  return (allPeople.length ? allPeople : SEED_PEOPLE).filter(p => p.id !== user.id);
}

window.createChallenge = async () => {
  const mode = $('challengeMode').value;
  const bankId = $('challengeBank').value;
  const questionCount = Number($('challengeQuestionCount').value || 10);
  const opponentId = $('challengeOpponent')?.value;

  if (!bankId) return toast('Select a public question bank first.');
  if (mode === '1v1' && !opponentId) {
    return toast('Choose any friend or reviewee to challenge.');
  }
  if (mode === 'team' && (selectedTeamMembers.length < 2 || selectedTeamMembers.length > 5)) {
    return toast('Team Mode requires 2 to 5 players (including you)!');
  }

  const bank = banks.find(b => b.id === bankId);
  let pool = [];

  if (isDemoSession || !supabase) {
    pool = bank?.questions || [];
  } else {
    const { data, error } = await supabase
      .from('questions')
      .select('id, bank_id, question_text, choice_a, choice_b, choice_c, choice_d, correct_answer, explanation')
      .eq('bank_id', bankId);
    if (error) return toast(error.message);
    pool = data || [];
  }

  if (!pool.length) return toast('Selected question bank has no questions yet.');

  const seenChalKey = `sejane-seen-challenge-${user?.id || 'guest'}-${bankId}`;
  let seenChalIds = new Set();
  try { seenChalIds = new Set(JSON.parse(localStorage.getItem(seenChalKey) || '[]')); } catch {}

  let unseenPool = pool.filter(q => !seenChalIds.has(String(q.id)));
  if (!unseenPool.length) {
    seenChalIds = new Set();
    unseenPool = [...pool];
  }

  const selectedQuestions = [];
  let currentUnseen = shuffleArray(unseenPool);

  while (selectedQuestions.length < questionCount) {
    if (currentUnseen.length > 0) {
      const take = currentUnseen.splice(0, questionCount - selectedQuestions.length);
      take.forEach(q => {
        selectedQuestions.push(q);
        seenChalIds.add(String(q.id));
      });
    } else {
      // All questions in the bank have now been used once; reset cycle and continue without duplicates inside the same round
      seenChalIds = new Set();
      currentUnseen = shuffleArray(pool);
    }
  }

  try { localStorage.setItem(seenChalKey, JSON.stringify([...seenChalIds])); } catch {}

  if (isDemoSession || !supabase) {
    const newChal = {
      id: 'chal-' + Date.now(),
      challenger_id: user.id,
      opponent_id: mode === '1v1' ? opponentId : null,
      bank_id: bankId,
      bank_title: bank?.title || 'Challenge Set',
      mode,
      open_invite: mode === 'open',
      question_count: questionCount,
      team_members: mode === 'team' ? [...selectedTeamMembers] : [],
      status: 'active',
      questions: selectedQuestions,
      challenger_score: 0,
      opponent_score: 0
    };
    demoChallenges.unshift(newChal);
    if (mode === 'open') {
      peopleListForChallengeInvites().forEach(p => { if (p.id !== user.id) demoMessages.push({ id:'m-'+Date.now()+'-'+p.id, sender_id:user.id, receiver_id:p.id, body:`🌐 Open Challenge Invite! Join ${profile?.display_name || 'my'} quiz challenge — ${bank?.title || 'Question Bank'}`, created_at:new Date().toISOString() }); });
    }
    toast(`Launching ${mode === 'open' ? 'Open Multiplayer' : mode === 'team' ? 'Team' : '1v1'} Game Match (${questionCount} Qs · 30s each)!`);
    startGameArenaMatch(newChal);
    return;
  }

  try {
    const questionIds = selectedQuestions.map(q => q.id);

    if (mode === 'open') {
      const recipients = peopleListForChallengeInvites();
      if (!recipients.length) return toast('No other reviewees available for an open challenge.');

      const challengeRows = recipients.map(p => ({
        challenger_id: user.id,
        opponent_id: p.id,
        bank_id: bankId,
        mode: '1v1',
        status: 'pending',
        question_ids: questionIds,
        question_count: questionCount,
        time_limit_seconds: 30,
        challenger_score: 0,
        opponent_score: 0
      }));

      const { data: createdList, error: openErr } = await supabase
        .from('challenges')
        .insert(challengeRows)
        .select();
      if (openErr) throw openErr;

      const inviteRows = recipients.map(p => ({
        sender_id: user.id,
        receiver_id: p.id,
        body: `🌐 Open Challenge Invite! ${profile?.display_name || 'A reviewee'} challenged everyone in ${bank?.title || 'Question Bank'}. Open Games Arena to accept!`
      }));
      await supabase.from('messages').insert(inviteRows);

      toast(`Open Challenge sent to all ${recipients.length} reviewees!`);
      checkChallengeNotifications();
      if (createdList && createdList.length) {
        startGameArenaMatch({ ...createdList[0], questions: selectedQuestions });
      } else {
        loadChallenges();
        loadChallengeLeaderboard();
      }
      return;
    }

    const { data: inserted, error } = await supabase
      .from('challenges')
      .insert({
        challenger_id: user.id,
        opponent_id: mode === '1v1' ? opponentId : null,
        bank_id: bankId,
        mode,
        status: mode === 'team' ? 'active' : 'pending',
        question_ids: questionIds,
        question_count: questionCount,
        time_limit_seconds: 30,
        challenger_score: 0,
        opponent_score: 0
      })
      .select()
      .single();

    if (error) throw error;

    if (mode === 'team' && inserted) {
      const rows = selectedTeamMembers.map(m => ({
        challenge_id: inserted.id,
        user_id: m.id,
        team_name: 'Squad Alpha',
        score: 0
      }));
      await supabase.from('challenge_participants').insert(rows);
      startGameArenaMatch({ ...inserted, questions: selectedQuestions, team_members: selectedTeamMembers });
      return;
    }

    toast(`Challenge sent (${questionCount} questions · 30s each)!`);
    checkChallengeNotifications();
    loadChallenges();
    loadChallengeLeaderboard();
  } catch (err) {
    toast(err.message);
  }
};

async function loadChallengeLeaderboard() {
  const el = $('challengeLeaderboard');
  if (!el) return;
  let rows = [];
  if (isDemoSession || !supabase) {
    const scores = new Map();
    demoChallenges.forEach(c => {
      const a = c.challenger_id; const b = c.opponent_id;
      scores.set(a, (scores.get(a) || 0) + Number(c.challenger_score || 0));
      if (b) scores.set(b, (scores.get(b) || 0) + Number(c.opponent_score || 0));
    });
    rows = [...scores.entries()].map(([id,score]) => ({ id, score, name: (allPeople.find(p=>p.id===id)||SEED_PEOPLE.find(p=>p.id===id)||profile)?.display_name || 'Player' }));
  } else {
    const { data } = await supabase.from('challenges').select('challenger_id,opponent_id,challenger_score,opponent_score').limit(200);
    const scores = new Map();
    (data || []).forEach(c => { scores.set(c.challenger_id, (scores.get(c.challenger_id)||0)+Number(c.challenger_score||0)); if (c.opponent_id) scores.set(c.opponent_id,(scores.get(c.opponent_id)||0)+Number(c.opponent_score||0)); });
    const ids = [...scores.keys()];
    let names = new Map();
    if (ids.length) { const { data: ps } = await supabase.from('profiles').select('id,display_name').in('id', ids); names = new Map((ps||[]).map(p=>[p.id,p.display_name])); }
    rows = ids.map(id => ({ id, score:scores.get(id), name:names.get(id)||'Player' }));
  }
  rows.sort((a,b)=>b.score-a.score);
  el.innerHTML = `<div class="card challenge-ladder-card"><div style="display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap"><div><span class="mono cyan" style="font-size:11px;font-weight:800">🏆 CHALLENGE LADDER</span><h3 style="margin-top:4px">Who is leading?</h3></div><span class="muted">Live cumulative challenge score</span></div>${rows.length ? `<div class="challenge-ladder">${rows.slice(0,10).map((r,i)=>`<div class="challenge-ladder-row"><span class="ladder-rank">${i+1}</span><span class="ladder-name">${esc(r.name)}</span><span class="ladder-score">${r.score} pts</span></div>`).join('')}</div>` : `<div class="empty" style="margin-top:10px">No challenge scores yet. Launch the first challenge!</div>`}</div>`;
}

async function loadChallenges() {
  const el = $('challengeList');
  if (!el) return;
  const renderRows = rows => {
    const ownFinished = c => c.challenger_id === user.id ? !!c.challenger_finished : !!c.opponent_finished;
    const hiddenIds = JSON.parse(localStorage.getItem(`sejane-hidden-battles-${user?.id || 'guest'}`) || '[]');
    rows = rows.filter(c => !hiddenIds.includes(c.id));
    const active = rows.filter(c => !['completed','declined','cancelled'].includes(c.status) && !ownFinished(c));
    const history = rows.filter(c => ['completed','declined','cancelled'].includes(c.status) || ownFinished(c));
    const activeHtml = active.map(c => {
      const oppName = c.mode === 'team' ? 'Team Squad Match' : (c.challenger_id === user.id ? (c.opponent?.display_name || 'Opponent') : (c.profiles?.display_name || 'Challenger'));
      const canAccept = c.opponent_id === user.id && c.status === 'pending';
      const canPlay = c.status === 'accepted' || c.status === 'active';
      const canCancel = c.challenger_id === user.id && c.status === 'pending';
      return `<div class="challenge-row"><span><b>${c.mode === 'open' ? '🌐 OPEN' : c.mode === 'team' ? '🛡️ TEAM' : '⚔️ 1v1'} · ${esc(oppName)}</b><small>Status: ${esc(c.status)} · ${c.question_count || c.question_ids?.length || 10} Qs · 30s/Q</small></span>${canAccept ? `<button type="button" class="primary" onclick="window.acceptChallenge('${c.id}')">Accept</button>` : ''}${canPlay ? `<button type="button" class="primary" onclick="window.launchDbChallenge('${c.id}')">🎮 Enter Game</button>` : ''}${canCancel ? `<button type="button" class="secondary" onclick="window.cancelChallenge('${c.id}')">Cancel</button>` : ''}</div>`;
    }).join('');
    const historyHtml = history.map(c => {
      const mine = c.challenger_id === user.id ? Number(c.challenger_score || 0) : Number(c.opponent_score || 0);
      const theirs = c.challenger_id === user.id ? Number(c.opponent_score || 0) : Number(c.challenger_score || 0);
      const result = c.status === 'declined' ? 'Declined' : c.status === 'cancelled' ? 'Cancelled' : c.status !== 'completed' ? 'Waiting for opponent' : c.winner_id ? (c.winner_id === user.id ? 'Victory' : 'Defeat') : (c.challenger_finished && c.opponent_finished ? (mine === theirs ? 'Draw' : mine > theirs ? 'Victory' : 'Defeat') : 'Match ended');
      return `<div class="challenge-row"><span><b>🏁 ${c.mode === 'open' ? 'OPEN CHALLENGE' : c.mode === 'team' ? 'TEAM MATCH' : '1v1 DUEL'} · ${esc(result)}</b><small>${mine}–${theirs} points · ${esc(c.status || 'completed')}</small></span>${c.status === 'completed' || ['declined','cancelled'].includes(c.status) ? `<button type="button" class="secondary" onclick="window.deleteChallengeHistory('${c.id}')">Delete</button>` : ''}</div>`;
    }).join('');
    const outgoingPending = active.filter(c => c.challenger_id === user.id && c.status === 'pending');
    el.innerHTML = `<div style="display:flex;justify-content:space-between;align-items:center;gap:10px;flex-wrap:wrap;margin:14px 0 8px"><h3 style="margin:0">Active Matches</h3>${outgoingPending.length ? '<button type="button" class="chat-delete-btn" onclick="window.cancelAllOutgoingChallenges()">Cancel All Pending Challenges</button>' : ''}</div>${activeHtml || '<p class="muted">No active matches. Completed matches are stored in Battle History.</p>'}<div style="display:flex;justify-content:space-between;align-items:center;gap:10px;flex-wrap:wrap;margin:20px 0 8px"><h3 style="margin:0">Battle History</h3>${history.length ? '<button type="button" class="chat-delete-btn" onclick="window.deleteAllChallengeHistory()">Delete All</button>' : ''}</div>${historyHtml || '<p class="muted">No completed matches yet.</p>'}`;
  };
  if (isDemoSession || !supabase) {
    renderRows(demoChallenges);
    return;
  }
  const { data, error } = await supabase.from('challenges')
    .select('*, profiles!challenges_challenger_id_fkey(display_name), opponent:profiles!challenges_opponent_id_fkey(display_name)')
    .or(`challenger_id.eq.${user.id},opponent_id.eq.${user.id},mode.eq.team`)
    .order('created_at', { ascending: false }).limit(100);
  if (error) { el.innerHTML = `<p class="muted">${esc(error.message)}</p>`; return; }
  renderRows(data || []);
}


window.cancelChallenge = async id => {
  if (!confirm('Cancel this challenge? The other player will see that it was cancelled.')) return;
  if (isDemoSession || !supabase) {
    const match = demoChallenges.find(c => c.id === id);
    if (!match || match.challenger_id !== user.id || match.status !== 'pending') return toast('Only your own pending challenges can be cancelled.');
    match.status = 'cancelled';
  } else {
    const { error } = await supabase.from('challenges').update({ status: 'cancelled' })
      .eq('id', id).eq('challenger_id', user.id).eq('status', 'pending');
    if (error) return toast(`Could not cancel challenge: ${error.message}`);
  }
  toast('Challenge cancelled.');
  await loadChallenges();
};

window.cancelAllOutgoingChallenges = async () => {
  if (!confirm('Cancel all of your outgoing pending challenges? Accepted or active matches will not be affected.')) return;
  if (isDemoSession || !supabase) {
    demoChallenges.forEach(c => { if (c.challenger_id === user.id && c.status === 'pending') c.status = 'cancelled'; });
  } else {
    const { error } = await supabase.from('challenges').update({ status: 'cancelled' })
      .eq('challenger_id', user.id).eq('status', 'pending');
    if (error) return toast(`Could not cancel pending challenges: ${error.message}`);
  }
  toast('All your pending challenges have been cancelled.');
  await loadChallenges();
};

window.deleteChallengeHistory = async id => {
  if (!confirm('Remove this match from your Battle History? This only hides it from your account.')) return;
  if (isDemoSession || !supabase) demoChallenges = demoChallenges.filter(c => c.id !== id);
  else {
    const key = `sejane-hidden-battles-${user?.id || 'guest'}`;
    const hidden = JSON.parse(localStorage.getItem(key) || '[]');
    if (!hidden.includes(id)) hidden.push(id);
    localStorage.setItem(key, JSON.stringify(hidden));
  }
  toast('Match removed from your Battle History.');
  loadChallenges();
  loadChallengeLeaderboard();
};

window.deleteAllChallengeHistory = async () => {
  const key = `sejane-hidden-battles-${user?.id || 'guest'}`;
  if (!confirm('Delete all matches from your Battle History? Active matches will not be affected.')) return;
  if (isDemoSession || !supabase) {
    demoChallenges = demoChallenges.filter(c => !(['completed', 'declined', 'cancelled'].includes(c.status) ||
      (c.challenger_id === user.id ? !!c.challenger_finished : !!c.opponent_finished)));
  } else {
    const { data, error } = await supabase.from('challenges')
      .select('id,challenger_id,opponent_id,status,challenger_finished,opponent_finished')
      .or(`challenger_id.eq.${user.id},opponent_id.eq.${user.id},mode.eq.team`)
      .order('created_at', { ascending: false }).limit(1000);
    if (error) return toast(`Could not clear history: ${error.message}`);
    const historyIds = (data || []).filter(c =>
      ['completed','declined','cancelled'].includes(c.status) ||
      (c.challenger_id === user.id ? !!c.challenger_finished : !!c.opponent_finished)
    ).map(c => c.id);
    const hidden = JSON.parse(localStorage.getItem(key) || '[]');
    localStorage.setItem(key, JSON.stringify([...new Set([...hidden, ...historyIds])]));
  }
  toast('All challenge history has been cleared.');
  await loadChallenges();
  await loadChallengeLeaderboard();
};

window.resumeDemoChallenge = id => {
  const c = demoChallenges.find(x => x.id === id);
  if (c) startGameArenaMatch(c);
};

window.acceptChallenge = async id => {
  if (!supabase || isDemoSession) return;
  const { error } = await supabase.from('challenges').update({ status: 'accepted' }).eq('id', id);
  if (error) return toast(error.message);
  toast('Challenge accepted!');
  window.launchDbChallenge(id);
};

window.launchDbChallenge = async id => {
  const { data: c, error } = await supabase.from('challenges').select('*').eq('id', id).single();
  if (error || !c) return toast('Could not load challenge.');
  if (['completed','declined','cancelled'].includes(c.status) || (c.challenger_id === user.id ? c.challenger_finished : c.opponent_finished)) return toast('You have already finished this match. View Battle History for the result.');
  const ids = Array.isArray(c.question_ids) ? c.question_ids : [];
  const { data: qs } = await supabase.from('questions').select('*').in('id', ids);
  const map = new Map((qs || []).map(q => [q.id, q]));
  const ordered = ids.map(qid => map.get(qid)).filter(Boolean);
  startGameArenaMatch({ ...c, questions: ordered });
};

function startGameArenaMatch(challenge) {
  if (challengeTimer) clearInterval(challengeTimer);
  challengeSession = {
    challenge,
    questions: challenge.questions || [],
    index: 0,
    score: 0,
    streak: 0,
    remaining: 30,
    locked: false
  };
  renderGameArenaQuestion();
}

function renderGameArenaQuestion() {
  if (challengeTimer) clearInterval(challengeTimer);
  if (challengeBoardTimer) clearInterval(challengeBoardTimer);
  const s = challengeSession;
  if (!s || s.index >= s.questions.length) {
    finishGameArenaMatch();
    return;
  }

  const q = s.questions[s.index];
  s.remaining = 30;
  s.locked = false;

  const isTeam = s.challenge.mode === 'team';
  const teamCount = s.challenge.team_members?.length || 2;
  const simulatedTeammatesBonus = isTeam ? s.score * (teamCount - 1) : 0;
  const combinedScore = s.score + simulatedTeammatesBonus;

  content.innerHTML = `<div class="card game-arena-card">
    <div style="display:flex;justify-content:space-between;align-items:center;gap:12px;flex-wrap:wrap;margin-bottom:14px">
      <div>
        <span class="mono" style="color:#f59e0b;font-size:11px;font-weight:800">${isTeam ? `🛡️ TEAM MODE (${teamCount} PLAYERS)` : '⚔️ 1v1 RANKED DUEL'}</span>
        <h2>Question ${s.index + 1} of ${s.questions.length}</h2>
      </div>
      <button type="button" class="logout" style="width:auto" onclick="window.exitGameMatch()">Forfeit / Exit</button>
    </div>

    <div class="game-hud">
      <div class="game-hud-box">
        <div class="game-hud-label">TIME LEFT</div>
        <div class="game-hud-val" id="gameTimerVal" style="color:#f59e0b">30s</div>
      </div>
      <div class="game-hud-box">
        <div class="game-hud-label">YOUR SCORE</div>
        <div class="game-hud-val" id="gameScoreVal">${s.score}</div>
      </div>
      <div class="game-hud-box">
        <div class="game-hud-label">${isTeam ? 'TEAM COMBINED' : 'STREAK'}</div>
        <div class="game-hud-val" style="color:#10b981">${isTeam ? combinedScore : `${s.streak}🔥`}</div>
      </div>
      <div class="game-hud-box">
        <div class="game-hud-label">PROGRESS</div>
        <div class="game-hud-val">${s.index + 1}/${s.questions.length}</div>
      </div>
    </div>

    <div class="challenge-progress"><div id="gameTimerBar" style="width:100%"></div></div>
    <div id="matchLiveBoard" class="card" style="margin:12px 0;padding:12px"><b>LIVE MATCH LEADERBOARD</b><p class="muted">Updating scores…</p></div>

    <div style="font-size:19px;font-weight:800;line-height:1.55;margin:16px 0;color:#fff">
      ${esc(q.question_text)}
    </div>

    <div class="game-choices-grid">
      ${['A', 'B', 'C', 'D'].map(letter => `
        <button type="button" class="game-choice-btn" data-ans="${letter}" onclick="window.submitGameAnswer('${letter}')">
          <span class="game-choice-key">${letter}</span>
          <span>${esc(q['choice_' + letter.toLowerCase()])}</span>
        </button>
      `).join('')}
    </div>
  </div>`;

  const updateBoard = async () => {
    if (!challengeSession || !s.challenge.id || isDemoSession || !supabase) {
      const board=$('matchLiveBoard'); if(board) board.innerHTML=`<b>LIVE MATCH LEADERBOARD</b><p>You: <strong>${s.score} pts</strong> · Opponent: <strong>${Number(s.challenge.opponent_score || 0)} pts</strong></p>`;
      return;
    }
    const {data}=await supabase.from('challenges').select('challenger_score,opponent_score,status,winner_id').eq('id',s.challenge.id).single();
    const board=$('matchLiveBoard'); if(!board || !data) return;
    const mine=s.challenge.challenger_id===user.id?data.challenger_score:data.opponent_score;
    const theirs=s.challenge.challenger_id===user.id?data.opponent_score:data.challenger_score;
    board.innerHTML=`<b>LIVE MATCH LEADERBOARD</b><p style="margin-top:6px">You: <strong>${Number(mine||0)} pts</strong> · Opponent: <strong>${Number(theirs||0)} pts</strong></p>${data.status==='completed'?'<small class="muted">Match completed</small>':''}`;
    if(data.status==='completed' && challengeSession===s){ if(challengeTimer)clearInterval(challengeTimer); if(challengeBoardTimer)clearInterval(challengeBoardTimer); challengeSession=null; toast('The match has ended. Returning to Battle History.'); navigateToView('games'); }
  };
  updateBoard();
  if (challengeBoardTimer) clearInterval(challengeBoardTimer);
  challengeBoardTimer = setInterval(updateBoard, 2500);
  challengeTimer = setInterval(() => {
    s.remaining -= 1;
    const tEl = $('gameTimerVal');
    const bar = $('gameTimerBar');
    if (tEl) tEl.textContent = `${Math.max(0, s.remaining)}s`;
    if (bar) bar.style.width = `${(Math.max(0, s.remaining) / 30) * 100}%`;
    if (s.remaining <= 0) {
      clearInterval(challengeTimer);
      window.submitGameAnswer(null, true);
    }
  }, 1000);
}

window.submitGameAnswer = async (ans, timedOut = false) => {
  const s = challengeSession;
  if (!s || s.locked) return;
  s.locked = true;
  clearInterval(challengeTimer);

  const q = s.questions[s.index];
  const isCorrect = !timedOut && ans && q.correct_answer && ans.toUpperCase() === q.correct_answer.toUpperCase();

  if (isCorrect) {
    s.score += 100;
    s.streak += 1;
  } else {
    s.streak = 0;
  }
  if (!isDemoSession && supabase && s.challenge.id) {
    const currentMatch = await supabase.from('challenges').select('status').eq('id', s.challenge.id).single();
    if (currentMatch.data?.status === 'completed') { challengeSession=null; toast('This match has already ended.'); navigateToView('games'); return; }
    const scoreField = s.challenge.challenger_id === user.id ? 'challenger_score' : 'opponent_score';
    const scoreUpdate = { [scoreField]: s.score, status: 'active' };
    await supabase.from('challenges').update(scoreUpdate).eq('id', s.challenge.id);
  }

  document.querySelectorAll('.game-choice-btn').forEach(btn => {
    btn.disabled = true;
    const bAns = btn.dataset.ans;
    if (q.correct_answer && bAns === q.correct_answer.toUpperCase()) {
      btn.classList.add('correct');
    } else if (ans && bAns === ans) {
      btn.classList.add('wrong');
    }
  });

  if ($('gameScoreVal')) $('gameScoreVal').textContent = s.score;

  setTimeout(() => {
    s.index += 1;
    renderGameArenaQuestion();
  }, 850);
};

window.exitGameMatch = async () => {
  if (challengeTimer) clearInterval(challengeTimer);
  if (challengeBoardTimer) clearInterval(challengeBoardTimer);
  const s = challengeSession;
  if (s && s.challenge && !s.finished) {
    s.finished = true;
    if (isDemoSession || !supabase) {
      s.challenge.status = 'completed';
      s.challenge.forfeited_by = user.id;
      s.challenge.winner_id = s.challenge.challenger_id === user.id ? s.challenge.opponent_id : s.challenge.challenger_id;
    } else if (s.challenge.id) {
      const isChallenger = s.challenge.challenger_id === user.id;
      const winnerId = isChallenger ? s.challenge.opponent_id : s.challenge.challenger_id;
      const payload = { status: 'completed', completed_at: new Date().toISOString(), winner_id: winnerId,
        ...(isChallenger ? { challenger_finished: true } : { opponent_finished: true }) };
      const { error } = await supabase.from('challenges').update(payload).eq('id', s.challenge.id);
      if (error) toast(`Could not save forfeit: ${error.message}`);
    }
  }
  challengeSession = null;
  navigateToView('games');
};

async function finishGameArenaMatch() {
  if (challengeTimer) clearInterval(challengeTimer);
  if (challengeBoardTimer) clearInterval(challengeBoardTimer);
  const s = challengeSession;
  if (!s) return;

  const isTeam = s.challenge.mode === 'team';
  const teamCount = s.challenge.team_members?.length || 2;
  const teamCombined = isTeam ? s.score * teamCount : s.score;

  if (!isDemoSession && supabase && s.challenge.id) {
    const isChallenger = s.challenge.challenger_id === user.id;
    const latest = await supabase.from('challenges').select('*').eq('id', s.challenge.id).single();
    const prior = latest.data || s.challenge;
    const nextChallengerFinished = isChallenger ? true : !!prior.challenger_finished;
    const nextOpponentFinished = isChallenger ? !!prior.opponent_finished : true;
    const nextChallengerScore = isChallenger ? s.score : Number(prior.challenger_score || 0);
    const nextOpponentScore = isChallenger ? Number(prior.opponent_score || 0) : s.score;
    const bothFinished = nextChallengerFinished && nextOpponentFinished;
    const winnerId = bothFinished ? (nextChallengerScore === nextOpponentScore ? null : nextChallengerScore > nextOpponentScore ? prior.challenger_id : prior.opponent_id) : null;
    const updatePayload = { challenger_score: nextChallengerScore, opponent_score: nextOpponentScore,
      challenger_finished: nextChallengerFinished, opponent_finished: nextOpponentFinished,
      ...(bothFinished ? { status: 'completed', completed_at: new Date().toISOString(), winner_id: winnerId } : { status: 'active' }) };
    await supabase.from('challenges').update(updatePayload).eq('id', s.challenge.id);
    if (isTeam) {
      await supabase
        .from('challenge_participants')
        .update({ score: s.score })
        .eq('challenge_id', s.challenge.id)
        .eq('user_id', user.id);
    }
  }

  if (isDemoSession || !supabase) { s.challenge.status = 'completed'; s.challenge.challenger_score = s.challenge.challenger_id === user.id ? s.score : (s.challenge.challenger_score || 0); s.challenge.opponent_score = s.challenge.opponent_id === user.id ? s.score : (s.challenge.opponent_score || 0); s.challenge.winner_id = s.challenge.challenger_score === s.challenge.opponent_score ? null : (s.challenge.challenger_score > s.challenge.opponent_score ? s.challenge.challenger_id : s.challenge.opponent_id); }
  const resultLabel = s.challenge.winner_id ? (s.challenge.winner_id === user.id ? 'YOU WON' : 'OPPONENT WON') : (!isDemoSession && supabase ? 'YOUR SCORE IS SAVED · WAITING FOR OPPONENT' : 'ROUND COMPLETED');
  content.innerHTML = `<div class="card game-arena-card" style="text-align:center;max-width:660px;margin:0 auto">
    <div style="font-size:56px">🏆</div>
    <h2 style="font-size:26px;margin-top:6px">${isTeam ? 'TEAM MATCH COMPLETED!' : 'CHALLENGE COMPLETED!'}</h2><p style="font-weight:800;color:var(--cyan)">${resultLabel}</p>
    <div class="mono" style="font-size:44px;font-weight:900;color:#00f0ff;margin:12px 0">
      ${isTeam ? `${teamCombined} PTS (Team Combined)` : `${s.score} PTS`}
    </div>
    <p class="muted" style="margin-bottom:18px">
      Your individual score: <b>${s.score} pts</b> across ${s.questions.length} questions.
    </p>
    <button type="button" class="primary" onclick="window.exitGameMatch()">Back to Challenge Arena</button>
  </div>`;
  challengeSession = null;
}

/* ============================================================
   ABOUT & ORGANIZATION DIRECTORY
   Supabase tables: organization_about and organization_members
   ============================================================ */
async function loadOrganizationData() {
  if (isDemoSession || !supabase) return demoOrganization;
  const [aboutRes, membersRes] = await Promise.all([
    supabase.from('organization_about').select('background').eq('id', 1).maybeSingle(),
    supabase.from('organization_members').select('id,role,name,background,avatar_url,sort_order').order('sort_order').order('created_at')
  ]);
  if (aboutRes.error) throw aboutRes.error;
  if (membersRes.error) throw membersRes.error;
  return { background: aboutRes.data?.background || '', members: membersRes.data || [] };
}

function renderAboutPage() {
  const ceo = isCeoAccount(user?.email, profile?.role);
  content.innerHTML = `<div class="card" style="max-width:980px;margin:0 auto">
    <div style="display:flex;justify-content:space-between;align-items:center;gap:10px;flex-wrap:wrap">
      <div><h2>About Sejane REE Review and Study Hub</h2><p class="muted">Our background, organization and leadership team.</p></div>
      <button type="button" class="secondary" onclick="window.navigateToView('menu')">Back to Menu</button>
    </div>
    <section style="margin-top:18px"><h3>Organization Background</h3><div id="aboutBackground" class="muted" style="white-space:pre-wrap">Loading organization background…</div></section>
    <section style="margin-top:22px"><h3>Organization Chart & Members</h3><div id="organizationMembers" class="content-grid"><p class="muted">Loading members…</p></div></section>
    ${ceo ? `<hr style="margin:24px 0;border-color:var(--border)"><h3>CEO Management</h3>
      <p class="muted">Only the CEO account can edit the organization background and add, update or remove organization members.</p>
      <label for="organizationBackgroundInput">Organization Background</label>
      <textarea id="organizationBackgroundInput" rows="5" placeholder="Write the organization's history, mission, vision and background…"></textarea>
      <button type="button" class="primary" style="margin-top:8px" onclick="window.saveOrganizationBackground()">Save Background</button>
      <hr style="margin:22px 0;border-color:var(--border)">
      <h3 id="organizationMemberFormTitle">Add Organization Member</h3>
      <input id="organizationMemberId" type="hidden">
      <label for="organizationMemberRole">Role / Position</label><input id="organizationMemberRole" placeholder="e.g. Vice President">
      <label for="organizationMemberName">Full Name</label><input id="organizationMemberName" placeholder="Member name">
      <label for="organizationMemberPhoto">Member Photo</label><input id="organizationMemberPhoto" type="file" accept="image/*"><label for="organizationMemberBackground">Member Background</label><textarea id="organizationMemberBackground" rows="4" placeholder="Biography, experience, qualifications and other background details…"></textarea>
      <button type="button" class="primary" style="margin-top:8px" onclick="window.saveOrganizationMember()">Save Member</button>
      <button type="button" class="secondary" style="margin-top:8px" onclick="window.resetOrganizationMemberForm()">Clear Form</button>
    ` : ''}
  </div>`;
  window.refreshAboutPage();
}

window.refreshAboutPage = async () => {
  const bg = $('aboutBackground');
  const list = $('organizationMembers');
  if (!bg || !list) return;
  try {
    const data = await loadOrganizationData();
    bg.textContent = data.background || 'The organization background has not been added yet.';
    if ($('organizationBackgroundInput')) $('organizationBackgroundInput').value = data.background || '';
    list.innerHTML = data.members.length ? data.members.map(m => `<article class="card span-4">
      <div style="font-size:12px;color:var(--cyan);font-weight:800">${esc(m.role || 'Organization Member')}</div>
      <div class="org-member-heading">${m.avatar_url ? `<img class="org-member-photo" src="${esc(m.avatar_url)}" alt="${esc(m.name || 'Member')}">` : `<span class="org-avatar">${esc((m.name || 'M').slice(0,1).toUpperCase())}</span>`}<h3>${esc(m.name || 'Unnamed Member')}</h3></div>
      <p class="muted" style="white-space:pre-wrap">${esc(m.background || 'No background added yet.')}</p>
      ${isCeoAccount(user?.email, profile?.role) ? `<div style="display:flex;gap:8px;flex-wrap:wrap"><button type="button" class="secondary" onclick="window.editOrganizationMember('${m.id}')">Edit</button><button type="button" class="chat-delete-btn" onclick="window.deleteOrganizationMember('${m.id}')">Delete</button></div>` : ''}
    </article>`).join('') : '<p class="muted">Organization members have not been added yet.</p>';
  } catch (err) {
    bg.textContent = 'Could not load organization information.';
    list.innerHTML = `<p class="muted">${esc(err.message)}. Make sure the organization SQL setup has been applied in Supabase.</p>`;
  }
};

window.saveOrganizationBackground = async () => {
  if (!isCeoAccount(user?.email, profile?.role)) return toast('CEO access is required.');
  const background = $('organizationBackgroundInput')?.value.trim() || '';
  if (isDemoSession || !supabase) demoOrganization.background = background;
  else {
    const { error } = await supabase.from('organization_about').upsert({ id: 1, background, updated_at: new Date().toISOString() }, { onConflict: 'id' });
    if (error) return toast(`Could not save background: ${error.message}`);
  }
  toast('Organization background saved.');
  window.refreshAboutPage();
};

window.resetOrganizationMemberForm = () => {
  ['organizationMemberId','organizationMemberRole','organizationMemberName','organizationMemberBackground','organizationMemberPhoto'].forEach(id => { if ($(id)) $(id).value = ''; });
  if ($('organizationMemberFormTitle')) $('organizationMemberFormTitle').textContent = 'Add Organization Member';
};

window.editOrganizationMember = async id => {
  if (!isCeoAccount(user?.email, profile?.role)) return toast('CEO access is required.');
  try {
    const data = await loadOrganizationData();
    const m = data.members.find(x => String(x.id) === String(id));
    if (!m) return toast('Organization member not found.');
    $('organizationMemberId').value = m.id;
    $('organizationMemberRole').value = m.role || '';
    $('organizationMemberName').value = m.name || '';
    $('organizationMemberBackground').value = m.background || '';
    $('organizationMemberFormTitle').textContent = 'Edit Organization Member';
    $('organizationMemberFormTitle').scrollIntoView({ behavior: 'smooth', block: 'center' });
  } catch (err) { toast(err.message); }
};

window.saveOrganizationMember = async () => {
  if (!isCeoAccount(user?.email, profile?.role)) return toast('CEO access is required.');
  const id = $('organizationMemberId')?.value || '';
  const member = {
    role: $('organizationMemberRole')?.value.trim() || '',
    name: $('organizationMemberName')?.value.trim() || '',
    background: $('organizationMemberBackground')?.value.trim() || '',
    avatar_url: ''
  };
  const photo = $('organizationMemberPhoto')?.files?.[0];
  if (photo && !isDemoSession && supabase) {
    const ext = (photo.name.split('.').pop() || 'jpg').toLowerCase();
    const path = `organization/${user.id}/${Date.now()}.${ext}`;
    const { error: photoError } = await supabase.storage.from('community-media').upload(path, photo, { upsert: true, contentType: photo.type });
    if (photoError) return toast(photoError.message);
    member.avatar_url = supabase.storage.from('community-media').getPublicUrl(path).data.publicUrl;
  }
  if (!member.role || !member.name) return toast('Enter both the member role and name.');
  if (isDemoSession || !supabase) {
    if (id) demoOrganization.members = demoOrganization.members.map(m => String(m.id) === id ? { ...m, ...member } : m);
    else demoOrganization.members.push({ id: `org-${Date.now()}`, ...member, sort_order: demoOrganization.members.length });
  } else {
    const payload = { ...member, sort_order: Date.now() };
    const result = id
      ? await supabase.from('organization_members').update(payload).eq('id', id)
      : await supabase.from('organization_members').insert(payload);
    if (result.error) return toast(`Could not save member: ${result.error.message}`);
  }
  window.resetOrganizationMemberForm();
  toast('Organization member saved.');
  window.refreshAboutPage();
};

window.deleteOrganizationMember = async id => {
  if (!isCeoAccount(user?.email, profile?.role)) return toast('CEO access is required.');
  if (!confirm('Delete this organization member?')) return;
  if (isDemoSession || !supabase) demoOrganization.members = demoOrganization.members.filter(m => String(m.id) !== String(id));
  else {
    const { error } = await supabase.from('organization_members').delete().eq('id', id);
    if (error) return toast(`Could not delete member: ${error.message}`);
  }
  toast('Organization member deleted.');
  window.refreshAboutPage();
};

/* ============================================================
   CEO MEMBER ACTIVITY — auth.users trigger-backed signup/login log
   ============================================================ */
async function renderCeoAdmin() {
  if (!isCeoAccount(user?.email, profile?.role)) {
    content.innerHTML = '<div class="card"><h2>Access restricted</h2><p class="muted">CEO access is required.</p></div>';
    return;
  }
  content.innerHTML = `
    <div class="card">
      <div style="display:flex;justify-content:space-between;gap:12px;align-items:center;flex-wrap:wrap">
        <div><h2>👑 CEO · Membership Approval</h2><p class="muted">Review every new registration before allowing access to the study hub.</p></div>
        <button type="button" class="primary" onclick="window.refreshMembershipRequests()">↻ Refresh requests</button>
      </div>
      <div id="membershipRequestSummary" class="muted" style="margin:12px 0">Loading membership requests…</div>
      <div id="membershipRequestList"></div>
    </div>
    <div class="card" style="margin-top:16px">
      <div style="display:flex;justify-content:space-between;gap:12px;align-items:center;flex-wrap:wrap">
        <div><h2>👑 Member Activity</h2><p class="muted">Registered accounts and recorded sign-in activity.</p></div>
        <button type="button" class="secondary" onclick="window.refreshCeoActivity()">↻ Refresh activity</button>
      </div>
      <div id="ceoActivitySummary" class="muted" style="margin:12px 0">Loading member activity…</div>
      <div id="ceoActivityList"></div>
    </div>`;
  await Promise.all([window.refreshMembershipRequests(), window.refreshCeoActivity()]);
}

window.refreshMembershipRequests = async () => {
  if (!isCeoAccount(user?.email, profile?.role)) return;
  const summary = $('membershipRequestSummary');
  const list = $('membershipRequestList');
  if (!summary || !list) return;
  if (isDemoSession || !supabase) {
    summary.textContent = 'Live membership requests are available only in the connected Supabase website.';
    list.innerHTML = '<p class="muted">Sign in using the CEO account in live mode to review applications.</p>';
    return;
  }
  const { data, error } = await supabase.from('membership_requests')
    .select('user_id,email,display_name,status,created_at,reviewed_at')
    .order('created_at', { ascending: false }).limit(300);
  if (error) {
    summary.textContent = 'Membership approval table is not ready.';
    list.innerHTML = `<p class="muted">${esc(error.message)}<br>Run sejane_membership_approval.sql in Supabase SQL Editor, then refresh.</p>`;
    return;
  }
  const rows = data || [];
  const pending = rows.filter(r => r.status === 'pending');
  summary.textContent = `${pending.length} pending request(s) · ${rows.filter(r => r.status === 'approved').length} approved · ${rows.filter(r => r.status === 'rejected').length} rejected`;
  list.innerHTML = rows.length ? `<div style="display:grid;gap:10px">${rows.map(r => `
    <article style="display:flex;align-items:center;justify-content:space-between;gap:12px;flex-wrap:wrap;padding:13px;border:1px solid var(--border-hv);border-radius:12px;background:rgba(5,10,22,.45)">
      <div style="min-width:220px;flex:1">
        <b>${esc(r.display_name || 'New member')}</b>
        <div class="muted" style="font-size:12px">${esc(r.email || 'Email unavailable')}</div>
        <small class="muted">Requested: ${new Date(r.created_at).toLocaleString()}</small>
        <div style="margin-top:5px;font-size:11px;font-weight:800;color:${r.status === 'approved' ? '#34d399' : r.status === 'rejected' ? '#fda4af' : '#fbbf24'}">${esc(r.status.toUpperCase())}</div>
      </div>
      ${r.status === 'pending' ? `<div style="display:flex;gap:8px;flex-wrap:wrap">
        <button type="button" class="primary" data-membership-approve="${esc(r.user_id)}">✓ Approve</button>
        <button type="button" class="secondary" data-membership-reject="${esc(r.user_id)}">✕ Reject</button>
      </div>` : ''}
    </article>`).join('')}</div>` : '<p class="muted">No membership requests yet.</p>';

  list.onclick = async e => {
    const approve = e.target.closest('[data-membership-approve]');
    const reject = e.target.closest('[data-membership-reject]');
    if (!approve && !reject) return;
    const targetId = (approve || reject).dataset.membershipApprove || (approve || reject).dataset.membershipReject;
    const action = approve ? 'approve_membership_request' : 'reject_membership_request';
    if (!confirm(`Are you sure you want to ${approve ? 'approve this member' : 'reject this request'}?`)) return;
    const button = approve || reject;
    button.disabled = true;
    const { error: actionError } = await supabase.rpc(action, { target_user_id: targetId });
    if (actionError) {
      button.disabled = false;
      toast(`Could not update request: ${actionError.message}`);
      return;
    }
    toast(approve ? 'Member approved. They can now sign in.' : 'Membership request rejected.');
    await window.refreshMembershipRequests();
  };
};

function renderFriends() {
  content.innerHTML = `<div class="two-col-grid">
    <div class="card">
      <h2>Find reviewees</h2>
      <p class="muted" style="margin:6px 0 12px">Search using real name or nickname.</p>
      <div style="display:flex;gap:8px">
        <input id="searchPeople" placeholder="Search reviewee..." style="margin:0">
        <button type="button" class="primary" onclick="window.searchPeople()">Search</button>
      </div>
      <div id="searchResults" style="margin-top:12px"></div>
      <h2 style="margin-top:20px">Suggested reviewees</h2>
      <div id="suggestedPeople" class="muted" style="margin-top:8px">Loading suggestions…</div>
    </div>
    <div class="card">
      <h2>Friend requests</h2>
      <div id="requestsList" style="margin-top:8px">Loading…</div>
      <h2 style="margin-top:20px">Your friends</h2>
      <div id="friendsList" style="margin-top:8px"></div>
    </div>
  </div>
  <div class="card" style="margin-top:16px">
    <div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:8px;margin-bottom:10px">
      <div>
        <h2>🟢 All Members Activity &amp; Last Active Status</h2>
        <p class="muted">Live online status and exact last active time for every registered member.</p>
      </div>
      <span id="revieweeOnlineSummary" class="scada-pill">Checking status…</span>
    </div>
    <div class="two-col-grid" style="gap:14px">
      <div>
        <h3 style="font-size:14px;color:#22c55e;margin-bottom:8px">● Online Now</h3>
        <div id="allOnlineReviewees"></div>
      </div>
      <div>
        <h3 style="font-size:14px;color:#94a3b8;margin-bottom:8px">○ Offline</h3>
        <div id="allOfflineReviewees"></div>
      </div>
    </div>
  </div>`;
  loadFriendPanel();
}

function renderAllRevieweesPresence(directoryList) {
  const onlineBox = $('allOnlineReviewees');
  const offlineBox = $('allOfflineReviewees');
  const summary = $('revieweeOnlineSummary');
  if (!onlineBox || !offlineBox) return;

  const friendSet = new Set(friends.map(f => f.sender_id === user.id ? f.receiver_id : f.sender_id));
  const list = (directoryList && directoryList.length ? directoryList : (allPeople.length ? allPeople : SEED_PEOPLE)).filter(p => p.id !== user.id);

  const onlineList = list.filter(p => isUserOnline(p.id));
  const offlineList = list.filter(p => !isUserOnline(p.id));

  if (summary) summary.textContent = `${onlineList.length} ONLINE · ${offlineList.length} OFFLINE`;
  onlineBox.innerHTML = onlineList.length
    ? onlineList.map(p => personDirectoryRow(p, friendSet.has(p.id))).join('')
    : '<div class="muted">No other reviewees online right now.</div>';
  offlineBox.innerHTML = offlineList.length
    ? offlineList.map(p => personDirectoryRow(p, friendSet.has(p.id))).join('')
    : '<div class="muted">Everyone is currently online!</div>';
}

async function loadFriendPanel() {
  if (!$('requestsList') || !$('suggestedPeople') || !$('friendsList')) return;
  const friendIds = friends.map(f => f.sender_id === user.id ? f.receiver_id : f.sender_id);
  const friendSet = new Set(friendIds);
  const requestIds = friends.map(f => f.sender_id === user.id ? f.receiver_id : f.sender_id);
  if (isDemoSession || !supabase) {
    const incoming = pendingFriendRequests.filter(r => r.receiver_id === user.id);
    if ($('requestsList')) $('requestsList').innerHTML = incoming.length ? incoming.map(r => { const person = SEED_PEOPLE.find(p => p.id === r.sender_id); return `<div style="display:flex;justify-content:space-between;align-items:center;gap:8px;padding:8px 0"><button type="button" class="secondary" onclick="window.viewRevieweeProfile('${r.sender_id}')">${esc(person?.display_name || 'Reviewee')} · View profile</button><button type="button" class="primary" style="padding:6px 12px;font-size:12px" onclick="window.acceptReq('${r.id}')">Accept</button></div>`; }).join('') : '<div class="muted">No pending requests.</div>';
    const people = SEED_PEOPLE.filter(p => p.id !== user.id);
    if ($('suggestedPeople')) $('suggestedPeople').innerHTML = people.slice(0, 4).map(p => personDirectoryRow(p, friendSet.has(p.id))).join('') || '<div class="muted">No suggestions yet.</div>';
    if ($('friendsList')) $('friendsList').innerHTML = people.filter(p => friendSet.has(p.id)).map(p => personFriendRow(p)).join('') || '<div class="muted">Add fellow reviewees to connect.</div>';
    renderAllRevieweesPresence(people);
    return;
  }

  try {
    const { data: requests, error: reqErr } = await supabase.from('friend_requests').select('id,sender_id,status').eq('receiver_id', user.id).eq('status', 'pending');
    if (reqErr) throw reqErr;
    const pendingIds = (requests || []).map(r => r.sender_id);
    let requestPeople = [];
    if (pendingIds.length) {
      const { data } = await fetchDirectoryWithLastSeen(cols => supabase.from('reviewee_directory').select(cols).in('id', pendingIds));
      requestPeople = data || [];
    }
    if ($('requestsList')) $('requestsList').innerHTML = (requests || []).length
      ? requests.map(r => { const person = requestPeople.find(p => p.id === r.sender_id); return `<div style="display:flex;justify-content:space-between;align-items:center;gap:8px;padding:8px 0"><button type="button" class="secondary" onclick="window.viewRevieweeProfile('${r.sender_id}')">${esc(person?.display_name || 'Reviewee')} · View profile</button><button type="button" class="primary" style="padding:6px 12px;font-size:12px" onclick="window.acceptReq('${r.id}')">Accept</button></div>`; }).join('')
      : '<div class="muted">No pending requests.</div>';

    let directory = allPeople || [];
    if (!directory.length) {
      const { data } = await fetchDirectoryWithLastSeen(cols => supabase.from('reviewee_directory').select(cols).neq('id', user.id).limit(200));
      directory = data || [];
      allPeople = directory;
    }
    if ($('suggestedPeople')) $('suggestedPeople').innerHTML = directory.filter(p => !friendSet.has(p.id) && !pendingIds.includes(p.id)).slice(0, 5).map(p => personDirectoryRow(p, false)).join('') || '<div class="muted">No new suggestions right now.</div>';
    renderAllRevieweesPresence(directory);

    if (!friendIds.length) {
      if ($('friendsList')) $('friendsList').innerHTML = '<div class="muted">Add fellow reviewees to connect.</div>';
      return;
    }
    const { data: people, error: peopleErr } = await fetchDirectoryWithLastSeen(cols => supabase.from('reviewee_directory').select(cols).in('id', friendIds));
    if (peopleErr) throw peopleErr;
    if ($('friendsList')) $('friendsList').innerHTML = (people || []).map(personFriendRow).join('') || '<div class="muted">No friend profiles found.</div>';
  } catch (err) {
    toast(`Could not load member profiles: ${err.message}. Run the supplied CEO/profile SQL patch.`);
  }
}

function personDirectoryRow(p, isFriend) {
  const online = isUserOnline(p.id);
  const outgoing = pendingFriendRequests.find(r => r.sender_id === user.id && r.receiver_id === p.id && r.status === 'pending');
  const incoming = pendingFriendRequests.find(r => r.sender_id === p.id && r.receiver_id === user.id && r.status === 'pending');
  return `<div style="display:flex;justify-content:space-between;align-items:center;gap:8px;padding:9px 0;border-bottom:1px solid var(--border)">
    <button type="button" class="secondary" style="display:flex;align-items:center;gap:9px;text-align:left;min-width:0" onclick="window.viewRevieweeProfile('${p.id}')">${avatarHTML(p,34)}<span><b>${esc(p.display_name || 'Reviewee')}</b><small style="display:block;color:${online ? '#22c55e' : 'var(--muted)'}" data-last-active-uid="${esc(p.id)}">${formatLastActiveText(p.id)}</small></span></button>
    ${isFriend ? '<span class="muted">Friends</span>' : outgoing ? `<button type="button" class="secondary" style="padding:6px 10px;font-size:12px" onclick="window.unsendReq('${outgoing.id}')">Friend Request Sent · Unsend</button>` : incoming ? `<button type="button" class="primary" style="padding:6px 10px;font-size:12px" onclick="window.acceptReq('${incoming.id}')">Accept Request</button>` : `<button type="button" class="primary" style="padding:6px 10px;font-size:12px" onclick="window.sendReq('${p.id}')">Add friend</button>`}
  </div>`;
}
function personFriendRow(p) {
  const online = isUserOnline(p.id);
  return `<div style="display:flex;justify-content:space-between;align-items:center;gap:8px;padding:9px 0;border-bottom:1px solid var(--border)">
    <button type="button" class="secondary" style="display:flex;align-items:center;gap:9px;text-align:left" onclick="window.viewRevieweeProfile('${p.id}')">${avatarHTML(p,36)}<span><b>${esc(p.display_name || 'Reviewee')}${ceoBadge(p.role === 'ceo')}</b><small style="display:block;color:${online ? '#22c55e' : 'var(--muted)'}" data-last-active-uid="${esc(p.id)}">${formatLastActiveText(p.id)}</small></span></button>
    <button type="button" class="primary" style="padding:6px 10px;font-size:12px" onclick="window.openChat('${p.id}')">Message</button>
  </div>`;
}

window.viewRevieweeProfile = async (id, returnView = 'friends') => {
  if (!id || id === user?.id) {
    if (id === user?.id) return navigateToView('profile');
    return;
  }
  let p = null;
  if (isDemoSession || !supabase) p = SEED_PEOPLE.find(x => x.id === id) || null;
  else {
    let result = await supabase.from('profiles')
      .select('id,display_name,nickname,avatar_url,cover_url,bio,school,role,last_seen_at')
      .eq('id', id).maybeSingle();
    if (result.error || !result.data) {
      result = await fetchDirectoryWithLastSeen(cols => supabase.from('reviewee_directory').select(cols).eq('id', id).maybeSingle());
    } else if (result.data.last_seen_at) {
      lastSeenMap.set(id, result.data.last_seen_at);
    }
    if (result.error) return toast(`Profile unavailable: ${result.error.message}. Check profile table permissions.`);
    p = result.data;
  }
  if (!p) return toast('Profile not found.');
  const isFriend = friends.some(f => f.status === 'accepted' &&
    ((f.sender_id === user.id && f.receiver_id === id) || (f.receiver_id === user.id && f.sender_id === id)));
  if (p.last_seen_at) lastSeenMap.set(p.id, p.last_seen_at);

  let posts = [], stories = [];
  if (isDemoSession || !supabase) {
    posts = (demoWallPosts || []).filter(post => post.author_id === id);
    stories = (window._demoStories || []).filter(story => story.author_id === id || story.profiles?.id === id);
  } else {
    const [postResult, storyResult] = await Promise.all([
      supabase.from('wall_posts').select('id,author_id,body,media_url,media_type,created_at')
        .eq('author_id', id).order('created_at', { ascending: false }).limit(50),
      supabase.from('wall_stories').select('id,author_id,media_url,media_type,caption,expires_at,created_at')
        .eq('author_id', id).gt('expires_at', new Date().toISOString())
        .order('created_at', { ascending: false }).limit(20)
    ]);
    if (!postResult.error) posts = postResult.data || [];
    if (!storyResult.error) stories = storyResult.data || [];
  }
  const online = isUserOnline(id);
  const mediaMarkup = item => item.media_url
    ? (item.media_type === 'video'
      ? `<video class="wall-media" controls playsinline preload="auto" src="${esc(item.media_url)}"></video>`
      : `<img class="wall-media" loading="lazy" src="${esc(item.media_url)}" alt="Post attachment">`)
    : '';
  content.innerHTML = `<div class="profile-wall-page">
    <section class="card profile-wall-header">
      <button type="button" class="secondary" id="profileWallBack">${returnView === 'chat' ? '← Back to Conversation' : returnView === 'wall' ? '← Back to Community Wall' : '← Back to Reviewees & Friends'}</button>
      <div class="profile-wall-cover" style="background:${p.cover_url ? `linear-gradient(90deg,rgba(3,21,27,.25),rgba(3,21,27,.1)),url('${esc(p.cover_url)}') center/cover` : 'linear-gradient(120deg,#063a48,#087b91)'}"></div>
      <div class="profile-wall-person">${avatarHTML(p,88)}<div><h2>${esc(p.display_name || 'Reviewee')}${ceoBadge(p.role === 'ceo')}</h2><div style="color:${online ? '#22c55e' : 'var(--muted)'};font-size:13px" data-last-active-uid="${esc(p.id)}">${formatLastActiveText(p.id)}</div>${p.nickname ? `<div class="muted">@${esc(p.nickname)}</div>` : ''}</div></div>
      <div class="profile-wall-about"><h3>About</h3><p class="muted" style="white-space:pre-wrap">${esc(p.bio || 'No bio added yet.')}</p>${p.school ? `<p class="muted">School: ${esc(p.school)}</p>` : ''}</div>
      <div class="profile-wall-actions">${isFriend ? `<button type="button" class="primary" id="profileWallMessage">💬 Message friend</button>` : `<button type="button" class="primary" id="profileWallAdd">＋ Add friend</button>`}</div>
    </section>
    ${stories.length ? `<section class="card"><h3>Stories</h3><div class="story-strip">${stories.map(st => `<div class="story-chip">${st.media_type === 'video' ? '▶ Video' : '📷 Photo'}<small>${esc(st.caption || 'Story')}</small>${st.media_type === 'video' ? `<video controls playsinline preload="metadata" src="${esc(st.media_url)}"></video>` : `<img src="${esc(st.media_url)}" alt="Story">`}</div>`).join('')}</div></section>` : ''}
    <section class="profile-wall-feed"><h3 style="margin:8px 0 12px">Posts by ${esc(p.display_name || 'this reviewee')}</h3>
      ${posts.length ? posts.map(post => `<article class="card profile-wall-post"><small class="muted">${new Date(post.created_at).toLocaleString()}</small><p style="white-space:pre-wrap;overflow-wrap:anywhere;margin:12px 0">${esc(post.body || '')}</p>${mediaMarkup(post)}</article>`).join('') : '<div class="card muted">No posts shared yet.</div>'}
    </section>
  </div>`;
  $('profileWallBack').onclick = () => navigateToView(returnView);
  if ($('profileWallMessage')) $('profileWallMessage').onclick = () => window.openChat(id);
  if ($('profileWallAdd')) $('profileWallAdd').onclick = () => window.sendReq(id);
};

window.searchPeople = async () => {
  const term = $('searchPeople').value.trim();
  if (!term) return toast('Enter a name or nickname to search.');
  let results = [];
  if (isDemoSession || !supabase) {
    results = SEED_PEOPLE.filter(p => p.id !== user.id && `${p.display_name} ${p.nickname || ''}`.toLowerCase().includes(term.toLowerCase()));
  } else {
    const { data, error } = await fetchDirectoryWithLastSeen(cols => supabase.from('reviewee_directory').select(cols).or(`display_name.ilike.%${term}%,nickname.ilike.%${term}%`).neq('id', user.id).limit(20));
    if (error) return toast(`Search unavailable: ${error.message}. Run the supplied profile SQL patch.`);
    results = data || [];
  }
  const friendIds = new Set(friends.map(f => f.sender_id === user.id ? f.receiver_id : f.sender_id));
  $('searchResults').innerHTML = results.length ? results.map(p => personDirectoryRow(p, friendIds.has(p.id))).join('') : '<div class="muted">No reviewees found.</div>';
};

window.sendReq = async id => {
  if (!id || id === user.id) return;
  if (isDemoSession || !supabase) {
    pendingFriendRequests.push({ id: 'demo-fr-' + Date.now(), sender_id: user.id, receiver_id: id, status: 'pending' });
    toast('Friend request sent');
    return loadFriendPanel();
  }
  const existing = pendingFriendRequests.find(r => r.sender_id === user.id && r.receiver_id === id && r.status === 'pending');
  if (existing) return toast('Friend request already sent.');
  const { data, error } = await supabase.from('friend_requests').insert({ sender_id: user.id, receiver_id: id, status: 'pending' }).select('id,sender_id,receiver_id,status').single();
  if (error) return toast(error.message);
  pendingFriendRequests.push(data);
  toast('Friend request sent');
  loadFriendPanel();
};

window.unsendReq = async id => {
  if (!id) return;
  if (isDemoSession || !supabase) {
    pendingFriendRequests = pendingFriendRequests.filter(r => r.id !== id);
    toast('Friend request unsent');
    return loadFriendPanel();
  }
  const { error } = await supabase.from('friend_requests').delete().eq('id', id).eq('sender_id', user.id).eq('status', 'pending');
  if (error) return toast(error.message);
  pendingFriendRequests = pendingFriendRequests.filter(r => r.id !== id);
  toast('Friend request unsent');
  loadFriendPanel();
};

window.acceptReq = async id => {
  if (isDemoSession || !supabase) return;
  const { error } = await supabase.from('friend_requests').update({ status: 'accepted' }).eq('id', id).eq('receiver_id', user.id);
  if (error) toast(error.message);
  else {
    await loadFriends();
    loadFriendPanel();
    toast('Friend request accepted');
  }
};

/* ============================================================
   STUDENT PROFILE (Restored Gender, Birthday, Address/Location, School)
   ============================================================ */
function renderProfile() {
  const p = profile || {};
  const metaParts = [
    p.gender ? p.gender : null,
    p.birthday ? `Born ${p.birthday}` : null,
    p.school || 'School not set',
    p.location || 'Address not set'
  ].filter(Boolean);

  content.innerHTML = `<div class="card" style="max-width:760px;margin:0 auto">
    ${p.cover_url ? `<div style="height:150px;border-radius:12px;background:linear-gradient(90deg,rgba(3,21,27,.25),rgba(3,21,27,.1)),url('${esc(p.cover_url)}') center/cover;margin-bottom:18px"></div>` : ''}
    <div style="display:flex;align-items:center;gap:18px;flex-wrap:wrap;margin-bottom:20px">
      ${avatarHTML(p, 96)}
      <div>
        <h2>${esc(p.display_name || 'Student Profile')}${ceoBadge(isCeoAccount(user?.email, p.role))}</h2>
        <div class="muted" style="margin-top:4px">${esc(metaParts.join(' · '))}</div>
        ${p.bio ? `<p style="margin-top:8px;max-width:520px">${esc(p.bio)}</p>` : ''}
      </div>
    </div>
    <form id="profileForm">
      <label>Profile Picture (visible in Messenger &amp; Arena)
        <input type="file" id="profilePhoto" accept="image/png,image/jpeg,image/webp">
      </label>
      <label>Profile Cover Photo (optional)
        <input type="file" id="profileCover" accept="image/png,image/jpeg,image/webp">
      </label>
      <label>Bio
        <textarea id="profileBio" rows="3" maxlength="300" placeholder="A short introduction about you">${esc(p.bio || '')}</textarea>
      </label>
      <div class="two-col-grid" style="gap:12px">
        <label>Real / Full Name
          <input id="profileName" value="${esc(p.display_name || '')}" required>
        </label>
        <label>Nickname
          <input id="profileNickname" value="${esc(p.nickname || '')}" placeholder="e.g. Andoy">
        </label>
        <label>Gender
          <select id="profileGender">
            <option value="" ${!p.gender ? 'selected' : ''}>-- Select Gender --</option>
            <option value="Male" ${p.gender === 'Male' ? 'selected' : ''}>Male</option>
            <option value="Female" ${p.gender === 'Female' ? 'selected' : ''}>Female</option>
            <option value="Prefer not to say" ${p.gender === 'Prefer not to say' ? 'selected' : ''}>Prefer not to say</option>
          </select>
        </label>
        <label>Birthday
          <input type="date" id="profileBirthday" value="${esc(p.birthday || '')}">
        </label>
        <label>Address / City / Province
          <input id="profileLocation" value="${esc(p.location || '')}" placeholder="e.g. Cebu City / Kalibo, Aklan">
        </label>
        <label>School / University
          <input id="profileSchool" value="${esc(p.school || '')}" placeholder="e.g. Garcia College of Technology">
        </label>
      </div>
      <button type="submit" class="primary" style="margin-top:14px">Save My Profile</button>
    </form>
  </div>`;

  let pendingAvatarFile = null;
  let pendingCoverFile = null;

  $('profilePhoto').onchange = async e => {
    const f = e.target.files?.[0];
    pendingAvatarFile = null;
    if (!f) return;
    pendingAvatarFile = await cropImageFile(f, 1);
    if (!pendingAvatarFile) { e.target.value = ''; return; }
    const img = content.querySelector('.user-avatar');
    if (img && img.tagName === 'IMG') img.src = URL.createObjectURL(pendingAvatarFile);
    toast('Profile photo cropped. Save your profile to apply it.');
  };
  $('profileCover').onchange = async e => {
    const f = e.target.files?.[0];
    pendingCoverFile = null;
    if (!f) return;
    pendingCoverFile = await cropImageFile(f, 3.2);
    if (!pendingCoverFile) { e.target.value = ''; return; }
    toast('Cover photo cropped. Save your profile to apply it.');
  };

  $('profileForm').onsubmit = async e => {
    e.preventDefault();
    const display_name = $('profileName').value.trim();
    const nickname = $('profileNickname').value.trim();
    const gender = $('profileGender').value;
    const birthday = $('profileBirthday').value || null;
    const location = $('profileLocation').value.trim();
    const school = $('profileSchool').value.trim();
    const file = pendingAvatarFile || $('profilePhoto').files?.[0];
    const coverFile = pendingCoverFile || $('profileCover').files?.[0];
    const bio = $('profileBio').value.trim();

    if (isDemoSession || !supabase) {
      profile = {
        ...profile,
        display_name,
        nickname,
        gender,
        birthday: birthday || '',
        location,
        school,
        bio,
        cover_url: coverFile ? URL.createObjectURL(coverFile) : profile.cover_url,
        avatar_url: file ? URL.createObjectURL(file) : profile.avatar_url
      };
      await loadProfile();
      renderProfile();
      toast('Profile updated in preview mode!');
      return;
    }

    let avatar_url = profile?.avatar_url || '';
    if (file) {
      const ext = file.name.split('.').pop().toLowerCase();
      const filePath = `${user.id}/avatar-${Date.now()}.${ext}`;
      const { error: upErr } = await supabase.storage.from('profile-photos').upload(filePath, file, { upsert: true, contentType: file.type });
      if (upErr) return toast(upErr.message);
      const { data: pub } = supabase.storage.from('profile-photos').getPublicUrl(filePath);
      avatar_url = pub.publicUrl;
    }

    let cover_url = profile?.cover_url || '';
    if (coverFile) {
      const ext = coverFile.name.split('.').pop().toLowerCase();
      const path = `${user.id}/cover-${Date.now()}.${ext}`;
      const { error: coverErr } = await supabase.storage.from('profile-photos').upload(path, coverFile, { upsert: true, contentType: coverFile.type });
      if (coverErr) return toast(coverErr.message);
      cover_url = supabase.storage.from('profile-photos').getPublicUrl(path).data.publicUrl;
    }

    const { data, error } = await supabase
      .from('profiles')
      .upsert({
        id: user.id,
        display_name,
        nickname,
        gender,
        birthday,
        location,
        school,
        bio,
        cover_url,
        avatar_url,
        role: profile?.role || 'reviewee'
      }, { onConflict: 'id' })
      .select()
      .single();
    if (error) return toast(error.message);
    profile = data;
    await loadProfile();
    renderProfile();
    toast('Profile saved!');
  };
}

/* ============================================================
   STUDY TOOLS & INTERACTIVE CALENDAR
   ============================================================ */
let featureTheme = 'ocean';
let pomodoroTimer = null;
let pomodoroSeconds = 1500;
let pomodoroRunning = false;

// Theme application is initialized below with the selectable accent palette.

function scheduleStorageKey() {
  return `sejane-study-schedule-${user?.id || 'demo'}`;
}

function getStudyEvents() {
  try {
    return JSON.parse(localStorage.getItem(scheduleStorageKey()) || '[]');
  } catch {
    return [];
  }
}

function saveStudyEvents(list) {
  localStorage.setItem(scheduleStorageKey(), JSON.stringify(list));
}

function renderCalendarWidget(large = false) {
  const events = getStudyEvents();
  const eventDates = new Set(events.map(ev => ev.date));
  const examDate = profile?.board_exam_date || localStorage.getItem('sejane-board-exam-date') || '';
  if (examDate) eventDates.add(examDate);

  const monthNames = [
    'January', 'February', 'March', 'April', 'May', 'June',
    'July', 'August', 'September', 'October', 'November', 'December'
  ];
  const firstDay = new Date(calYear, calMonth, 1).getDay();
  const daysInMonth = new Date(calYear, calMonth + 1, 0).getDate();
  const todayStr = new Date().toISOString().slice(0, 10);

  let cells = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']
    .map(d => `<div class="cal-dow">${d}</div>`)
    .join('');

  for (let i = 0; i < firstDay; i++) {
    cells += `<div></div>`;
  }

  for (let day = 1; day <= daysInMonth; day++) {
    const dateStr = `${calYear}-${String(calMonth + 1).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
    const isToday = dateStr === todayStr;
    const isSelected = dateStr === selectedCalDate;
    const hasEvent = eventDates.has(dateStr);

    cells += `<div class="cal-day ${isToday ? 'today' : ''} ${hasEvent ? 'has-event' : ''}"
      style="cursor:pointer;${isSelected ? 'background:rgba(0,240,255,0.22);font-weight:800;' : ''}"
      onclick="window.selectCalendarDate('${dateStr}')">
      ${day}
      ${hasEvent ? '<i>•</i>' : ''}
    </div>`;
  }

  return `
    <div class="calendar-head">
      <button type="button" onclick="window.shiftCalendarMonth(-1)">‹ Prev</button>
      <b>${monthNames[calMonth]} ${calYear}</b>
      <button type="button" onclick="window.shiftCalendarMonth(1)">Next ›</button>
    </div>
    <div class="calendar-grid ${large ? 'calendar-large' : ''}">${cells}</div>
  `;
}

window.shiftCalendarMonth = delta => {
  calMonth += delta;
  if (calMonth < 0) {
    calMonth = 11;
    calYear -= 1;
  } else if (calMonth > 11) {
    calMonth = 0;
    calYear += 1;
  }
  if (currentView === 'study') renderStudyTools();
  else renderDashboard();
};

window.selectCalendarDate = dateStr => {
  selectedCalDate = dateStr;
  if (currentView === 'study') {
    renderStudyTools();
  } else {
    navigateToView('study');
  }
};

function renderFeatureDashboardExtras() {
  const wrap = document.createElement('div');
  wrap.className = 'feature-dashboard-grid';
  const events = getStudyEvents();
  const upcoming = events.slice(0, 2);

  wrap.innerHTML = `
    <div class="feature-card">
      <div class="feature-card-title">BOARD EXAM COUNTDOWN</div>
      <div class="countdown-number" id="examCountdown">Set date</div>
      <button type="button" class="primary" onclick="window.navigateToView('settings')">Set exam date</button>
    </div>
    <div class="feature-card">
      <div class="feature-card-title">POMODORO TIMER</div>
      <div class="pomodoro-time" id="dashPomodoro">25:00</div>
      <button type="button" class="primary" onclick="window.navigateToView('study')">Open Timer</button>
    </div>
    <div class="feature-card" style="grid-column: span 2">
      <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:6px">
        <div class="feature-card-title" style="margin:0">STUDY CALENDAR</div>
        <button type="button" class="primary" style="padding:5px 10px;font-size:11px" onclick="window.navigateToView('study')">Open Full Calendar</button>
      </div>
      ${renderCalendarWidget(false)}
      ${upcoming.length ? `<div class="muted" style="margin-top:8px">Next: <b>${esc(upcoming[0].date)}</b> — ${esc(upcoming[0].title)}</div>` : ''}
    </div>
  `;
  content.appendChild(wrap);
  const date = profile?.board_exam_date || localStorage.getItem('sejane-board-exam-date');
  if (date && $('examCountdown')) {
    const days = Math.ceil((new Date(`${date}T00:00:00`) - new Date()) / 86400000);
    $('examCountdown').textContent = days >= 0 ? `${days} days left` : `${Math.abs(days)} days past`;
  }
}

function renderStudyTools() {
  const events = getStudyEvents().sort((a, b) => `${a.date} ${a.time}`.localeCompare(`${b.date} ${b.time}`));

  content.innerHTML = `<div class="feature-page">
    <div class="feature-page-grid">
      <div class="card">
        <h2>📅 Study Calendar &amp; Schedule</h2>
        <p class="muted" style="margin:4px 0 12px">Click any date on the calendar to schedule review topics, mock exams, or reminders.</p>
        ${renderCalendarWidget(true)}
      </div>

      <div class="card pomodoro-card">
        <h2>⏱ Pomodoro Focus Timer</h2>
        <p class="muted" style="margin-top:4px">25-minute deep focus intervals for solving EE/Math sets.</p>
        <div id="pomodoroBig" class="pomodoro-big">25:00</div>
        <div style="display:flex;gap:10px;justify-content:center;flex-wrap:wrap">
          <button type="button" class="primary" id="pomoToggleBtn">Start / Pause</button>
          <button type="button" class="primary" style="background:rgba(255,255,255,0.12);color:#fff;box-shadow:none" id="pomoShortBreakBtn">5m Break</button>
          <button type="button" class="logout" style="width:auto" id="pomoResetBtn">Reset 25m</button>
        </div>
      </div>
    </div>

    <div class="card">
      <h2>🗓️ Study Schedule Planner (Selected: <span class="mono cyan">${esc(selectedCalDate)}</span>)</h2>
      <form id="scheduleForm" class="schedule-form" style="margin-top:12px">
        <input type="date" id="schedDate" value="${esc(selectedCalDate)}" required>
        <input type="time" id="schedTime" value="08:00" required>
        <input type="text" id="schedTitle" placeholder="e.g. Solve 50 AC Circuits & Transformers problems" required>
        <select id="schedSubject">
          <option value="EE">EE</option>
          <option value="Math">Math</option>
          <option value="ESAS">ESAS</option>
          <option value="General">General</option>
        </select>
        <button type="submit" class="primary">+ Add Event</button>
      </form>

      <div id="scheduleList" class="schedule-list">
        ${events.length ? events.map((ev, idx) => `
          <div class="schedule-row">
            <b>${esc(ev.date)}</b>
            <small class="mono">${esc(ev.time || '')}</small>
            <span><strong style="color:#fbbf24">[${esc(ev.subject || 'EE')}]</strong> ${esc(ev.title)}</span>
            <button type="button" class="icon-btn" title="Delete event" onclick="window.deleteScheduleEvent(${idx})">×</button>
          </div>
        `).join('') : '<div class="empty">No scheduled study events yet. Add one above!</div>'}
      </div>
    </div>
  </div>`;

  const updateDisp = () => {
    const m = String(Math.floor(pomodoroSeconds / 60)).padStart(2, '0');
    const s = String(pomodoroSeconds % 60).padStart(2, '0');
    if ($('pomodoroBig')) $('pomodoroBig').textContent = `${m}:${s}`;
  };
  updateDisp();

  $('pomoToggleBtn').onclick = () => {
    if (pomodoroRunning) {
      clearInterval(pomodoroTimer);
      pomodoroRunning = false;
    } else {
      pomodoroRunning = true;
      pomodoroTimer = setInterval(() => {
        if (pomodoroSeconds > 0) pomodoroSeconds--;
        updateDisp();
      }, 1000);
    }
  };
  $('pomoShortBreakBtn').onclick = () => {
    clearInterval(pomodoroTimer);
    pomodoroRunning = false;
    pomodoroSeconds = 300;
    updateDisp();
  };
  $('pomoResetBtn').onclick = () => {
    clearInterval(pomodoroTimer);
    pomodoroRunning = false;
    pomodoroSeconds = 1500;
    updateDisp();
  };

  $('scheduleForm').onsubmit = e => {
    e.preventDefault();
    const date = $('schedDate').value;
    const time = $('schedTime').value;
    const title = $('schedTitle').value.trim();
    const subject = $('schedSubject').value;
    if (!date || !title) return;
    const list = getStudyEvents();
    list.push({ date, time, title, subject });
    saveStudyEvents(list);
    selectedCalDate = date;
    toast('Study event added to calendar!');
    renderStudyTools();
  };
}

window.deleteScheduleEvent = idx => {
  const list = getStudyEvents().sort((a, b) => `${a.date} ${a.time}`.localeCompare(`${b.date} ${b.time}`));
  list.splice(idx, 1);
  saveStudyEvents(list);
  renderStudyTools();
};

/* ============================================================
   FORMULAS & RESOURCES (Restored PDF / Document Upload & Download)
   ============================================================ */
async function renderResources() {
  const ceo = isCeoAccount(user?.email, profile?.role);

  content.innerHTML = `<div class="card">
    <div style="display:flex;justify-content:space-between;align-items:center;gap:12px;flex-wrap:wrap">
      <div>
        <h2>🎓 Lectures, Videos &amp; Study Resources</h2>
        <p class="muted" style="margin-top:4px">Upload lectures, video lessons, PDFs, documents and formula sheets for students to view.</p>
      </div>
    </div>

    <form id="resourceUploadForm" class="resource-form">
      <input id="resTitle" placeholder="Lecture / video / resource title" required>
      <select id="resType">
        <option value="lecture">🎓 Lecture / Lesson</option>
        <option value="video">🎬 Video Lesson</option>
        <option value="resource">📘 Formula / PDF / Document</option>
      </select>
      <select id="resSubject">
        <option value="EE">EE</option>
        <option value="Math">Math</option>
        <option value="ESAS">ESAS</option>
        <option value="General">General</option>
      </select>
      <input id="resFile" type="file" accept="*/*" required>
      <button type="submit" class="primary">⬆ Upload Resource</button>
    </form>

    <div id="resourceList" style="margin-top:12px">Loading formula sheets…</div>
  </div>`;

  $('resourceUploadForm').onsubmit = async e => {
    e.preventDefault();
    const title = $('resTitle').value.trim();
    const subject = $('resSubject').value;
    const resourceType = $('resType')?.value || 'resource';
    const file = $('resFile').files?.[0];
    if (!title || !file) return;

    if (isDemoSession || !supabase) {
      demoResources.unshift({
        id: 'res-' + Date.now(),
        title,
        subject,
        resource_type: resourceType,
        file_name: file.name,
        mime_type: file.type || '',
        file_url: URL.createObjectURL(file),
        created_at: new Date().toISOString()
      });
      $('resourceUploadForm').reset();
      toast('Formula PDF uploaded in preview mode!');
      loadResourcesList(ceo);
      return;
    }

    try {
      const safeName = (file.name || 'formula.pdf').replace(/[^a-zA-Z0-9._-]/g, '_');
      const path = `${user.id}/${Date.now()}-${safeName}`;
      const { error: upErr } = await supabase.storage
        .from('study-resources')
        .upload(path, file, { upsert: false, contentType: file.type || 'application/pdf' });
      if (upErr) throw upErr;

      const { data: urlData } = supabase.storage.from('study-resources').getPublicUrl(path);
      const fileUrl = urlData?.publicUrl || '';

      const { error: dbErr } = await supabase.from('study_resources').insert({
        owner_id: user.id,
        title,
        subject,
        file_name: file.name,
        file_url: fileUrl,
        mime_type: file.type || 'application/pdf',
        file_size: file.size || 0
      });
      if (dbErr) throw dbErr;

      $('resourceUploadForm').reset();
      toast('Formula sheet uploaded successfully!');
      loadResourcesList(ceo);
    } catch (err) {
      toast(`Upload error: ${err.message}`);
    }
  };

  await loadResourcesList(ceo);
}

async function loadResourcesList(ceo) {
  const listEl = $('resourceList');
  if (!listEl) return;

  let items = [];
  if (isDemoSession || !supabase) {
    items = demoResources;
  } else {
    const { data, error } = await supabase
      .from('study_resources')
      .select('*')
      .order('created_at', { ascending: false });
    if (error) {
      listEl.innerHTML = `<div class="muted">${esc(error.message)}</div>`;
      return;
    }
    items = data || [];
  }

  if (!items.length) {
    listEl.innerHTML = '<div class="empty">No resources uploaded yet. Add a PDF, Word, Excel, PowerPoint, text file, image, audio or video.</div>';
    return;
  }

  listEl.innerHTML = items.map(r => `
    <div class="resource-row">
      <div style="display:flex;align-items:center;gap:12px;min-width:0">
        ${subjectLogoSVG(r.subject || 'EE', 'subject-logo-md')}
        <div style="min-width:0">
          <div style="font-weight:700;font-size:15px">${esc(r.title)}</div>
          <small>${esc(r.subject)} · ${esc(r.file_name)} · ${new Date(r.created_at).toLocaleDateString()}</small>
        </div>
      </div>
      <div style="display:flex;gap:8px;align-items:center;flex-wrap:wrap">
        ${String(r.mime_type || '').startsWith('video/') || /\.(mp4|webm|mov)$/i.test(r.file_name || '') ? `<video class="resource-video-preview" controls preload="metadata" src="${esc(r.file_url)}"></video><a class="primary" href="${esc(r.file_url)}" target="_blank" rel="noopener">↗ Full Video</a>` : `<a class="primary" href="${esc(r.file_url)}" target="_blank" rel="noopener" download="${esc(r.file_name)}">⬇ Open / Download</a>`}
        ${(ceo || r.owner_id === user.id || isDemoSession) ? `<button type="button" class="icon-btn" title="Delete file" onclick="window.deleteResource('${esc(r.id)}')">×</button>` : ''}
      </div>
    </div>
  `).join('');
}

window.deleteResource = async id => {
  if (isDemoSession || !supabase) {
    demoResources = demoResources.filter(r => r.id !== id);
    toast('Removed formula sheet.');
    loadResourcesList(true);
    return;
  }
  const { error } = await supabase.from('study_resources').delete().eq('id', id);
  if (error) return toast(error.message);
  toast('Formula sheet deleted.');
  loadResourcesList(isCeoAccount(user?.email, profile?.role));
};

/* ============================================================
   STUDENT JOURNAL & ANNOUNCEMENT MAILBOX
   ============================================================ */
function journalStorageKey() { return `sejane-journal-${user?.id || 'guest'}`; }
function renderJournal() {
  const entries = JSON.parse(localStorage.getItem(journalStorageKey()) || '[]');
  content.innerHTML = `<div class="card"><h2>Study Journal & Notes</h2><p class="muted">Keep private study reflections, plans, and notes organized by title or subject.</p><form id="journalForm" style="margin-top:14px"><label>Note title<input id="journalTitle" maxlength="100" required placeholder="e.g. AC Circuits — weekly reflection"></label><label>Topic / Category<input id="journalTopic" maxlength="60" placeholder="Math, ESAS, EE, Personal"></label><label>Your notes<textarea id="journalBody" rows="6" maxlength="12000" required placeholder="Write your notes here…"></textarea></label><button class="primary" type="submit">Save Note</button></form><div id="journalEntries" style="margin-top:18px"></div></div>`;
  const list = $('journalEntries');
  const draw = () => {
    const rows = JSON.parse(localStorage.getItem(journalStorageKey()) || '[]');
    const groups = rows.reduce((acc,n) => { const key=n.topic || 'General'; (acc[key] ||= []).push(n); return acc; }, {});
    list.innerHTML = rows.length ? Object.entries(groups).map(([topic,notes]) => `<section style="margin:14px 0"><h3>${esc(topic)}</h3>${notes.map(n => `<article class="card" style="margin:10px 0"><div style="display:flex;justify-content:space-between;gap:12px;align-items:flex-start"><div><h4>${esc(n.title)}</h4><small class="muted">${new Date(n.updatedAt).toLocaleString()}</small></div><button class="secondary" type="button" onclick="window.deleteJournalNote('${n.id}')">Delete</button></div><p style="white-space:pre-wrap;margin-top:10px">${esc(n.body)}</p></article>`).join('')}</section>`).join('') : '<p class="muted">No notes yet. Create your first journal entry above.</p>';
  };
  $('journalForm').onsubmit = e => { e.preventDefault(); const rows=JSON.parse(localStorage.getItem(journalStorageKey())||'[]'); rows.unshift({id:'note-'+Date.now(),title:$('journalTitle').value.trim(),topic:$('journalTopic').value.trim(),body:$('journalBody').value.trim(),updatedAt:new Date().toISOString()}); localStorage.setItem(journalStorageKey(),JSON.stringify(rows)); $('journalForm').reset(); draw(); toast('Journal note saved.'); };
  draw();
}
window.deleteJournalNote = id => { const rows=JSON.parse(localStorage.getItem(journalStorageKey())||'[]').filter(n=>n.id!==id); localStorage.setItem(journalStorageKey(),JSON.stringify(rows)); renderJournal(); };
async function renderAnnouncements() {
  const ceo = isCeoAccount(user?.email, profile?.role);
  content.innerHTML = `<div class="card"><h2>Official Announcements</h2><p class="muted">Official updates from the review center. React to an announcement and see who reacted.</p>${ceo && supabase && !isDemoSession ? `<form id="announcementForm" style="margin-top:14px"><label>Announcement title<input id="announcementTitle" maxlength="140" required></label><label>Message<textarea id="announcementBody" rows="4" maxlength="6000" required></textarea></label><button class="primary" type="submit">Publish Announcement</button></form>` : ''}<div id="announcementList" style="margin-top:18px">Loading announcements…</div></div>`;
  const list=$('announcementList');
  const draw = async () => {
    if (!supabase || isDemoSession) { list.innerHTML='<p class="muted">Announcements will appear here when the site is connected to Supabase.</p>'; return; }
    const {data,error}=await supabase.from('announcements').select('id,author_id,title,body,created_at').order('created_at',{ascending:false}).limit(50);
    if (error) { list.innerHTML=`<p class="muted">${esc(error.message)} — run the announcements migration to enable this mailbox.</p>`; return; }
    const rows = data || [], ids = rows.map(a => a.id);
    markSectionNotificationsRead('announcements', rows);
    let reactions = [];
    if (ids.length) {
      const rr = await supabase.from('announcement_reactions').select('announcement_id,user_id,emoji').in('announcement_id', ids);
      if (rr.error) { list.innerHTML=`<p class="muted">${esc(rr.error.message)} — run the announcement reactions SQL setup.</p>`; return; }
      reactions = rr.data || [];
    }
    const uids = [...new Set(reactions.map(r => r.user_id).filter(Boolean))];
    let names = new Map();
    if (uids.length) {
      const {data: people} = await supabase.from('profiles').select('id,display_name').in('id', uids);
      names = new Map((people || []).map(p => [p.id, p.display_name || 'Member']));
    }
    list.innerHTML = rows.map(a => {
      const mine = reactions.filter(r => r.announcement_id === a.id);
      const bar = ['👍','❤️','😂','🔥','👏'].map(emoji => {
        const group = mine.filter(r => r.emoji === emoji), selected = group.some(r => r.user_id === user.id);
        const who = group.map(r => names.get(r.user_id) || 'Member');
        return `<button type="button" class="message-reaction ${selected ? 'selected' : ''}" data-ann-id="${esc(a.id)}" data-emoji="${emoji}" title="${esc(who.join(', ') || 'Be the first to react')}">${emoji} <span>${group.length || ''}</span>${who.length ? `<small class="reaction-names" style="display:block;font-size:10px;opacity:.78;white-space:normal">${esc(who.join(', '))}</small>` : ''}</button>`;
      }).join('');
      return `<article class="card" style="margin:10px 0"><h3>${esc(a.title)}</h3><small class="muted">${new Date(a.created_at).toLocaleString()}</small><p style="white-space:pre-wrap;margin-top:10px">${esc(a.body)}</p>${ceo && a.author_id === user.id ? `<button type="button" class="secondary" style="margin-top:10px" onclick="window.deleteOwnAnnouncement('${esc(a.id)}')">🗑 Delete announcement</button>` : ''}<div class="message-reactions" style="margin-top:12px">${bar}</div></article>`;
    }).join('') || '<p class="muted">No announcements have been published yet.</p>';
  };
  list.onclick = async e => {
    const btn = e.target.closest('[data-ann-id]');
    if (btn) await window.toggleAnnouncementReaction(btn.dataset.annId, btn.dataset.emoji);
  };
  if (ceo && $('announcementForm')) $('announcementForm').onsubmit=async e=>{e.preventDefault();const {error}=await supabase.from('announcements').insert({author_id:user.id,title:$('announcementTitle').value.trim(),body:$('announcementBody').value.trim()});if(error)return toast(error.message);$('announcementForm').reset();toast('Announcement published.');draw();};
  draw();
}

window.deleteOwnAnnouncement = async announcementId => {
  if (!isCeoAccount(user?.email, profile?.role)) return toast('CEO access is required.');
  if (!confirm('Delete this announcement? This cannot be undone.')) return;
  const { error } = await supabase.from('announcements').delete().eq('id', announcementId).eq('author_id', user.id);
  if (error) return toast(`Could not delete announcement: ${error.message}`);
  toast('Your announcement was deleted.');
  renderAnnouncements();
};

window.toggleAnnouncementReaction = async (announcementId, emoji) => {
  if (!supabase || isDemoSession) return toast('Connect the app to Supabase to react to announcements.');
  const { data: existing, error: lookupError } = await supabase.from('announcement_reactions').select('announcement_id')
    .eq('announcement_id', announcementId).eq('user_id', user.id).eq('emoji', emoji).maybeSingle();
  if (lookupError) return toast(lookupError.message);
  const result = existing
    ? await supabase.from('announcement_reactions').delete().eq('announcement_id', announcementId).eq('user_id', user.id).eq('emoji', emoji)
    : await supabase.from('announcement_reactions').insert({ announcement_id: announcementId, user_id: user.id, emoji });
  if (result.error) return toast(result.error.message);
  renderAnnouncements();
};

const FULL_THEMES = {
  ocean: {
    label: 'Midnight Ocean',
    desc: 'Deep navy substation with cyan glow',
    bgDeep: '#050914',
    bgPanel: 'rgba(11, 18, 34, 0.90)',
    bgCard: 'rgba(15, 24, 46, 0.94)',
    textMain: '#f1f5f9',
    textMuted: '#94a3b8'
  },
  midnight: {
    label: 'Royal Midnight',
    desc: 'Ultraviolet dark theme',
    bgDeep: '#070414',
    bgPanel: 'rgba(16, 11, 38, 0.92)',
    bgCard: 'rgba(22, 16, 52, 0.94)',
    textMain: '#f5f3ff',
    textMuted: '#a78bfa'
  },
  emeraldDark: {
    label: 'Substation Emerald',
    desc: 'Dark carbon-green tactical theme',
    bgDeep: '#04120e',
    bgPanel: 'rgba(8, 28, 22, 0.92)',
    bgCard: 'rgba(11, 38, 30, 0.94)',
    textMain: '#ecfdf5',
    textMuted: '#6ee7b7'
  },
};

const THEME_ACCENTS = {
  cyan: { label: 'Ocean Cyan', main: '#00d9e8', soft: '#38bdf8', border: 'rgba(0,217,232,.42)' },
  blue: { label: 'Electric Blue', main: '#3b82f6', soft: '#60a5fa', border: 'rgba(59,130,246,.42)' },
  violet: { label: 'Violet', main: '#a78bfa', soft: '#c4b5fd', border: 'rgba(167,139,250,.42)' },
  emerald: { label: 'Emerald', main: '#10b981', soft: '#34d399', border: 'rgba(16,185,129,.42)' },
  rose: { label: 'Rose', main: '#fb7185', soft: '#fda4af', border: 'rgba(251,113,133,.42)' }
};

let activeFullTheme = localStorage.getItem('sejane-full-theme') || 'ocean';
if (!['ocean', 'midnight', 'emeraldDark'].includes(activeFullTheme)) activeFullTheme = 'ocean';
let featureAccent = localStorage.getItem('sejane-accent') || 'cyan';

function applyFeatureTheme() {
  const base = FULL_THEMES[activeFullTheme] || FULL_THEMES.ocean;
  const accent = THEME_ACCENTS[featureAccent] || THEME_ACCENTS.cyan;
  const root = document.documentElement;

  // Apply the selected FULL workspace theme to every shared CSS variable.
  // This prevents old hard-coded ocean colors from remaining visible when
  // switching to Royal Midnight or Substation Emerald.
  const themeVars = {
    '--bg-deep': base.bgDeep,
    '--bg-panel': base.bgPanel,
    '--bg-card': base.bgCard,
    '--bg-input': activeFullTheme === 'midnight' ? '#050515' :
                  activeFullTheme === 'emeraldDark' ? '#061b15' : '#060d1b',
    '--text-main': base.textMain,
    '--text-heading': base.textMain,
    '--text-soft': activeFullTheme === 'midnight' ? '#c7c0ed' :
                   activeFullTheme === 'emeraldDark' ? '#b7e4d0' : '#b6d8dc',
    '--text-muted': base.textMuted,
    '--primary': accent.main,
    '--primary-soft': accent.soft,
    '--primary-dark': activeFullTheme === 'midnight' ? '#5949bd' :
                      activeFullTheme === 'emeraldDark' ? '#087a56' : '#087c99',
    '--accent': activeFullTheme === 'midnight' ? '#d69cff' :
                activeFullTheme === 'emeraldDark' ? '#6ee7b7' : '#f5c34f',
    '--success': '#10b981',
    '--danger': '#fb7185',
    '--border-hv': accent.border,
    '--border-bright': accent.border,
    '--cyan': accent.main,
    '--cyan-soft': accent.soft,
    '--emerald': activeFullTheme === 'emeraldDark' ? '#10b981' : '#10b981'
  };

  root.dataset.theme = activeFullTheme;
  Object.entries(themeVars).forEach(([name, value]) => root.style.setProperty(name, value));

  // Keep the theme choice itself visually tied to the selected palette.
  root.style.setProperty('--theme-glow', accent.border);

  localStorage.setItem('sejane-full-theme', activeFullTheme);
  localStorage.setItem('sejane-accent', featureAccent);
}
applyFeatureTheme();

function renderSettings() {
  content.innerHTML = `<div class="card" style="max-width:740px;margin:0 auto">
    <h2>Appearance &amp; Exam Settings</h2>
    <button type="button" id="enableNotificationsBtn" class="primary" style="margin:10px 0" onclick="window.enablePhoneNotifications()">Enable phone/browser notifications</button><p class="muted">Notifications work while the site is open. True background push while closed requires a push service and server-side VAPID keys.</p>
    <p class="muted" style="margin:6px 0 14px">Select a full interface theme and accent color to update the entire workspace.</p>

    <h3 style="font-size:15px;margin-bottom:10px">1. Full Workspace Theme</h3>
    <div id="fullThemeGrid" style="display:grid;grid-template-columns:repeat(auto-fit,minmax(150px,1fr));gap:10px;margin-bottom:18px">
      ${Object.entries(FULL_THEMES).map(([key, t]) => `
        <button type="button" class="theme-choice ${activeFullTheme === key ? 'selected' : ''}" data-full-theme="${key}" style="padding:12px;text-align:left">
          <div style="height:22px;border-radius:8px;background:${t.bgDeep};border:1px solid rgba(148,163,184,0.35);margin-bottom:8px"></div>
          <strong>${t.label}</strong>
          <small style="display:block;color:var(--text-muted);margin-top:2px">${t.desc}</small>
        </button>
      `).join('')}
    </div>

    <h3 style="font-size:15px;margin-bottom:10px">2. Accent Color</h3>
    <div class="theme-grid" id="accentThemeGrid" style="display:grid;grid-template-columns:repeat(auto-fit,minmax(115px,1fr));gap:10px;margin:10px 0 18px">
      ${Object.entries(THEME_ACCENTS).map(([key, a]) => `
        <button type="button" class="theme-choice ${featureAccent === key ? 'selected' : ''}" data-accent="${key}" style="min-height:78px;padding:12px;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:8px">
          <span style="width:28px;height:28px;border-radius:50%;background:${a.main}"></span>
          <strong>${a.label}</strong>
          <small>${featureAccent === key ? '✓ Selected' : 'Tap to select'}</small>
        </button>
      `).join('')}
    </div>

    <label>Target Board Exam Date<input id="settingsExamDate" type="date" value="${esc(profile?.board_exam_date || localStorage.getItem('sejane-board-exam-date') || '')}"></label>
    <button type="button" class="primary" style="margin-top:10px" onclick="window.saveExamSettings()">Save Settings</button>
  </div>`;

  $('fullThemeGrid').onclick = e => {
    const btn = e.target.closest('[data-full-theme]');
    if (!btn) return;
    window.setFullTheme(btn.dataset.fullTheme);
  };
  $('accentThemeGrid').onclick = e => {
    const btn = e.target.closest('[data-accent]');
    if (!btn) return;
    window.setTheme(btn.dataset.accent);
  };
}

window.setFullTheme = (themeKey = 'ocean') => {
  activeFullTheme = FULL_THEMES[themeKey] ? themeKey : 'ocean';
  applyFeatureTheme();
  renderSettings();
  toast(`${FULL_THEMES[activeFullTheme].label} theme applied!`);
};

window.setTheme = (accent = 'cyan') => {
  featureAccent = THEME_ACCENTS[accent] ? accent : 'cyan';
  applyFeatureTheme();
  renderSettings();
  toast(`${THEME_ACCENTS[featureAccent].label} accent applied!`);
};

window.saveExamSettings = () => {
  const d = $('settingsExamDate')?.value;
  if (d) localStorage.setItem('sejane-board-exam-date', d);
  toast('Settings saved!');
};


// Preserve in-progress page fields when switching tabs or restoring the page.
const PAGE_DRAFT_KEY = 'sejane-page-draft-v1';
function savePageDraft() {
  try {
    const fields = [...document.querySelectorAll('#content input, #content textarea, #content select')]
      .filter(el => el.id && el.type !== 'file' && el.type !== 'password')
      .map(el => [el.id, el.type === 'checkbox' ? el.checked : el.value]);
    sessionStorage.setItem(PAGE_DRAFT_KEY, JSON.stringify({ userId: user?.id || 'guest', view: currentView, fields, scrollY: window.scrollY, savedAt: Date.now() }));
  } catch (_) {}
}
function restorePageDraft() {
  try {
    const d = JSON.parse(sessionStorage.getItem(PAGE_DRAFT_KEY) || 'null');
    if (!d || d.userId !== (user?.id || 'guest') || d.view !== currentView) return;
    for (const [id, value] of d.fields || []) {
      const el = document.getElementById(id); if (!el || el.type === 'file') continue;
      if (el.type === 'checkbox') el.checked = !!value; else el.value = value;
    }
  } catch (_) {}
}
document.addEventListener('input', e => { if (e.target.closest('#content')) savePageDraft(); });
document.addEventListener('change', e => { if (e.target.closest('#content')) savePageDraft(); });
document.addEventListener('visibilitychange', () => {
  savePageDraft();
  if (document.visibilityState === 'hidden') {
    savePracticeSession();
    const bulk = $('bulkText');
    if (bulk) {
      sessionStorage.setItem(`sejane-bulk-draft-${user?.id || 'guest'}`, bulk.value);
      saveBulkImportState();
    }
  } else {
    const bulk = $('bulkText');
    const raw = sessionStorage.getItem(`sejane-bulk-draft-${user?.id || 'guest'}`);
    if (bulk && raw && !bulk.value) bulk.value = raw;

    // If Alt+Tab/page lifecycle caused the Bulk Import view to disappear,
    // restore the exact modal and its text instead of returning to the bank list.
    try {
      const saved = JSON.parse(sessionStorage.getItem(`sejane-bulk-open-${user?.id || 'guest'}`) || 'null');
      if (saved?.bankId && !activeBulkImportBankId) activeBulkImportBankId = saved.bankId;
      if (activeBulkImportBankId && banks.some(b => b.id === activeBulkImportBankId) && !$('bulkText')) {
        window.bulkImportModal(activeBulkImportBankId, true);
        if (saved?.text) $('bulkText').value = saved.text;
      }
    } catch (_) {}
  }
});

window.addEventListener('pageshow', () => {
  try {
    const saved = JSON.parse(sessionStorage.getItem(`sejane-bulk-open-${user?.id || 'guest'}`) || 'null');
    if (saved?.bankId && banks.some(b => b.id === saved.bankId) && !$('bulkText')) {
      activeBulkImportBankId = saved.bankId;
      window.bulkImportModal(saved.bankId, true);
      if (saved.text) $('bulkText').value = saved.text;
    }
  } catch (_) {}
});
window.addEventListener('pagehide', () => {
  savePageDraft();
  savePracticeSession();
  const bulk = $('bulkText');
  if (bulk) sessionStorage.setItem(`sejane-bulk-draft-${user?.id || 'guest'}`, bulk.value);
});
window.addEventListener('beforeunload', () => {
  savePageDraft();
  savePracticeSession();
  const bulk = $('bulkText');
  if (bulk) sessionStorage.setItem(`sejane-bulk-draft-${user?.id || 'guest'}`, bulk.value);
});

// Bootstrapping (guarded against mobile CP file-picker tab switches resetting uploads)
let bootedUserId = null;
if (!supabase) {
  showAuth();
  $('authMessage').textContent = 'Supabase client not active; click "Launch Preview / Offline Study Mode" to explore.';
} else {
  try {
    supabase.auth.onAuthStateChange((event, session) => {
      if (session?.user) {
        isDemoSession = false;
        // Do not rebuild the whole app when the existing authenticated tab
        // regains focus or Supabase emits another auth event. Rebuilding here
        // was causing temporary editors such as Bulk Import to disappear.
        if (bootedUserId !== session.user.id) {
          if (bootedUserId === session.user.id && document.querySelector('input[type="file"]')) return;
          bootedUserId = session.user.id;
          startApp(session.user);
        }
      } else if (!isDemoSession) {
        bootedUserId = null;
        showAuth();
      }
    });
    supabase.auth.getSession().then(({ data }) => {
      if (data?.session?.user) {
        isDemoSession = false;
        if (bootedUserId !== data.session.user.id) {
          bootedUserId = data.session.user.id;
          startApp(data.session.user);
        }
      } else if (!isDemoSession) {
        showAuth();
      }
    }).catch(() => {
      if (!isDemoSession) showAuth();
    });
  } catch (_authErr) {
    showAuth();
  }
}

/* ============================================================
   GLOBAL RESPONSIVE CLICK RIPPLE ANIMATION
   ============================================================ */
document.addEventListener('pointerdown', e => {
  const target = e.target.closest('.navitem, button.primary, button.secondary, .fb-menu-tile, .game-choice-btn, .filter-pill, .subtopic-chip, .theme-choice, .menu-bar-btn, .demo-btn, .logout, .tab, .arcade-tab-btn');
  if (!target || target.disabled) return;
  const rect = target.getBoundingClientRect();
  const size = Math.max(rect.width, rect.height);
  const ripple = document.createElement('span');
  ripple.className = 'click-ripple';
  ripple.style.width = ripple.style.height = `${size}px`;
  ripple.style.left = `${e.clientX - rect.left - size / 2}px`;
  ripple.style.top = `${e.clientY - rect.top - size / 2}px`;
  target.appendChild(ripple);
  setTimeout(() => ripple.remove(), 550);
});

/* ============================================================
   MULTIPLAYER GAMES ARENA (TETRIS BATTLE, SHOOTING, BRAIN, QUIZ & CHESS)
   ============================================================ */
let activeArcadeTab = 'quizchess';
let mpGameChannel = null;
let tetrisLoop = null;
let shooterLoop = null;
let brainLoop = null;

function cleanupArcadeLoops() {
  if (tetrisLoop) { clearInterval(tetrisLoop); tetrisLoop = null; }
  if (shooterLoop) { cancelAnimationFrame(shooterLoop); shooterLoop = null; }
  if (brainLoop) { clearInterval(brainLoop); brainLoop = null; }
  if (mpGameChannel && supabase) {
    try { supabase.removeChannel(mpGameChannel); } catch (_e) {}
    mpGameChannel = null;
  }
}

function renderGamesArena() {
  cleanupArcadeLoops();
  const peopleList = allPeople.length ? allPeople : SEED_PEOPLE.filter(p => p.id !== user.id);
  const defaultRoom = `ROOM-${String(user?.id || 'REE').slice(0, 4).toUpperCase()}`;

  content.innerHTML = `<div class="feature-page">
    <div class="card game-arena-card">
      <div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:10px;margin-bottom:14px">
        <div>
          <span class="mono" style="color:#f59e0b;font-size:11px;font-weight:800">⚡ MULTIPLAYER REVIEW CHALLENGE</span>
          <h2 style="font-size:22px;margin-top:2px">📝 Quiz Challenge Arena</h2>
          <p class="muted" style="margin-top:5px">Practice with randomly selected questions from your chosen public question bank.</p>
        </div>
        <span class="scada-pill">1v1 · TEAM QUIZ</span>
      </div>
      <div id="arcadeStage"></div>
    </div>
  </div>`;

  renderQuizAndChessTab($('arcadeStage'), peopleList);
}

window.switchArcadeTab = tab => {
  activeArcadeTab = tab;
  renderGamesArena();
};

function joinRealtimeGameRoom(roomCode, onEvent) {
  if (mpGameChannel && supabase) {
    try { supabase.removeChannel(mpGameChannel); } catch (_e) {}
    mpGameChannel = null;
  }
  const statusEl = $('mpRoomStatus');
  if (isDemoSession || !supabase) {
    if (statusEl) statusEl.textContent = `🟡 Room ${roomCode} (Local / Practice Bot Active)`;
    return null;
  }
  mpGameChannel = supabase.channel(`sejane-arcade-${roomCode}`, {
    config: { broadcast: { self: false }, presence: { key: user.id } }
  });
  mpGameChannel
    .on('broadcast', { event: 'game_event' }, ({ payload }) => {
      if (payload && payload.senderId !== user.id) onEvent(payload);
    })
    .on('presence', { event: 'sync' }, () => {
      const members = Object.keys(mpGameChannel.presenceState()).length;
      if (statusEl) statusEl.textContent = `🟢 Room ${roomCode} · ${members} Player(s) Connected Live`;
    })
    .subscribe(async status => {
      if (status === 'SUBSCRIBED') {
        await mpGameChannel.track({ user_id: user.id, name: profile?.display_name || 'Player' });
        if (statusEl) statusEl.textContent = `🟢 Connected to Room ${roomCode}`;
      }
    });
  return mpGameChannel;
}

function sendRoomEvent(payload) {
  if (!mpGameChannel) return;
  mpGameChannel.send({
    type: 'broadcast',
    event: 'game_event',
    payload: { ...payload, senderId: user.id, senderName: profile?.display_name || 'Friend' }
  });
}

window.inviteFriendToRoom = (friendId, gameName, roomCode) => {
  if (!friendId) return toast('Select a friend first to send an invite.');
  const msg = `🎮 Challenge Invite! Join my ${gameName} room now — Room Code: ${roomCode}`;
  if (isDemoSession || !supabase) {
    demoMessages.push({
      id: 'm-' + Date.now(),
      sender_id: user.id,
      receiver_id: friendId,
      body: msg,
      created_at: new Date().toISOString()
    });
    toast(`Invite sent with Room Code ${roomCode}!`);
    return;
  }
  supabase.from('messages').insert({
    sender_id: user.id,
    receiver_id: friendId,
    body: msg
  }).then(({ error }) => {
    toast(error ? error.message : `Invite sent to friend! Room Code: ${roomCode}`);
  });
};

/* ---------------- 1. MULTIPLAYER TETRIS BATTLE ---------------- */
function renderTetrisBattle(host, peopleList, defaultRoom) {
  host.innerHTML = `
    <div class="mp-room-bar">
      <input id="mpRoomInput" value="${esc(defaultRoom)}" placeholder="Room Code" style="max-width:160px;margin:0">
      <button type="button" class="primary" id="mpJoinBtn">🔗 Connect Room</button>
      <select id="mpInviteFriend" style="max-width:210px;margin:0">
        <option value="">-- Invite Friend --</option>
        ${peopleList.map(p => `<option value="${esc(p.id)}">${esc(p.display_name)}</option>`).join('')}
      </select>
      <button type="button" class="primary" style="background:linear-gradient(135deg,#059669,#10b981);color:#04110b" id="mpSendInviteBtn">📨 Send Invite</button>
      <span id="mpRoomStatus" class="mono" style="font-size:12px;color:var(--cyan);margin-left:auto">Enter Room Code &amp; Connect</span>
    </div>

    <div style="display:flex;justify-content:center;gap:10px;flex-wrap:wrap">
      <button type="button" class="primary" id="startTetrisBtn">▶ Start / Restart Tetris Battle</button>
    </div>

    <div class="tetris-stage">
      <div class="tetris-board-wrap">
        <div class="mono cyan" style="font-weight:800">YOU (${esc(profile?.display_name || 'Player 1')})</div>
        <div class="mono" style="font-size:13px;margin-top:4px">Score: <b id="myTetrisScore">0</b> · Lines: <b id="myTetrisLines">0</b></div>
        <canvas id="myTetrisCanvas" class="tetris-canvas" width="220" height="400"></canvas>
        <div class="touch-pad">
          <button type="button" id="tLeft">◀</button>
          <button type="button" id="tRotate">↻</button>
          <button type="button" id="tRight">▶</button>
          <button type="button" id="tDrop">⬇ Drop</button>
        </div>
      </div>

      <div style="text-align:center;align-self:center">
        <div class="mono amber" style="font-size:22px;font-weight:900">VS</div>
        <p class="muted" style="max-width:130px;margin-top:6px">Clear 2+ lines to send garbage rows to your friend!</p>
      </div>

      <div class="tetris-board-wrap">
        <div class="mono amber" style="font-weight:800" id="oppTetrisName">OPPONENT / LIVE RIVAL</div>
        <div class="mono" style="font-size:13px;margin-top:4px">Score: <b id="oppTetrisScore">0</b> · Lines: <b id="oppTetrisLines">0</b></div>
        <canvas id="oppTetrisCanvas" class="tetris-canvas" width="220" height="400"></canvas>
        <div class="muted" style="font-size:11px;margin-top:8px">Arrows / WASD to Move &amp; Rotate · Space to Hard Drop</div>
      </div>
    </div>
  `;

  const COLS = 10, ROWS = 20, BLOCK = 20;
  const COLORS = [null, '#00f0ff', '#f59e0b', '#10b981', '#a855f7', '#ef4444', '#3b82f6', '#eab308'];
  const SHAPES = [
    [],
    [[1,1,1,1]],
    [[2,0,0],[2,2,2]],
    [[0,0,3],[3,3,3]],
    [[4,4],[4,4]],
    [[0,5,5],[5,5,0]],
    [[0,6,0],[6,6,6]],
    [[7,7,0],[0,7,7]]
  ];

  const myCtx = $('myTetrisCanvas').getContext('2d');
  const oppCtx = $('oppTetrisCanvas').getContext('2d');

  let board = Array.from({ length: ROWS }, () => Array(COLS).fill(0));
  let oppBoard = Array.from({ length: ROWS }, () => Array(COLS).fill(0));
  let piece = null, px = 3, py = 0, score = 0, lines = 0, alive = false, hasRemoteOpp = false;

  function drawMatrix(ctx, grid, activePiece = null, ax = 0, ay = 0) {
    ctx.fillStyle = '#040814';
    ctx.fillRect(0, 0, COLS * BLOCK, ROWS * BLOCK);
    ctx.strokeStyle = 'rgba(56,189,248,0.08)';
    for (let r = 0; r < ROWS; r++) {
      for (let c = 0; c < COLS; c++) {
        ctx.strokeRect(c * BLOCK, r * BLOCK, BLOCK, BLOCK);
        if (grid[r][c]) {
          ctx.fillStyle = COLORS[grid[r][c]] || '#38bdf8';
          ctx.fillRect(c * BLOCK + 1, r * BLOCK + 1, BLOCK - 2, BLOCK - 2);
        }
      }
    }
    if (activePiece) {
      activePiece.forEach((row, r) => row.forEach((val, c) => {
        if (val) {
          ctx.fillStyle = COLORS[val];
          ctx.fillRect((ax + c) * BLOCK + 1, (ay + r) * BLOCK + 1, BLOCK - 2, BLOCK - 2);
        }
      }));
    }
  }

  function collide(grid, p, ox, oy) {
    for (let r = 0; r < p.length; r++) {
      for (let c = 0; c < p[r].length; c++) {
        if (!p[r][c]) continue;
        const nx = ox + c, ny = oy + r;
        if (nx < 0 || nx >= COLS || ny >= ROWS || (ny >= 0 && grid[ny][nx])) return true;
      }
    }
    return false;
  }

  function spawnPiece() {
    const id = 1 + Math.floor(Math.random() * 7);
    piece = SHAPES[id].map(r => [...r]);
    px = Math.floor((COLS - piece[0].length) / 2);
    py = 0;
    if (collide(board, piece, px, py)) {
      alive = false;
      clearInterval(tetrisLoop);
      toast('Game Over! Click Start / Restart Tetris Battle to play again.');
      sendRoomEvent({ game: 'tetris', type: 'gameover', score, lines });
    }
  }

  function addGarbage(count) {
    for (let i = 0; i < count; i++) {
      board.shift();
      const hole = Math.floor(Math.random() * COLS);
      const row = Array.from({ length: COLS }, (_, c) => (c === hole ? 0 : 5));
      board.push(row);
    }
    toast(`⚠️ Incoming attack! +${count} garbage line(s)!`);
  }

  function syncBoard() {
    if ($('myTetrisScore')) $('myTetrisScore').textContent = score;
    if ($('myTetrisLines')) $('myTetrisLines').textContent = lines;
    drawMatrix(myCtx, board, piece, px, py);
    sendRoomEvent({ game: 'tetris', type: 'state', board, score, lines });
  }

  function lockPiece() {
    piece.forEach((row, r) => row.forEach((val, c) => {
      if (val && py + r >= 0) board[py + r][px + c] = val;
    }));
    let cleared = 0;
    for (let r = ROWS - 1; r >= 0; r--) {
      if (board[r].every(v => v !== 0)) {
        board.splice(r, 1);
        board.unshift(Array(COLS).fill(0));
        cleared++;
        r++;
      }
    }
    if (cleared > 0) {
      lines += cleared;
      score += cleared * 100 * cleared;
      if (cleared >= 2) {
        sendRoomEvent({ game: 'tetris', type: 'attack', garbage: cleared - 1 });
      }
    }
    spawnPiece();
    syncBoard();
  }

  function stepDown() {
    if (!alive) return;
    if (!collide(board, piece, px, py + 1)) py++;
    else lockPiece();
    drawMatrix(myCtx, board, piece, px, py);
    if (!hasRemoteOpp) {
      if (Math.random() < 0.25) {
        const rc = Math.floor(Math.random() * COLS);
        for (let r = ROWS - 1; r >= 4; r--) {
          if (!oppBoard[r][rc]) { oppBoard[r][rc] = 1 + (r % 6); break; }
        }
        drawMatrix(oppCtx, oppBoard);
      }
    }
  }

  function rotateMatrix(m) {
    return m[0].map((_, i) => m.map(row => row[i]).reverse());
  }

  const onKey = e => {
    if (!alive || activeArcadeTab !== 'tetris' || !$('myTetrisCanvas')) return;
    if (['ArrowLeft', 'ArrowRight', 'ArrowDown', 'ArrowUp', ' '].includes(e.key)) e.preventDefault();
    if ((e.key === 'ArrowLeft' || e.key === 'a') && !collide(board, piece, px - 1, py)) px--;
    else if ((e.key === 'ArrowRight' || e.key === 'd') && !collide(board, piece, px + 1, py)) px++;
    else if (e.key === 'ArrowDown' || e.key === 's') stepDown();
    else if (e.key === 'ArrowUp' || e.key === 'w') {
      const rot = rotateMatrix(piece);
      if (!collide(board, rot, px, py)) piece = rot;
    } else if (e.key === ' ') {
      while (!collide(board, piece, px, py + 1)) py++;
      lockPiece();
      return;
    }
    drawMatrix(myCtx, board, piece, px, py);
  };
  window.removeEventListener('keydown', window._tetrisKeyHandler);
  window._tetrisKeyHandler = onKey;
  window.addEventListener('keydown', onKey);

  $('tLeft').onclick = () => { if (alive && !collide(board, piece, px - 1, py)) { px--; drawMatrix(myCtx, board, piece, px, py); } };
  $('tRight').onclick = () => { if (alive && !collide(board, piece, px + 1, py)) { px++; drawMatrix(myCtx, board, piece, px, py); } };
  $('tRotate').onclick = () => { if (alive) { const r = rotateMatrix(piece); if (!collide(board, r, px, py)) { piece = r; drawMatrix(myCtx, board, piece, px, py); } } };
  $('tDrop').onclick = () => { if (alive) { while (!collide(board, piece, px, py + 1)) py++; lockPiece(); } };

  const connectRoom = () => {
    const code = ($('mpRoomInput').value.trim() || defaultRoom).toUpperCase();
    joinRealtimeGameRoom(code, ev => {
      if (ev.game !== 'tetris') return;
      hasRemoteOpp = true;
      if ($('oppTetrisName')) $('oppTetrisName').textContent = `${ev.senderName} (LIVE)`;
      if (ev.type === 'state') {
        oppBoard = ev.board || oppBoard;
        if ($('oppTetrisScore')) $('oppTetrisScore').textContent = ev.score || 0;
        if ($('oppTetrisLines')) $('oppTetrisLines').textContent = ev.lines || 0;
        drawMatrix(oppCtx, oppBoard);
      } else if (ev.type === 'attack' && alive) {
        addGarbage(ev.garbage || 1);
        drawMatrix(myCtx, board, piece, px, py);
      } else if (ev.type === 'gameover') {
        toast(`🏆 ${ev.senderName} topped out! You win Tetris Battle!`);
      }
    });
  };

  $('mpJoinBtn').onclick = connectRoom;
  $('mpSendInviteBtn').onclick = () => {
    const code = ($('mpRoomInput').value.trim() || defaultRoom).toUpperCase();
    connectRoom();
    window.inviteFriendToRoom($('mpInviteFriend').value, 'Tetris Battle', code);
  };

  $('startTetrisBtn').onclick = () => {
    connectRoom();
    board = Array.from({ length: ROWS }, () => Array(COLS).fill(0));
    oppBoard = Array.from({ length: ROWS }, () => Array(COLS).fill(0));
    score = 0; lines = 0; alive = true;
    spawnPiece();
    syncBoard();
    drawMatrix(oppCtx, oppBoard);
    if (tetrisLoop) clearInterval(tetrisLoop);
    tetrisLoop = setInterval(stepDown, 520);
  };

  drawMatrix(myCtx, board);
  drawMatrix(oppCtx, oppBoard);
}

/* ---------------- 2. MULTIPLAYER SHOOTING ARENA ---------------- */
function renderShootingArena(host, peopleList, defaultRoom) {
  host.innerHTML = `
    <div class="mp-room-bar">
      <input id="mpRoomInput" value="${esc(defaultRoom)}" placeholder="Room Code" style="max-width:160px;margin:0">
      <button type="button" class="primary" id="mpJoinBtn">🔗 Connect Arena</button>
      <select id="mpInviteFriend" style="max-width:210px;margin:0">
        <option value="">-- Invite Friend --</option>
        ${peopleList.map(p => `<option value="${esc(p.id)}">${esc(p.display_name)}</option>`).join('')}
      </select>
      <button type="button" class="primary" style="background:linear-gradient(135deg,#059669,#10b981);color:#04110b" id="mpSendInviteBtn">📨 Send Invite</button>
      <span id="mpRoomStatus" class="mono" style="font-size:12px;color:var(--cyan);margin-left:auto">Ready for 1v1 Blaster Duel</span>
    </div>

    <div class="game-hud" style="max-width:720px;margin:0 auto 10px">
      <div class="game-hud-box"><div class="game-hud-label">YOUR HP</div><div class="game-hud-val" id="myShooterHp" style="color:#10b981">100</div></div>
      <div class="game-hud-box"><div class="game-hud-label">YOUR KILLS</div><div class="game-hud-val" id="myShooterKills">0</div></div>
      <div class="game-hud-box"><div class="game-hud-label">RIVAL HP</div><div class="game-hud-val" id="oppShooterHp" style="color:#ef4444">100</div></div>
      <div class="game-hud-box"><div class="game-hud-label">RIVAL KILLS</div><div class="game-hud-val" id="oppShooterKills">0</div></div>
    </div>

    <canvas id="shooterCanvas" class="shooter-canvas" width="720" height="400"></canvas>
    <div class="touch-pad">
      <button type="button" id="sLeft">◀ Left</button>
      <button type="button" id="sUp">▲ Up</button>
      <button type="button" id="sDown">▼ Down</button>
      <button type="button" id="sRight">▶ Right</button>
      <button type="button" id="sFire" style="background:rgba(245,158,11,0.28);border-color:#f59e0b">🔥 FIRE</button>
    </div>
    <p class="muted" style="text-align:center;margin-top:8px">Move with <b>WASD / Arrow Keys</b> · Aim &amp; Shoot with <b>Mouse Click</b> or <b>Space / Fire</b>.</p>
  `;

  const canvas = $('shooterCanvas');
  const ctx = canvas.getContext('2d');
  const me = { x: 110, y: 200, hp: 100, kills: 0 };
  const opp = { x: 610, y: 200, hp: 100, kills: 0, name: 'Arena Bot', isRemote: false };
  let bullets = [];
  const keys = {};

  const connectRoom = () => {
    const code = ($('mpRoomInput').value.trim() || defaultRoom).toUpperCase();
    joinRealtimeGameRoom(code, ev => {
      if (ev.game !== 'shooter') return;
      opp.isRemote = true;
      opp.name = ev.senderName || 'Friend';
      if (ev.type === 'pos') {
        opp.x = 720 - ev.x;
        opp.y = ev.y;
        opp.hp = ev.hp;
        opp.kills = ev.kills;
      } else if (ev.type === 'shoot') {
        bullets.push({ x: 720 - ev.x, y: ev.y, vx: -ev.vx, vy: ev.vy, owner: 'opp' });
      }
    });
  };

  $('mpJoinBtn').onclick = connectRoom;
  $('mpSendInviteBtn').onclick = () => {
    const code = ($('mpRoomInput').value.trim() || defaultRoom).toUpperCase();
    connectRoom();
    window.inviteFriendToRoom($('mpInviteFriend').value, 'Shooting Duel', code);
  };

  function fireBullet(fromMe = true, tx = opp.x, ty = opp.y) {
    const src = fromMe ? me : opp;
    const ang = Math.atan2(ty - src.y, tx - src.x);
    const speed = 7.5;
    const b = { x: src.x + Math.cos(ang) * 20, y: src.y + Math.sin(ang) * 20, vx: Math.cos(ang) * speed, vy: Math.sin(ang) * speed, owner: fromMe ? 'me' : 'opp' };
    bullets.push(b);
    if (fromMe) sendRoomEvent({ game: 'shooter', type: 'shoot', x: me.x, y: me.y, vx: b.vx, vy: b.vy });
  }

  canvas.addEventListener('pointerdown', e => {
    const rect = canvas.getBoundingClientRect();
    const scaleX = canvas.width / rect.width;
    const scaleY = canvas.height / rect.height;
    fireBullet(true, (e.clientX - rect.left) * scaleX, (e.clientY - rect.top) * scaleY);
  });

  $('sLeft').onclick = () => { me.x = Math.max(24, me.x - 24); };
  $('sRight').onclick = () => { me.x = Math.min(696, me.x + 24); };
  $('sUp').onclick = () => { me.y = Math.max(24, me.y - 24); };
  $('sDown').onclick = () => { me.y = Math.min(376, me.y + 24); };
  $('sFire').onclick = () => fireBullet(true, opp.x, opp.y);

  const kd = e => { keys[e.key.toLowerCase()] = true; if (e.key === ' ' && activeArcadeTab === 'shooter') { e.preventDefault(); fireBullet(true, opp.x, opp.y); } };
  const ku = e => { keys[e.key.toLowerCase()] = false; };
  window.removeEventListener('keydown', window._shooterKd);
  window.removeEventListener('keyup', window._shooterKu);
  window._shooterKd = kd; window._shooterKu = ku;
  window.addEventListener('keydown', kd);
  window.addEventListener('keyup', ku);

  let frame = 0;
  function loop() {
    if (activeArcadeTab !== 'shooter' || !$('shooterCanvas')) return;
    frame++;
    if (keys['w'] || keys['arrowup']) me.y = Math.max(22, me.y - 3.6);
    if (keys['s'] || keys['arrowdown']) me.y = Math.min(378, me.y + 3.6);
    if (keys['a'] || keys['arrowleft']) me.x = Math.max(22, me.x - 3.6);
    if (keys['d'] || keys['arrowright']) me.x = Math.min(698, me.x + 3.6);

    if (!opp.isRemote) {
      opp.y += Math.sin(frame * 0.04) * 2.4;
      if (frame % 55 === 0) fireBullet(false, me.x, me.y);
    } else if (frame % 4 === 0) {
      sendRoomEvent({ game: 'shooter', type: 'pos', x: me.x, y: me.y, hp: me.hp, kills: me.kills });
    }

    ctx.clearRect(0, 0, 720, 400);
    ctx.fillStyle = 'rgba(56,189,248,0.12)';
    ctx.fillRect(345, 70, 30, 90);
    ctx.fillRect(345, 240, 30, 90);

    for (let i = bullets.length - 1; i >= 0; i--) {
      const b = bullets[i];
      b.x += b.vx; b.y += b.vy;
      if (b.x < 0 || b.x > 720 || b.y < 0 || b.y > 400 || (b.x > 345 && b.x < 375 && ((b.y > 70 && b.y < 160) || (b.y > 240 && b.y < 330)))) {
        bullets.splice(i, 1);
        continue;
      }
      if (b.owner === 'me' && Math.hypot(b.x - opp.x, b.y - opp.y) < 20) {
        bullets.splice(i, 1);
        opp.hp -= 15;
        if (opp.hp <= 0) { opp.hp = 100; me.kills++; toast('🎯 Direct hit! +1 Elimination!'); }
        continue;
      }
      if (b.owner === 'opp' && Math.hypot(b.x - me.x, b.y - me.y) < 20) {
        bullets.splice(i, 1);
        me.hp -= 15;
        if (me.hp <= 0) { me.hp = 100; opp.kills++; toast('💥 You were tagged! Respawned.'); }
        continue;
      }
      ctx.beginPath();
      ctx.arc(b.x, b.y, 5, 0, Math.PI * 2);
      ctx.fillStyle = b.owner === 'me' ? '#00f0ff' : '#f59e0b';
      ctx.fill();
    }

    ctx.beginPath(); ctx.arc(me.x, me.y, 16, 0, Math.PI * 2);
    ctx.fillStyle = '#00f0ff'; ctx.fill();
    ctx.fillStyle = '#fff'; ctx.font = 'bold 11px Inter'; ctx.textAlign = 'center';
    ctx.fillText('YOU', me.x, me.y - 22);

    ctx.beginPath(); ctx.arc(opp.x, opp.y, 16, 0, Math.PI * 2);
    ctx.fillStyle = '#ef4444'; ctx.fill();
    ctx.fillStyle = '#fca5a5';
    ctx.fillText(opp.name, opp.x, opp.y - 22);

    if ($('myShooterHp')) $('myShooterHp').textContent = me.hp;
    if ($('myShooterKills')) $('myShooterKills').textContent = me.kills;
    if ($('oppShooterHp')) $('oppShooterHp').textContent = opp.hp;
    if ($('oppShooterKills')) $('oppShooterKills').textContent = opp.kills;

    shooterLoop = requestAnimationFrame(loop);
  }
  loop();
}

/* ---------------- 3. MULTIPLAYER BRAIN GAMES ---------------- */
function renderBrainGames(host, peopleList, defaultRoom) {
  host.innerHTML = `
    <div class="mp-room-bar">
      <input id="mpRoomInput" value="${esc(defaultRoom)}" placeholder="Room Code" style="max-width:160px;margin:0">
      <button type="button" class="primary" id="mpJoinBtn">🔗 Connect Brain Room</button>
      <select id="mpInviteFriend" style="max-width:210px;margin:0">
        <option value="">-- Invite Friend --</option>
        ${peopleList.map(p => `<option value="${esc(p.id)}">${esc(p.display_name)}</option>`).join('')}
      </select>
      <button type="button" class="primary" style="background:linear-gradient(135deg,#059669,#10b981);color:#04110b" id="mpSendInviteBtn">📨 Send Invite</button>
      <span id="mpRoomStatus" class="mono" style="font-size:12px;color:var(--cyan);margin-left:auto">60-Second Rapid Brain Sprint</span>
    </div>

    <div class="game-hud" style="max-width:680px;margin:0 auto">
      <div class="game-hud-box"><div class="game-hud-label">TIME LEFT</div><div class="game-hud-val" id="brainTimer" style="color:#f59e0b">60s</div></div>
      <div class="game-hud-box"><div class="game-hud-label">YOUR SCORE</div><div class="game-hud-val" id="myBrainScore">0</div></div>
      <div class="game-hud-box"><div class="game-hud-label">STREAK</div><div class="game-hud-val" id="myBrainStreak" style="color:#10b981">0🔥</div></div>
      <div class="game-hud-box"><div class="game-hud-label" id="oppBrainLabel">RIVAL SCORE</div><div class="game-hud-val" id="oppBrainScore">0</div></div>
    </div>

    <div class="brain-stage">
      <span class="mono cyan" style="font-size:11px;font-weight:800" id="brainCategory">MENTAL ARITHMETIC &amp; LOGIC</span>
      <div class="brain-prompt" id="brainPrompt">Click Start Brain Sprint!</div>
      <div class="game-choices-grid" id="brainChoices"></div>
      <button type="button" class="primary" style="margin-top:16px" id="startBrainBtn">🧠 Start 60s Brain Battle</button>
    </div>
  `;

  let myScore = 0, oppScore = 0, streak = 0, timeLeft = 60, currentAns = null, running = false;

  const connectRoom = () => {
    const code = ($('mpRoomInput').value.trim() || defaultRoom).toUpperCase();
    joinRealtimeGameRoom(code, ev => {
      if (ev.game !== 'brain') return;
      oppScore = ev.score || 0;
      if ($('oppBrainLabel')) $('oppBrainLabel').textContent = (ev.senderName || 'RIVAL').toUpperCase();
      if ($('oppBrainScore')) $('oppBrainScore').textContent = oppScore;
    });
  };

  $('mpJoinBtn').onclick = connectRoom;
  $('mpSendInviteBtn').onclick = () => {
    const code = ($('mpRoomInput').value.trim() || defaultRoom).toUpperCase();
    connectRoom();
    window.inviteFriendToRoom($('mpInviteFriend').value, 'Brain Games Sprint', code);
  };

  function generatePuzzle() {
    const mode = Math.floor(Math.random() * 3);
    let q = '', ans = 0, cat = '';
    if (mode === 0) {
      cat = '⚡ FAST MENTAL ARITHMETIC';
      const a = 12 + Math.floor(Math.random() * 38);
      const b = 7 + Math.floor(Math.random() * 29);
      const c = 2 + Math.floor(Math.random() * 8);
      q = `(${a} + ${b}) × ${c} = ?`;
      ans = (a + b) * c;
    } else if (mode === 1) {
      cat = '🔢 NUMBER SEQUENCE LOGIC';
      const start = 2 + Math.floor(Math.random() * 10);
      const step = 3 + Math.floor(Math.random() * 9);
      q = `${start}, ${start + step}, ${start + 2 * step}, ${start + 3 * step}, [ ? ]`;
      ans = start + 4 * step;
    } else {
      cat = '🔌 OHM & POWER QUICK CALC';
      const i = 2 + Math.floor(Math.random() * 10);
      const r = 4 + Math.floor(Math.random() * 15);
      q = `I = ${i}A, R = ${r}Ω → P = I²R = ? W`;
      ans = i * i * r;
    }
    currentAns = ans;
    const opts = new Set([ans]);
    while (opts.size < 4) {
      const delta = (Math.floor(Math.random() * 5) + 1) * (Math.random() < 0.5 ? -1 : 1) * (mode === 2 ? 4 : 2);
      if (ans + delta > 0) opts.add(ans + delta);
    }
    const shuffled = [...opts].sort(() => Math.random() - 0.5);
    if ($('brainCategory')) $('brainCategory').textContent = cat;
    if ($('brainPrompt')) $('brainPrompt').textContent = q;
    if ($('brainChoices')) {
      $('brainChoices').innerHTML = shuffled.map((val, idx) => `
        <button type="button" class="game-choice-btn" onclick="window.answerBrain(${val})">
          <span class="game-choice-key">${['A','B','C','D'][idx]}</span>
          <span>${val}</span>
        </button>
      `).join('');
    }
  }

  window.answerBrain = val => {
    if (!running) return;
    if (val === currentAns) {
      streak++;
      myScore += 10 + streak * 2;
    } else {
      streak = 0;
      myScore = Math.max(0, myScore - 5);
    }
    if ($('myBrainScore')) $('myBrainScore').textContent = myScore;
    if ($('myBrainStreak')) $('myBrainStreak').textContent = `${streak}🔥`;
    sendRoomEvent({ game: 'brain', score: myScore });
    generatePuzzle();
  };

  $('startBrainBtn').onclick = () => {
    connectRoom();
    myScore = 0; oppScore = 0; streak = 0; timeLeft = 60; running = true;
    if ($('myBrainScore')) $('myBrainScore').textContent = '0';
    if ($('myBrainStreak')) $('myBrainStreak').textContent = '0🔥';
    generatePuzzle();
    if (brainLoop) clearInterval(brainLoop);
    brainLoop = setInterval(() => {
      timeLeft--;
      if ($('brainTimer')) $('brainTimer').textContent = `${Math.max(0, timeLeft)}s`;
      if (timeLeft <= 0) {
        running = false;
        clearInterval(brainLoop);
        if ($('brainPrompt')) $('brainPrompt').textContent = `🏁 Time's Up! Final Score: ${myScore} pts`;
        if ($('brainChoices')) $('brainChoices').innerHTML = '';
        sendRoomEvent({ game: 'brain', score: myScore });
      }
    }, 1000);
  };
}

/* ---------------- 4. EXISTING QUIZ DUELS & 1v1 CHESS TAB ---------------- */
function renderQuizAndChessTab(host, peopleList) {
  const publicBanks = banks.filter(b => b.is_public);
  host.innerHTML = `
    <div style="margin-bottom:18px">
      <span class="mono" style="color:#f59e0b;font-size:11px;font-weight:800">⚡ MULTIPLAYER QUIZ BATTLE SYSTEM</span>
      <h3 style="font-size:18px;margin:4px 0 12px">🏆 Open Multiplayer Quiz Challenge</h3>
      <div class="two-col-grid" style="gap:14px">
        <div>
          <label>1. Select Game Mode
            <select id="challengeMode">
              <option value="open">🌐 Open Challenge — Invite Everyone</option>
              <option value="1v1">⚔️ 1 vs 1 Duel</option>
              <option value="team">🛡️ Team Battle Mode</option>
            </select>
          </label>
          <label>2. Select Public Question Bank / Topic
            <select id="challengeBank">
              ${publicBanks.map(b => `<option value="${b.id}">${esc(b.subject)} › ${esc(b.subtopic || 'General')} — ${esc(b.title)}</option>`).join('') || '<option value="">No public banks available</option>'}
            </select>
          </label>
          <label>3. Number of Questions (30 seconds each)
            <select id="challengeQuestionCount">
              <option value="10">10 Questions (5 mins max)</option>
              <option value="25">25 Questions (12.5 mins max)</option>
              <option value="50">50 Questions (25 mins max)</option>
              <option value="100">100 Questions (50 mins max)</option>
            </select>
          </label>
        </div>
        <div>
          <div id="soloOpponentBox">
            <label>4. Choose Friend / Reviewee to Challenge
              <select id="challengeOpponent">
                <option value="">-- Select any Friend or Reviewee --</option>
                ${peopleList.map(p => `<option value="${esc(p.id)}">${esc(p.display_name)}${p.role === 'ceo' ? ' (👑 CEO)' : ''}</option>`).join('')}
              </select>
            </label>
          </div>
          <div id="openInviteBox" style="margin-top:8px">
            <div class="muted" style="font-size:12px">🌐 Open mode sends the challenge invitation to every available reviewee. You can still choose a specific opponent in 1v1 or build a squad in Team mode.</div>
          </div>
          <div id="teamRosterBox" class="hidden">
            <label>4. Build Your Squad (2 to 5 Players Total)
              <div style="display:flex;gap:8px;margin-top:6px">
                <select id="teamMemberSelect" style="margin:0">
                  <option value="">-- Add teammate --</option>
                  ${peopleList.map(p => `<option value="${esc(p.id)}">${esc(p.display_name)}</option>`).join('')}
                </select>
                <button type="button" class="primary" id="addTeammateBtn">+ Add</button>
              </div>
            </label>
            <div id="teamRosterDisplay" class="team-roster-pills"></div>
          </div>
        </div>
      </div>
      <button type="button" class="primary full" style="margin-top:14px" onclick="window.createChallenge()">🚀 LAUNCH QUIZ CHALLENGE MATCH</button>
      <div id="challengeLeaderboard" class="challenge-leaderboard" style="margin-top:16px"></div>
      <div id="challengeList" style="margin-top:16px"></div>
    </div>


  `;

  selectedTeamMembers = [{ id: user.id, display_name: profile?.display_name || 'You' }];
  renderTeamRosterChips()

  $('challengeMode').onchange = () => {
    const mode = $('challengeMode').value;
    const isTeam = mode === 'team';
    const isOpen = mode === 'open';
    $('soloOpponentBox').classList.toggle('hidden', isTeam || isOpen);
    $('openInviteBox').classList.toggle('hidden', !isOpen);
    $('teamRosterBox').classList.toggle('hidden', !isTeam);
  };
  $('challengeMode').dispatchEvent(new Event('change'));
  $('addTeammateBtn').onclick = () => {
    const selId = $('teamMemberSelect').value;
    if (!selId) return;
    if (selectedTeamMembers.length >= 5) return toast('Maximum of 5 players per team!');
    if (selectedTeamMembers.some(m => m.id === selId)) return toast('Teammate already added.');
    const person = peopleList.find(p => p.id === selId);
    if (person) {
      selectedTeamMembers.push({ id: person.id, display_name: person.display_name });
      renderTeamRosterChips();
    }
  };
  loadChallenges();
}

/* STORIES, MUSIC/VIDEO HUB AND SCIENTIFIC CALCULATOR */
async function loadWallStories() {
  const host = $('wallStories');
  if (!host) return;
  let rows = [];
  if (isDemoSession || !supabase) rows = window._demoStories || [];
  else {
    const { data, error } = await supabase.from('wall_stories')
      .select('id,author_id,media_url,media_type,caption,expires_at,profiles:profiles!wall_stories_author_id_fkey(display_name,avatar_url)')
      .gt('expires_at', new Date().toISOString())
      .order('created_at', { ascending: false }).limit(60);
    if (error) {
      host.innerHTML = `<b>Stories</b><p class="muted">${esc(error.message)} · Apply SQL patch.</p>`;
      return;
    }
    rows = data || [];
  }
  host.innerHTML = `<div class="story-head"><div><h3>Stories</h3><p class="muted">Stories expire after 24 hours. Crop photos before sharing.</p></div>
    <form id="storyForm"><input id="storyFile" type="file" accept="image/*,video/mp4,video/webm,video/quicktime" required><input id="storyCaption" maxlength="180" placeholder="Caption (optional)"><button class="primary">＋ Add story</button></form></div>
    <div id="storyUploadPreview" class="wall-upload-preview"></div>
    <div class="story-strip">${rows.map(st => `<button class="story-chip" type="button" data-story-open="${esc(st.id)}"><span class="story-ring">${st.media_type === 'video' ? '▶' : '＋'}</span><b>${esc(st.profiles?.display_name || 'Reviewee')}</b><small>${esc(st.caption || 'View story')}</small></button>`).join('')}</div>
    <div id="storyViewer"></div>`;
  $('storyFile').onchange = async e => {
    const input = e.target, file = input.files?.[0];
    input._croppedFile = null;
    const preview = $('storyUploadPreview');
    if (!file) { preview.innerHTML = ''; return; }
    let chosen = file;
    if (file.type.startsWith('image/')) {
      chosen = await cropImageFile(file, 9 / 16);
      if (!chosen) { input.value = ''; preview.innerHTML = ''; return; }
      input._croppedFile = chosen;
    }
    const url = URL.createObjectURL(chosen);
    preview.innerHTML = chosen.type.startsWith('video/')
      ? `<video controls playsinline preload="metadata" src="${url}"></video>`
      : `<img src="${url}" alt="Cropped story preview">`;
  };
  $('storyForm').onsubmit = async e => {
    e.preventDefault();
    const input = $('storyFile');
    const f = input?._croppedFile || input?.files?.[0];
    if (!f) return;
    if (f.size > 25 * 1024 * 1024) return toast('Story max size is 25 MB.');
    const kind = f.type.startsWith('video/') ? 'video' : 'image';
    if (isDemoSession || !supabase) {
      window._demoStories ||= [];
      window._demoStories.unshift({
        id: `s${Date.now()}`, author_id: user.id, media_url: URL.createObjectURL(f),
        media_type: kind, caption: $('storyCaption').value,
        expires_at: new Date(Date.now() + 86400000).toISOString(), profiles: profile
      });
    } else {
      const path = `stories/${user.id}/${Date.now()}-${f.name.replace(/[^a-z0-9._-]/gi, '_')}`;
      const { error: uploadError } = await supabase.storage.from('community-media').upload(path, f, { contentType: f.type });
      if (uploadError) return toast(uploadError.message);
      const url = supabase.storage.from('community-media').getPublicUrl(path).data.publicUrl;
      const { error } = await supabase.from('wall_stories').insert({
        author_id: user.id, media_url: url, media_type: kind, caption: $('storyCaption').value.trim(),
        expires_at: new Date(Date.now() + 86400000).toISOString()
      });
      if (error) return toast(error.message);
    }
    await loadWallStories();
    toast('Story posted.');
  };
  host.querySelectorAll('[data-story-open]').forEach(button => {
    button.onclick = () => {
      const story = rows.find(item => String(item.id) === button.dataset.storyOpen);
      if (!story) return;
      const viewer = $('storyViewer');
      viewer.innerHTML = `<div class="story-viewer">${story.media_type === 'video'
        ? `<video controls autoplay playsinline preload="auto" src="${esc(story.media_url)}"></video>`
        : `<img src="${esc(story.media_url)}" alt="Story">`}<p>${esc(story.caption || '')}</p><button id="closeStory" class="secondary">Close</button></div>`;
      $('closeStory').onclick = () => { viewer.innerHTML = ''; };
    };
  });
}
async function renderMediaHub(){
 content.innerHTML=`<div class="card"><h2>🎵 Music & Video Hub</h2><p class="muted">Upload and play audio or video study materials.</p><form id="hubUpload" class="resource-form"><input id="hubTitle" placeholder="Title" required><select id="hubKind"><option value="video">Video</option><option value="audio">Music / Audio</option></select><input id="hubFile" type="file" accept="audio/*,video/mp4,video/webm,video/quicktime" required><button class="primary">Upload media</button></form><div id="hubList" class="content-grid" style="margin-top:18px">Loading…</div></div>`;
 const load=async()=>{const box=$('hubList');if(!box)return;let a=[];if(isDemoSession||!supabase)a=window._demoHubItems||[];else{const {data,error}=await supabase.from('hub_media').select('*').order('created_at',{ascending:false});if(error){box.innerHTML=`<p class="muted">${esc(error.message)} · Apply SQL patch and create storage bucket.</p>`;return;}a=data||[];}box.innerHTML=a.map(m=>`<article class="card span-6"><h3>${esc(m.title)}</h3>${m.kind==='audio'?`<audio controls src="${esc(m.media_url)}"></audio>`:`<video controls playsinline src="${esc(m.media_url)}"></video>`}</article>`).join('')||'<p class="muted">No media uploaded yet.</p>';};
 $('hubUpload').onsubmit=async e=>{e.preventDefault();const f=$('hubFile').files?.[0];if(!f)return;if(f.size>100*1024*1024)return toast('Media max size is 100 MB.');const kind=$('hubKind').value;if(isDemoSession||!supabase){window._demoHubItems||=[];window._demoHubItems.unshift({title:$('hubTitle').value,kind,media_url:URL.createObjectURL(f)});}else{const path=`hub/${user.id}/${Date.now()}-${f.name.replace(/[^a-z0-9._-]/gi,'_')}`;const {error:u}=await supabase.storage.from('community-media').upload(path,f,{contentType:f.type});if(u)return toast(u.message);const url=supabase.storage.from('community-media').getPublicUrl(path).data.publicUrl;const {error}=await supabase.from('hub_media').insert({owner_id:user.id,title:$('hubTitle').value.trim(),kind,media_url:url});if(error)return toast(error.message);}e.target.reset();await load();toast('Media uploaded.');};await load();
}
function renderScientificCalculator(){
 content.innerHTML=`<div class="card calculator-card"><h2>🧮 Scientific Calculator</h2><p class="muted">DEG/RAD, trigonometry, square roots, powers, logarithms and memory.</p><div class="calc-display"><div id="calcExpression">0</div><output id="calcResult">0</output></div><div class="calc-toolbar"><button data-mode="DEG" class="selected">DEG</button><button data-mode="RAD">RAD</button><button data-act="mc">MC</button><button data-act="mr">MR</button><button data-act="mplus">M+</button></div><div class="calc-keys">${['sin(','cos(','tan(','√(','x²','xʸ','log(','ln(','(',')','π','e','7','8','9','÷','4','5','6','×','1','2','3','−','0','.','Ans','+','AC','DEL','=','±','1/x'].map(k=>`<button data-key="${k}">${k}</button>`).join('')}</div></div>`;
 let exp='',answer=0,memory=0,mode='DEG';const show=()=>{$('calcExpression').textContent=exp||'0';$('calcResult').textContent=String(answer);};
 const calc=s=>{let x=s.replace(/×/g,'*').replace(/÷/g,'/').replace(/−/g,'-').replace(/π/g,'Math.PI').replace(/\be\b/g,'Math.E').replace(/√\(/g,'Math.sqrt(').replace(/\bsin\(/g,'Math.sin(').replace(/\bcos\(/g,'Math.cos(').replace(/\btan\(/g,'Math.tan(').replace(/\blog\(/g,'Math.log10(').replace(/\bln\(/g,'Math.log(').replace(/\bx²\b/g,'**2').replace(/\bxʸ\b/g,'**').replace(/\bAns\b/g,String(answer));if(mode==='DEG')x=x.replace(/Math\.(sin|cos|tan)\(([^()]*)\)/g,(_,f,v)=>`Math.${f}((${v})*Math.PI/180)`);if(/[^0-9+\-*/().,\sA-Za-z_*]/.test(x)||/(window|document|constructor|function|=>)/i.test(x))throw Error('Invalid expression');const n=Function(`"use strict";return (${x})`)();if(!Number.isFinite(n))throw Error('Math error');return Number(n.toPrecision(12));};
 content.querySelectorAll('[data-mode]').forEach(b=>b.onclick=()=>{mode=b.dataset.mode;content.querySelectorAll('[data-mode]').forEach(x=>x.classList.toggle('selected',x===b));});
 content.querySelectorAll('[data-key]').forEach(b=>b.onclick=()=>{const k=b.dataset.key;if(k==='AC')exp='';else if(k==='DEL')exp=exp.slice(0,-1);else if(k==='='){try{answer=calc(exp);exp=String(answer);}catch(e){$('calcResult').textContent=e.message;return;}}else if(k==='±')exp=`-(${exp})`;else if(k==='1/x')exp=`1/(${exp})`;else exp+=k;show();});
 content.querySelectorAll('[data-act]').forEach(b=>b.onclick=()=>{if(b.dataset.act==='mc')memory=0;if(b.dataset.act==='mplus')memory+=answer;if(b.dataset.act==='mr')exp+=memory;show();});
}

function setupPhoneNotifications(){const b=$('enableNotificationsBtn');if(!b)return;b.onclick=async()=>{if(!('Notification' in window))return toast('This browser does not support notifications.');const p=await Notification.requestPermission();toast(p==='granted'?'Browser notifications enabled.':'Notification permission not granted.');};}
