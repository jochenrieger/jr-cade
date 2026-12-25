/* The first GET uses the test server. Keep submissions inside this browser. */
(async () => {
  const g = window.__flow, $ = id => document.getElementById(id), checks = {};
  const settle = () => new Promise(resolve => setTimeout(resolve, 0));
  g.manual = true;
  checks.remoteOnly = g.hall.length === 1 && $('hallList').textContent.includes('Mira · Local') && $('clearHall').hidden;
  const reply = data => ({ ok: true, json: async () => data });
  let tokens = 0, uploads = [], offline = false;
  window.fetch = async (url, options) => {
    if (offline) throw new TypeError('offline');
    if (url === '/scores/run' && options.method === 'POST') return reply({ token: ++tokens });
    uploads.push(JSON.parse(options.body));
    return reply({ rank: 2, entries: [g.hall[0], uploads[0]] });
  };
  const quit = () => { g.open('pause'); document.querySelector('[data-do=quit]').click(); };
  g.start('free'); g.run(10); quit();
  checks.free = !tokens && $('entry').hidden;
  g.start('run'); g.run(10); quit();
  checks.early = g.S.score > 0 && !g.S.ended && $('entry').hidden;
  g.start('run'); g.run(150); await settle();
  checks.confirm = g.S.ended && !uploads.length && !$('entry').hidden;
  checks.publicNameRequired = !$('entryName').value && !$('entryName').checkValidity();
  $('entryName').value = 'Jörg'; offline = true; $('entry').requestSubmit(); await settle();
  checks.retry = !$('entry').hidden && !$('entryName').disabled && !$('entryDone').hidden && g.page.width === 1500;
  offline = false; $('entry').requestSubmit(); await settle();
  checks.payload = uploads.length === 1 && uploads[0].token === 2 && uploads[0].name === 'Jörg' && uploads[0].score === g.S.score && !uploads[0].comic;
  checks.placement = $('entryDone').textContent.includes('Platz 2') && $('entry').hidden;
  checks.localIntact = JSON.parse(localStorage.getItem('heusi-flow-hall'))[0].name === 'Alt';
  offline = true; g.start('run'); g.run(150); await settle();
  checks.noToken = $('entry').hidden && $('entryDone').textContent.includes('Nicht gespeichert') && !!g.page;
  g.menu(); g.open('hall'); await settle();
  checks.unavailable = !$('hallList').children.length && $('hallNote').textContent.includes('nicht erreichbar');
  return checks;
})()
