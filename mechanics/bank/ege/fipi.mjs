import {exams} from '../../mocks/config.mjs';
import {decimal} from '../../mocks/grade.mjs';

const lessonTopics = {
  'velocity-graph': ['linear', 'velocity-chart'],
  'projectile-circle': ['acceleration', 'projectile', 'circle'],
  'newton-friction': ['newton', 'friction', 'elastic-force', 'weight', 'gravity'],
  'statics-fluids': ['statics', 'fluids', 'buoyancy', 'center-mass'],
  'momentum-energy': ['momentum', 'work-power', 'mechanical-energy', 'momentum-and-energy'],
  'oscillations-waves': ['oscillations', 'waves'],
  'gas-mkt': ['mkt', 'gas-state', 'isoprocesses'],
  'thermodynamic-work': ['gas-work', 'first-law', 'heat-engines'],
  'thermal-balance': ['heat-balance', 'phase', 'humidity'],
  'electric-field': ['coulomb', 'electric-strength', 'potential', 'general-laws'],
  capacitor: ['capacitance', 'capacitor-energy'],
  'dc-circuits': ['dc-resistors', 'emf', 'electric-power'],
  'magnetic-forces': ['ampere', 'lorentz'],
  induction: ['faraday-lenz', 'self-induction'],
  'lc-waves': ['lc-oscillation', 'em-waves', 'transformer'],
  refraction: ['reflection', 'refraction', 'total-reflection'],
  'thin-lens': ['lens-formula', 'lens-image'],
  'interference-grating': ['interference', 'grating'],
  'photons-photoeffect': ['photons', 'photoeffect'],
  'atomic-transitions': ['spectra'],
  'nuclear-decay': ['nucleus', 'radioactivity', 'nuclear-reactions'],
  'measurement-data': ['measurement', 'data-analysis', 'experiments'],
};
const lessonFor = new Map(Object.entries(lessonTopics).flatMap(([lesson, topics]) => topics.map(topic => [topic, lesson])));

// Order within a series matches the element numbers in the physics codifier.
const kesTopics = {
  '1.1': ['linear','linear','velocity-chart','acceleration','linear','acceleration','projectile','circle','circle'],
  '1.2': ['newton','newton','newton','newton','newton','gravity','elastic-force','friction','fluids'],
  '1.3': ['statics','center-mass','statics','fluids','fluids','buoyancy'],
  '1.4': ['momentum','momentum','momentum','work-power','work-power','mechanical-energy','mechanical-energy','mechanical-energy'],
  '1.5': ['oscillations','oscillations','oscillations','waves','waves'],
  '2.1': ['mkt','mkt','mkt','mkt','mkt','mkt','mkt','mkt','mkt','gas-state','gas-state','isoprocesses','humidity','humidity','phase','phase','phase'],
  '2.2': ['heat-balance','gas-work','heat-balance','heat-balance','phase','gas-work','first-law','heat-engines','heat-engines','heat-engines','heat-balance'],
  '3.1': ['coulomb','coulomb','electric-strength','electric-strength','potential','electric-strength','electric-strength','capacitance','capacitance','capacitance','capacitor-energy'],
  '3.2': ['dc-resistors','dc-resistors','dc-resistors','dc-resistors','emf','emf','dc-resistors','electric-power','electric-power','dc-resistors'],
  '3.3': ['ampere','ampere','ampere','lorentz'],
  '3.4': ['faraday-lenz','faraday-lenz','faraday-lenz','faraday-lenz','faraday-lenz','self-induction','self-induction'],
  '3.5': ['lc-oscillation','lc-oscillation','lc-oscillation','transformer','em-waves','em-waves'],
  '3.6': ['reflection','reflection','reflection','refraction','total-reflection','lens-image','lens-formula','lens-image','lens-image','interference','grating','refraction'],
  '4.1': ['photons','photons','photoeffect','photoeffect','photons'],
  '4.2': ['spectra','spectra','spectra'],
  '4.3': ['nucleus','radioactivity','radioactivity','nuclear-reactions'],
};

const defaultTopic = {
  mechanics: 'newton', kinematics: 'velocity-chart', dynamics: 'newton', statics: 'statics',
  conservation: 'mechanical-energy', 'oscillations-waves': 'oscillations',
  thermodynamics: 'first-law', 'molecular-physics': 'gas-state', 'thermal-processes': 'first-law',
  electrodynamics: 'general-laws', electrostatics: 'electric-strength', 'dc-circuits': 'dc-resistors',
  magnetism: 'ampere', induction: 'faraday-lenz', 'em-oscillations-waves': 'em-waves',
  optics: 'refraction', 'geometric-optics': 'refraction', 'wave-optics': 'interference',
  quantum: 'spectra', photons: 'photons', 'atomic-nuclear': 'nucleus', 'atomic-physics': 'spectra',
  'nuclear-physics': 'radioactivity', methods: 'data-analysis', measurement: 'measurement', experiment: 'experiments',
};

const sourceType = {short: 'short', extended: 'long', single: 'choice', multiple: 'set', matching: 'ordered'};
const keyType = {number: 'number', 'measurement-pair': 'measure', 'ordered-digits': 'ordered', 'unordered-digits': 'set'};

const sectionForCode = {'1': 'mechanics', '2': 'thermodynamics', '3': 'electrodynamics', '4': 'quantum'};

