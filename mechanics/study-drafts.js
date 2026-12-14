/* Full run metadata and individual answers have separate keys so tabs can edit different tasks. */
(function (root) {
  'use strict';

  function store(storage, prefix = 'mk') {
    const slot = kind => `${prefix}_run_${kind}`;
    const homeworkKey = draftId => `${prefix}_hwa_${draftId}`;
    const answerKey = (draftId, id) => `${prefix}_answer_${draftId}_${id}`;
    function read(key, fallback = null) {
      try { return JSON.parse(storage.getItem(key)) ?? fallback; }
      catch { return fallback; }
    }
    function active(kind) {
      const run = read(slot(kind));
      return kind === 'hw' && run?.draftId ? read(homeworkKey(run.draftId), run) : run;
    }
    function save(run) {
      const { persistError, unsaved, ...record } = run;
      if (run.kind === 'hw') {
        storage.setItem(homeworkKey(run.draftId), JSON.stringify(record));
        storage.setItem(slot(run.kind), JSON.stringify({draftId:run.draftId,kind:run.kind,ids:run.ids,done:run.done}));
      } else storage.setItem(slot(run.kind), JSON.stringify(record));
    }
    function write(run, id, value) {
      storage.setItem(answerKey(run.draftId, id), value);
    }
    function restoreAnswers(run) {
      if (!run.draftId || run.done) return run;
      for (const id of run.ids) {
        const value = storage.getItem(answerKey(run.draftId, id));
        if (value !== null) run.answers[id] = value;
      }
      return run;
    }
    function detach(run) {
      if (read(slot(run.kind))?.draftId === run.draftId) storage.removeItem(slot(run.kind));
    }
    function discardTest(run) {
      detach(run);
      discardAnswers(run);
    }
    function discardAnswers(run) {
      for (const id of run.ids) storage.removeItem(answerKey(run.draftId, id));
    }
    return {
      active, save, write, restoreAnswers, detach, discardTest, discardAnswers,
      homework: draftId => read(homeworkKey(draftId)),
      legacyHomework: code => read(prefix + '_hwp', {})[code],
      answerKey: (run, id) => answerKey(run.draftId, id),
    };
  }

  const api = { store };
  root.OgeDrafts = api;
  if (typeof module !== 'undefined') module.exports = api;
})(typeof window === 'undefined' ? globalThis : window);
