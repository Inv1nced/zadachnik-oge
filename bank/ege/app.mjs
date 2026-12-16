import {lessonPairs} from '../../mechanics/bank/ege/lesson-pairs.mjs';
import {firstStep} from '../../mechanics/bank/ege/mechanics-hints.mjs';
import {answerIsCorrect, buildCatalog, taskLessons, taskTopics} from '../../mechanics/bank/ege/catalog.mjs?v=ege-program-1';
import {readPersonalBank, setupPersonalBank} from '../../mechanics/bank/ege/personal-bank.mjs';
import {bankLine, originalAnswerMatches} from '../../mechanics/bank/ege/fipi.mjs?v=ege-local-1';
import {answerTypes, officialLink, renderParts, sitePath} from '../../ege-bank/render.js';
import {readJSON, typeLabel} from '../../mocks/config.mjs';
import {taskVisuals} from '../../mocks/figures.mjs';
import {element} from '../../mocks/io.mjs';

const view = document.querySelector('#ege-bank-content');
const mountedSnapshot = document.querySelector('meta[name="invariant-local-fipi"]')?.content;
const snapshotURL = path => new URL(sitePath(path).pathname.split('/ege-data/v1/')[1], new URL(mountedSnapshot, location.href));
const storageKey = 'invariant-ege-bank-v1';
const pageSize = 12;
const types = {...typeLabel, short: 'Краткий ответ', long: 'Развёрнутый ответ'};
const levels = {basic: 'Базовая', medium: 'Средняя', advanced: 'Сложная', unknown: 'Уровень не указан'};
const programLevels = {basic: 'Начальная', medium: 'Средняя', advanced: 'Высокая', unknown: 'Уточняется'};
const moduleAliases = {'momentum': 'conservation', 'work-energy': 'conservation', 'lenses': 'geometric-optics',
  'experimental-method': 'measurements'};
const topicAliases = {'momentum-and-energy': 'complex-impact', 'section-mechanics': 'complex-contact',
  'general-laws': 'cross-section', 'kes-1-1': 'velocity-chart', 'kes-1-2': 'newton',
  'kes-1-3': 'statics', 'kes-1-4': 'mechanical-energy', 'kes-1-5': 'oscillations'};
const sources = new Set(['course', 'mock', 'bank', 'fipi', 'reference', 'imported']);
const shkolkovoHome = 'https://3.shkolkovo.online/catalog?SubjectId=4';
const escapeHTML = value => String(value ?? '').replace(/[&<>"']/g, char =>
  ({'&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&#39;'})[char]);
const progress = readProgress();
const homeworkRuns = new Map();
const pendingConditions = new WeakMap();
let homeworkRun;
let practiceCatalog, referenceCatalog, catalog, state, course, variant, keys, authorInventory;
let visibleTopics = new Map();
let personalBank, personalRequest, referenceRequest, boardRequest, renderVersion = 0;
let shkolkovoData, shkolkovoRequest;
let officialMechanics = new Set();

function readProgress() {
  try {
    const stored = JSON.parse(localStorage.getItem(storageKey)) || {};
    const previous = JSON.parse(localStorage.getItem('invariant-ege-mechanics-v1'));
    stored.entries = {...previous?.entries,...stored.entries};
    stored.homework ??= previous?.homework;
    stored.last ||= previous?.last;
    return {
      entries: stored?.entries && typeof stored.entries === 'object' ? stored.entries : {},
      last: typeof stored?.last === 'string' ? stored.last : '',
      homework: Array.isArray(stored?.homework) ? stored.homework.filter(id => typeof id === 'string').slice(0, 100) : [],
    };
  } catch { return {entries: {}, last: '', homework: []}; }
}

function storeProgress() {
  try { localStorage.setItem(storageKey, JSON.stringify(progress)); }
  catch { /* The current tab still keeps its answers. */ }
}

function url(values = {}, hash = '') {
  const params = new URLSearchParams(Object.entries(values).filter(([, value]) => value));
  return 'ege-bank.html' + (params.size ? '?' + params : '') + hash;
}

const link = (text, href, attrs = '') => `<a data-bank-link href="${escapeHTML(href)}"${attrs}>${escapeHTML(text)}</a>`;
const lessonURL = id => 'lessons.html?' + new URLSearchParams({exam: 'ege', lesson: id});
const activeEntries = () => homeworkRun?.entries ?? progress.entries;
const progressOf = task => activeEntries()[task.id] ?? {};
const completed = task => Boolean(progressOf(task).done);
const checked = task => task.type !== 'long' && Boolean(progressOf(task).checked || completed(task));
const countText = count => count.toLocaleString('ru-RU');

function countTasks(n) {
  const tail = n % 100, digit = n % 10;
  return countText(n) + (tail >= 11 && tail <= 14 ? ' задач' : digit === 1 ? ' задача' : digit >= 2 && digit <= 4 ? ' задачи' : ' задач');
}

function route(query) {
  const taskId = query.get('task') || '';
  const task = catalog.byId.get(taskId);
  const mode = query.get('mode') === 'line' ? 'line' : '';
  const line = [0, ...catalog.lines].map(String).includes(query.get('line')) ? query.get('line') : '';
  const requestedTopic = query.get('topic');
  const topic = !practiceCatalog.practiceBlocks.some(b=>b.id===requestedTopic) && Object.hasOwn(topicAliases, requestedTopic) ? topicAliases[requestedTopic] :
    catalog.byTopic.has(requestedTopic) ? requestedTopic :
      (Object.hasOwn(catalog.legacyTopics, requestedTopic) ? catalog.legacyTopics[requestedTopic] : '');
  const moduleId = query.get('module');
  const requestedModule = practiceCatalog.practiceModules.find(item => item.id === (
    !practiceCatalog.practiceModules.some(m=>m.id===moduleId) && Object.hasOwn(moduleAliases, moduleId) ? moduleAliases[moduleId] : moduleId));
  const lesson = catalog.lessons.has(query.get('lesson')) ? query.get('lesson') : '';
  const topicSection = practiceCatalog.practiceBlocks.find(item => item.id === topic)?.section;
  const explicitSection = catalog.blocks.find(item => item.id === query.get('block'))?.id;
  const block = (catalog.program ? topicSection ?? requestedModule?.section ?? explicitSection : explicitSection ?? topicSection) ??
      catalog.lessons.get(catalog.byTopic.get(topic)?.[0])?.block ?? requestedModule?.section ?? '';
  const source = sources.has(query.get('source')) ? query.get('source') : '';
  const requestedView = query.get('view');
  return {
    view: ['progress', 'homework'].includes(requestedView) ? requestedView :
      mountedSnapshot ? '' : requestedView === 'shkolkovo' ? 'shkolkovo' :
        requestedView === 'fipi' || source === 'reference' ? 'fipi' : '',
    assignment: requestedView === 'homework' ? query.get('assignment') : '',
    shTopic: shkolkovoData?.topics.some(item => item.slug === query.get('shTopic')) ? query.get('shTopic') : '',
    mode, line: mode ? (line || (task ? String(bankLine(task) ?? 0) : '')) : '',
    block: mode ? '' : catalog.lessons.get(lesson)?.block ?? (block || task?.block || ''),
    lesson: mode ? '' : lesson,
    module: mode ? '' : requestedModule?.id ?? '',
    topic: mode ? '' : (topic || (!lesson && !block ? task?.topic : '') || ''),
    type: Object.hasOwn(types, query.get('type')) ? query.get('type') : '',
    format: Object.hasOwn(answerTypes, query.get('format')) || Object.hasOwn(catalog.formats ?? {}, query.get('format')) ?
      query.get('format') : '',
    tag: catalog.byTag?.has(query.get('tag')) ? query.get('tag') : '',
    level: Object.hasOwn(levels, query.get('level')) ? query.get('level') : '',
    source,
    lineFilter: catalog.lines.map(String).includes(query.get('lineFilter')) ? query.get('lineFilter') : '',
    q: (query.get('q') ?? '').slice(0, 32).trim(),
    ready: query.get('ready') === '1' ? '1' : '',
    page: Math.max(1, Number.parseInt(query.get('page'), 10) || 1),
    collection: query.get('collection') === 'all' ? 'all' : '',
    priority: ['required','recommended'].includes(query.get('priority')) ? 'recommended' : '',
    pair: query.get('pair') || '', pick: query.get('pick') || '',
    task: taskId,
  };
}

function routeURL(overrides = {}, hash = '') {
  const changingTopic = 'topic' in overrides && overrides.topic !== state.topic;
  const next = {...state, ...(changingTopic ? {pair:'', pick:'', collection:'', priority:''} : {}), task: '', ...overrides};
  if (next.page === 1) delete next.page;
  return url(next, hash);
}

function matchesQuery(task, query) {
  return [task.sourceId, ...(task.alternateIds ?? []), task.id, task.prompt, ...taskTopics(task).map(topic => catalog.labels.get(topic)), ...task.kes ?? []]
    .some(value => String(value ?? '').toLocaleLowerCase('ru-RU').includes(query.toLocaleLowerCase('ru-RU')));
}

function filtered(tasks) {
  return tasks.filter(task =>
    (!state.mode || (state.line ? String(bankLine(task) ?? 0) === state.line : Boolean(bankLine(task)))) &&
    (!state.lineFilter || String(bankLine(task)) === state.lineFilter) &&
    (!state.type || task.type === state.type) &&
    (!state.format || task.answerType === state.format || task.subformat === state.format) &&
    (!state.tag || taskTopics(task).includes(state.tag)) &&
    (!state.level || (task.level ?? 'unknown') === state.level) &&
    (!state.source || task.source === state.source) &&
    (!state.ready || task.source !== 'reference') &&
    (!state.q || matchesQuery(task, state.q)));
}

function modulesForSection(section) {
  const modules = practiceCatalog.practiceModules.filter(item => item.section === section);
  if (!state.lesson) return modules;
  return modules.map(module => ({
    ...module,
    blocks: module.blocks.filter(block => practiceCatalog.byTopic.get(block.id)?.includes(state.lesson)),
  })).filter(module => module.blocks.length > 0);
}

function taskURL(task) {
  return url({task: task.id});
}

function continuation() {
  if (!progress.last.startsWith('ege-bank.html?')) return '';
  const id = new URL(progress.last, location.href).searchParams.get('task');
  const pick = new URL(progress.last, location.href).searchParams.get('pick');
  return (practiceCatalog.byId.has(id) || practiceCatalog.byId.has('ege-shkolkovo-' + pick)) ? link('Продолжить решение', progress.last, ' class="btn primary"') : '';
}

function mainHeading(title, text = '') {
  return `<header class="ege-page-heading"><h1 tabindex="-1">${escapeHTML(title)}</h1>
    ${text ? `<p class="lead">${escapeHTML(text)}</p>` : ''}</header>`;
}

function breadcrumb(...items) {
  return `<nav class="ege-breadcrumbs" aria-label="Путь в задачнике">${items.join('')}</nav>`;
}

function practiceStats(items) {
  const lessonCount = new Set(items.map(item => item.lesson)).size;
  return `<dl class="bank-overview">
    <div><dt>Задач в практике</dt><dd>${countText(practiceCatalog.tasks.length)}</dd></div>
    <div><dt>${practiceCatalog.program ? 'Уроков в разделе' : 'Блоков в разделе'}</dt><dd>${practiceCatalog.program ? lessonCount : items.length}</dd></div>
    <div><dt>Решено и разобрано</dt><dd data-bank-solved>${countText(practiceCatalog.tasks.filter(completed).length)}</dd></div>
  </dl>`;
}

function sections(section) {
  return `<section class="bank-modules" aria-labelledby="modules-title">
    <div class="bank-section-title"><h2 id="modules-title">Разделы физики</h2>
      <div class="ege-section-links">
        ${link('По номерам ЕГЭ', url({mode: 'line'}), ' class="bank-text-link"')}
        ${mountedSnapshot ? '' :
          link('Каталог ФИПИ', url({view: 'fipi'}), ' class="bank-text-link"') +
          link('Каталог Школково', url({view: 'shkolkovo'}), ' class="bank-text-link"')}
        ${homeworkLink()}
      </div>
    </div>
    <nav class="bank-topics" aria-label="Разделы физики">${practiceCatalog.blocks.map(item =>
      link(item.title, url({block: item.id}), ` class="chip"${item.id === section.id ? ' aria-current="page"' : ''}`)).join('')}</nav>
  </section>`;
}

function moduleTiles(modules, current, selected) {
  if (!modules.length) return '';
  return `<nav class="mods ege-module-grid" aria-label="Модули раздела">${modules.map(module => {
    const active = module.id === current?.id;
    const tasks = module.blocks.flatMap(block => block.tasks);
    const done = tasks.filter(completed).length;
    return `<a class="mod" data-bank-link data-module="${escapeHTML(module.id)}" href="${escapeHTML(routeURL({
      block: module.section, module: module.id, topic: '', page: 1,
    }))}"${active ? ' aria-current="true"' : ''}${active && !selected && state.module ? ' data-bank-focus="module"' : ''}>
      <span class="module-symbol" aria-hidden="true"></span>
      <span class="mn">${escapeHTML(module.title)}</span>
      <span class="module-counts"><span>${module.section==='mechanics' ? 'Уроков' : 'Тем'} <b>${module.section==="mechanics" ? new Set(module.blocks.map(block => block.lesson)).size : module.blocks.length}</b></span><span>${countTasks(tasks.length)}</span></span>
      <span class="meter" aria-hidden="true"><i data-module-meter style="width:${tasks.length ? done / tasks.length * 100 : 0}%"></i></span>
    </a>`;
  }).join('')}</nav>`;
}