function broadPlacement(codes) {
  const groups = [...new Set(codes.filter(code => Object.hasOwn(kesTopics, code)))];
  const sections = [...new Set(codes.map(code => sectionForCode[code[0]]).filter(Boolean))];
  const group = groups.length === 1 && sections.length === 1 ? groups[0] : '';
  const section = group === '3.6' ? 'optics' : sections.length === 1 ? sections[0] : 'classification';
  const topic = group ? 'kes-' + group.replace('.', '-') :
    section !== 'classification' ? 'section-' + section :
      sections.length > 1 ? 'cross-section' : 'needs-topic';
  const title = group ? 'Общие задания · КЭС ' + group :
    section !== 'classification' ? 'Общие задания раздела' :
      sections.length > 1 ? 'Межраздельные задания' : 'Задания без КЭС';
  const lessons = [...new Set((kesTopics[group] ?? []).map(topic => lessonFor.get(topic)))];
  return {topic, title, section, lessons};
}

export function adaptBank(inventory, keys, localSnapshot = false) {
  return inventory.tasks.map(entry => {
    const exact = entry.kes.flatMap(code => {
      const match = /^(\d\.\d)\.(\d+)$/.exec(code);
      return match ? kesTopics[match[1]]?.[Number(match[2]) - 1] ?? [] : [];
    });
    const broad = [...entry.topicSlugs].reverse().flatMap(slug => defaultTopic[slug] ?? []);
    const methods = ['experiment','measurement'].filter(slug => entry.topicSlugs.includes(slug)).map(slug => defaultTopic[slug]);
    const combined = exact.includes('momentum') && exact.includes('mechanical-energy') ? ['momentum-and-energy'] : [];
    const primary = lessonFor.has(entry.primaryTopic) ? [entry.primaryTopic] : [];
    const tags = [...new Set([...primary, ...methods, ...combined, ...exact, ...(exact.length ? [] : broad)])];
    const placement = localSnapshot && !exact.length && !methods.length && !primary.length ? broadPlacement(entry.kes) : null;
    const topic = placement?.topic ?? tags[0] ?? 'general-laws';
    const verified = keys[entry.id];
    const key = entry.answerType !== 'extended' && entry.status === 'ready' && verified &&
      verified.digest === entry.sourceDigest ? verified.key : null;
    const provenance = entry.provenance;
    const type = provenance && entry.answerType === 'single' ? 'choice' : keyType[key?.rule] ?? sourceType[entry.answerType] ?? 'short';
    const isOfficial = !provenance || provenance.id === 'fipi';
    const inferred = provenance ? undefined : suggestedLine(type, topic, entry, tags);
    return {
      id: entry.id, lesson: placement?.lessons.length === 1 ? placement.lessons[0] : lessonFor.get(topic),
      topic, extraTopics: placement ? [] : tags.slice(1), placement,
      type, source: isOfficial ? entry.status === 'ready' ? 'fipi' : 'reference' : 'imported', sourceId: entry.sourceCode,
      provenance, sourceUrl: provenance ? entry.sourceUrl : undefined,
      prompt: entry.title, skill: entry.title, official: isOfficial ? entry.sourceUrl : undefined,
      cardPath: entry.cardPath, key, unit: entry.unit, level: entry.level, sourceStatus: entry.status, reason: entry.reason,
      hasFigure: entry.hasFigure, inferred, year: inferred ? 2027 : undefined,
      answerType: entry.answerType, kes: entry.kes,
    };
  });
}

function suggestedLine(type, topic, entry, tags) {
  if (entry.applicability === 'legacy-format' || type === 'long') return undefined;
  if (topic === 'measurement') return 19;
  if (topic === 'experiments' && type === 'set') return 20;
  if (type === 'measure' || type === 'choice') return undefined;
  const codes = new Set(entry.kes.map(code => code.split('.').slice(0, 2).join('.')));
  const areas = new Set([...codes].map(code => code[0]));
  if (areas.size !== 1 || tags[0] === 'general-laws') return undefined;
  const [area] = areas;
  if (type === 'set' || type === 'ordered') {
    const lines = type === 'set' ? {'1':5,'2':9,'3':14} : {'1':6,'2':10,'3':15,'4':17};
    return lines[area];
  }
  if (codes.size !== 1) return undefined;
  const [code] = codes;
  const line = {'1.1':1,'1.2':2,'1.3':4,'1.4':3,'1.5':4,'2.1':7,'2.2':8,
    '3.1':11,'3.2':11,'3.3':12,'3.4':12,'3.5':13,'3.6':13,'4.1':16,'4.2':16,'4.3':16}[code];
  return exams.ege.types[line - 1] === 'number' ? line : undefined;
}

export const bankLine = task => task.line ?? task.inferred;

export function originalAnswerMatches(key, raw) {
  const normalize = text => {
    if (key.rule === 'tuple') {
      const input = text.trim();
      const parts = !input.includes(';') && input.split(',').length === key.accepted[0].split(';').length
        ? input.split(',') : input.split(/\s*;\s*|\s+/);
      const values = parts.map(decimal);
      return values.every(value => value !== null) ? values.join(';') : null;
    }
    if (key.rule === 'number') return decimal(text);
    if (key.rule === 'measurement-pair') {
      const pair = text.trim().split(/\s*±\s*|\s*;\s*|\s+/).map(decimal);
      return pair.length === 2 && pair.every(item => item !== null) ? pair.join(';') : null;
    }
    if (!/^\d(?:\s*(?:[,;]\s*)?\d)*$/.test(text.trim())) return null;
    const digits = text.replace(/[\s,;]+/g, '');
    return key.rule === 'unordered-digits' ? [...digits].sort().join('') : digits;
  };
  const parsed = normalize(raw);
  return parsed !== null && key.accepted.some(accepted => normalize(accepted) === parsed);
}

export const legacyTopics = Object.freeze(defaultTopic);
