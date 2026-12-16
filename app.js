/**
 * VidMind — app.js
 * Single-Page Application logic for the YouTube Video Chatbot frontend.
 */

'use strict';

/* ═══════════════════════════════════════════════════════════
   APPLICATION STATE
═══════════════════════════════════════════════════════════ */
const State = {
  sessions: [],
  currentSession: { id: null, name: 'New Session' },
  videos: [],
  chatTarget: 'all', // 'all' | video.id
  messages: [],
  bookmarks: [],
  notes: [],
  activeNote: null,
  currentView: 'chat',
  isLoading: false,
};

/* ═══════════════════════════════════════════════════════════
   API LAYER
═══════════════════════════════════════════════════════════ */
const API_BASE = '/api'; // Change to your FastAPI base URL

const API = {
  /**
   * POST /api/session/{id}/save
   * Persist current session to database
   */
  async saveSession(sessionId) {
    const response = await fetch(`${API_BASE}/session/${sessionId}/save`, { method: 'POST' });
    if (!response.ok) throw new Error('Unable to save session.');
  },

  /**
   * GET /api/session/{id}
   * Load a session by ID
   */
  async loadSession(sessionId) {
    const res = await fetch(`${API_BASE}/session/${sessionId}`);
    if (!res.ok) return null;
    return await res.json();
  },

  async searchYouTube(query, captions) {
    const params = new URLSearchParams({ q: query, captions });
    const response = await fetch(`${API_BASE}/youtube/search?${params}`);
    const data = await response.json();
    if (!response.ok) {
      throw new Error(typeof data.detail === 'string' ? data.detail : 'YouTube search failed.');
    }
    return data.results;
  },

  /**
   * POST /api/video
   * Import a YouTube video with its captions.
   * @param {string} url - YouTube URL
   */
  async addVideo(url) {
    const res = await fetch(`${API_BASE}/video`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ url, session_id: State.currentSession.id })
    });
    if (!res.ok) {
      const data = await res.json();
      throw new Error(res.status === 422 && typeof data.detail === 'string'
        ? data.detail : 'Could not add this video. Check the link and try again.');
    }
    return await res.json();
  },

  /**
   * DELETE /api/video/{id}
   * Remove a video from the current session
   */
  async removeVideo(videoId) {
    const response = await fetch(`${API_BASE}/video/${videoId}?session_id=${State.currentSession.id}`, { method: 'DELETE' });
    if (!response.ok) throw new Error('Unable to remove video.');
  },

  /**
   * POST /api/chat
   * Send a user message and get an AI response via RAG
   * @param {string} message - User's question
   * @param {string} target - 'all' or specific video ID
   */
  async sendMessage(message, target) {
    const res = await fetch(`${API_BASE}/chat`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        message,
        target,
        session_id: State.currentSession.id,
      })
    });
    if (!res.ok) {
      const data = await res.json();
      throw new Error(typeof data.detail === 'string' ? data.detail : 'Unable to generate an answer.');
    }
    return await res.json();
  },

  /**
   * GET /api/sessions/history
   * Fetch past sessions for the History view
   */
  async getSessionHistory() {
    const response = await fetch(`${API_BASE}/sessions/history`);
    if (!response.ok) throw new Error('Could not load history.');
    return response.json();
  },


  /**
   * POST /api/export
   * Export chat data in specified format
   */
  async exportChat(format) {
    const response = await fetch(`${API_BASE}/export`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ format, session_id: State.currentSession.id })
    });
    if (!response.ok) throw new Error('Could not export chat.');
    return response.blob();
  },
};

/* ═══════════════════════════════════════════════════════════
   DOM REFERENCES
═══════════════════════════════════════════════════════════ */
const $ = id => document.getElementById(id);
const $$ = sel => document.querySelectorAll(sel);

const els = {
  newSessionBtn:     $('newSessionBtn'),
  saveSessionBtn:    $('saveSessionBtn'),
  videoUrlInput:     $('videoUrlInput'),
  addVideoBtn:       $('addVideoBtn'),
  youtubeSearchForm: $('youtubeSearchForm'),
  youtubeSearchStatus: $('youtubeSearchStatus'),
  youtubeSearchResults: $('youtubeSearchResults'),
  videoList:         $('videoList'),
  chatTarget:        $('chatTarget'),
  statusText:        $('statusText'),
  // Nav
  navTabs:           $('navTabs'),
  activeSessionLabel: $('activeSessionLabel'),
  bookmarkBadge:     $('bookmarkBadge'),
  // Chat
  chatMessages:      $('chatMessages'),
  chatInput:         $('chatInput'),
  sendBtn:           $('sendBtn'),
  typingIndicator:   $('typingIndicator'),
  // Bookmarks
  bookmarksList:     $('bookmarksList'),
  bookmarkTitle:     $('bookmarkTitle'),
  bookmarkNote:      $('bookmarkNote'),
  bookmarkVideo:     $('bookmarkVideo'),
  addBookmarkBtn:    $('addBookmarkBtn'),
  // Notes
  notesList:         $('notesList'),
  noteEditorBody:    $('noteEditorBody'),
  noteTitleInput:    $('noteTitleInput'),
  noteVideoSelect:   $('noteVideoSelect'),
  saveNoteBtn:       $('saveNoteBtn'),
  deleteNoteBtn:     $('deleteNoteBtn'),
  newNoteBtn:        $('newNoteBtn'),
  // History
  historySearch:     $('historySearch'),
  historySessionsList: $('historySessionsList'),
  historyDetailPanel:  $('historyDetailPanel'),
  // Export buttons
  exportBtns:        $$('.btn-export'),
  // Modal
  modalOverlay:      $('modalOverlay'),
  modalTitle:        $('modalTitle'),
  modalBody:         $('modalBody'),
  // Toast
  toastContainer:    $('toastContainer'),
};