function showPractice() {
  const section = practiceCatalog.blocks.find(item => item.id === state.block) ?? practiceCatalog.blocks[0];
  const lesson = practiceCatalog.lessons.get(state.lesson);
  const modules = modulesForSection(section.id);
  const current = modules.find(module => module.blocks.some(block => block.id === state.topic)) ??
    modules.find(module => module.id === state.module) ?? modules[0];
  const items = [...(current?.blocks ?? [])];
  let selected = items.find(block => block.id === state.topic);
  if (!selected && state.topic && practiceCatalog.byTopic.has(state.topic)) {
    const related = practiceCatalog.tasks.filter(task => taskTopics(task).includes(state.topic));
    if (related.length) {
      selected = {id: state.topic, title: practiceCatalog.labels.get(state.topic), section: section.id, module: current?.id, tasks: related};
      items.push(selected);
    }
  }
  visibleTopics = new Map(items.map(block => [block.id, block]));
  const selectedPage = selected && pageOf(filtered(practiceTasksFor(selected)));
  const nextLesson = lesson?.number ? nextProgramLesson(lesson.id) : null;
  const resume = continuation();
  view.innerHTML = `
    ${lesson ? breadcrumb(link('Банк задач', url()), link(section.title, url({block: section.id}))) : ''}
    <header class="hero bank-hero">
      <div class="bank-intro"><h1 tabindex="-1">${escapeHTML(lesson?.title ?? 'Задачи по физике')}</h1>
        <p class="lead">${escapeHTML(lesson?.overview ??
          'Выбери тему, реши задачу самостоятельно или открой её на доске для разбора.')}</p>

        ${lesson && !lesson.program ? `<a class="bank-text-link" href="${escapeHTML(lessonURL(lesson.id))}">К уроку</a>` : ''}
        ${nextLesson ? link('Следующий урок →', url({lesson: nextLesson.id}), ' class="bank-text-link"') : ''}
      </div>
      ${resume ? `<aside class="bank-resume"><span>Продолжить практику</span>${resume}</aside>` : practiceStats(modules.flatMap(module => module.blocks))}
    </header>
    ${sections(section)}
    ${moduleTiles(modules, current, selected)}
    ${search('practice')}
    <div class="ege-practice-blocks">${['mechanics','thermodynamics'].includes(section.id) ?
      programBlocks(items, selected, selectedPage) : items.map(block => practiceBlock(block, selected, selectedPage)).join('')}</div>
    ${items.length ? '' : '<p>В этой подборке пока нет задач для практики.</p>'}`;
  if (selectedPage) mountCards(practiceTasksFor(selected));
}

function practiceTasksFor(block) {
  return block.tasks.length || !practiceCatalog.program ? block.tasks : practiceCatalog.byTag.get(block.id) ?? [];
}

function nextProgramLesson(id) {
  const lessons = [...practiceCatalog.lessons.values()].filter(lesson => lesson.program && lesson.number);
  return lessons[lessons.findIndex(lesson => lesson.id === id) + 1];
}

function programBlocks(blocks, selected, page) {
  const groups = new Map();
  for (const block of blocks) {
    if (!groups.has(block.lesson)) groups.set(block.lesson, []);
    groups.get(block.lesson).push(block);
  }
  return [...groups].map(([id, items]) => {
    const lesson = practiceCatalog.lessons.get(id);
    if (!lesson) return items.map(block => practiceBlock(block, selected, page)).join('');
    const active = state.lesson === id;
    return `<section class="ege-program-lesson">
      ${active ? '' : `<h2>${link(lesson.title, url({lesson: id}))}</h2>`}
      ${items.map(block => practiceBlock(block, selected, page)).join('')}
    </section>`;
  }).join('');
}

function levelFilter() {
  const options = (values, selected) => Object.entries(values).map(([value, label]) =>
    `<option value="${escapeHTML(value)}"${selected === value ? ' selected' : ''}>${escapeHTML(label)}</option>`).join('');
  const level = `<label${practiceCatalog.program ? ' title="Учебная сложность Invariant"' : ''}>Сложность <select name="ege-level"><option value="">Все уровни</option>
    ${options(practiceCatalog.program ? programLevels : levels, state.level)}</select></label>`;
  if (!mountedSnapshot) return `<div class="ege-reference-controls">${level}</div>`;
  const mechanics = ['mechanics','thermodynamics'].includes(state.block);
  const available = new Set(practiceCatalog.tasks.filter(task => !mechanics || task.block === state.block).map(task => task.answerType));
  const formats = Object.fromEntries(Object.entries(answerTypes).filter(([type]) => available.has(type)));
  const subformats = mechanics ? null : practiceCatalog.formats;
  return `<div class="ege-reference-controls">
    <label>Формат <select name="ege-format"><option value="">Все форматы</option>
      ${subformats ? `<optgroup label="Формат ФИПИ">${options(formats, state.format)}</optgroup>
        <optgroup label="Вид ответа">${options(subformats, state.format)}</optgroup>` : options(formats, state.format)}
      </select></label>
    ${practiceCatalog.program ? level : ''}
  </div>`;
}

function practiceBlock(block, selected, selection) {
  const opened = block.id === selected?.id;
  const href = topicHref(block, opened);
  const title = escapeHTML(block.title);
  const id = escapeHTML(block.id);
  const tasks = practiceTasksFor(block);
  const completedCount = tasks.filter(completed).length;
  const heading = block.lesson ? 'h3' : 'h2';
  const details = opened ? practiceBody(block, selection) : '';
  const disclosure = practiceCatalog.program ?
    ` role="button" data-topic-toggle="${id}" aria-expanded="${opened}" aria-controls="panel-${id}"` :
    (opened ? ' aria-current="true"' : '');
  return `<section class="ege-practice-block${opened ? ' is-open' : ''}" aria-labelledby="topic-${id}">
    <${heading} id="topic-${id}" ${opened ? 'tabindex="-1" data-bank-focus' : ''}>
      <a class="lesson-row" data-bank-link href="${escapeHTML(href)}"${disclosure}>
        <span class="ege-block-title">${title}</span>
        <span class="mini-count">${completedCount} / ${tasks.length}<span class="sr-only"> разобрано</span></span>
        <span class="ege-block-arrow" aria-hidden="true"></span>
      </a>
    </${heading}>${practiceCatalog.program ? `<div class="ege-topic-panel" id="panel-${id}">${details}</div>` : details}</section>`;
}

