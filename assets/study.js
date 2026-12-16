'use strict';

function videoSourceLink(videoId, start, label = '', page = null) {
  if (videoId.startsWith('pdf-')) {
    const title = [page ? 'Page ' + page : 'PDF', label].filter(Boolean).join(' · ');
    return `<button class="study-source-link" data-pdf="${escapeHtml(videoId)}" data-page="${page || ''}">
      <i class="icon-book-open"></i><span>${escapeHtml(title)}</span></button>`;
  }
  const url = 'https://www.youtube.com/watch?v=' + encodeURIComponent(videoId);
  const timed = Number.isFinite(start);
  const time = timed ? Math.floor(start / 60) + ':' + String(start % 60).padStart(2, '0') : '';
  const title = [time, label].filter(Boolean).join(' · ') || 'Watch on YouTube';
  return `<a class="study-source-link" href="${url}${timed ? '&amp;t=' + start + 's' : ''}"
             target="_blank" rel="noopener" title="${escapeHtml(title)}">
    <i class="icon-youtube"></i><span>${escapeHtml(title)}</span>
  </a>`;
}

function createStudyMode() {
  const tabs = $('studyTabs');
  const panel = $('studyPanel');
  const content = $('studyContent');
  const picker = $('studyVideo');
  let tab = 'chat';
  let video;
  let lesson;
  let loading = '';
  let loadError = '';
  let version = 0;
  let cardIndex = 0;
  let flipped = false;
  let quizFeedback = false;

  function reset(selectedId) {
    version++;
    video = State.videos.find(item => item.id === selectedId) || State.videos[0];
    lesson = undefined;
    loading = '';
    loadError = '';
    cardIndex = 0;
    flipped = false;
    quizFeedback = false;
    picker.replaceChildren(...State.videos.map(item => new Option(item.title, item.id)));
    if (video) picker.value = video.id;
    $('studySource').hidden = State.videos.length < 2;
    content.replaceChildren();
    content.removeAttribute('aria-busy');
    open('chat');
  }

  function open(next) {
    tab = next;
    for (const button of tabs.querySelectorAll('button')) {
      button.setAttribute('aria-pressed', String(button.dataset.studyTab === tab));
    }
    const chat = tab === 'chat';
    $('chatPanel').hidden = !chat;
    panel.hidden = chat;
    $('workspace').classList.toggle('studying', !chat);
    $('saveSessionBtn').hidden = !chat;
    $('exportMenu').hidden = !chat;
    $('exportMenu').open = false;
    if (chat) return;
    if (video && lesson === undefined && !loading && !loadError) {
      requestStudy('load');
    } else {
      render();
    }
    content.scrollTop = 0;
  }

  tabs.addEventListener('click', event => {
    const button = event.target.closest('button');
    if (button) open(button.dataset.studyTab);
  });

  picker.addEventListener('change', () => {
    const previousTab = tab;
    reset(picker.value);
    open(previousTab);
  });

  async function requestStudy(operation, action) {
    if (loading || !video) return;
    const requestedVersion = version;
    const path = '/api/session/' + State.currentSession.id + '/study/' + video.id;
    const saving = operation === 'progress';
    loading = operation;
    loadError = '';
    if (saving) {
      content.setAttribute('aria-busy', 'true');
      content.querySelectorAll('button').forEach(button => { button.disabled = true; });
    } else {
      render();
    }
    let stale = false;
    try {
      const response = await fetch(path + (saving ? '/progress' : ''), {
        method: operation === 'load' ? 'GET' : 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: saving ? JSON.stringify({ ...action, revision: lesson.revision }) : undefined,
      });
      const data = await response.json();
      if (requestedVersion !== version) return;
      if (!response.ok) {
        stale = response.status === 409;
        throw new Error(typeof data.detail === 'string' ? data.detail : 'Could not update the study set.');
      }
      lesson = data;
      if (!lesson) return;
      if (!saving) {
        const first = lesson.progress.ratings.findIndex(rating => !rating);
        cardIndex = first < 0 ? 0 : first;
      } else if (action.action === 'answer') {
        quizFeedback = true;
      } else if (action.action === 'retake') {
        quizFeedback = false;
      } else if (['known', 'review'].includes(action.action)) {
        flipped = false;
        cardIndex = nextCard();
      }
    } catch (error) {
      if (requestedVersion !== version) return;
      if (saving) {
        toast(stale ? error.message : 'Could not save progress. Reloading your last saved state.', 'error');
        stale = true;
      } else {
        loadError = error.message;
      }
    } finally {
      if (requestedVersion === version) {
        loading = '';
        content.removeAttribute('aria-busy');
        if (stale) {
          flipped = quizFeedback = false;
          lesson = undefined;
          requestStudy('load');
        } else {
          const scroll = content.scrollTop;
          render();
          content.scrollTop = tab === 'notes' && saving ? scroll : 0;
          if (tab === 'quiz' && action?.action === 'answer' && State.currentView === 'chat') {
            content.querySelector('[data-action="continue"]')?.scrollIntoView({ block: 'nearest' });
          }
        }
      }
    }
  }

  function nextCard() {
    const ratings = lesson.progress.ratings;
    for (const wanted of [null, 'review']) {
      for (let step = 1; step <= ratings.length; step++) {
        const index = (cardIndex + step) % ratings.length;
        if (ratings[index] === wanted) return index;
      }
    }
    return (cardIndex + 1) % ratings.length;
  }

  function button(action, label, style = 'btn-light', index = 0) {
    return `<button type="button" class="${style}" data-action="${action}" data-index="${index}">${label}</button>`;
  }

  function render() {
    let body;
    if (!video) {
      body = '<p class="empty">Add a source to start studying.</p>';
    } else if (loading && loading !== 'progress') {
      const text = loading === 'load' ? 'Loading your study set…' : 'Creating notes, flashcards, and questions from your source…';
      body = `<div class="study-empty" role="status"><i class="icon-loader-circle"></i><p>${text}</p></div>`;
    } else if (loadError) {
      body = `<div class="study-empty" role="alert"><p>${escapeHtml(loadError)}</p>
        ${button(lesson === null ? 'generate' : 'reload', 'Try again')}</div>`;
    } else if (!lesson) {
      body = `<div class="study-empty">
        <div class="welcome-icon"><i class="icon-graduation-cap"></i></div>
        <h2>Study this ${video.kind === 'pdf' ? 'PDF' : 'video'}</h2>
        <p>Turn the source material into topic notes, flashcards, and a quiz with explanations. Your progress is saved in this session.</p>
        ${button('generate', '<i class="icon-sparkles"></i> Create study set', 'btn-accent')}
      </div>`;
    } else {
      const views = { notes: notesView, cards: cardsView, quiz: quizView, progress: progressView };
      body = tab === 'chat' ? '' : views[tab]();
    }
    content.innerHTML = body;
    if (loading === 'progress') content.querySelectorAll('button').forEach(item => { item.disabled = true; });
  }

  function notesView() {
    const read = lesson.progress.read;
    return `<div class="study-heading"><h2>Study notes</h2>
      <span>${read.filter(Boolean).length} of ${read.length} reviewed</span></div>
      <p class="lesson-summary">${escapeHtml(lesson.summary)}</p>
      ${lesson.notes.map((note, i) => `
        <article class="study-topic" id="topic-${i}">
          <div class="study-heading"><h3>${escapeHtml(note.title)}</h3>
            ${videoSourceLink(video.videoId, note.start, '', note.page)}
          </div>
          <ul>${note.points.map(point => `<li>${escapeHtml(point)}</li>`).join('')}</ul>
          ${button(read[i] ? 'unread' : 'read', read[i] ? '<i class="icon-circle-check"></i> Reviewed' : '<i class="icon-circle"></i> Mark reviewed',
            read[i] ? 'read-button reviewed' : 'read-button', i)}
        </article>`).join('')}
      ${button('cards', 'Practise flashcards <i class="icon-arrow-right"></i>', 'btn-dark')}`;
  }

  function cardsView() {
    const card = lesson.cards[cardIndex];
    const topic = lesson.notes[card.topic];
    const ratings = lesson.progress.ratings;
    const count = ratings.filter(rating => rating === 'known').length;
    return `<div class="study-heading"><h2>Flashcards</h2><span>${count} of ${ratings.length} known</span></div>
      <div class="flashcard-area">
        <div class="card-position">
          ${button('previous', '<i class="icon-arrow-left"></i><span class="sr-only">Previous card</span>', 'circle-btn')}
          <span>Card ${cardIndex + 1} of ${ratings.length}</span>
          ${button('next', '<i class="icon-arrow-right"></i><span class="sr-only">Next card</span>', 'circle-btn')}
        </div>
        <button class="flashcard ${flipped ? 'flipped' : ''}" data-action="flip">
          <span class="card-side">${flipped ? 'Answer' : 'Question'} · ${escapeHtml(topic.title)}</span>
          <strong>${escapeHtml(flipped ? card.answer : card.prompt)}</strong>
          <span class="flip-hint"><i class="icon-rotate-cw"></i> Show ${flipped ? 'question' : 'answer'}</span>
        </button>
        <div class="study-actions">
          ${flipped ? button('review', 'Review again', 'btn-light', cardIndex) +
            button('known', '<i class="icon-check"></i> Got it', 'btn-dark', cardIndex) :
            count === ratings.length ? button('quiz', 'Take the quiz', 'btn-dark') :
            `<span>${ratings[cardIndex] === 'review' ? 'Marked for review' : ratings[cardIndex] === 'known' ? 'Known' : 'Recall the answer, then flip the card.'}</span>`}
        </div>
        ${videoSourceLink(video.videoId, topic.start, 'Review source', topic.page)}
      </div>`;
  }

  function score() {
    return lesson.progress.answers.filter((choice, index) => choice === lesson.questions[index].correct).length;
  }

  function quizView() {
    const { answers, attempts, best } = lesson.progress;
    const total = lesson.questions.length;
    if (!quizFeedback && answers.length === total) {
      const wrong = lesson.questions.filter((question, i) => question.correct !== answers[i]);
      return `<div class="study-heading"><h2>Quiz results</h2><span>Attempt ${attempts}</span></div>
        <div class="score-banner"><strong>${score()} / ${total}</strong>
          <p>${wrong.length ? 'Review the questions you missed.' : 'You answered every question correctly.'}</p>
          <span>Best score · ${best} / ${total}</span>
        </div>
        <div class="study-actions">${button('retake', 'Retake quiz')}${button('progress', 'View progress', 'btn-dark')}</div>
        ${wrong.map(question => `<article class="study-topic">
          <h3>${escapeHtml(question.prompt)}</h3><p>${escapeHtml(question.options[question.correct])}</p>
          <p>${escapeHtml(question.explanation)}</p>
          ${button('topic', 'Review topic', 'read-button', question.topic)}
        </article>`).join('')}`;
    }
    const index = answers.length - (quizFeedback ? 1 : 0);
    const question = lesson.questions[index];
    const choice = answers[index];
    const correct = choice === question.correct && quizFeedback;
    return `<div class="study-heading"><h2>Quiz</h2><span>Question ${index + 1} of ${total}</span></div>
      <progress value="${answers.length}" max="${total}" aria-label="Quiz completion"></progress>
      <h3 class="question-prompt">${escapeHtml(question.prompt)}</h3>
      <div class="choices">${question.options.map((text, i) => {
        const right = quizFeedback && i === question.correct;
        const wrong = quizFeedback && i === choice && !right;
        const mark = right ? '✓' : wrong ? '×' : 'ABCD'[i];
        return `<button class="choice ${right ? 'right' : wrong ? 'wrong' : ''}" data-action="answer"
          data-index="${i}" ${quizFeedback ? 'disabled' : ''}>
          <span>${mark}</span>${escapeHtml(text)}</button>`;
      }).join('')}</div>
      ${quizFeedback ? `<div class="feedback" role="status">
        <strong>${correct ? 'Correct!' : 'Correct answer · ' + escapeHtml(question.options[question.correct])}</strong>
        <p>${escapeHtml(question.explanation)}</p>
        ${videoSourceLink(video.videoId, lesson.notes[question.topic].start, 'Review source', lesson.notes[question.topic].page)}
      </div>
      ${button('continue', index + 1 === total ? 'See results' : 'Next question', 'btn-dark')}` : ''}`;
  }

  function progressView() {
    const { ratings, answers, read, attempts, best } = lesson.progress;
    const known = ratings.filter(rating => rating === 'known').length;
    const completed = answers.length === lesson.questions.length;
    const toReview = new Set();
    lesson.questions.forEach((question, i) => {
      if (i < answers.length && answers[i] !== question.correct) toReview.add(question.topic);
    });
    lesson.cards.forEach((card, i) => {
      if (ratings[i] === 'review') toReview.add(card.topic);
    });
    const metrics = [
      ['Topics reviewed', read.filter(Boolean).length, read.length, 'notes'],
      ['Cards known', known, ratings.length, 'cards'],
      ['Quiz answered', answers.length, lesson.questions.length, 'quiz'],
    ];
    return `<div class="study-heading"><h2>Your progress</h2></div>
      <div class="study-metrics">${metrics.map(([label, count, total, destination]) => `
        <button data-action="${destination}">
          <span>${label}</span><strong>${count} / ${total}</strong>
          <progress value="${count}" max="${total}" aria-label="${label}"></progress>
        </button>`).join('')}
      </div>
      <div class="attempts">
        <div><strong>${answers.length ? score() + ' of ' + answers.length + ' correct' : 'Quiz ready'}</strong>
          <p>${attempts ? 'Best score · ' + best + ' / ' + lesson.questions.length + ' · Attempts · ' + attempts : 'No completed attempts yet'}</p></div>
        ${button('quiz', completed ? 'Quiz results' : answers.length ? 'Continue quiz' : 'Start quiz', 'btn-dark')}
      </div>
      <h3>Topics to revisit</h3>
      ${toReview.size ? Array.from(toReview, i => `<div class="review-row">
        <span>${escapeHtml(lesson.notes[i].title)}</span>
        ${button('topic', 'Review notes <i class="icon-arrow-right"></i>', 'read-button', i)}
      </div>`).join('') :
        `<p class="progress-hint">${completed && known === ratings.length ? 'All clear. No topics need review.' : 'Missed questions and cards marked for review will appear here.'}</p>`}
    `;
  }

  content.addEventListener('click', event => {
    const target = event.target.closest('button[data-action]');
    if (!target || loading) return;
    const action = target.dataset.action;
    const index = Number(target.dataset.index);
    if (['notes', 'cards', 'quiz', 'progress'].includes(action)) {
      open(action);
    } else if (action === 'generate' || action === 'reload') {
      requestStudy(action === 'generate' ? 'generate' : 'load');
    } else if (action === 'topic') {
      open('notes');
      $('topic-' + index).scrollIntoView({ block: 'nearest' });
    } else if (action === 'flip') {
      flipped = !flipped;
      render();
      content.querySelector('.flashcard').focus({ preventScroll: true });
    } else if (action === 'previous' || action === 'next') {
      const total = lesson.cards.length;
      cardIndex = (cardIndex + total + (action === 'next' ? 1 : -1)) % total;
      flipped = false;
      render();
    } else if (action === 'continue') {
      quizFeedback = false;
      open('quiz');
      tabs.scrollIntoView({ block: 'nearest' });
    } else if (action === 'answer') {
      requestStudy('progress', { action, index: lesson.progress.answers.length, choice: index });
    } else {
      requestStudy('progress', { action, index });
    }
  });

  return { open, reset };
}
