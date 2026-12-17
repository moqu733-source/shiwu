/* 《食物》网页版播放器 —— story.js 提供 window.STORY */
(function () {
  'use strict';
  const S = window.STORY;
  const nodes = S.nodes;
  const order = Object.keys(nodes);
  const ACT_NAMES = { a: '一 食物', b: '二 出航', c: '三 途中', d: '四 落地', e: '五 频道', f: '六 回报', g: '七 收割' };
  const ACT_CARD = { a: '第一幕　食物', b: '第二幕　出航', c: '第三幕　途中', d: '第四幕　落地', e: '第五幕　频道', f: '第六幕　回报', g: '第七幕　收割' };
  const BASE_SPEED = 46.0;
  const SPEED_STEPS = [0.5, 0.75, 1, 1.25, 1.5, 2];
  const BGM_VOL = 0.30, AMB_VOL = 0.34;

  const $ = (id) => document.getElementById(id);
  const stage = $('stage'), bgA = $('bgA'), bgB = $('bgB'), sprite = $('sprite');
  const actLabel = $('actLabel'), hud = $('hud'), textbox = $('textbox'), speakerEl = $('speaker');
  const textEl = $('text'), choicesEl = $('choices'), toastEl = $('toast');
  const titleScreen = $('titleScreen'), endScreen = $('endScreen'), cardOverlay = $('cardOverlay'), cardText = $('cardText');
  const historyPanel = $('historyPanel'), historyList = $('historyList');
  const treePanel = $('treePanel'), treeGrid = $('treeGrid'), treeTip = $('treeTip');
  const portraitHint = $('portraitHint');
  const rotateTip = $('rotateTip');
  let wasPortrait = false, rotateTipTimer = null;

  // ---------------- 状态 ----------------
  let state = 'title';           // title | play | end
  let nodeId = null, lineIdx = 0;
  let shown = 0, typingLine = null;
  let skip = false, auto = false, autoWait = 0, skipWait = 0, speedIdx = 2;
  let muted = false;
  let history = [];
  let choicesVisible = false;
  let cardTimer = null;
  let toastTimer = null;
  let unlocked = new Set();
  try { unlocked = new Set(JSON.parse(localStorage.getItem('food_unlocked') || '[]')); } catch (e) {}
  function persistUnlocked() { try { localStorage.setItem('food_unlocked', JSON.stringify([...unlocked])); } catch (e) {} }

  // ---------------- 缩放 ----------------
  function resize() {
    const vw = window.innerWidth, vh = window.innerHeight;
    if (vh > vw * 1.05) {
      // 竖屏：舞台改成视口大小，由 CSS 的 .portrait 规则重排按钮/文本框/标题
      stage.classList.add('portrait');
      stage.style.left = '0';
      stage.style.top = '0';
      stage.style.width = vw + 'px';
      stage.style.height = vh + 'px';
      stage.style.transform = 'none';
    } else {
      stage.classList.remove('portrait');
      stage.style.left = '50%';
      stage.style.top = '50%';
      stage.style.width = '1280px';
      stage.style.height = '720px';
      const s = Math.min(vw / 1280, vh / 720);
      stage.style.transform = `translate(-50%, -50%) scale(${s})`;
    }
    portraitHint.style.display = 'none';
    const isPortrait = stage.classList.contains('portrait');
    if (isPortrait && !wasPortrait) {
      rotateTip.classList.add('show');
      if (rotateTipTimer) clearTimeout(rotateTipTimer);
      rotateTipTimer = setTimeout(() => rotateTip.classList.remove('show'), 5500);
    } else if (!isPortrait) {
      rotateTip.classList.remove('show');
    }
    wasPortrait = isPortrait;
  }
  window.addEventListener('resize', resize);
  window.addEventListener('orientationchange', resize);

  // ---------------- 音频 ----------------
  let bgmEl = null, bgmName = null, ambEl = null, ambName = null;
  function fadeAudio(a, to, dur, stopAtEnd) {
    if (!a) return;
    if (a._fadeTimer) clearInterval(a._fadeTimer);
    const from = a.volume, t0 = performance.now();
    a._fadeTimer = setInterval(() => {
      const k = Math.min(1, (performance.now() - t0) / (dur * 1000));
      try { a.volume = Math.max(0, Math.min(1, from + (to - from) * k)); } catch (e) {}
      if (k >= 1) { clearInterval(a._fadeTimer); a._fadeTimer = null; if (stopAtEnd) { try { a.pause(); } catch (e) {} } }
    }, 40);
  }
  function setBgm(name) {
    if (name === bgmName) return;
    bgmName = name;
    if (bgmEl) fadeAudio(bgmEl, 0, 0.6, true);
    bgmEl = null;
    if (!name) return;
    const a = new Audio('assets/' + name + '.mp3');
    a.loop = true; a.volume = 0; a.preload = 'auto';
    bgmEl = a;
    fadeAudio(a, muted ? 0 : BGM_VOL, 1.0, false);
    const p = a.play(); if (p && p.catch) p.catch(() => {});
  }
  function setAmb(name) {
    if (name === ambName) return;
    ambName = name;
    if (ambEl) fadeAudio(ambEl, 0, 0.5, true);
    ambEl = null;
    if (!name) return;
    const a = new Audio('assets/' + name + '.mp3');
    a.loop = true; a.volume = 0; a.preload = 'auto';
    ambEl = a;
    fadeAudio(a, muted ? 0 : AMB_VOL, 0.8, false);
    const p = a.play(); if (p && p.catch) p.catch(() => {});
  }
  function oneShot(name, vol) {
    if (muted || !name) return;
    try {
      const a = new Audio('assets/' + name + '.mp3');
      a.volume = Math.max(0, Math.min(1, vol == null ? 0.5 : vol));
      const p = a.play(); if (p && p.catch) p.catch(() => {});
    } catch (e) {}
  }
  function setMuted(m) {
    muted = m;
    if (bgmEl) fadeAudio(bgmEl, muted ? 0 : BGM_VOL, 0.2, false);
    if (ambEl) fadeAudio(ambEl, muted ? 0 : AMB_VOL, 0.2, false);
    showToast(muted ? '静音' : '取消静音');
  }
  function unlockAudio() {
    [bgmEl, ambEl].forEach((a) => { if (a && a.paused) { const p = a.play(); if (p && p.catch) p.catch(() => {}); } });
  }

  // ---------------- 画面 ----------------
  let curBg;
  let frontIdx = 0;
  function setBg(name) {
    if (name === curBg) return;
    curBg = name || null;
    const layers = [bgA, bgB];
    const front = layers[frontIdx], back = layers[1 - frontIdx];
    if (!name) { front.style.opacity = 0; back.style.opacity = 0; return; }
    const next = back;
    let done = false;
    const show = () => {
      if (done) return; done = true;
      if (curBg !== name) return;
      next.style.opacity = 1; front.style.opacity = 0;
      frontIdx = 1 - frontIdx;
    };
    next.onload = show;
    next.onerror = show;
    next.src = 'assets/' + name + '.jpg';
    if (next.complete && next.naturalWidth > 0) show();
  }
  function setSprite(name) {
    if (!name) { sprite.style.display = 'none'; return; }
    sprite.onload = () => { sprite.style.display = 'block'; };
    sprite.onerror = () => { sprite.style.display = 'none'; };
    sprite.src = 'assets/' + name + '.png';
  }
  function showToast(msg) {
    toastEl.textContent = msg;
    toastEl.classList.add('show');
    if (toastTimer) clearTimeout(toastTimer);
    toastTimer = setTimeout(() => toastEl.classList.remove('show'), 1600);
  }
  function showCard(act) {
    const t = ACT_CARD[act]; if (!t) return;
    cardText.textContent = t;
    cardOverlay.style.transition = 'opacity .25s ease';
    cardOverlay.style.opacity = 1;
    if (cardTimer) clearTimeout(cardTimer);
    cardTimer = setTimeout(() => {
      cardOverlay.style.transition = 'opacity .8s ease';
      cardOverlay.style.opacity = 0;
    }, 1100);
  }
  function showPlayUI() {
    hud.style.display = 'flex';
    textbox.style.display = 'block';
    actLabel.style.display = 'block';
  }

  // ---------------- HUD ----------------
  function speedMult() { return SPEED_STEPS[speedIdx]; }
  function fmtSpeed() { return String(SPEED_STEPS[speedIdx]); }
  function updateHud() {
    const on = (id, f) => { const el = $(id); if (el) el.classList.toggle('on', !!f); };
    on('hud_skip', skip); on('hud_auto', auto);
    const sp = $('hud_speed'); if (sp) sp.textContent = '速度 ' + fmtSpeed() + '×';
  }
  const HUD_DEFS = [['tree', '剧情树'], ['hist', '回看'], ['save', '存档'], ['load', '读档'], ['skip', '快进'], ['auto', '自动']];
  function buildHud() {
    hud.innerHTML = '';
    HUD_DEFS.forEach(([key, label]) => {
      const b = document.createElement('div');
      b.className = 'hbtn'; b.id = 'hud_' + key; b.textContent = label;
      b.addEventListener('mouseenter', () => oneShot('sfx_hover', 0.35));
      b.addEventListener('click', (e) => { e.stopPropagation(); onHud(key); });
      hud.appendChild(b);
    });
    const sp = document.createElement('div');
    sp.className = 'hbtn'; sp.id = 'hud_speed';
    sp.addEventListener('mouseenter', () => oneShot('sfx_hover', 0.35));
    sp.addEventListener('click', (e) => { e.stopPropagation(); changeSpeed(1); });
    hud.appendChild(sp);
    updateHud();
  }
  function changeSpeed(step) {
    speedIdx = (speedIdx + step + SPEED_STEPS.length) % SPEED_STEPS.length;
    autoWait = 0;
    showToast('速度 ' + fmtSpeed() + '×');
    updateHud();
  }
  function onHud(key) {
    unlockAudio();
    if (key === 'tree') { oneShot('sfx_page', 0.35); openTree(); return; }
    if (key === 'hist') { oneShot('sfx_page', 0.3); openHistory(); return; }
    if (key === 'save') { manualSave(); return; }
    if (key === 'load') { manualLoad(); return; }
    if (key === 'skip') { oneShot('sfx_click', 0.35); skip = !skip; if (skip) autoWait = 0; updateHud(); return; }
    if (key === 'auto') { oneShot('sfx_click', 0.35); auto = !auto; autoWait = 0; showToast(auto ? '自动开启' : '自动关闭'); updateHud(); return; }
  }

  // ---------------- 存档 ----------------
  function manualSave() {
    if (state !== 'play' || !nodeId) { showToast('现在不能存档'); return; }
    let d = {}; try { d = JSON.parse(localStorage.getItem('food_slots') || '{}'); } catch (e) {}
    d['0'] = { node: nodeId, line: lineIdx };
    try { localStorage.setItem('food_slots', JSON.stringify(d)); showToast('已存档'); oneShot('sfx_save', 0.5); }
    catch (e) { showToast('存档失败'); }
  }
  function manualLoad() {
    let d = {}; try { d = JSON.parse(localStorage.getItem('food_slots') || '{}'); } catch (e) {}
    const slot = d['0'];
    if (!slot || !nodes[slot.node]) { showToast('这个档位是空的'); return; }
    if (state !== 'play') enterPlayUI();
    closePanels();
    history = [];
    goto(slot.node);
    const nd = nodes[nodeId];
    if (typeof slot.line === 'number' && slot.line > 0 && slot.line < nd.lines.length) {
      lineIdx = slot.line; showLine(lineIdx);
    } else if (typeof slot.line === 'number' && slot.line >= nd.lines.length) {
      lineIdx = nd.lines.length; typingLine = null;
      textEl.textContent = ''; speakerEl.style.display = 'none';
      if (nd.choices && nd.choices.length) showChoices(nd.choices);
    }
    updateText();
    showToast('已读档'); oneShot('sfx_load', 0.5);
  }

  // ---------------- 流程 ----------------
  function enterPlayUI() {
    state = 'play';
    titleScreen.style.display = 'none'; endScreen.style.display = 'none';
    showPlayUI();
    closePanels();
  }
  function startGame() {
    enterPlayUI();
    goto(S.start);
    showCard(nodes[nodeId].act);
  }
  function toTitle() {
    state = 'title';
    endScreen.style.display = 'none'; choicesEl.style.display = 'none'; choicesVisible = false;
    textbox.style.display = 'none'; hud.style.display = 'none'; actLabel.style.display = 'none';
    setSprite(null); closePanels();
    titleScreen.style.display = 'block';
    setBg('BG22_space');
    setBgm('bgm_title'); setAmb('amb_wind');
  }
  function showEnd() {
    state = 'end';
    oneShot('sfx_end', 0.5);
    choicesEl.style.display = 'none'; choicesVisible = false;
    textbox.style.display = 'none'; hud.style.display = 'none';
    endScreen.style.display = 'flex';
    setBg('BG22_space');
  }
  function goto(id) {
    const prevAct = nodeId ? nodes[nodeId].act : null;
    nodeId = id;
    const node = nodes[id];
    if (!node) { showEnd(); return; }
    if (!unlocked.has(id)) { unlocked.add(id); persistUnlocked(); }
    lineIdx = 0; shown = 0; autoWait = 0; skipWait = 0;
    choicesVisible = false; choicesEl.style.display = 'none';
    setBg(node.bg || null);
    setSprite(node.sprite || null);
    actLabel.textContent = ACT_NAMES[node.act] || '';
    actLabel.style.display = 'block';
    setAmb(node.amb || null);
    setBgm(node.bgm || null);
    if (node.sfx) oneShot(node.sfx, 0.5);
    if (prevAct !== null && node.act !== prevAct) { oneShot('sfx_switch', 0.32); showCard(node.act); }
    showLine(0);
    updateText();
  }
  function recordLine(line) {
    if (!line) return;
    if (line.type === 'say' || line.type === 'narr' || line.type === 'inner') {
      history.push({ who: line.who || '', text: line.text, type: line.type });
      if (history.length > 400) history.shift();
    }
  }
  function showLine(idx) {
    const node = nodes[nodeId];
    typingLine = node.lines[idx];
    shown = 0; autoWait = 0;
    if (!typingLine) { textEl.textContent = ''; speakerEl.textContent = ''; return; }
    const line = typingLine;
    speakerEl.textContent = '';
    if (line.type === 'say') {
      textEl.className = '';
      if (line.who && line.who !== '我') {
        speakerEl.textContent = line.who; speakerEl.style.display = 'block';
        textEl.style.top = '52px';
      } else {
        speakerEl.style.display = 'none'; textEl.style.top = '46px';
      }
    } else if (line.type === 'inner') {
      speakerEl.style.display = 'none'; textEl.className = 'inner'; textEl.style.top = '46px';
    } else {
      speakerEl.style.display = 'none'; textEl.className = 'narr'; textEl.style.top = '46px';
    }
    recordLine(line);
  }
  function updateText() {
    if (!typingLine) return;
    textEl.textContent = typingLine.text.slice(0, Math.floor(shown));
  }
  function advance() {
    if (state !== 'play' || choicesVisible || panelsOpen()) return;
    const node = nodes[nodeId]; if (!node) return;
    const line = node.lines[lineIdx];
    if (!line) { finishNode(node); return; }
    if (shown < line.text.length) {
      shown = line.text.length; updateText();
      return;
    }
    lineIdx++;
    if (lineIdx < node.lines.length) {
      showLine(lineIdx); updateText();
    } else {
      finishNode(node);
    }
  }
  function finishNode(node) {
    if (node.choices && node.choices.length) { showChoices(node.choices); return; }
    if (node.next) { goto(node.next); return; }
    showEnd();
  }
  function showChoices(choices) {
    choicesVisible = true;
    textEl.textContent = ''; speakerEl.style.display = 'none';
    choicesEl.innerHTML = '';
    choices.forEach((c) => {
      const b = document.createElement('div');
      b.className = 'choice'; b.textContent = c.text;
      b.addEventListener('mouseenter', () => oneShot('sfx_hover', 0.35));
      b.addEventListener('click', (e) => {
        e.stopPropagation();
        oneShot('sfx_select', 0.5);
        choicesVisible = false; choicesEl.style.display = 'none';
        goto(c.to);
      });
      choicesEl.appendChild(b);
    });
    choicesEl.style.display = 'flex';
  }

  // ---------------- 面板 ----------------
  function panelsOpen() { return historyPanel.style.display === 'block' || treePanel.style.display === 'block'; }
  function closePanels() { historyPanel.style.display = 'none'; treePanel.style.display = 'none'; }
  function closeHistory() { historyPanel.style.display = 'none'; }
  function closeTree() { treePanel.style.display = 'none'; }
  function openHistory() {
    closeTree();
    historyList.innerHTML = '';
    history.slice(-120).forEach((h) => {
      const row = document.createElement('div');
      row.className = 'hrow' + (h.type === 'inner' ? ' inner' : '');
      const who = document.createElement('span'); who.className = 'hwho'; who.textContent = h.who || '';
      const tx = document.createElement('span'); tx.className = 'htxt'; tx.textContent = h.text;
      row.appendChild(who); row.appendChild(tx);
      historyList.appendChild(row);
    });
    historyList.scrollIntoView && (historyPanel.scrollTop = 0);
    historyPanel.style.display = 'block';
  }
  function openTree() {
    closeHistory();
    treeGrid.innerHTML = '';
    order.forEach((id) => {
      const n = nodes[id];
      const d = document.createElement('div');
      d.className = 'tnode' + (unlocked.has(id) ? '' : ' locked');
      const a = document.createElement('div'); a.textContent = (n.title || id).slice(0, 11);
      const b = document.createElement('div'); b.className = 'tid'; b.textContent = id;
      d.appendChild(a); d.appendChild(b);
      if (unlocked.has(id)) {
        d.addEventListener('click', (e) => {
          e.stopPropagation();
          oneShot('sfx_select', 0.45);
          closeTree();
          if (state !== 'play') enterPlayUI();
          goto(id);
        });
      }
      treeGrid.appendChild(d);
    });
    treeTip.textContent = '已解锁 ' + unlocked.size + ' / ' + order.length + '　点亮的节点可以重看　T 返回';
    treePanel.style.display = 'block';
  }
  historyPanel.addEventListener('click', (e) => { e.stopPropagation(); closeHistory(); });
  treePanel.addEventListener('click', (e) => { e.stopPropagation(); closeTree(); });

  // ---------------- 主循环 ----------------
  let last = performance.now();
  function tick(now) {
    const dt = Math.min(0.1, (now - last) / 1000); last = now;
    if (state === 'play' && typingLine && !panelsOpen() && !choicesVisible) {
      const len = typingLine.text.length;
      const k = speedMult();
      if (skip) {
        shown = Math.min(len, shown + dt * BASE_SPEED * k);
        if (shown >= len) {
          skipWait += dt;
          if (skipWait >= 0.06) { skipWait = 0; advance(); }
        }
        updateText();
      } else if (shown < len) {
        shown = Math.min(len, shown + dt * BASE_SPEED * k);
        updateText();
      } else if (auto) {
        autoWait += dt;
        if (autoWait >= 2.8 / k) { autoWait = 0; advance(); }
      }
    }
    requestAnimationFrame(tick);
  }

  // ---------------- 输入 ----------------
  stage.addEventListener('click', (e) => {
    unlockAudio();
    if (state === 'title') { oneShot('sfx_click', 0.4); startGame(); return; }
    if (state === 'end') { oneShot('sfx_click', 0.4); toTitle(); return; }
    if (state === 'play') { advance(); }
  });
  window.addEventListener('keydown', (e) => {
    unlockAudio();
    if (e.key === 'Escape') { if (panelsOpen()) { closePanels(); return; } return; }
    if (e.key === 't' || e.key === 'T') {
      if (treePanel.style.display === 'block') closeTree();
      else if (state === 'play' || state === 'end') openTree();
      return;
    }
    if (e.key === 'h' || e.key === 'H') {
      if (historyPanel.style.display === 'block') closeHistory();
      else if (state === 'play') openHistory();
      return;
    }
    if (e.key === 'a' || e.key === 'A') {
      auto = !auto; autoWait = 0; showToast(auto ? '自动开启' : '自动关闭'); updateHud(); return;
    }
    if (e.key === 'm' || e.key === 'M') { setMuted(!muted); return; }
    if (e.key === 'F5') { e.preventDefault(); manualSave(); return; }
    if (e.key === 'F9') { e.preventDefault(); manualLoad(); return; }
    if (e.key === 'Control') { skip = true; updateHud(); return; }
    if (e.key === '+' || e.key === '=') { changeSpeed(1); return; }
    if (e.key === '-' || e.key === '_') { changeSpeed(-1); return; }
    if (e.key === ' ' || e.key === 'Enter') {
      e.preventDefault();
      if (panelsOpen()) return;
      if (state === 'title') startGame();
      else if (state === 'play' && !choicesVisible) advance();
      else if (state === 'end') toTitle();
    }
  });
  window.addEventListener('keyup', (e) => { if (e.key === 'Control') { skip = false; updateHud(); } });
  window.addEventListener('pointerdown', unlockAudio, { passive: true });

  // ---------------- 启动 ----------------
  buildHud();
  resize();
  setBg('BG22_space');
  setBgm('bgm_title'); setAmb('amb_wind');
  titleScreen.style.display = 'block';
  requestAnimationFrame(tick);
})();