function topicHref(block, opened) {
  return routeURL({block: block.section, module: block.module, topic: opened ? '' : block.id, page: 1});
}

function mechanicsFeed(block, groups) {
  const available = new Map(filtered(block.tasks).map(t=>[t.id,t]));
  const count = [...available.values()].filter(t => t.recommended).length;
  let number = 0;
  const sections = groups.map(({title,items}) => {
    const visible = items.map(t=>available.get(t.id)).filter(Boolean);
    if (!visible.length) return '';
    const cards = visible.map(t=>taskCard(t,false,++number,true)).join('');
    return `<section class="lesson-group">
      <h4>${escapeHTML(title)}</h4>${cards}
    </section>`;
  }).join('');
  return `<div class="ege-practice-body pair-view" data-recommended="${Boolean(state.priority)}">
    <div class="topic-return">
      <button type="button" data-collapse-topic aria-controls="panel-${escapeHTML(block.id)}">Свернуть блок <span aria-hidden="true">↑</span></button>
    </div>
    <div class="lesson-tools">
      <button type="button" data-priority aria-pressed="${Boolean(state.priority)}">★ Желательно решить · ${count} из ${number}</button>
      ${levelFilter()}
    </div>
    ${sections}
    ${!number ? '<p role="status">Нет задач с такими параметрами. Измени формат или сложность.</p>' :
      !count ? '<p class="lesson-empty" role="status">В этой выборке нет рекомендаций. Сними фильтр со звездой, чтобы увидеть все задачи.</p>' : ''}
  </div>`;
}

function assignFromCard(id, container) {
  const added = toggleHomework(id);
  const status = container.querySelector('[data-homework-status]');
  if (added === null) {
    status.textContent = 'В одной домашке до 100 задач.';
    return;
  }
  for (const button of view.querySelectorAll('[data-homework-add]')) {
    if (button.closest('[data-task-card]')?.dataset.taskCard !== id) continue;
    button.setAttribute('aria-pressed',String(added));
    button.textContent = (added ? 'В домашке' : 'В домашку');
  }
  status.textContent = (catalog.byId.get(id).sourceId ? '№' + catalog.byId.get(id).sourceId : 'Задача') + (added ? ' добавлена в домашку.' : ' убрана из домашки.');
  for (const link of view.querySelectorAll('[data-homework-link]')) {
    link.textContent = 'Собрать домашку' + (progress.homework.length ? ' · ' + progress.homework.length : '');
  }
}


function practiceBody(block, selection) {
  if (block.section === 'thermodynamics' && block.tasks[0]?.localMechanics) {
    const groups = new Map();
    for (const task of block.tasks) {
      const title = task.group || 'Связь с механикой';
      if (!groups.has(title)) groups.set(title, []);
      groups.get(title).push(task);
    }
    return mechanicsFeed(block, Array.from(groups, ([title, items]) => ({title, items})));
  }
  const pairs = block.tasks[0]?.localMechanics ? lessonPairs(block.id) : [];
  if (pairs.length) return mechanicsFeed(block,pairs);
  const lessons = practiceCatalog.byTopic.get(block.id) ?? [];
  const legacy = lessons.filter(id => !practiceCatalog.lessons.get(id)?.program);
  const lessonId = state.lesson || (legacy.length === 1 || !mountedSnapshot ? legacy[0] : undefined);
  const lessonLink = lessonId && !state.lesson && !block.tasks[0]?.localMechanics ?
    `<a class="bank-text-link ege-block-lesson" href="${escapeHTML(lessonURL(lessonId))}">К уроку</a>` : '';
  const related = !block.tasks.length && practiceTasksFor(block).length ? '<p class="muted">Подборка по тегу</p>' : '';
  const list = cardsList(selection.items, (selection.page - 1) * pageSize) +
    pagination(selection.page, selection.pages, '#topic-' + block.id);
  return `<div class="ege-practice-body">${lessonLink}${related}${levelFilter()}${list}</div>`;
}

function homeworkLink() {
  
  return link('Собрать домашку' + (progress.homework.length ? ' · ' + progress.homework.length : ''),
    url({view: 'homework'}), ' class="bank-text-link" data-homework-link');
}

function canAssign(task) {
  return practiceCatalog.byId.has(task.id) ||
    (task.provenance?.id === 'shkolkovo' && task.provenance.kind === 'licensed' && task.sourceStatus === 'ready');
}

function assignmentFrom(query) {
  const code = query.get('view') === 'homework' && query.get('assignment');
  if (!code) return null;
  try {
    if (code.length > 11500) throw new Error();
    return OgeAssignments.egeHomework(code);
  } catch {
    return {invalid: true};
  }
}

function draftStore() {
  return OgeDrafts.store(localStorage, 'invariant_ege');
}

async function loadHomework(assignment) {
  if (!assignment?.code) return null;
  const id = await OgeAssignments.homeworkHash(assignment.code);
  if (!homeworkRuns.has(id)) {
    let stored;
    try { stored = draftStore().homework(id); } catch { /* Practice can continue in the current tab. */ }
    homeworkRuns.set(id, {kind: 'hw', draftId: id, ids: assignment.ids, entries: stored?.entries ?? {}});
  }
  return homeworkRuns.get(id);
}

function showHomework(assignment) {
  const back = breadcrumb(link('Банк задач', url()));
  if (assignment?.invalid) {
    view.innerHTML = back + mainHeading('Ссылка на домашку повреждена', 'Открой ссылку целиком или попроси прислать её ещё раз.');
    return;
  }
  const ids = assignment?.ids ?? progress.homework;
  const tasks = ids.map(id => catalog.byId.get(id)).filter(task => task && canAssign(task));
  const missing = ids.length - tasks.length;
  const unavailable = missing ? `<p role="status">Недоступно заданий из списка: ${missing}.</p>` : '';
  if (assignment) {
    const {items, page, pages} = pageOf(tasks);
    view.innerHTML = back + mainHeading('Домашка по физике', countTasks(tasks.length)) + unavailable +
      `<div id="task-list">${cardsList(items, (page - 1) * pageSize)}${pagination(page, pages)}</div>`;
    mountCards(items);
    return;
  }
  if (!ids.length) {
    view.innerHTML = back + mainHeading('Домашка по физике', 'Открой нужную тему и нажми «В домашку» рядом с заданием.') +
      link('Выбрать задачи', url(), ' class="btn primary"');
    return;
  }
  const share = tasks.length ? new URL(url({view: 'homework', assignment: OgeAssignments.encode('EGEHW-', {
    i: tasks.map(task => task.id),
  })}), location.href).href : '';
  view.innerHTML = back + mainHeading('Домашка по физике', countTasks(tasks.length)) + unavailable +
    `<ol class="topic-list">${ids.map(id => {
      const task = catalog.byId.get(id);
      return `<li class="ege-homework-row">${task && canAssign(task) ? link(task.localMechanics ? taskLabel(task) + " · Школково · " + task.sourceId : taskLabel(task), taskURL(task), ' class="lesson-row"') :
        `<span>Задание недоступно</span>`}
        <button class="btn" type="button" data-homework-remove="${escapeHTML(id)}"
          aria-label="Убрать из домашки${task ? ' — ' + escapeHTML(taskLabel(task)) : ''}">Убрать</button></li>`;
    }).join('')}</ol>` + (share ? `<div class="ege-homework-share">
      <label>Ссылка на домашку <input data-homework-url class="ege-answer" type="url" value="${escapeHTML(share)}" readonly></label>
      <button class="btn primary" type="button" data-homework-copy>Скопировать ссылку</button>
      <output aria-live="polite"></output></div>` : '');
}

function toggleHomework(id) {
  const index = progress.homework.indexOf(id);
  if (index >= 0) progress.homework.splice(index, 1);
  else if (progress.homework.length < 100) progress.homework.push(id);
  else return null;
  storeProgress();
  return index < 0;
}

function showProgress() {
  const tasks = practiceCatalog.tasks;
  const solved = tasks.filter(checked).length;
  const reviewed = tasks.filter(task => completed(task) && !checked(task)).length;
  const topics = practiceCatalog.practiceBlocks.filter(block => block.tasks.some(completed));
  view.innerHTML = `${breadcrumb(link('Банк задач', url()))}
    ${mainHeading('Прогресс ЕГЭ')}
    <dl class="bank-overview ege-progress-summary">
      <div><dt>Ответы проверены</dt><dd>${solved}</dd></div>
      <div><dt>Отмечено разобранными</dt><dd>${reviewed}</dd></div>
    </dl>
    ${continuation()}
    ${topics.length ? `<ul class="topic-list">${topics.map(block =>
      `<li>${link(block.title + ' · ' + block.tasks.filter(completed).length + '/' + block.tasks.length,
        url({block: block.section, module: block.module, topic: block.id}), ' class="lesson-row"')}</li>`).join('')}</ul>` :
      '<p>Здесь появятся темы, в которых ты решил или разобрал задачи.</p>'}`;
}

function showLines() {
  const choices = [...practiceCatalog.lines.map(String), '0'].filter(line =>
    practiceCatalog.tasks.some(task => String(bankLine(task) ?? 0) === line));
  const tasks = state.line ? filtered(practiceCatalog.tasks) : [];
  view.innerHTML = `${breadcrumb(link('Банк задач', url()))}
    ${mainHeading('По номерам ЕГЭ')}
    <nav class="bank-topics" aria-label="Номера заданий ЕГЭ">
    ${choices.map(line => {
      const count = practiceCatalog.tasks.filter(task => String(bankLine(task) ?? 0) === line).length;
      return link(line === '0' ? `Без номера · ${countText(count)}` : `№${line} · ${countText(count)}`,
        url({mode: 'line', line}), ` class="chip"${state.line === line ? ' aria-current="true"' : ''}`);
    }).join('')}</nav>
    ${state.line ? collection(tasks, state.line === '0' ? 'Задания без номера' : 'Задания №' + state.line) : ''}`;
  if (state.line) mountCards(pageOf(tasks).items);
}