/* ═══════════════════════════════════════════════════════════
   NAVIGATION / VIEW MANAGEMENT
═══════════════════════════════════════════════════════════ */
const studyMode = createStudyMode();

function showDiscovery(discover) {
  $('discover').hidden = !discover;
  $('workspace').hidden = discover;
  $('backToChat').hidden = !State.videos.length && !State.messages.length;
}

function switchView(view) {
  State.currentView = view;
  $$('.nav-tab').forEach(tab => {
    const active = tab.dataset.view === view;
    tab.classList.toggle('active', active);
    if (active) tab.setAttribute('aria-current', 'page');
    else tab.removeAttribute('aria-current');
  });
  $$('.view').forEach(panel => panel.classList.toggle('active', panel.id === 'view' + capitalize(view)));
  if (view === 'chat') showDiscovery(!State.videos.length && !State.messages.length);
  if (view === 'history') renderHistorySessions();
  if (view === 'bookmarks') renderBookmarks();
  window.scrollTo(0, 0);
}

els.navTabs.addEventListener('click', event => {
  const tab = event.target.closest('.nav-tab');
  if (tab) switchView(tab.dataset.view);
});

$('brand').addEventListener('click', () => {
  switchView('chat');
  showDiscovery(true);
});
$('helpBtn').addEventListener('click', () => $('helpDialog').showModal());
$('backToChat').addEventListener('click', () => switchView('chat'));
$('addSource').addEventListener('click', () => {
  showDiscovery(true);
  window.scrollTo(0, 0);
  els.videoUrlInput.focus();
});

function sessionBusy() {
  if (!videoImportPending && !State.isLoading && !loadingSession) return false;
  toast('Wait for the current request to finish.', 'info');
  return true;
}

// Sessions start locally. The first video import creates a database session.
let loadingSession = false;
const sessionDrafts = new Map();

function displaySession(session) {
  if (State.currentSession.id) {
    sessionDrafts.set(State.currentSession.id, { bookmarks: State.bookmarks, notes: State.notes });
  }
  const drafts = sessionDrafts.get(session.id);
  State.currentSession = { id: session.id, name: session.name };
  State.videos = session.videos || [];
  State.messages = session.messages || [];
  State.bookmarks = drafts?.bookmarks ?? session.bookmarks ?? [];
  State.notes = drafts?.notes ?? session.notes ?? [];
  const bookmarked = new Set(State.bookmarks.map(bookmark => bookmark.messageId));
  State.messages.forEach(message => { message.bookmarked = bookmarked.has(message.id); });
  State.activeNote = null;
  State.chatTarget = 'all';
  studyMode.reset();

  els.chatInput.value = '';
  els.noteTitleInput.value = '';
  els.noteEditorBody.replaceChildren();
  els.bookmarkTitle.value = '';
  els.bookmarkNote.value = '';
  autoResizeTextarea(els.chatInput);
  clearSearch();
  updateSessionLabel();
  renderVideoList();
  renderChatMessages();
  renderBookmarks();
  updateBookmarkBadge();
  renderNotesList();
  if (State.notes.length) loadNoteInEditor(State.notes[0].id);
  switchView('chat');
}

els.newSessionBtn.addEventListener('click', async () => {
  if (sessionBusy()) return;
  if (State.messages.length || State.videos.length || State.notes.length || State.bookmarks.length) {
    const confirmed = await confirm_modal('Start a new session?', 'This clears the current workspace. You can reopen saved conversations from History.');
    if (!confirmed) return;
  }
  displaySession({ id: null, name: 'New session' });
  els.videoUrlInput.focus();
  toast('New session started', 'success');
});

els.saveSessionBtn.addEventListener('click', async () => {
  if (sessionBusy()) return;
  try {
    await API.saveSession(State.currentSession.id);
    toast('Session saved', 'success');
  } catch {
    toast('Failed to save session', 'error');
  }
});

async function resumeSession(id) {
  if (sessionBusy()) return;
  loadingSession = true;
  setStatus('Opening session…', 'loading');
  try {
    const session = await API.loadSession(id);
    if (!session) throw new Error('Missing session');
    displaySession(session);
  } catch {
    toast('Failed to load session', 'error');
  } finally {
    loadingSession = false;
    setStatus('Ready');
  }
}

function updateSessionLabel() {
  els.activeSessionLabel.textContent = State.currentSession.name?.replace(/^Session: /, '') || 'New session';
}

// Video discovery
const featuredVideos = [
  ['GfO-3Oir-qM', 'Our Planet | One Planet', 'Netflix', '49:28'],
  ['aircAruvnKk', 'But what is a neural network?', '3Blue1Brown', '18:40'],
  ['arj7oStGLkU', 'Inside the Mind of a Master Procrastinator', 'TED', '14:04'],
  ['WPPPFqsECz0', 'An Antidote to Dissatisfaction', 'Kurzgesagt – In a Nutshell', '10:01'],
  ['uD4izuDMUQA', 'Timelapse of the Future: A Journey to the End of Time', 'melodysheep', '29:21'],
  ['5sLYAQS9sWQ', 'How Large Language Models Work', 'IBM Technology', '5:34'],
  ['1AElONvi9WQ', "Why Blue Whales Don’t Get Cancer", 'Kurzgesagt – In a Nutshell', '7:07'],
  ['5MgBikgcWnY', 'The first 20 hours — how to learn anything', 'TEDx Talks', '19:27'],
].map(([videoId, title, channel, duration]) => ({
  videoId, title, channel, duration,
  url: 'https://www.youtube.com/watch?v=' + videoId,
  thumb: 'https://i.ytimg.com/vi/' + videoId + '/mqdefault.jpg',
}));

