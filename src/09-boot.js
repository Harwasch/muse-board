// ===== boot =====
function seedWelcome() {
  const notes = [
    ['Hold right-click and talk', 'orange'], ['Ctrl+K to type to Claude', 'yellow'], ['Right-click for images, applets, web search', 'blue'],
    ['Eye and hand buttons top right use your camera', 'violet'], ['? for shortcuts', 'green']
  ];
  notes.forEach(([text, c], i) => D.add({ type: 'sticky', x: -560 + i * 230, y: -110, w: 200, h: 200, text, style: { sticky: c, font: 'hand', fs: 'm' } }));
  D.cam = { x: R.W / 2, y: R.H / 2, z: 1 };
}
(async () => {
  themeInit(); R.init(); Tools.init(); UI.init();
  await Pages.init();
  let ok = false; try { ok = await Save.load(); } catch (e) { console.warn(e); }
  if (!ok) { if (Pages.cur === 'main' && Pages.list.length === 1) seedWelcome(); else D.cam = { x: R.W / 2, y: R.H / 2, z: 1 }; H.reset(); }
  Pages.ui();
  Embeds.sync(); UI.onSel(); UI.hist(); R.dirty();
  Pages.title();
  if (!Settings.get('anthropicKey') || !Settings.get('falKey')) setTimeout(() => UI.toast('Add your Anthropic and fal.ai keys in Settings to switch on the AI'), 900);
})();