function pageOf(tasks) {
  const pages = Math.max(1, Math.ceil(tasks.length / pageSize));
  const page = Math.min(state.page, pages);
  return {items: tasks.slice((page - 1) * pageSize, page * pageSize), page, pages};
}

function pagination(page, pages, anchor = '#task-list') {
  if (pages <= 1) return '';
  return `<nav class="ege-neighbors" aria-label="Страницы задач">
    ${page > 1 ? link('Предыдущая страница', routeURL({page: page - 1}, anchor), ' class="btn"') : '<span></span>'}
    <span class="muted">${page} / ${pages}</span>
    ${page < pages ? link('Следующая страница', routeURL({page: page + 1}, anchor), ' class="btn"') : '<span></span>'}
  </nav>`;
}

function collection(tasks, title) {
  const {items, page, pages} = pageOf(tasks);
  return `<section class="bank-catalog" id="task-list" aria-labelledby="selection-title">
    <div class="bank-section-title"><h2 id="selection-title" tabindex="-1" data-bank-focus>${escapeHTML(title)}</h2>
      <span class="mini-count">${countTasks(tasks.length)}</span></div>
    ${levelFilter()}
    ${cardsList(items, (page - 1) * pageSize)}${pagination(page, pages)}
    </section>`;
}

function search(formView) {
  const label = formView === 'practice' ? 'Найти задачу' : 'Код или тема';
  const placeholder = formView === 'practice' ?
    (mountedSnapshot ? 'Тема, КЭС или код ФИПИ' : 'Тема или слово из условия') : '';
  return `<form class="ege-search" role="search" data-search-view="${formView}">
    <label>${label} <input name="q" type="search" value="${escapeHTML(state.q)}" placeholder="${placeholder}" autocomplete="off" maxlength="32"></label>
    <button class="btn" type="submit">Найти</button>
    ${catalog.program && formView === 'practice' ? `<label>Навык <select name="ege-tag">
      <option value="">Все навыки</option>${[...new Set([...catalog.skillTags, ...(state.tag ? [state.tag] : [])])]
        .filter(tag => catalog.byTag.has(tag)).map(tag => `<option value="${escapeHTML(tag)}"${state.tag === tag ? ' selected' : ''}>
          ${escapeHTML(catalog.labels.get(tag))}</option>`).join('')}</select></label>` : ''}</form>`;
}

function showSearch() {
  const selectedModule = practiceCatalog.practiceModules.find(module => module.id === state.module);
  const withinModule = selectedModule ? new Set(selectedModule.blocks.flatMap(block => block.tasks.map(task => task.id))) : null;
  const tasks = filtered(practiceCatalog.tasks.filter(task =>
    (!state.block || task.block === state.block || (state.block === "thermodynamics" && task.extraTopics?.some(id => practiceCatalog.lessons.get(practiceCatalog.byTopic.get(id)?.[0])?.block === state.block)) || (state.topic && taskTopics(task).includes(state.topic))) &&
    (!state.lesson || taskLessons(task, practiceCatalog).includes(state.lesson)) &&
    (!state.topic || taskTopics(task).includes(state.topic)) &&
    (!withinModule || withinModule.has(task.id))));
  view.innerHTML = `${breadcrumb(link('Банк задач', url()))}${mainHeading(
    state.tag ? catalog.labels.get(state.tag) : 'Поиск в задачнике') }
    ${search('practice')}${collection(tasks, 'Найденные задачи')}
    ${mountedSnapshot ? '' : link('Поискать в каталоге ФИПИ', url({view: 'fipi', q: state.q}), ' class="bank-text-link"')}`;
  mountCards(pageOf(tasks).items);
}

function showReferences() {
  const base = catalog.tasks.filter(task => task.official &&
    (!state.block || (state.block === 'mechanics' ? officialMechanics.has(task.id) : task.block === state.block)) &&
    (!state.lesson || taskLessons(task, catalog).includes(state.lesson)) &&
    (!state.topic || taskTopics(task).includes(state.topic)));
  const tasks = filtered(base);
  const {items, page, pages} = pageOf(tasks);
  const options = practiceCatalog.blocks.map(section =>
    `<option value="${escapeHTML(section.id)}"${state.block === section.id ? ' selected' : ''}>${escapeHTML(section.title)}</option>`).join('');
  view.innerHTML = `${breadcrumb(link('Банк задач', url()))}
    ${mainHeading('Каталог ФИПИ', 'Найди оригинал по коду или теме. Условия открываются на ФИПИ.')}
    ${search('fipi')}
    <div class="ege-reference-controls"><label>Раздел <select name="reference-block"><option value="">Все разделы</option>${options}</select></label></div>
    <section class="bank-catalog" id="task-list" aria-labelledby="selection-title">
      <div class="bank-section-title"><h2 id="selection-title" tabindex="-1" data-bank-focus>Оригиналы заданий</h2>
        <span class="mini-count">${countTasks(tasks.length)}</span></div>
      ${items.length ? `<ul class="topic-list">${items.map(task => `<li><a class="lesson-row" href="${escapeHTML(officialLink(task.official))}"
        target="_blank" rel="noopener"><span><strong>${escapeHTML(task.sourceId)}</strong> · ${escapeHTML(task.skill ?? task.prompt)}</span>
        <span class="ege-external-icon" aria-hidden="true">↗</span></a></li>`).join('')}</ul>` : '<p>По выбранным параметрам задания не найдены.</p>'}
      ${pagination(page, pages)}
    </section>
    <p><a class="bank-text-link" href="https://fipi.ru/ege/otkrytyy-bank-zadaniy-ege/" target="_blank" rel="noopener">Открытый банк ФИПИ ↗</a></p>`;
}

function shkolkovoTaskUrl(value) {
  let task;
  try { task = new URL(value); } catch { return ''; }
  if (task.origin !== 'https://3.shkolkovo.online' || task.username || task.password ||
      !/^\/catalog\/\d+\/\d+$/.test(task.pathname) || task.searchParams.get('SubjectId') !== '4') return '';
  return task.href;
}

function showShkolkovo() {
  const {topics, tasks} = shkolkovoData;
  const parents = new Map(topics.map(topic => [topic.slug, topic.parent]));
  const inTopic = new Set(state.shTopic ? [state.shTopic] : []);
  if (state.shTopic) {
    for (let size = 0; size !== inTopic.size;) {
      size = inTopic.size;
      for (const [slug, parent] of parents) if (inTopic.has(parent)) inTopic.add(slug);
    }
  }
  const q = state.q.toLocaleLowerCase('ru-RU');
  const matches = tasks.filter(task =>
    (!state.shTopic || task.topicSlugs.some(slug => inTopic.has(slug))) &&
    [task.sourceCode, task.title].some(value => value.toLocaleLowerCase('ru-RU').includes(q)));
  const {items, page, pages} = pageOf(matches);
  const available = new Set(tasks.flatMap(task => task.topicSlugs));
  for (const slug of available) if (parents.get(slug)) available.add(parents.get(slug));
  const options = topics.filter(topic => available.has(topic.slug)).map(topic =>
    `<option value="${escapeHTML(topic.slug)}"${state.shTopic === topic.slug ? ' selected' : ''}>${escapeHTML(topic.title)}</option>`).join('');
  const list = items.map(task => {
    const label = `${task.sourceCode} · ${task.title}`;
    if (task.status === 'ready') return `<li>${link(label, url({view: 'shkolkovo', task: task.id}), ' class="lesson-row"')}</li>`;
    const original = shkolkovoTaskUrl(task.sourceUrl);
    return original ? `<li><a class="lesson-row" href="${escapeHTML(original)}" target="_blank" rel="noopener">
      <span>${escapeHTML(label)}</span><span class="ege-external-icon" aria-hidden="true">↗</span></a></li>` : '';
  }).join('');
  view.innerHTML = `${breadcrumb(link('Банк задач', url()))}
    ${mainHeading('Каталог Школково', 'Физика ЕГЭ')}
    <p><a class="btn primary" href="${shkolkovoHome}" target="_blank" rel="noopener">Открыть каталог на Школково ↗</a></p>
    ${tasks.length ? `${search('shkolkovo')}
      <div class="ege-reference-controls"><label>Тема <select name="shkolkovo-topic"><option value="">Все темы</option>${options}</select></label></div>
      <section class="bank-catalog" id="task-list" aria-labelledby="selection-title">
        <div class="bank-section-title"><h2 id="selection-title" tabindex="-1" data-bank-focus>Задания из каталога</h2>
          <span class="mini-count">${countTasks(matches.length)}</span></div>
        ${list ? `<ul class="topic-list">${list}</ul>` : '<p>По выбранным параметрам задания не найдены.</p>'}
        ${pagination(page, pages)}
      </section>` : '<p>Список отдельных заданий пока пуст. Полный каталог доступен на Школково.</p>'}`;
}

function cardsList(tasks, offset = 0) {
  if (!tasks.length) return '<p>В этой подборке нет задач с выбранными параметрами.</p>';
  return `<ol class="quest-list">${tasks.map((task, index) =>
    `<li id="row-${escapeHTML(task.id)}">${taskCard(task, false, offset + index + 1)}</li>`).join('')}</ol>`;
}

function taskLabel(task) {
  return task.skill || catalog.labels.get(task.topic) || 'Задача ЕГЭ';
}

function displayAnswer(answer) {
  return answer?.replaceAll('.', ',').replaceAll('±',' ± ') ?? '';
}