let featuredIndex = 0;
let searchVersion = 0;
let videoImportPending = false;

function renderFeatured() {
  const videos = featuredVideos.slice(featuredIndex).concat(featuredVideos.slice(0, featuredIndex));
  els.youtubeSearchResults.replaceChildren(...videos.slice(0, 4).map(createYouTubeResult));
}

function moveCarousel(direction) {
  const step = window.matchMedia('(max-width: 760px)').matches ? 2 : 4;
  featuredIndex = (featuredIndex + direction * step + featuredVideos.length) % featuredVideos.length;
  renderFeatured();
}

$('prevVideos').addEventListener('click', () => moveCarousel(-1));
$('nextVideos').addEventListener('click', () => moveCarousel(1));

function setFiltersOpen(open) {
  $('filterBtn').setAttribute('aria-expanded', String(open));
  $('searchFilters').hidden = !open;
}

$('filterBtn').addEventListener('click', () => setFiltersOpen($('searchFilters').hidden));
els.youtubeSearchForm.elements.captions.addEventListener('change', event => {
  $('filterBtn').classList.toggle('selected', event.target.checked);
  setFiltersOpen(false);
  els.videoUrlInput.focus();
});
document.addEventListener('click', event => {
  if (!event.target.closest('#filterBtn, #searchFilters')) setFiltersOpen(false);
  if (!event.target.closest('#exportMenu')) $('exportMenu').open = false;
});
document.addEventListener('keydown', event => {
  if (event.key === 'Escape') {
    setFiltersOpen(false);
    $('exportMenu').open = false;
  }
});

function isLink(query) {
  return /^(?:https?:\/\/)?(?:www\.|m\.|music\.)?(?:youtube\.com|youtu\.be)\//i.test(query);
}

function updateSearchAction() {
  const link = isLink(els.videoUrlInput.value.trim());
  els.addVideoBtn.querySelector('span').textContent = link ? 'Add video' : 'Search';
  els.addVideoBtn.querySelector('i').className = link ? 'icon-plus' : 'icon-search';
  $('filterBtn').hidden = link;
  if (link) setFiltersOpen(false);
}

function clearSearch() {
  searchVersion++;
  els.youtubeSearchForm.removeAttribute('aria-busy');
  els.videoUrlInput.value = '';
  updateSearchAction();
  $('clearSearch').hidden = true;
  $('carouselActions').hidden = false;
  $('shelfTitle').textContent = 'Explore videos';
  els.youtubeSearchStatus.textContent = '';
  renderFeatured();
}

$('clearSearch').addEventListener('click', () => {
  clearSearch();
  els.videoUrlInput.focus();
});
els.videoUrlInput.addEventListener('input', updateSearchAction);
els.youtubeSearchForm.addEventListener('submit', async event => {
  event.preventDefault();
  const query = els.videoUrlInput.value.trim();
  if (!query) return;
  setFiltersOpen(false);
  if (isLink(query)) {
    await addVideo(query);
    return;
  }
  if (query.length > 120) {
    toast('Use a search of 120 characters or fewer.', 'warning');
    return;
  }
  if (els.youtubeSearchForm.getAttribute('aria-busy') === 'true') return;
  const version = ++searchVersion;
  $('carouselActions').hidden = true;
  $('clearSearch').hidden = false;
  $('shelfTitle').textContent = 'Search results';
  els.youtubeSearchForm.setAttribute('aria-busy', 'true');
  els.youtubeSearchResults.replaceChildren();
  els.youtubeSearchStatus.textContent = 'Searching YouTube…';
  try {
    const videos = await API.searchYouTube(query, els.youtubeSearchForm.elements.captions.checked);
    if (version !== searchVersion) return;
    els.youtubeSearchStatus.textContent = videos.length ? '' : 'No videos found. Try a different search.';
    els.youtubeSearchResults.replaceChildren(...videos.map(createYouTubeResult));
  } catch (error) {
    if (version === searchVersion) els.youtubeSearchStatus.textContent = error.message;
  } finally {
    if (version === searchVersion) els.youtubeSearchForm.removeAttribute('aria-busy');
  }
});

function createYouTubeResult(video) {
  const item = document.createElement('li');
  item.className = 'video-card';
  const add = document.createElement('button');
  add.className = 'video-cover';
  add.setAttribute('aria-label', 'Add to chat: ' + video.title);
  const frame = document.createElement('span');
  frame.className = 'cover-image';
  const thumbnail = document.createElement('img');
  thumbnail.src = video.thumb;
  thumbnail.alt = '';
  thumbnail.addEventListener('error', () => thumbnail.remove());
  frame.append(thumbnail);
  if (video.duration) {
    const duration = document.createElement('span');
    duration.className = 'duration';
    duration.textContent = video.duration;
    frame.append(duration);
  }
  const overlay = document.createElement('span');
  overlay.className = 'cover-action';
  overlay.innerHTML = '<i class="icon-message-circle-plus"></i> Add to chat';
  frame.append(overlay);
  const title = document.createElement('span');
  title.className = 'cover-title';
  title.textContent = video.title;
  add.append(frame, title);
  add.addEventListener('click', () => addVideo(video.url, video));
  const channel = document.createElement('a');
  channel.className = 'channel';
  channel.href = video.url;
  channel.target = '_blank';
  channel.rel = 'noopener';
  channel.title = 'Watch on YouTube';
  channel.textContent = video.channel || 'YouTube';
  const icon = document.createElement('i');
  icon.className = 'icon-arrow-up-right';
  channel.append(icon);
  item.append(add, channel);
  return item;
}

