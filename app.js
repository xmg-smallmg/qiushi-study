'use strict';

const main = document.querySelector('#main');
const storageKey = 'qiushi-study-dec-2026-v1';
let storageFailed = false;
let saved = {};
try {
  saved = JSON.parse(localStorage.getItem(storageKey) || '{}') || {};
} catch {
  storageFailed = true;
}

const records = saved.records || {};
const byId = new Map(questions.map(q => [q.id, q]));
const labels = {bank:'刷题库', review:'错题本', mock:'随机抽卡'};
const sessions = saved.sessions || {};
if (saved.session && !saved.session.done) {
  const origin = Object.hasOwn(labels, saved.session.origin) ? saved.session.origin : 'bank';
  sessions[origin] = {...saved.session, origin, title: labels[origin]};
}
let session = null;
let view = 'bank';
let picked = new Set();
let advanceTimer;

function persist() {
  try {
    localStorage.setItem(storageKey, JSON.stringify({records, sessions}));
    storageFailed = false;
  } catch {
    storageFailed = true;
  }
}

const esc = value => String(value ?? '').replace(/[&<>"']/g, char =>
  ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'})[char]);
const rate = (n, total) => total ? Math.round(n / total * 100) : 0;
const bar = (n, total) => `<div class="bar" role="progressbar" aria-label="完成进度" aria-valuenow="${rate(n,total)}" aria-valuemin="0" aria-valuemax="100"><i style="width:${rate(n,total)}%"></i></div>`;
const header = (title, subtitle) => `<header class="top"><h1>${title}</h1><p class="muted">${subtitle}</p></header>`;
const seen = q => Boolean(records[q.id]);
const mastered = q => (records[q.id]?.streak || 0) >= 2;
const needsReview = q => records[q.id]?.misses > 0 && !mastered(q);
const due = () => questions.filter(needsReview)
  .sort((a,b) => records[a.id].time - records[b.id].time);

function shuffled(pool) {
  const copy = pool.slice();
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

function start(pool, origin) {
  if (!pool.length) return;
  session = {ids: pool.map(q => q.id), title: labels[origin], origin, index: 0, results: [], done: false};
  sessions[origin] = session;
  resetAnswer();
  view = 'quiz';
  persist();
  render();
  focusQuestion();
}

function practiceBank() {
  const fresh = questions.filter(q => !seen(q));
  const pool = fresh.length ? fresh : questions.slice().sort((a,b) => records[a.id].time - records[b.id].time);
  start(pool.slice(0,20), 'bank');
}

function resetAnswer() {
  clearTimeout(advanceTimer);
  picked = new Set();
}

function focusQuestion() {
  document.querySelector('.stem')?.focus();
}

function go(to) {
  clearTimeout(advanceTimer);
  view = to;
  render();
}

function resumeButton(origin) {
  const pending = sessions[origin];
  if (!pending || pending.done) return '';
  return `<button class="primary" data-action="resume" data-value="${origin}">续做 · 第 ${pending.index + 1} / ${pending.ids.length} 题</button>`;
}

function bank() {
  const covered = questions.filter(seen).length;
  const remaining = questions.length - covered;
  const primary = resumeButton('bank') ||
    `<button class="primary" data-action="bank">${remaining ? "开始刷题" : "再刷一组"}</button>`;
  return header('刷题库', '每组最多 20 题，优先刷没做过的题。') +
    `<section class="hero">
      <div><h2>${remaining ? `还剩 ${remaining} 道新题` : "已完成首轮题库"}</h2>
        <p>${remaining ? "做错或看过答案的题会自动记入错题本。" : "可以继续刷题，或打开错题本集中回顾。"}</p>
        ${primary}
      </div>
      <div class="ring" style="--arc:${rate(covered,questions.length)}%"><div><strong>${rate(covered,questions.length)}%</strong><small>题库覆盖</small></div></div>
    </section>
    <section class="stats" aria-label="练习进度">
      <div class="stat"><small>已练过</small><strong>${covered}<small> / ${questions.length}</small></strong></div>
      <div class="stat"><small>待回顾</small><strong>${due().length}</strong></div>
      <div class="stat"><small>连续答对两次</small><strong>${questions.filter(mastered).length}</strong></div>
    </section>`;
}

function review() {
  const count = due().length;
  const primary = resumeButton('review') ||
    `<button class="primary" data-action="review" ${count ? "" : "disabled"}>开始回顾</button>`;
  return header('错题本', '答错或看答案的题自动收录，连续答对两次后移出。') +
    `<section class="panel"><h2>待回顾 ${count} 题</h2>
    <p class="muted">${count ? "每组最多 20 题，优先重做最久没练过的错题。" : "目前没有待回顾的题。"}</p>
    <div class="actions">${primary}</div></section>`;
}

function mock() {
  const resume = resumeButton('mock');
  return header('随机抽卡', '从全题库随机抽题，同一组里每道题只出现一次。') +
    `<section class="panel"><h2>${resume ? "上次抽卡" : "抽几张题卡？"}</h2>
    <div class="actions">${resume || [5,20,50].map((n,i) => `<button class="${i === 0 ? "primary" : "secondary"}" data-action="mock" data-value="${n}">抽 ${n} 张</button>`).join("")}</div></section>`;
}

function quiz() {
  const q = byId.get(session.ids[session.index]);
  const result = session.results[session.index];
  const show = Boolean(result);
  const opts = Object.entries(q.options);
  const answer = opts.length ? [...q.answer].map(key => `${key}. ${q.options[key]}`).join('；') : q.answer;
  return `<div class="row"><div><h2>${esc(session.title)}</h2><p class="muted">第 ${session.index + 1} / ${session.ids.length} 题</p></div>
    <button class="secondary" data-action="back">暂停</button></div>
    ${bar(session.results.length,session.ids.length)}
    <section class="quiz" aria-label="当前题目">
      <div class="row"><span class="tag">${q.kind}题</span><span class="quiz-source">${esc(q.group)} · 原题 ${q.num} · 第 ${q.page} 页</span></div>
      <h3 class="stem" tabindex="-1">${esc(q.stem)}</h3>
      ${opts.length ? `<div class="options">${opts.map(([key,value]) => {
        const selected = show ? (result?.choice || '').includes(key) : picked.has(key);
        const status = show && q.answer.includes(key) ? 'correct' : show && selected ? 'incorrect' : selected ? 'selected' : '';
        return `<button type="button" class="option ${status}" data-action="pick" data-value="${key}" aria-pressed="${selected}" ${show ? 'disabled' : ''}><b>${key}</b><span>${esc(value)}</span></button>`;
      }).join('')}</div>` : !show ? '<form id="answer-form"><input class="answer" id="fill" aria-label="填空答案" placeholder="输入答案，多空可用分号隔开"></form>' : ''}
      ${show ? `<div class="feedback${result.correct ? ' success' : ''}" role="status"><strong>${result.correct ? '✓ 答对了' : result.skipped ? '已记录为待回顾' : '再记一次'} · ${esc(answer)}</strong>
        ${!opts.length && result?.choice ? `<div>你的答案：${esc(result.choice)}</div>` : ''}
        ${q.explanation ? `<div>${esc(q.explanation)}</div>` : ''}</div>` : ''}
      <div class="actions">${result ? `<button class="primary" data-action="next">${session.index + 1 === session.ids.length ? '查看本组结果' : '下一题'}</button>`
        : `${q.kind === '多选' || q.kind === '填空' ? '<button class="primary" data-action="submit">提交答案</button>' : ''}<button class="secondary" data-action="reveal">看答案</button>`}</div>
      <p class="notice" id="quiz-notice" aria-live="polite"></p>
    </section>`;
}

function summary() {
  const correct = session.results.filter(r => r.correct).length;
  const total = session.ids.length;
  const fresh = questions.some(q => !seen(q));
  const remaining = due().length;
  const origin = session.origin;
  const next = origin === 'bank' && fresh ? 'bank' : origin !== 'mock' && remaining ? 'review' : origin === 'mock' ? 'mock' : '';
  const nextLabel = {bank:'继续刷题', review:'继续回顾错题', mock:'再抽一组'}[next];
  return header('本组练习完成', esc(session.title)) +
    `<div class="stats"><div class="stat"><small>答对</small><strong>${correct}</strong></div><div class="stat"><small>答错或跳过</small><strong>${total-correct}</strong></div><div class="stat"><small>答对率</small><strong>${rate(correct,total)}%</strong></div></div>
    <div class="actions">
      ${next ? `<button class="primary" ${next === "mock" ? 'data-view="mock"' : next === "review" && resumeButton("review") ? 'data-action="resume" data-value="review"' : `data-action="${next}"`}>${nextLabel}</button>` : ""}
      <button class="secondary" data-action="back">返回${labels[origin]}</button>
    </div>`;
}

function render() {
  const active = ['quiz','summary'].includes(view) ? session.origin : view;
  for (const button of document.querySelectorAll('nav button')) {
    button.classList.toggle('active', button.dataset.view === active);
    if (button.dataset.view === active) button.setAttribute('aria-current','page');
    else button.removeAttribute('aria-current');
  }
  main.innerHTML = ({bank,review,mock,quiz,summary})[view]() +
    (storageFailed ? '<p class="notice" role="status">当前浏览器无法保存进度，关闭或刷新页面后可能丢失本次记录。</p>' : '');
}

const normalize = text => text.normalize('NFKC').replace(/[\s,，、;；。！？!?]/g,'').toLowerCase();

function grade(skipped = false) {
  if (view !== 'quiz' || session.results[session.index]) return;
  const q = byId.get(session.ids[session.index]);
  const choice = document.querySelector('#fill')?.value.trim() || [...picked].sort().join('');
  if (!choice && !skipped) {
    document.querySelector('#quiz-notice').textContent = '请先作答，也可以直接看答案。';
    return;
  }
  const correct = !skipped && normalize(choice) === normalize(q.answer);
  const before = records[q.id] || {streak:0, misses:0};
  records[q.id] = {streak: correct ? before.streak + 1 : 0, misses: before.misses + Number(!correct), time: Date.now()};
  session.results.push({correct, choice, skipped});
  persist();
  render();
  if (correct) advanceTimer = setTimeout(nextQuestion, 480);
  document.querySelector('[data-action="next"]')?.focus({preventScroll:true});
}

function nextQuestion() {
  if (view !== 'quiz' || !session.results[session.index]) return;
  resetAnswer();
  if (session.index + 1 === session.ids.length) {
    session.done = true;
    persist();
    return go('summary');
  }
  session.index++;
  persist();
  render();
  focusQuestion();
}

document.addEventListener('click', event => {
  const button = event.target.closest('button');
  if (!button) return;
  const {view: target, action, value} = button.dataset;
  if (target) return go(target);
  switch (action) {
    case 'bank': return practiceBank();
    case 'review': return start(due().slice(0,20), 'review');
    case 'mock': return start(shuffled(questions).slice(0, Number(value)), 'mock');
    case 'resume':
      session = sessions[value];
      resetAnswer();
      go('quiz');
      if (session.results[session.index]?.correct) nextQuestion();
      else focusQuestion();
      return;
    case 'back': return go(session.origin);
    case 'pick': {
      const q = byId.get(session.ids[session.index]);
      if (q.kind !== '多选') {
        picked = new Set([value]);
        return grade();
      }
      if (picked.has(value)) picked.delete(value);
      else picked.add(value);
      for (const option of document.querySelectorAll('.option')) {
        const selected = picked.has(option.dataset.value);
        option.classList.toggle('selected',selected);
        option.setAttribute('aria-pressed',String(selected));
      }
      return;
    }
    case 'submit': return grade();
    case 'reveal': return grade(true);
    case 'next': return nextQuestion();
  }
});

document.addEventListener('submit', event => {
  if (event.target.id === 'answer-form') {
    event.preventDefault();
    grade();
  }
});

document.addEventListener('keydown', event => {
  if (view !== 'quiz' || event.repeat || event.altKey || event.ctrlKey || event.metaKey ||
      event.isComposing || event.target.closest('input, textarea, [contenteditable]')) return;
  const key = event.key.toUpperCase();
  const option = /^[1-8]$/.test(key) ? 'ABCDEFGH'[Number(key) - 1] : key;
  const button = /^[A-H]$/.test(option)
    ? document.querySelector(`[data-action="pick"][data-value="${option}"]:enabled`)
    : key === 'ENTER' && !event.target.closest('button')
      ? document.querySelector('[data-action="next"], [data-action="submit"]') : null;
  if (button) {
    event.preventDefault();
    button.click();
  }
});

render();