function answerMarkup(id, answers = [], unit = '', format = 'number') {
  const values = answers.filter(value => typeof value === 'string' && value.trim());
  const text = values.map(value => format === 'number' ? displayAnswer(value) : value).join(' / ');
  return `<div class="task-links tr" data-answer-reveal${text ? '' : ' hidden'}>
    <button class="linkbtn" type="button" data-show-answer aria-expanded="false" aria-controls="answer-${id}">Показать ответ</button>
    <strong id="answer-${id}" data-answer-value hidden>${escapeHTML(text + (unit && text ? ' ' + unit : ''))}</strong>
  </div>`;
}

function solutionMarkup(task) {
  if (!task.solution) return '';
  return `<details class="ege-solution">
    <summary>Показать разбор</summary>
    <p class="ege-text">${escapeHTML(task.solution)}</p>
    ${task.type === 'long' ? reviewButton(task) : ''}
  </details>`;
}

function reviewButton(task) {
  const reviewed = progressOf(task).reviewed || (completed(task) && !checked(task));
  return `<button class="btn" type="button" data-mark-review ${reviewed ? 'disabled' : ''}>${reviewed ? 'Разобрана' : 'Отметить разобранной'}</button>`;
}

function canCheck(task) {
  return task.type !== 'long' && (task.cardPath ? Boolean(task.key) : Boolean(task.answer));
}

function formMarkup(task) {
  if (!canCheck(task)) return '';
  const unit = task.unit ? ', ' + task.unit : '';
  const format = task.line === 19 && task.localMechanics ? 'Число и погрешность подряд' : task.sourceId === '139558' ? 'Три числа через запятую' : task.key?.rule === 'tuple' ? 'Числа через ;' : task.type === 'measure' ? '0 ± 0' : 'Ответ' + unit;
  const accepted = task.key?.accepted ?? [task.answer];
  const signed = accepted.some(value => /^[-−]/.test(String(value).trim()));
  const keyboard = task.key?.rule === 'tuple' || task.type === 'measure' || signed ? 'text' : task.type === 'number' ? 'decimal' : 'numeric';
  return `<form class="ansbox" data-answer-check>
    <input class="ege-answer" name="answer" inputmode="${keyboard}" autocomplete="off" maxlength="64"
      aria-label="${escapeHTML('Ответ' + unit)}" placeholder="${escapeHTML(format)}"
      value="${escapeHTML(progressOf(task).answer)}" required>
    <button class="btn small" type="submit">Проверить</button>
  </form>`;
}

function taskTagLinks(task, standalone) {
  if (!task.localMechanics) return '';
  const tags = task.extraTopics.slice(0, standalone ? undefined : 4);
  return `<div class="ege-task-tags" aria-label="Классификация">
    ${link(catalog.labels.get(task.topic), url({block: task.block, topic: task.topic}), ' class="chip ege-main-topic"')}
    ${tags.map(tag => link(catalog.labels.get(tag), url({tag}), ' class="chip"')).join('')}
  </div>`;
}

function taskCard(task, standalone, number, inFeed = false) {
  const id = escapeHTML(task.id);
  const heading = standalone ? 'h1' : 'h3';
  const label = standalone ? taskLabel(task) : 'Задача ' + number;
  const external = task.localMechanics && /^https:\/\/3\.shkolkovo\.online\/catalog\/\d+\/\d+$/.test(task.sourceUrl) ? task.sourceUrl : task.official ? officialLink(task.official) : task.provenance?.id === 'shkolkovo' ? shkolkovoTaskUrl(task.sourceUrl) : '';
  const reference = task.source === 'reference';
  return `<article ${inFeed ? `id="row-${id}"` : ''} class="task${completed(task) ? ' ok' : ''}" data-task-card="${id}" ${task.localMechanics ? `data-id="${id}"` : ''} aria-labelledby="title-${id}">
    <div class="task-top"><${heading} id="title-${id}" class="${standalone ? 'ege-task-title' : 'tn'}"${standalone ? ' tabindex="-1" data-bank-focus' : ''}>${escapeHTML(label)}</${heading}>
      <span class="muted">${escapeHTML((task.localMechanics ? answerTypes[task.answerType] : types[task.type]) ?? '')}${task.level && levels[task.level] ? ' · ' + (catalog.program ? programLevels : levels)[task.level] : ''}${task.line ? ' · №' + task.line + ' ЕГЭ' : ''}</span></div>
    ${task.localMechanics && task.recommended ? '<strong class="lesson-star">★ Желательно решить</strong>' : ''}
    ${mountedSnapshot && task.kes?.length ? `<p class="muted">КЭС ${escapeHTML(task.kes.join(' · '))}</p>` : ''}
    ${task.official || task.provenance ? `<p class="muted">${escapeHTML(task.provenance?.name ?? 'ФИПИ')} · ${escapeHTML(task.sourceId)}</p>` : ''}
    ${!task.official && !task.provenance ? `<p class="tt ege-text">${escapeHTML(task.prompt)}</p>` : ''}
    ${task.cardPath && !reference ? `<div class="ege-original" data-original><p role="status">Загружаем условие…</p></div>
      <p class="muted" data-asset-error hidden>Часть условия не загрузилась.${external ? ' Ниже есть ссылка на оригинал.' : ''}</p>` : ''}
    ${reference ? `<p class="tt">${escapeHTML(task.reason ?? 'Оригинал задания доступен на ФИПИ.')}</p>
      <a class="btn primary" href="${escapeHTML(external)}" target="_blank" rel="noopener">Открыть условие на ФИПИ ↗</a>` : ''}
    ${inFeed ? '' : taskTagLinks(task, standalone)}
    ${task.clarify ? `<p class="tt">${escapeHTML(task.clarify)}</p>` : ''}
    <div data-visuals></div>
    ${reference ? '' : `<div class="tr task-controls ege-attempt">
      ${formMarkup(task)}
      ${task.localMechanics ? '<button class="btn small" type="button" data-frog-task disabled>Спросить лягушку</button>' : ''}
      <button class="btn small board" type="button" data-ege-board${task.cardPath ? ' disabled' : ''}>Решить на доске <span aria-hidden="true">↗</span></button>
      <output class="verdict" aria-live="polite"></output>
    </div>`}
    ${reference ? '' : answerMarkup(id, task.finalCheck?.accepted ?? (task.answer ? [task.answer] : []),
      task.finalCheck?.unit ?? task.unit, task.finalCheck?.rule ?? task.type)}
    ${task.cardPath && !reference ? `<details class="ege-solution ege-original" data-original-solution hidden><summary>Показать разбор</summary><div></div></details>
      <div class="task-links tr" data-solution-link hidden></div>` : ''}
    ${task.hint ? `<details class="ege-solution"><summary>Подсказка</summary><p>${escapeHTML(task.hint)}</p></details>` : ''}
    ${solutionMarkup(task)}
    ${state.view !== 'homework' && !reference && canAssign(task) ? `<div class="task-links tr">
      <button type="button" class="linkbtn" data-homework-add aria-pressed="${progress.homework.includes(task.id)}">${progress.homework.includes(task.id) ? 'В домашке' : 'В домашку'}</button>
      <output data-homework-status aria-live="polite"></output></div>` : ''}
    ${mountedSnapshot && task.key?.credit ? `<p class="muted">Ключ · ${escapeHTML(task.key.credit)}</p>` : ''}
    ${task.provenance?.credit ? `<p class="muted">${escapeHTML(task.provenance.credit)} · ${escapeHTML(task.provenance.license)}</p>` : ''}
    ${standalone || external ? `<div class="task-links tr">
      ${external && !reference ? `<a href="${escapeHTML(external)}" target="_blank" rel="noopener">${task.official ? 'Оригинал на ФИПИ' : task.localMechanics ? 'Решение на Школково ↗' : 'Оригинал на Школково'}</a>` : ''}
      ${standalone ? '<button class="linkbtn" type="button" data-copy-link>Скопировать ссылку</button>' : ''}
    </div>` : ''}
  </article>`;
}

function showTask(task) {
  const practice = practiceCatalog.practiceBlocks.find(block => block.id === (state.topic || task.topic));
  const sourceQueue = filtered(state.mode ? practiceCatalog.tasks :
    practice?.tasks.some(item => item.id === task.id) ? practice.tasks :
      practiceCatalog.tasks.filter(item => taskTopics(item).includes(state.topic || task.topic)));
  const queue = sourceQueue.some(item => item.id === task.id) ? sourceQueue : [];
  const index = queue.findIndex(item => item.id === task.id);
  const neighbor = (item, text) => item ?
    link(text, routeURL({task: item.id, page: 1}), ' class="btn"') : '<span></span>';
  const back = !task.localMechanics && task.provenance?.id === 'shkolkovo' ? url({view: 'shkolkovo'}) :
    task.source === 'reference' || !practiceCatalog.byId.has(task.id) ? url({view: 'fipi'}) :
    routeURL({block: state.mode ? '' : practice?.section || task.block,
      collection: task.localMechanics ? 'all' : '', module: state.mode ? '' : practice?.module, topic: state.mode ? '' : practice?.id || task.topic, page: Math.floor(Math.max(0, index) / pageSize) + 1}, '#row-' + task.id);
  view.innerHTML = `<div class="ege-center">
    ${breadcrumb(link('Банк задач', url()), link('← К подборке', back), homeworkLink())}
    ${taskCard(task, true)}
    ${queue.length > 1 ? `<nav class="ege-neighbors" aria-label="Соседние задачи">
      ${neighbor(queue[index - 1], '← Предыдущая')}${neighbor(queue[index + 1], 'Следующая →')}
    </nav>` : ''}
  </div>`;
  document.title = taskLabel(task) + ' · Задачник ЕГЭ · INVARIANT';
  mountCards([task]);
  if (practiceCatalog.byId.has(task.id)) remember(task);
}