async function addVideo(url, item) {
  if (sessionBusy()) return;
  if (!/^https?:\/\//i.test(url)) url = 'https://' + url;
  const parsed = new URL(url);
  const id = parsed.hostname.endsWith('youtu.be') ? parsed.pathname.slice(1)
    : parsed.searchParams.get('v') || parsed.pathname.split('/')[2];
  if (!/^[\w-]{11}$/.test(id || '')) {
    toast('Paste a link to a YouTube video.', 'warning');
    return;
  }
  if (State.videos.some(video => video.videoId === id)) {
    toast('This video is already in your chat.', 'info');
    switchView('chat');
    return;
  }
  await importSource(() => API.addVideo('https://www.youtube.com/watch?v=' + id), item);
}

$('uploadPdfBtn').addEventListener('click', () => $('pdfUpload').showModal());
$('pickPdf').addEventListener('click', () => $('pdfFile').click());
$('pdfFile').addEventListener('change', async event => {
  const [file] = event.target.files;
  event.target.value = '';
  if (!file) return;
  $('pdfUpload').close();
  if (sessionBusy()) return;
  if (file.size > 10 * 1024 * 1024) return toast('Choose a PDF up to 10 MB.', 'warning');
  await importSource(async () => {
    const form = new FormData();
    form.append('file', file);
    if (State.currentSession.id) form.append('session_id', State.currentSession.id);
    const response = await fetch('/api/pdf', { method: 'POST', body: form });
    const data = await response.json();
    if (!response.ok) throw new Error(typeof data.detail === 'string' ? data.detail : 'Failed to upload PDF.');
    return data;
  });
});

document.addEventListener('click', async event => {
  const button = event.target.closest('button[data-pdf]');
  if (!button) return;
  const session = State.currentSession.id;
  try {
    const response = await fetch('/api/session/' + session + '/pdf/' + encodeURIComponent(button.dataset.pdf));
    if (!response.ok) throw new Error();
    const data = await response.json();
    if (session !== State.currentSession.id) return;
    $('pdfTitle').textContent = data.title;
    $('pdfPages').innerHTML = Object.entries(data.pages).map(([number, chunks]) =>
      `<article id="pdf-page-${number}"><h4>Page ${number}</h4><p>${escapeHtml(chunks.join(' '))}</p></article>`
    ).join('');
    $('pdfReader').showModal();
    $('pdfPages').scrollTop = 0;
    if (button.dataset.page) $('pdf-page-' + button.dataset.page)?.scrollIntoView({block:'start'});
  } catch {
    toast('Could not open the PDF text in this session.', 'error');
  }
});

async function importSource(load, item) {
  videoImportPending = true;
  els.addVideoBtn.disabled = true;
  $('uploadPdfBtn').disabled = true;
  setStatus('Adding source…', 'loading');
  try {
    const video = await load();
    if (State.videos.some(source => source.id === video.id)) {
      toast('This source is already in your session.', 'info');
      switchView('chat');
      return;
    }
    if (video.sessionId) State.currentSession.id = video.sessionId;
    if (item && video.title.startsWith('YouTube Video (')) video.title = item.title;
    if (!video.channel && item) video.channel = item.channel;
    State.videos.push(video);
    State.chatTarget = "all";
    if (video.sessionName) State.currentSession.name = video.sessionName;
    if (State.videos.length === 1) State.currentSession.name = video.title;
    updateSessionLabel();
    studyMode.reset(video.id);
    renderVideoList();
    if (!State.messages.length) renderChatMessages();
    if (isLink(els.videoUrlInput.value.trim())) clearSearch();
    switchView('chat');
    els.chatInput.focus();
  } catch (error) {
    toast(error.message, 'error');
  } finally {
    videoImportPending = false;
    $('uploadPdfBtn').disabled = false;
    els.addVideoBtn.disabled = false;
    setStatus('Ready');
  }
}

async function removeVideo(id) {
  const video = State.videos.find(item => item.id === id);
  if (!video || sessionBusy()) return;
  if (!await confirm_modal('Remove source?', 'Remove “' + video.title + '” from this session?')) return;
  try {
    await API.removeVideo(id);
    State.videos = State.videos.filter(item => item.id !== id);
    if (State.chatTarget === id) State.chatTarget = 'all';
    studyMode.reset();
    if (!State.messages.length) renderChatMessages();
    renderVideoList();
    if (!State.videos.length) showDiscovery(true);
    toast('Source removed', 'info');
  } catch {
    toast('Failed to remove source', 'error');
  }
}

function renderVideoList() {
  els.videoList.innerHTML = State.videos.map(video => `
    <div class="video-item">
      ${video.kind === 'pdf' ? '<span class="pdf-icon">PDF</span>' :
        `<img src="https://i.ytimg.com/vi/${encodeURIComponent(video.videoId)}/mqdefault.jpg" alt="" />`}
      <div class="video-info">
        ${video.kind === 'pdf' ?
          `<button class="video-title" data-pdf="${escapeHtml(video.videoId)}">${escapeHtml(video.title)}</button>` :
          `<a class="video-title" target="_blank" rel="noopener"
             href="https://www.youtube.com/watch?v=${encodeURIComponent(video.videoId)}">${escapeHtml(video.title)}</a>`}
        <div class="video-meta">${escapeHtml(video.channel || '')}</div>
      </div>
      <button class="icon-btn video-remove-btn" data-id="${escapeHtml(video.id)}" aria-label="Remove ${escapeHtml(video.title)}">
        <i class="icon-x"></i>
      </button>
    </div>`).join('') || '<p class="empty">Add a source to continue chatting.</p>';
  els.chatTarget.replaceChildren(new Option('All sources', 'all'),
    ...State.videos.map(video => new Option(video.title, video.id)));
  els.chatTarget.value = State.chatTarget;
  syncVideoSelects();
}

els.videoList.addEventListener('click', event => {
  const button = event.target.closest('.video-remove-btn');
  if (button) removeVideo(button.dataset.id);
});

els.chatTarget.addEventListener('change', () => {
  State.chatTarget = els.chatTarget.value;
  if (State.chatTarget !== 'all') studyMode.reset(State.chatTarget);
});

function renderChatMessages() {
  const container = els.chatMessages;

  if (State.messages.length === 0) {
    container.innerHTML = '';
    const welcome = document.createElement('div');
    welcome.className = 'chat-welcome';
    welcome.id = 'chatWelcome';
    welcome.innerHTML = `
      <div class="welcome-icon"><i class="icon-sparkles"></i></div>
      <h2>What would you like to know?</h2>
      <div class="welcome-suggestions">
        <button class="suggestion-chip" data-prompt="Summarize the main ideas in the selected sources.">
          <i class="icon-list"></i> Summarize
        </button>
        <button class="suggestion-chip" data-prompt="What are the key topics covered?">
          <i class="icon-tags"></i> Key topics
        </button>
        <button class="suggestion-chip" id="startStudy"><i class="icon-graduation-cap"></i> Create study set</button>
        ${State.videos.length > 1 ? `<button class="suggestion-chip" data-prompt="Compare the main ideas across all sources.">
          <i class="icon-git-compare"></i> Compare ideas
        </button>` : ''}
      </div>`;
    container.appendChild(welcome);
    $('startStudy').addEventListener('click', () => studyMode.open('notes'));
    attachSuggestionChips();
    return;
  }

  container.innerHTML = State.messages.map(renderMessageHTML).join('');
  attachMessageActions();
  scrollToBottom();
}

function renderMessageHTML(msg) {
  const isUser = msg.role === 'user';
  const time = formatTime(msg.timestamp);
  const videoTag = msg.videoTarget && msg.videoTarget !== 'all'
    ? State.videos.find(v => v.id === msg.videoTarget)?.title?.split(':')[0]
    : null;

  return `
    <div class="message ${isUser ? 'user-message' : 'ai-message'}" data-id="${msg.id}">
      <div class="message-avatar">
        <i class="icon-${isUser ? 'user' : 'sparkles'}"></i>
      </div>
      <div class="message-body">
        <div class="message-meta">
          <span class="message-sender">${isUser ? 'You' : 'VidMind AI'}</span>
          <span class="message-time">${time}</span>
          ${videoTag ? `<span class="message-video-tag"><i class="icon-book-open"></i> ${escapeHtml(videoTag)}</span>` : ''}
        </div>
        <div class="message-bubble">
          ${isUser ? `<p>${escapeHtml(msg.content)}</p>` : msg.content}
        </div>
        ${msg.sources?.length ? `<div class="source-links">${msg.sources.map(source =>
          videoSourceLink(source.videoId, source.start, source.title, source.page)
        ).join('')}</div>` : ''}
        ${!isUser ? `
          <div class="message-actions">
            <button class="msg-action-btn bookmark-btn ${msg.bookmarked ? 'bookmarked' : ''}" data-id="${msg.id}">
              <i class="icon-bookmark"></i>
              ${msg.bookmarked ? 'Bookmarked' : 'Bookmark'}
            </button>
            <button class="msg-action-btn copy-btn" data-id="${msg.id}">
              <i class="icon-copy"></i> Copy
            </button>
          </div>
        ` : ''}
      </div>
    </div>`;
}

function appendMessage(msg) {
  // Remove welcome screen if present
  const welcome = document.getElementById('chatWelcome');
  if (welcome) welcome.remove();

  const div = document.createElement('div');
  div.innerHTML = renderMessageHTML(msg);
  const node = div.firstElementChild;
  els.chatMessages.appendChild(node);
  attachMessageActionsTo(node);
  scrollToBottom();
}

function attachSuggestionChips() {
  document.querySelectorAll('.suggestion-chip[data-prompt]').forEach(chip => {
    chip.addEventListener('click', () => {
      els.chatInput.value = chip.dataset.prompt;
      els.chatInput.focus();
      autoResizeTextarea(els.chatInput);
    });
  });
}

function attachMessageActions() {
  els.chatMessages.querySelectorAll('.message').forEach(node => attachMessageActionsTo(node));
}

function attachMessageActionsTo(node) {
  node.querySelector('.bookmark-btn')?.addEventListener('click', e => {
    const id = e.currentTarget.dataset.id;
    quickBookmark(id);
  });
  node.querySelector('.copy-btn')?.addEventListener('click', async e => {
    const id = e.currentTarget.dataset.id;
    const msg = State.messages.find(m => m.id === id);
    if (!msg) return;
    try {
      await navigator.clipboard.writeText(messageText(msg));
      toast('Copied to clipboard', 'success');
    } catch {
      toast('Could not copy to the clipboard.', 'error');
    }
  });
}

function quickBookmark(messageId) {
  const msg = State.messages.find(m => m.id === messageId);
  if (!msg) return;

  msg.bookmarked = !msg.bookmarked;
  const btn = els.chatMessages.querySelector(`.bookmark-btn[data-id="${messageId}"]`);
  if (btn) {
    btn.classList.toggle('bookmarked', msg.bookmarked);
    btn.innerHTML = `<i class="icon-bookmark"></i> ${msg.bookmarked ? 'Bookmarked' : 'Bookmark'}`;
  }

  if (msg.bookmarked) {
    const bk = {
      id: `bk_${Date.now()}`,
      messageId,
      title: `AI Response — ${formatTime(msg.timestamp)}`,
      note: messageText(msg).substring(0, 300),
      videoId: msg.videoTarget,
      createdAt: new Date(),
    };
    State.bookmarks.push(bk);
    updateBookmarkBadge();
    toast('Message bookmarked', 'success');
  } else {
    State.bookmarks = State.bookmarks.filter(bookmark => bookmark.messageId !== messageId);
    updateBookmarkBadge();
    toast('Bookmark removed', 'info');
  }
}

async function sendMessage() {
  const text = els.chatInput.value.trim();
  if (!text || sessionBusy()) return;

  if (State.videos.length === 0) {
    toast('Add at least one source before chatting', 'warning');
    return;
  }

  // Add user message
  const userMsg = {
    id: `m_${Date.now()}`,
    role: 'user',
    content: text,
    timestamp: new Date(),
    videoTarget: State.chatTarget,
  };
  State.messages.push(userMsg);
  appendMessage(userMsg);

  // Clear input
  els.chatInput.value = '';
  autoResizeTextarea(els.chatInput);

  // Show typing
  State.isLoading = true;
  els.sendBtn.disabled = true;
  els.typingIndicator.hidden = false;
  scrollToBottom();

  try {
    const aiResponse = await API.sendMessage(text, userMsg.videoTarget);
    const aiMsg = { ...aiResponse, bookmarked: false };
    State.messages.push(aiMsg);
    appendMessage(aiMsg);
  } catch (err) {
    toast(err.message, 'error');
  } finally {
    els.typingIndicator.hidden = true;
    State.isLoading = false;
    els.sendBtn.disabled = false;
  }
}

els.sendBtn.addEventListener('click', sendMessage);
els.chatInput.addEventListener('keydown', e => {
  if (e.key === 'Enter' && !e.shiftKey) {
    e.preventDefault();
    sendMessage();
  }
});
els.chatInput.addEventListener('input', () => autoResizeTextarea(els.chatInput));

/* ═══════════════════════════════════════════════════════════
   BOOKMARKS
═══════════════════════════════════════════════════════════ */
function renderBookmarks() {
  const container = els.bookmarksList;
  if (State.bookmarks.length === 0) {
    container.innerHTML = `<div class="bookmarks-empty">
      <i class="icon-bookmark"></i>
      <p>No bookmarks yet. Bookmark AI responses from the chat or add custom ones here.</p>
    </div>`;
    return;
  }

  container.innerHTML = State.bookmarks.map(bk => {
    const video = State.videos.find(v => v.id === bk.videoId);
    return `
      <div class="bookmark-card" data-id="${bk.id}">
        <div class="bookmark-card-header">
          <div class="bookmark-card-title">${escapeHtml(bk.title)}</div>
          <button class="bookmark-delete-btn" data-id="${bk.id}" title="Delete bookmark">
            <i class="icon-trash-2"></i>
          </button>
        </div>
        ${bk.note ? `<div class="bookmark-note">${escapeHtml(bk.note)}</div>` : ''}
        ${video ? `<span class="bookmark-video-tag"><i class="icon-book-open"></i> ${escapeHtml(video.title.substring(0, 30))}</span>` : ''}
        <div class="bookmark-time">${formatDate(bk.createdAt)}</div>
      </div>
    `;
  }).join('');

  container.querySelectorAll('.bookmark-delete-btn').forEach(btn => {
    btn.addEventListener('click', async e => {
      const id = e.currentTarget.dataset.id;
      const confirmed = await confirm_modal('Delete Bookmark', 'Are you sure you want to delete this bookmark?');
      if (confirmed) {
        const bookmark = State.bookmarks.find(item => item.id === id);
        const message = State.messages.find(item => item.id === bookmark?.messageId);
        if (message) {
          message.bookmarked = false;
          renderChatMessages();
        }
        State.bookmarks = State.bookmarks.filter(b => b.id !== id);
        renderBookmarks();
        updateBookmarkBadge();
        toast('Bookmark deleted', 'info');
      }
    });
  });
}

els.addBookmarkBtn.addEventListener('click', () => {
  const title = els.bookmarkTitle.value.trim();
  const note  = els.bookmarkNote.value.trim();
  if (!title) { toast('Please enter a bookmark title', 'warning'); return; }

  const bk = {
    id: `bk_${Date.now()}`,
    title,
    note,
    videoId: els.bookmarkVideo.value || null,
    createdAt: new Date(),
  };
  State.bookmarks.push(bk);
  els.bookmarkTitle.value = '';
  els.bookmarkNote.value = '';
  els.bookmarkVideo.value = '';
  renderBookmarks();
  updateBookmarkBadge();
  toast('Bookmark saved', 'success');
});

function updateBookmarkBadge() {
  const count = State.bookmarks.length;
  els.bookmarkBadge.textContent = count || '';
}

/* ═══════════════════════════════════════════════════════════
   NOTES
═══════════════════════════════════════════════════════════ */
function renderNotesList() {
  const list = els.notesList;
  if (State.notes.length === 0) {
    list.innerHTML = '<p class="empty">No notes yet</p>';
    return;
  }
  list.innerHTML = State.notes.map(n => `
    <button class="note-list-item ${State.activeNote?.id === n.id ? 'active' : ''}" data-id="${n.id}">
      <div class="note-list-title">${escapeHtml(n.title || 'Untitled Note')}</div>
      <div class="note-list-meta">${formatDate(n.updatedAt)}</div>
    </button>
  `).join('');
  list.querySelectorAll('.note-list-item').forEach(item => {
    item.addEventListener('click', () => loadNoteInEditor(item.dataset.id));
  });
}

function loadNoteInEditor(id) {
  const note = State.notes.find(n => n.id === id);
  if (!note) return;
  State.activeNote = note;
  els.noteTitleInput.value = note.title;
  els.noteEditorBody.innerHTML = note.content;
  els.noteVideoSelect.value = note.videoId || '';
  renderNotesList();
}

els.newNoteBtn.addEventListener('click', () => {
  const note = {
    id: `n_${Date.now()}`,
    title: 'New Note',
    content: '',
    videoId: null,
    updatedAt: new Date(),
  };
  State.notes.unshift(note);
  loadNoteInEditor(note.id);
  renderNotesList();
  els.noteTitleInput.focus();
  els.noteTitleInput.select();
});

els.saveNoteBtn.addEventListener('click', () => {
  if (!State.activeNote) {
    if (!els.noteTitleInput.value.trim() && !els.noteEditorBody.textContent.trim()) {
      toast('Add a title or some text first.', 'info');
      return;
    }
    State.activeNote = { id: 'n_' + Date.now() };
    State.notes.unshift(State.activeNote);
  }
  const note = State.activeNote;
  if (!note) return;
  note.title   = els.noteTitleInput.value.trim() || 'Untitled Note';
  note.content = els.noteEditorBody.innerHTML;
  note.videoId = els.noteVideoSelect.value || null;
  note.updatedAt = new Date();
  renderNotesList();
  toast('Note saved', 'success');
});

els.deleteNoteBtn.addEventListener('click', async () => {
  if (!State.activeNote) return toast('Select a note first.', 'info');
  const confirmed = await confirm_modal('Delete Note', 'Are you sure you want to delete this note?');
  if (!confirmed) return;
  State.notes = State.notes.filter(n => n.id !== State.activeNote.id);
  State.activeNote = null;
  els.noteTitleInput.value = '';
  els.noteEditorBody.innerHTML = '';
  renderNotesList();
  toast('Note deleted', 'info');
});

// Note toolbar
document.querySelectorAll('.toolbar-btn').forEach(btn => {
  btn.addEventListener('click', e => {
    e.preventDefault();
    const cmd = btn.dataset.cmd;
    if (cmd.includes('|')) {
      const [command, value] = cmd.split('|');
      document.execCommand(command, false, value);
    } else {
      document.execCommand(cmd, false, null);
    }
    els.noteEditorBody.focus();
  });
});

/* ═══════════════════════════════════════════════════════════
   HISTORY
═══════════════════════════════════════════════════════════ */
async function renderHistorySessions() {
  els.historySessionsList.innerHTML = '<p class="empty">Loading sessions…</p>';
  els.historyDetailPanel.replaceChildren();
  try {
    State.sessions = await API.getSessionHistory();
    filterSessions();
  } catch {
    els.historySessionsList.innerHTML = '<p class="empty">Could not load sessions.</p>';
  }
}

function filterSessions() {
  const query = els.historySearch.value.trim().toLowerCase();
  const sessions = State.sessions.filter(session =>
    session.name.toLowerCase().includes(query) ||
    session.messages.some(message => message.content.toLowerCase().includes(query))
  );
  const list = els.historySessionsList;
  list.innerHTML = sessions.map(session => `
    <button class="history-session-item">
      <span class="history-session-name">${escapeHtml(session.name)}</span>
      <span class="history-session-meta">${formatDate(session.createdAt)} · ${session.messageCount} ${session.messageCount === 1 ? 'message' : 'messages'}</span>
    </button>
  `).join('') || '<p class="empty">No sessions found</p>';
  els.historyDetailPanel.replaceChildren();
  list.querySelectorAll('.history-session-item').forEach((item, index) => {
    item.addEventListener('click', () => {
      list.querySelector('.active')?.classList.remove('active');
      item.classList.add('active');
      renderHistoryDetail(sessions[index]);
    });
  });
  list.firstElementChild?.click();
}

els.historySearch.addEventListener('input', filterSessions);

function renderHistoryDetail(session) {
  const panel = els.historyDetailPanel;
  const header = document.createElement('div');
  header.className = 'panel-bar';
  const name = document.createElement('h3');
  name.textContent = session.name;
  const resume = document.createElement('button');
  resume.className = 'btn-dark';
  resume.textContent = 'Resume chat';
  resume.addEventListener('click', () => resumeSession(session.id));
  header.append(name, resume);
  const messages = document.createElement('div');
  messages.innerHTML = session.messages.map(msg => `
    <div class="history-message">
      <div class="history-msg-header">
        <strong>${msg.role === 'user' ? 'You' : 'VidMind AI'}</strong>
        <span>${formatTime(msg.timestamp)}</span>
      </div>
      <div class="history-msg-text">${escapeHtml(messageText(msg))}</div>
    </div>
  `).join('') || '<p class="empty">No messages in this session</p>';
  panel.replaceChildren(header, messages);
  panel.scrollTop = 0;
}

els.exportBtns.forEach(btn => {
  btn.addEventListener('click', async () => {
    $('exportMenu').open = false;
    const format = btn.dataset.format;
    setStatus(`Exporting ${format}…`, 'loading');
    try {
      if (format === 'markdown') {
        const md = generateMarkdownExport();
        downloadBlob(md, 'text/markdown', 'vidmind-chat.md');
      } else if (format === 'text') {
        const txt = generateTextExport();
        downloadBlob(txt, 'text/plain', 'vidmind-chat.txt');
      } else if (format === 'pdf') {
        toast('Generating PDF...', 'info');
        const blob = await API.exportChat('pdf');
        downloadBlob(blob, 'application/pdf', 'vidmind-chat.pdf');
      }
      toast(`Exported as ${format.toUpperCase()}`, 'success');
    } catch (err) {
      toast('Export failed', 'error');
    } finally {
      setStatus('Ready');
    }
  });
});

function generateMarkdownExport() {
  const lines = [`# VidMind Chat Export\n`, `**Session:** ${State.currentSession.name}\n`, `**Date:** ${new Date().toLocaleDateString()}\n\n---\n`];
  State.messages.forEach(msg => {
    lines.push(`### ${msg.role === 'user' ? '👤 You' : '🤖 VidMind AI'}`);
    lines.push(`*${formatTime(msg.timestamp)}*\n`);
    lines.push(messageText(msg) + '\n\n---\n');
  });
  return lines.join('\n');
}

function generateTextExport() {
  return State.messages.map(msg => {
    const sender = msg.role === 'user' ? 'You' : 'VidMind AI';
    return `[${formatTime(msg.timestamp)}] ${sender}:\n${messageText(msg)}\n`;
  }).join('\n---\n\n');
}

function downloadBlob(content, type, filename) {
  const blob = new Blob([content], { type });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url; a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

/* ═══════════════════════════════════════════════════════════
   SYNC: VIDEO SELECTS
═══════════════════════════════════════════════════════════ */
function syncVideoSelects() {
  const options = `<option value="">— None —</option>` +
    State.videos.map(v => `<option value="${v.id}">${escapeHtml(v.title)}</option>`).join('');
  els.bookmarkVideo.innerHTML = options;
  els.noteVideoSelect.innerHTML = `<option value="">— No source linked —</option>` +
    State.videos.map(v => `<option value="${v.id}">${escapeHtml(v.title)}</option>`).join('');
}

/* ═══════════════════════════════════════════════════════════
   TOAST NOTIFICATIONS
═══════════════════════════════════════════════════════════ */
const TOAST_ICONS = {
  success: 'icon-circle-check',
  error: 'icon-circle-x',
  info: 'icon-info',
  warning: 'icon-triangle-alert',
};

function toast(message, type = 'info', duration = 3500) {
  const el = document.createElement('div');
  el.className = `toast ${type}`;
  el.innerHTML = `<i class="toast-icon ${TOAST_ICONS[type]}"></i><span>${escapeHtml(message)}</span>`;
  els.toastContainer.replaceChildren(el);
  setTimeout(() => {
    el.classList.add('exit');
    setTimeout(() => el.remove(), 350);
  }, duration);
}

/* ═══════════════════════════════════════════════════════════
   CONFIRM MODAL
═══════════════════════════════════════════════════════════ */
function confirm_modal(title, body) {
  els.modalTitle.textContent = title;
  els.modalBody.textContent = body;
  els.modalOverlay.returnValue = '';
  els.modalOverlay.showModal();
  return new Promise(resolve => {
    els.modalOverlay.addEventListener('close', () => resolve(els.modalOverlay.returnValue === 'confirm'), { once: true });
  });
}

function setStatus(text, type = 'success') {
  els.statusText.textContent = text;
  $('progress').hidden = type !== 'loading';
}

function messageText(message) {
  if (message.role === 'user') return message.content;
  const template = document.createElement('template');
  template.innerHTML = message.content;
  template.content.querySelectorAll('p,li,br,div,h1,h2,h3,pre').forEach(block => block.after('\n'));
  return template.content.textContent.trim();
}

function escapeHtml(str = '') {
  return String(str)
    .replace(/&/g,'&amp;').replace(/</g,'&lt;')
    .replace(/>/g,'&gt;').replace(/"/g,'&quot;');
}

function capitalize(s) {
  return s.charAt(0).toUpperCase() + s.slice(1);
}

function formatTime(date) {
  if (!date) return '';
  const d = date instanceof Date ? date : new Date(date);
  return d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
}

function formatDate(date) {
  if (!date) return '';
  const d = date instanceof Date ? date : new Date(date);
  return d.toLocaleDateString([], { month: 'short', day: 'numeric', year: 'numeric' });
}

function autoResizeTextarea(el) {
  el.style.height = 'auto';
  el.style.height = Math.min(el.scrollHeight, 160) + 'px';
}

function scrollToBottom() {
  requestAnimationFrame(() => {
    els.chatMessages.scrollTop = els.chatMessages.scrollHeight;
  });
}

/* ═══════════════════════════════════════════════════════════
   INIT
═══════════════════════════════════════════════════════════ */
function init() {
  const mobileSearch = window.matchMedia('(max-width: 480px)');
  const updatePlaceholder = () => {
    els.videoUrlInput.placeholder = mobileSearch.matches
      ? 'Search or paste link'
      : 'Search YouTube or paste a video link';
  };
  mobileSearch.addEventListener('change', updatePlaceholder);
  updatePlaceholder();
  renderFeatured();
  renderBookmarks();
  renderNotesList();
  document.addEventListener('keydown', event => {
    if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'k' && !document.querySelector('dialog[open]')) {
      event.preventDefault();
      if (State.currentView !== 'chat') switchView('chat');
      if ($('discover').hidden) {
        studyMode.open('chat');
        els.chatInput.focus();
      } else {
        els.videoUrlInput.focus();
      }
    }
  });
}

init();
