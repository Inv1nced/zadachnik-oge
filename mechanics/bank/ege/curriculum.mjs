import {lessonTopic, organizePairs} from './lesson-pairs.mjs';
const levelOrder = {basic: 0, medium: 1, advanced: 2, unknown: 3};

export function attachCurriculum(catalog, inventory, index) {
  if (index.version !== 1 || index.year !== 2027 || Object.keys(index.tasks).length !== inventory.tasks.length) {
    throw new Error('Версия учебной программы не совпадает со снимком.');
  }

  const topics = new Map();
  const labels = new Map([...catalog.labels, ...Object.entries(index.tags)]);
  const lessons = new Map(catalog.lessons);
  const byTopic = new Map(catalog.byTopic);
  const legacyByTopic = new Map();
  const modules = index.tree.flatMap(section => section.modules.map(module => {
    const blocks = module.lessons.flatMap(lesson => {
      lessons.set(lesson.id, {...lesson, block: section.id, module: module.id, program: true});
      return lesson.topics.map(topic => {
        const block = {id: topic.id, title: topic.title, lesson: lesson.id, section: section.id, module: module.id, tasks: []};
        if (topics.has(block.id)) throw new Error('Повтор темы в учебной программе.');
        topics.set(block.id, block);
        labels.set(block.id, block.title);
        legacyByTopic.set(block.id, new Set(catalog.byTopic.get(block.id) ?? []));
        return block;
      });
    });
    return {id: module.id, title: module.title, section: section.id, blocks};
  }));

  const byTag = new Map();
  const inventoryById = new Map(inventory.tasks.map(entry => [entry.id, entry]));
  const tasks = catalog.tasks.map(task => {
    const study = index.tasks[task.id];
    const block = topics.get(study?.main);
    if (study?.digest !== inventoryById.get(task.id)?.sourceDigest || !block || !Object.hasOwn(levelOrder, study.level)) {
      throw new Error('Учебная разметка расходится с версией карточки.');
    }
    const legacyLessons = [...new Set([task.lesson, ...task.placement?.lessons ?? []])].filter(Boolean);
    for (const id of legacyLessons) legacyByTopic.get(block.id).add(id);
    return {...task, topic: block.id, block: block.section, lesson: block.lesson,
      placement: null, legacyLessons, extraTopics: study.tags, level: study.level,
      studyOrder: study.rank, studyBasis: study.basis, subformat: study.subformat};
  }).sort((a, b) => levelOrder[a.level] - levelOrder[b.level] || a.studyOrder - b.studyOrder ||
    a.id.localeCompare(b.id));

  if (index.mechanics?.length) {
    const replacements = index.mechanics.map(raw => {
      const entry = {...raw, topic: lessonTopic(raw)};
      const block = topics.get(entry.topic);
      if (block?.section !== 'mechanics' || !/^ege-shkolkovo-\d+$/.test(entry.id)) {
        throw new Error('Проверьте разметку механики Школково.');
      }
      return {...entry, lesson: block.lesson, block: block.section, extraTopics: [], legacyLessons: [],
        localMechanics: true, source: 'imported', provenance: {id: 'shkolkovo', name: 'Школково'},
        cardPath: 'ege-data/v1/mechanics/cards/' + entry.id + '.json'};
    }).sort((a,b) => levelOrder[a.level] - levelOrder[b.level] || a.line - b.line);
    organizePairs(replacements);
    const pressure = topics.get('solids-pressure');
    if (pressure) {
      pressure.title = 'Давление и сила давления';
      labels.set(pressure.id, pressure.title);
    }
    const retained = tasks.filter(task => task.block !== 'mechanics');
    tasks.splice(0, tasks.length, ...retained, ...replacements);
  }

  for (const task of tasks) {
    topics.get(task.topic).tasks.push(task);
    for (const tag of task.extraTopics) {
      if (!labels.has(tag)) throw new Error('Неизвестный тег учебной программы.');
      if (!byTag.has(tag)) byTag.set(tag, []);
      byTag.get(tag).push(task);
    }
  }
  if (index.mechanics?.length) {
    for (const module of modules) {
      if (module.section === 'mechanics') module.blocks = module.blocks.filter(block => block.tasks.length);
    }
  }
  for (const block of topics.values()) {
    byTopic.set(block.id, [block.lesson, ...legacyByTopic.get(block.id)]);
  }
  return {
    ...catalog, tasks, lessons, labels, byTopic, byTag, program: true, formats: index.formats,
    skillTags: Object.keys(index.tags), byId: new Map(tasks.map(task => [task.id, task])),
    blocks: index.tree.filter(section => section.id !== 'classification' || tasks.some(task => task.block === section.id))
      .map(({id, title}) => ({id, title})),
    practiceModules: modules, practiceBlocks: modules.flatMap(module => module.blocks),
  };
}