function enlarge(visual) {
  const dialog = document.querySelector('.ege-image-dialog');
  dialog.querySelector('.ege-dialog-visual').replaceChildren(visual.cloneNode(true));
  dialog.showModal();
}

// Some source PNGs use a full page width even for a tiny two-row table.
// Measure transparent side margins only. Zoom and the board keep the full file.
function fitLessonDiagram(image) {
  const button = image.closest('.pair-view .ege-visual-open');
  if (!button || !/^data:image\/(png|webp);/.test(image.src) && !image.src.endsWith('.png')) return;
  const {naturalWidth:w, naturalHeight:h} = image;
  if (w < 400 || w*h > 4500000) return;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const context = canvas.getContext('2d');
  if (!context) return;
  context.drawImage(image,0,0);
  const pixels = context.getImageData(0,0,w,h).data;
  let left = w, right = 0;
  for (let y=0;y<h;y++) {
    const row = y*w;
    for (let x=0;x<left;x++) if (pixels[4*(row+x)+3]) {left=x;break;}
    for (let x=w-1;x>right;x--) if (pixels[4*(row+x)+3]) {right=x;break;}
  }
  if (right <= left || right-left > w*.8) return;
  left = Math.max(0,left-16);
  const width = Math.min(w,right+17)-left;
  button.style.setProperty('--diagram-size',Math.min(540, Math.max(240,width*.65),420*width/h)+'px');
  button.style.setProperty('--diagram-width',100*w/width+'%');
  button.style.setProperty('--diagram-left',-100*left/width+'%');
  button.classList.add('diagram-fit');
}

function zoomButton(visual) {
  const button = element('button', null, {class: 'ege-visual-open', type: 'button', 'aria-label': 'Увеличить рисунок'});
  button.append(visual);
  button.addEventListener('click', () => enlarge(visual));
  return button;
}

function drawVisuals(task, card) {
  const container = card.querySelector('[data-visuals]');
  for (const visual of taskVisuals(task)) container.append(visual.matches('figure') ? zoomButton(visual) : visual);
  if (task.image) {
    const figure = element('figure', null, {class: 'mock-figure'});
    const src = new URL('./figures/' + task.image.file, import.meta.url);
    figure.append(element('img', null, {src, alt: task.image.alt, loading: 'lazy'}));
    container.append(zoomButton(figure));
  }
}

function solutionAddress(value) {
  try {
    const url = new URL(value);
    if (url.protocol === 'https:' && !url.username && !url.password) return url.href;
  } catch { /* Missing or malformed address. */ }
  return '';
}

async function drawOriginal(task, article) {
  const body = article.querySelector('[data-original]');
  const solution = article.querySelector('[data-original-solution]');
  const fail = () => { article.querySelector('[data-asset-error]').hidden = false; };
  try {
    const privateCard = !practiceCatalog.byId.has(task.id) && personalBank?.cards[task.cardPath];
    const card = bank.cards[task.id] || privateCard || await readJSON(sitePath(task.cardPath));
    if (card.id !== task.id) throw new Error('Mismatched card ID');
    if (!article.isConnected) return;
    const options = {
      ...(task.localMechanics ? {imageSource: snapshotURL} :
        privateCard ? {imageSource: path => personalBank.assets[path] ?? sitePath(path)} : {}),
      enlarge,
    };
    if (task.localMechanics) {
      body.classList.add('tt', 'sh-condition');
      // build.py writes only structural elements and local image paths.
      const template = document.createElement('template');
      template.innerHTML = card.html;
      for (const el of template.content.querySelectorAll('*')) {
        if (!/^(P|DIV|IMG|BR|FIGURE|SPAN|SUP|LI|OL|CENTER|DL|DT|DD|TABLE|TBODY|COLGROUP|COL|TR|TD)$/.test(el.tagName)) throw new Error('Unexpected condition element');
        if (el.tagName !== 'IMG') {
          if (el.attributes.length) throw new Error('Unexpected attributes');
          continue;
        }
        const src = el.getAttribute('src');
        if (!/^\/__ege_local\/mechanics\/assets\/[a-f0-9]{24}\.(svg|png|jpg)$/.test(src)) throw new Error('Unexpected asset');
        const image = new Image();
        image.className = el.className === 'formula' ? 'formula' : 'diagram';
        image.alt = el.alt === 'PIC' ? 'Рисунок к задаче ' + task.sourceId : el.alt;
        image.onerror = fail;
        if (image.className === 'diagram') image.onload = () => fitLessonDiagram(image);
        image.src = await picture(src);
        el.replaceWith(image.className === 'diagram' ? zoomButton(image) : image);
      }
      body.replaceChildren(template.content);
      const frogButton = article.querySelector('[data-frog-task]');
      frogButton.dataset.localHint = task.firstStep || firstStep(task);
      frogButton.dataset.localTitle = taskLabel(task) + ' · №' + task.sourceId;
      frogButton.disabled = false;
    } else body.replaceChildren(renderParts(card.parts, fail, options));
    article.querySelector('[data-ege-board]').disabled = false;
    const answer = card.answer?.credit ? card.answer.accepted : task.key?.accepted;
    if (answer?.length) {
      const show = article.querySelector('[data-answer-reveal]');
      const unit = card.answer?.unit ?? task.unit;
      const format = card.answer?.rule ?? task.key?.rule;
      const text = answer.map(value => format === 'number' ? displayAnswer(value) : value).join(' / ');
      show.querySelector('[data-answer-value]').textContent = text + (unit ? ' ' + unit : '');
      show.hidden = false;
    }
    const address = card.solution?.matchVerified === true ? solutionAddress(card.solution.url) : '';
    if (address) {
      const container = article.querySelector('[data-solution-link]');
      container.append(element('a', 'Посмотреть решение', {href: address, target: '_blank', rel: 'noopener'}));
      container.hidden = false;
    }
    if (card.solution?.parts?.length && (task.type !== 'long' || (!mountedSnapshot && task.provenance?.id !== 'fipi'))) {
      solution.querySelector('div').append(renderParts(card.solution.parts, fail, options));
      if (task.type === 'long') solution.insertAdjacentHTML('beforeend', reviewButton(task));
      solution.hidden = false;
    }
  } catch {
    if (!article.isConnected) return;
    body.textContent = task.official ? 'Условие не загрузилось. Его можно открыть по ссылке на ФИПИ.' :
      'Условие не загрузилось. Попробуй обновить страницу.';
  }
}

function mountCards(tasks, container = view) {
  const byId = new Map(tasks.map(task => [task.id, task]));
  for (const card of container.querySelectorAll('[data-task-card]')) {
    const task = byId.get(card.dataset.taskCard);
    if (!task) continue;
    drawVisuals(task, card);
    if (task.cardPath && task.source !== 'reference') pendingConditions.set(card, drawOriginal(task, card));
  }
}

function verdict(card, message, success, completedTask = false) {
  const result = card.querySelector('.verdict');
  result.textContent = message;
  result.className = 'verdict ' + (success ? 'ok' : 'no');
  if (completedTask) card.classList.add('ok');
}

function remember(task) {
  if (homeworkRun) {
    try { draftStore().save(homeworkRun); } catch { /* The current tab still keeps its answers. */ }
    return;
  }
  if (practiceCatalog.byId.has(task.id)) progress.last = task.localMechanics && state.topic && !state.task && !state.collection && !state.q && !state.view ? routeURL({pick:task.sourceId}) : taskURL(task);
  storeProgress();
}

function check(card, task, raw) {
  if (!canCheck(task)) return;
  const answerCorrect = task.key ? originalAnswerMatches(task.key, raw) : answerIsCorrect(task, raw);
  const previous = progressOf(task);
  activeEntries()[task.id] = {
    ...previous,
    answer: raw,
    checked: answerCorrect || checked(task),
    done: answerCorrect || previous.done,
  };
  remember(task);
  verdict(card, answerCorrect ? 'Верно' : 'Проверь ответ', answerCorrect, completed(task));
}

function updateTopicCount(card) {
  const block = card.closest('.ege-practice-block');
  if (!block) return;
  const id = block.getAttribute('aria-labelledby').slice('topic-'.length);
  const practice = practiceCatalog.practiceBlocks.find(item => item.id === id);
  const count = block.querySelector('.mini-count');
  if (practice && count) count.firstChild.data = practiceTasksFor(practice).filter(completed).length + ' / ' + practiceTasksFor(practice).length;
  const total = view.querySelector('[data-bank-solved]');
  if (total) total.textContent = countText(practiceCatalog.tasks.filter(completed).length);
  const active = view.querySelector('.ege-module-grid [aria-current] [data-module-meter]');
  const module = modulesForSection(practice?.section).find(item => item.id === practice?.module);
  if (active && module) {
    const tasks = module.blocks.flatMap(item => item.tasks);
    active.style.width = (tasks.length ? tasks.filter(completed).length / tasks.length * 100 : 0) + '%';
  }
}

function markReviewed(card, task, button) {
  activeEntries()[task.id] = {...progressOf(task), done: true, reviewed: true};
  remember(task);
  button.disabled = true;
  button.textContent = 'Разобрана';
  verdict(card, 'Разобрана', true, true);
  updateTopicCount(card);
}

function loadBoard() {
  if (!boardRequest) {
    boardRequest = new Promise((resolve, reject) => {
      const script = element('script', null, {src: new URL('../../mechanics/task-board.js?v=study-rail-1', import.meta.url)});
      script.onload = resolve;
      script.onerror = () => {
        script.remove();
        boardRequest = undefined;
        reject(new Error('Не загрузилась доска'));
      };
      document.head.append(script);
    });
  }
  return boardRequest;
}

function boardCondition(card) {
  const condition = document.createElement('div');
  for (const part of card.querySelectorAll('[data-original], .tt, [data-visuals]')) condition.append(part.cloneNode(true));
  return condition;
}

function boardInvitation() {
  
  const params = new URLSearchParams(location.hash.slice(1));
  const id = /^invariant-ege-([a-z\d-]+)$/i.exec(params.get('board') ?? '')?.[1];
  return id && /^[a-z\d]{8}$/.test(params.get('room') ?? '') ? id : '';
}

async function openBoard(card, task, button) {
  button.disabled = true;
  try {
    await loadBoard();
    if (!card.isConnected) return;
    window.InvariantEgeBoard.open(task.id, taskLabel(task), boardCondition(card));
    remember(task);
  } catch {
    if (card.isConnected) verdict(card, 'Доска не открылась. Попробуй ещё раз.', false);
  } finally { button.disabled = false; }
}

function loadPersonal() {
  if (!personalRequest) personalRequest = readPersonalBank().catch(() => null).then(bank => {
    personalBank = bank;
    setupPersonalBank(Boolean(bank));
    const controls = document.querySelector('[data-personal-bank]');
    const input = controls?.querySelector('input');
    if (input) {
      input.disabled = false;
      if (state) controls.hidden = state.view !== 'fipi' && !catalog.byId.get(state.task)?.official;
    }
    return bank;
  });
  return personalRequest;
}

async function loadReferences() {
  if (referenceCatalog) return referenceCatalog;
  if (!referenceRequest) {
    referenceRequest = readJSON(sitePath('ege-data/v1/catalog.json')).then(inventory => {
      officialMechanics = new Set(inventory.tasks.filter(entry => entry.kes.some(code => /^1(?:\.|$)/.test(code)))
        .map(entry => entry.id));
      referenceCatalog = buildCatalog(course, variant, inventory, keys, authorInventory);
      return referenceCatalog;
    }).catch(error => {
      referenceRequest = undefined;
      throw error;
    });
  }
  return referenceRequest;
}

async function loadShkolkovo() {
  if (!shkolkovoRequest) {
    shkolkovoRequest = readJSON(sitePath('ege-data/v1/shkolkovo-catalog.json')).then(data => {
      if (data.schemaVersion !== 1 || !Array.isArray(data.tasks) || !Array.isArray(data.topics)) throw new Error('Invalid Shkolkovo catalogue');
      shkolkovoData = data;
      return buildCatalog(course, variant, {tasks: data.tasks.filter(task => task.status === 'ready')}, data.keys ?? {}, authorInventory);
    }).catch(error => {
      shkolkovoRequest = undefined;
      throw error;
    });
  }
  return shkolkovoRequest;
}

function isShkolkovoRoute(query) {
  return query.get('view') === 'shkolkovo' || /^ege-shkolkovo-\d+$/.test(query.get('task') ?? '');
}

async function catalogForRoute(query, assignment) {
  if (mountedSnapshot) return practiceCatalog;
  const id = query.get('task') ?? '';
  if (query.get('view') === 'homework' && !assignment?.invalid) {
    const ids = assignment?.ids ?? progress.homework;
    if (ids.some(id => /^ege-shkolkovo-\d+$/.test(id))) {
      const imported = await loadShkolkovo();
      return {...practiceCatalog, byId: new Map([...imported.byId, ...practiceCatalog.byId])};
    }
    return practiceCatalog;
  }
  if (isShkolkovoRoute(query)) return loadShkolkovo();
  if (query.get('view') === 'fipi' || query.get('source') === 'reference') return loadReferences();
  if (!/^ege-fipi-[A-Z\d]+$/i.test(id) || practiceCatalog.byId.has(id)) return practiceCatalog;
  const bank = await loadPersonal();
  if (bank?.inventory.tasks.some(task => task.id === id)) return buildCatalog(course, variant, bank.inventory, keys, authorInventory);
  return loadReferences();
}

async function render(transition = false) {
  const version = ++renderVersion;
  const query = new URLSearchParams(location.search);
  const hash = location.hash;
  const invitedTask = boardInvitation();
  if (invitedTask) query.set('task', invitedTask);
  document.title = 'Задачник ЕГЭ по физике · INVARIANT';
  if (!mountedSnapshot && !shkolkovoData && isShkolkovoRoute(query)) {
    view.innerHTML = '<p class="foot" role="status">Загружаем каталог Школково…</p>';
  } else if (!mountedSnapshot && !referenceCatalog && (query.get('view') === 'fipi' || query.get('source') === 'reference')) {
    view.innerHTML = '<p class="foot" role="status">Загружаем каталог ФИПИ…</p>';
  }
  try {
    const assignment = assignmentFrom(query);
    const [selected, run] = await Promise.all([catalogForRoute(query, assignment), loadHomework(assignment)]);
    if (version !== renderVersion) return;
    catalog = selected;
    homeworkRun = run;
    state = route(query);
    const task = catalog.byId.get(state.task);
    document.body.toggleAttribute('data-mechanics', Boolean(mountedSnapshot && (state.block === 'mechanics' || task?.localMechanics)));
    const personal = document.querySelector('[data-personal-bank]');
    if (personal && 'indexedDB' in window) personal.hidden = Boolean(mountedSnapshot) || state.view !== 'fipi' && !task?.official;
    window.dispatchEvent(new Event('ege-study-state'));
    if (state.view === 'homework') showHomework(assignment);
    else if (task) showTask(task);
    else if (state.task) view.innerHTML = `${mainHeading('Задача не найдена')}${link('Открыть задачник', url())}`;
    else if (state.view === 'fipi') {
      showReferences();
      if ('indexedDB' in window) loadPersonal();
    }
    else if (state.view === 'shkolkovo') showShkolkovo();
    else if (state.view === 'progress') showProgress();
    else if (state.mode) showLines();
    else if (state.q || state.tag) showSearch();
    else showPractice();
    const requested = state.pick || state.pair;
    const anchor = document.getElementById(hash.slice(1)) ||
      (requested && document.getElementById('title-ege-shkolkovo-' + requested));
    if (anchor) anchor.scrollIntoView();
    else if (transition || (state.topic && !state.task)) {
      const target = view.querySelector('[data-bank-focus]');
      if (transition) (target ?? view.querySelector('h1[tabindex="-1"]'))?.focus({preventScroll: true});
      if (target) target.scrollIntoView({block: target.dataset.bankFocus === 'module' ? 'nearest' : 'start'});
      else if (transition) window.scrollTo(0, 0);
    }
  } catch {
    if (version !== renderVersion) return;
    view.innerHTML = `${mainHeading('Каталог не загрузился')}
      <button class="btn" type="button" data-retry>Повторить</button>
      ${link('Вернуться в задачник', url(), ' class="bank-text-link"')}`;
  }
}

function navigate(href) {
  if (new URL(href, location.href).href === location.href) return;
  pushRoute(href);
  render(true);
}

function pushRoute(href) {
  history.replaceState({scroll: window.scrollY}, '');
  history.pushState(null, '', href);
}

function setTopicExpanded(trigger, expanded) {
  trigger.setAttribute('aria-expanded', String(expanded));
  trigger.closest('.ege-practice-block').classList.toggle('is-open', expanded);
  const heading = trigger.parentElement;
  heading.toggleAttribute('data-bank-focus', expanded);
  if (expanded) heading.tabIndex = -1;
  else heading.removeAttribute('tabindex');
}

function syncTopicLinks() {
  for (const trigger of view.querySelectorAll('[data-topic-toggle]')) {
    trigger.href = topicHref(visibleTopics.get(trigger.dataset.topicToggle), trigger.getAttribute('aria-expanded') === 'true');
  }
}

function fillTopicPanel(trigger, block) {
  const panel = document.getElementById(trigger.getAttribute('aria-controls'));
  const selection = pageOf(filtered(practiceTasksFor(block)));
  panel.innerHTML = practiceBody(block, selection);
  mountCards(practiceTasksFor(block), panel);
  return panel;
}

function toggleTopic(trigger, pointer) {
  const block = visibleTopics.get(trigger.dataset.topicToggle);
  const previous = view.querySelector('[data-topic-toggle][aria-expanded="true"]');
  const opening = previous !== trigger;
  const top = trigger.getBoundingClientRect().top;
  const motion = pointer && !matchMedia('(prefers-reduced-motion: reduce)').matches;
  pushRoute(trigger.getAttribute('href'));
  state = route(new URLSearchParams(location.search));
  if (previous) {
    setTopicExpanded(previous, false);
    document.getElementById(previous.getAttribute('aria-controls')).replaceChildren();
  }
  if (opening) {
    setTopicExpanded(trigger, true);
    const panel = fillTopicPanel(trigger, block);
    if (motion) panel.firstElementChild.animate(
      [{opacity: 0.45, transform: 'translateY(-4px)'}, {opacity: 1, transform: 'translateY(0)'}],
      {duration: 200, easing: 'cubic-bezier(0.23, 1, 0.32, 1)'});
  }
  const delta = trigger.getBoundingClientRect().top - top;
  if (delta) window.scrollBy({top: delta, behavior: 'instant'});
  syncTopicLinks();
  window.dispatchEvent(new Event('ege-study-state'));
}

function updateTopicPanel(panel, href, focusName = '') {
  const section = panel.closest('.ege-practice-block');
  const trigger = section.querySelector('[data-topic-toggle]');
  if (new URL(href, location.href).href !== location.href) pushRoute(href);
  state = route(new URLSearchParams(location.search));
  fillTopicPanel(trigger, visibleTopics.get(trigger.dataset.topicToggle));
  const filter = [...panel.querySelectorAll('select')].find(select => select.name === focusName);
  const heading = trigger.parentElement;
  (filter ?? heading).focus({preventScroll: true});
  if (!filter) heading.scrollIntoView({block: 'start', behavior: 'instant'});
  syncTopicLinks();
  window.dispatchEvent(new Event('ege-study-state'));
}

view.addEventListener('click', event => {
  const target = event.target;
  const collapse = target.closest('[data-collapse-topic]');
  if (collapse) {
    const trigger = collapse.closest('.ege-practice-block').querySelector('[data-topic-toggle]');
    toggleTopic(trigger, false);
    trigger.focus({preventScroll:true});
    trigger.scrollIntoView({block:'start', behavior:'instant'});
    return;
  }
  const priority = target.closest('[data-priority]');
  if (priority) {
    state.priority = state.priority ? '' : 'recommended';
    history.replaceState(null, '', routeURL({page:1,pair:'',pick:''}));
    priority.setAttribute('aria-pressed',String(Boolean(state.priority)));
    priority.closest('.pair-view').dataset.recommended = String(Boolean(state.priority));
    syncTopicLinks();
    return;
  }
  const navigation = target.closest('a[data-bank-link]');
  if (navigation && event.button === 0 && !event.metaKey && !event.ctrlKey && !event.shiftKey && !event.altKey) {
    event.preventDefault();
    if (navigation.hasAttribute('data-topic-toggle')) toggleTopic(navigation, event.detail > 0);
    else if (navigation.closest('.ege-topic-panel .ege-neighbors')) {
      updateTopicPanel(navigation.closest('.ege-topic-panel'), navigation.getAttribute('href'));
    } else navigate(navigation.getAttribute('href'));
    return;
  }
  if (target.closest('[data-retry]')) return render(true);
  const remove = target.closest('[data-homework-remove]');
  if (remove && !state.assignment && progress.homework.includes(remove.dataset.homeworkRemove)) {
    toggleHomework(remove.dataset.homeworkRemove);
    return render(true);
  }
  if (target.closest('[data-homework-copy]')) {
    const input = view.querySelector('[data-homework-url]');
    const status = input.closest('.ege-homework-share').querySelector('output');
    const selectLink = () => { input.select(); status.textContent = 'Скопируй выделенную ссылку.'; };
    if (!navigator.clipboard) return selectLink();
    return navigator.clipboard.writeText(input.value).then(() => { status.textContent = 'Ссылка скопирована.'; }).catch(selectLink);
  }
  const card = target.closest('[data-task-card]');
  if (!card) return;
  const task = catalog.byId.get(card.dataset.taskCard);
  const add = target.closest('[data-homework-add]');
  if (add && canAssign(task)) {
    assignFromCard(task.id, card);
    return;
  }
  const reveal = target.closest('[data-show-answer]');
  if (reveal) {
    const answer = card.querySelector('[data-answer-value]');
    answer.hidden = !answer.hidden;
    reveal.setAttribute('aria-expanded', String(!answer.hidden));
    reveal.textContent = answer.hidden ? 'Показать ответ' : 'Скрыть ответ';
    return;
  }
  const board = target.closest('[data-ege-board]');
  if (board) return openBoard(card, task, board);
  const review = target.closest('[data-mark-review]');
  if (review) return markReviewed(card, task, review);
  const copy = target.closest('[data-copy-link]');
  if (copy) navigator.clipboard.writeText(new URL(taskURL(task), location.href).href)
    .then(() => { copy.textContent = 'Ссылка скопирована'; })
    .catch(() => { window.prompt('Ссылка на задачу', new URL(taskURL(task), location.href).href); });
});

view.addEventListener('keydown', event => {
  if (event.key === ' ' && event.target.matches('[data-topic-toggle]')) {
    event.preventDefault();
    if (!event.repeat) toggleTopic(event.target, false);
  }
});

view.addEventListener('submit', event => {
  const form = event.target;
  if (form.matches('[data-search-view]')) {
    event.preventDefault();
    const view = ['fipi', 'shkolkovo'].includes(form.dataset.searchView) ? form.dataset.searchView : '';
    navigate(url({view, shTopic: view === 'shkolkovo' ? state.shTopic : '', level: !view ? state.level : '',
      format: state.format, tag: state.tag, q: form.elements.q.value.trim()}, '#task-list'));
  }
  if (form.matches('[data-answer-check]')) {
    event.preventDefault();
    const card = form.closest('[data-task-card]');
    check(card, catalog.byId.get(card.dataset.taskCard), form.elements.answer.value);
    updateTopicCount(card);
  }
});

view.addEventListener('change', event => {
  if (event.target.name === 'ege-level' || event.target.name === 'ege-format') {
    const filter = event.target.name === 'ege-level' ? 'level' : 'format';
    const topic = event.target.closest('.ege-practice-block')?.getAttribute('aria-labelledby');
    const href = routeURL({[filter]: event.target.value, page: 1}, '#' + (topic ?? 'task-list'));
    const panel = event.target.closest('.ege-topic-panel');
    if (panel) updateTopicPanel(panel, href, event.target.name);
    else navigate(href);
  }
  if (event.target.name === 'ege-tag') navigate(routeURL({tag: event.target.value, page: 1}, '#task-list'));
  if (event.target.name === 'shkolkovo-topic') navigate(routeURL({shTopic: event.target.value, page: 1}, '#task-list'));
  if (event.target.name === 'reference-block') navigate(routeURL({block: event.target.value, page: 1, topic: ''}, '#task-list'));
});

let bank;
const packs = new Map();
import {unpack} from '../../mechanics/access.mjs?v=thermal1';
async function picture(src) {
  const key = src.split('/').pop();
  const name = bank.packs[key];
  if (!name) throw new Error('Missing picture');
  if (!packs.has(name)) {
    if (packs.size >= 24) packs.delete(packs.keys().next().value);
    packs.set(name, unpack(name).catch(error => { packs.delete(name); throw error; }));
  }
  return (await packs.get(name))[key];
}
export async function start(data, subjects) {
  const bar = document.querySelector('.topbar');
  if (bar && window.ResizeObserver) {
    new ResizeObserver(() => view.style.setProperty('--topbar-height', Math.ceil(bar.getBoundingClientRect().height) + 'px')).observe(bar);
  }
  bank = data;
  const thermal = await unpack('thermal.bin');
  Object.assign(bank.packs, thermal.packs);
  Object.assign(bank.cards, thermal.cards);
  const sectionId = 'thermodynamics';
  subjects.tasks = subjects.tasks.filter(t => t.block !== sectionId).concat(thermal.tasks);
  subjects.modules = thermal.modules.concat(subjects.modules.filter(m => m.section !== sectionId));
  subjects.blocks = subjects.blocks.map(b => b.id === sectionId ? {...b, title:'МКТ и термодинамика'} : b);
  let inventory, curriculum;
  [course, variant, inventory, keys, authorInventory, curriculum] = await Promise.all([
    readJSON(new URL('../../lessons/ege.json', import.meta.url)),
    readJSON(new URL('../../mocks/data/ege-01-v1.json', import.meta.url)),
    readJSON(mountedSnapshot ? snapshotURL('ege-data/v1/catalog.json') : sitePath('ege-data/v1/practice-catalog.json')),
    readJSON(sitePath('ege-data/v1/verified-keys.json')),
    mountedSnapshot ? undefined : readJSON(sitePath('ege-data/v1/author-catalog.json')),
    mountedSnapshot ? bank.curriculum : undefined,
  ]);
  practiceCatalog = buildCatalog(course, variant, inventory, keys, authorInventory, {
    localSnapshot: Boolean(mountedSnapshot), curriculum,
  });
  const c = practiceCatalog;
  Object.assign(bank.cards, subjects.cards);
  for (const [id,label] of subjects.labels) if (!c.labels.has(id)) c.labels.set(id,label);
  for (const lesson of course.lessons) if (lesson.block !== 'mechanics') c.lessons.set(lesson.id,lesson);
  for (const [topic,ids] of subjects.byTopic) if (ids.some(id=>c.lessons.get(id)?.block !== 'mechanics')) c.byTopic.set(topic,ids);
  for (const lesson of thermal.lessons) {
    c.lessons.set(lesson.id, lesson);
    for (const topic of lesson.topics) {
      c.labels.set(topic.id, topic.title);
      c.byTopic.set(topic.id, [lesson.id, ...(c.byTopic.get(topic.id) ?? [])]);
    }
  }
  for (const task of subjects.tasks) {
    task.extraTopics ??= [];
    task.legacyLessons = task.extraTopics.flatMap(topic=>c.byTopic.get(topic) ?? []);
    c.byId.set(task.id,task);
    c.tasks.push(task);
  }
  c.blocks = subjects.blocks;
  c.practiceModules = c.practiceModules.filter(m=>m.section==='mechanics').concat(subjects.modules);
  for (const m of subjects.modules) for (const b of m.blocks) {
    b.tasks = b.tasks.map(id=>c.byId.get(id));
    b.lesson ??= b.tasks[0].lesson;
    if (m.section === sectionId) {
      for (const task of b.tasks) {
        if (task.block !== sectionId) {
          task.extraTopics.push(b.id);
          task.legacyLessons.push(b.lesson);
        }
      }
    }
  }
  c.practiceBlocks = c.practiceModules.flatMap(m=>m.blocks);
  if (c.byId.size !== curriculum.mechanics.length + subjects.tasks.length) throw Error('Incomplete EGE bank');
  window.addEventListener('popstate', async event => {
    await render();
    if (!location.hash && Number.isFinite(event.state?.scroll)) window.scrollTo(0, event.state.scroll);
  });
  await render();
  const invitedTask = boardInvitation();
  if (invitedTask) {
    const card = view.querySelector('[data-task-card]');
    try {
      await Promise.all([loadBoard(), card && pendingConditions.get(card)]);
      const condition = card?.querySelector('[data-ege-board]:enabled') ? boardCondition(card) : null;
      if (boardInvitation() === invitedTask) window.InvariantEgeBoard.join(invitedTask, condition);
    } catch { /* The on-demand button can retry. */ }
  }
  const controls = document.querySelector('[data-personal-bank]');
  if (controls && 'indexedDB' in window) {
    controls.addEventListener('toggle', () => { if (controls.open) loadPersonal(); });
  }
}
