"use strict";
/* Ember & Tide — a lantern duel.
   Simultaneous-commit card duel against the Lantern Keeper.
   Three elements in a cycle (Ember > Verdant > Tide > Ember), values 2-9,
   three rule-bending specials, streak bonuses, three Keeper brains. */

const $ = (id) => document.getElementById(id);
const SUITS = {
  ember:   { name: "Ember",   beats: "verdant", verb: "burns" },
  verdant: { name: "Verdant", beats: "tide",    verb: "drinks" },
  tide:    { name: "Tide",    beats: "ember",   verb: "douses" },
};
const SPECIALS = {
  surge: { name: "Surge", value: 6, text: "Win and damage is doubled." },
  aegis: { name: "Aegis", value: 3, text: "Take no damage. Mend 2 light." },
  echo:  { name: "Echo",  value: 0, text: "Copies his element, his number +1." },
};
const MAX_HP = 30, HAND_SIZE = 5;

/* ---------- tiny synth: chimes, thuds, a lantern hum ---------- */
const AudioBox = {
  ctx: null, muted: false,
  ensure() {
    if (!this.ctx) { try { this.ctx = new (window.AudioContext || window.webkitAudioContext)(); } catch (e) { /* silent */ } }
    if (this.ctx && this.ctx.state === "suspended") this.ctx.resume();
  },
  tone(freq, dur, type, gain, slideTo) {
    if (this.muted || !this.ctx) return;
    const t = this.ctx.currentTime, osc = this.ctx.createOscillator(), g = this.ctx.createGain();
    osc.type = type || "sine"; osc.frequency.setValueAtTime(freq, t);
    if (slideTo) osc.frequency.exponentialRampToValueAtTime(slideTo, t + dur);
    g.gain.setValueAtTime(gain || 0.12, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    osc.connect(g).connect(this.ctx.destination); osc.start(t); osc.stop(t + dur);
  },
  deal()  { this.tone(520, 0.09, "triangle", 0.05, 760); },
  flip()  { this.tone(340, 0.12, "triangle", 0.09, 620); },
  win(streak) { [523, 659, 784].forEach((f, i) => setTimeout(() => this.tone(f * (1 + streak * 0.06), 0.22, "sine", 0.11), i * 85)); },
  lose()  { this.tone(220, 0.34, "sawtooth", 0.05, 130); },
  clash() { this.tone(180, 0.18, "square", 0.06, 90); this.tone(920, 0.1, "triangle", 0.05); },
  heal()  { this.tone(440, 0.25, "sine", 0.08, 880); },
  fanfare(winGame) {
    const notes = winGame ? [523, 659, 784, 1047, 784, 1047] : [392, 330, 262, 196];
    notes.forEach((f, i) => setTimeout(() => this.tone(f, 0.4, "triangle", 0.12), i * 170));
  },
};

/* ---------- deck ---------- */
let uid = 0;
function buildDeck(rng) {
  const deck = [];
  for (const suit of Object.keys(SUITS))
    for (let v = 2; v <= 9; v++) deck.push({ id: uid++, suit, value: v, special: null });
  for (const sp of Object.keys(SPECIALS))
    for (let i = 0; i < 2; i++) deck.push({ id: uid++, suit: "special", value: SPECIALS[sp].value, special: sp });
  for (let i = deck.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [deck[i], deck[j]] = [deck[j], deck[i]];
  }
  return deck;
}
function mulberry(seed) {
  let a = seed >>> 0;
  return () => { a |= 0; a = (a + 0x6D2B79F5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}

/* ---------- state ---------- */
const G = {
  diff: "keen", rng: Math.random, deck: [], round: 0, busy: false, over: false,
  player: null, keeper: null, focusIdx: 0,
  stats: { won: 0, lost: 0, clash: 0, bestStreak: 0, biggestHit: 0 },
  history: [], // player's played suits, for the Keeper's memory
  spentHigh: 0, // player's spent 8s and 9s; Ruthless presses when they are gone
};
function newFighter() { return { hp: MAX_HP, hand: [], streakSuit: null, streak: 0 }; }

function startGame(seed) {
  G.rng = seed != null ? mulberry(seed) : Math.random;
  G.deck = buildDeck(G.rng);
  G.round = 0; G.busy = false; G.over = false; G.history = []; G.spentHigh = 0; G.focusIdx = 0;
  G.player = newFighter(); G.keeper = newFighter();
  G.stats = { won: 0, lost: 0, clash: 0, bestStreak: 0, biggestHit: 0 };
  for (let i = 0; i < HAND_SIZE; i++) { G.player.hand.push(G.deck.pop()); G.keeper.hand.push(G.deck.pop()); }
  $("logList").innerHTML = "";
  $("diffTag").textContent = G.diff[0].toUpperCase() + G.diff.slice(1);
  show("tableScreen");
  nextRound();
}

/* ---------- round flow ---------- */
function nextRound() {
  if (G.over) return;
  G.round++;
  $("roundBanner").textContent = "Round " + G.round;
  $("keeperSlot").innerHTML = ""; $("playerSlot").innerHTML = "";
  $("verdict").textContent = "Choose a card from your hand.";
  renderAll(true);
}
function drawUp(fighter) {
  while (fighter.hand.length < HAND_SIZE && G.deck.length) fighter.hand.push(G.deck.pop());
}

function playCard(index) {
  if (G.busy || G.over) return;
  const mine = G.player.hand[index];
  if (!mine) return;
  AudioBox.ensure();
  G.busy = true;
  const his = keeperChoose();
  G.player.hand.splice(index, 1);
  G.keeper.hand.splice(G.keeper.hand.indexOf(his), 1);
  if (mine.suit !== "special") G.history.push(mine.suit);
  if (!mine.special && mine.value >= 8) G.spentHigh++;
  G.focusIdx = Math.max(0, Math.min(G.focusIdx, G.player.hand.length - 1));
  renderHands();
  const pSlot = $("playerSlot"), kSlot = $("keeperSlot");
  pSlot.innerHTML = ""; kSlot.innerHTML = "";
  const pEl = cardEl(mine); pEl.classList.add("flipped"); pSlot.appendChild(pEl);
  const back = backEl(); back.classList.add("flipped"); kSlot.appendChild(back);
  AudioBox.flip();
  $("verdict").textContent = "The Keeper commits his card…";
  setTimeout(() => {
    const kEl = cardEl(his); kEl.classList.add("flipped");
    kSlot.innerHTML = ""; kSlot.appendChild(kEl);
    AudioBox.flip();
    setTimeout(() => resolve(mine, his, pEl, kEl), 480);
  }, 620);
}

/* Effective power of card `a` against card `b`. Echo mirrors b. */
function powerOf(a, b) {
  if (a.special === "echo") {
    if (b.special) return { power: b.value + 1, suit: "special", note: "echoes the special" };
    return { power: b.value + 1, suit: b.suit, note: "echoes " + SUITS[b.suit].name };
  }
  let power = a.value, note = "";
  if (a.suit !== "special" && b.suit !== "special" && SUITS[a.suit].beats === b.suit) {
    power += 4; note = SUITS[a.suit].name + " " + SUITS[a.suit].verb + " " + SUITS[b.suit].name + " (+4)";
  }
  return { power, suit: a.suit, note };
}

function resolve(mine, his, pEl, kEl) {
  const pm = powerOf(mine, his), pk = powerOf(his, mine);
  let verdict, logLine;
  const label = (c) => c.special ? SPECIALS[c.special].name : SUITS[c.suit].name + " " + c.value;

  if (pm.power === pk.power) {
    G.stats.clash++;
    hurt("player", 1); hurt("keeper", 1);
    G.player.streak = 0; G.player.streakSuit = null;
    G.keeper.streak = 0; G.keeper.streakSuit = null;
    pEl.classList.add("loser"); kEl.classList.add("loser");
    verdict = "A clash at " + pm.power + " — both lanterns sputter (−1 each).";
    logLine = "<b>R" + G.round + "</b> " + label(mine) + " vs " + label(his) + " — clash";
    AudioBox.clash();
  } else if (pm.power > pk.power) {
    let dmg = pm.power - pk.power;
    const suit = pm.suit;
    if (suit !== "special" && G.player.streakSuit === suit) G.player.streak++;
    else { G.player.streakSuit = suit === "special" ? null : suit; G.player.streak = suit === "special" ? 0 : 1; }
    if (G.player.streak > 1) dmg += G.player.streak - 1;
    if (mine.special === "surge") dmg *= 2;
    G.stats.won++; G.stats.bestStreak = Math.max(G.stats.bestStreak, G.player.streak);
    G.stats.biggestHit = Math.max(G.stats.biggestHit, dmg);
    G.keeper.streak = 0; G.keeper.streakSuit = null;
    pEl.classList.add("winner"); kEl.classList.add("loser");
    if (his.special === "aegis") {
      heal("keeper", 2);
      verdict = "Your " + label(mine) + " (" + pm.power + ") beats his Aegis — but the shield drinks the blow and mends him +2.";
      logLine = "<b>R" + G.round + "</b> " + label(mine) + " vs Aegis — blocked";
      AudioBox.heal();
    } else {
      hurt("keeper", dmg);
      verdict = "Your " + label(mine) + " (" + pm.power + ") beats " + label(his) + " (" + pk.power + ")" +
        (pm.note ? " — " + pm.note : "") + ". Keeper −" + dmg + (G.player.streak > 1 ? " (streak ×" + G.player.streak + ")" : "") + ".";
      logLine = "<b>R" + G.round + "</b> " + label(mine) + " beats " + label(his) + " · −" + dmg + " to Keeper";
      AudioBox.win(G.player.streak);
      sparks($("keeperPortrait"), "#f5b64c");
    }
    if (mine.special === "aegis") heal("player", 2);
  } else {
    let dmg = pk.power - pm.power;
    const suit = pk.suit;
    if (suit !== "special" && G.keeper.streakSuit === suit) G.keeper.streak++;
    else { G.keeper.streakSuit = suit === "special" ? null : suit; G.keeper.streak = suit === "special" ? 0 : 1; }
    if (G.keeper.streak > 1) dmg += G.keeper.streak - 1;
    if (his.special === "surge") dmg *= 2;
    G.stats.lost++;
    G.player.streak = 0; G.player.streakSuit = null;
    kEl.classList.add("winner"); pEl.classList.add("loser");
    if (mine.special === "aegis") {
      heal("player", 2);
      verdict = "His " + label(his) + " (" + pk.power + ") strikes your Aegis — no damage, and you mend +2.";
      logLine = "<b>R" + G.round + "</b> Aegis blocks " + label(his);
      AudioBox.heal();
    } else {
      hurt("player", dmg);
      verdict = "His " + label(his) + " (" + pk.power + ") beats your " + label(mine) + " (" + pm.power + ")" +
        (pk.note ? " — " + pk.note : "") + ". You −" + dmg + (G.keeper.streak > 1 ? " (his streak ×" + G.keeper.streak + ")" : "") + ".";
      logLine = "<b>R" + G.round + "</b> " + label(his) + " beats " + label(mine) + " · −" + dmg + " to you";
      AudioBox.lose();
      sparks($("playerHand"), "#7cc4ee");
      $("stage").classList.remove("shaking"); void $("stage").offsetWidth; $("stage").classList.add("shaking");
    }
    if (his.special === "aegis") heal("keeper", 2);
  }

  $("verdict").textContent = verdict;
  const li = document.createElement("li"); li.innerHTML = logLine;
  const list = $("logList"); list.prepend(li);
  while (list.children.length > 7) list.lastChild.remove();
  renderBars(); renderScore();

  setTimeout(() => {
    if (G.keeper.hp <= 0 || G.player.hp <= 0) return endGame();
    drawUp(G.player); drawUp(G.keeper);
    if (!G.player.hand.length && !G.keeper.hand.length) return endGame();
    G.busy = false;
    nextRound();
  }, 1750);
}

function hurt(who, dmg) {
  const f = G[who]; f.hp = Math.max(0, f.hp - dmg);
  floater(who === "keeper" ? $("keeperPortrait") : $("playerHand"), "−" + dmg, who === "keeper" ? "#f5b64c" : "#ff8a6b");
  const p = who === "keeper" ? $("keeperPortrait") : document.querySelector(".portrait.you");
  p.classList.add("hurt"); setTimeout(() => p.classList.remove("hurt"), 700);
}
function heal(who, n) {
  const f = G[who]; f.hp = Math.min(MAX_HP, f.hp + n);
  floater(who === "keeper" ? $("keeperPortrait") : $("playerHand"), "+" + n, "#93d98a");
}

function endGame() {
  G.over = true; G.busy = false;
  const win = G.keeper.hp <= 0 || (G.player.hp > G.keeper.hp);
  const draw = G.player.hp === G.keeper.hp && G.keeper.hp > 0;
  $("endArt").textContent = draw ? "☾" : win ? "✦" : "☾";
  $("endTitle").textContent = draw ? "Two lanterns, one flame" : win ? "The lanterns are yours" : "Your light gutters out";
  $("endText").textContent = draw
    ? "Deck spent, both lanterns still burning at " + G.player.hp + ". The Keeper bows — an honourable draw."
    : win
      ? (G.keeper.hp <= 0 ? "The Keeper's last flame sighs and goes dark. " : "The deck runs dry and your lantern burns brighter. ") +
        "You finish with " + G.player.hp + " light after " + G.round + " rounds."
      : "The Keeper trims his wick and smiles in the dark. He keeps " + G.keeper.hp +
        " light; you lasted " + G.round + " rounds. Shuffle up and challenge him again.";
  $("endStats").innerHTML =
    chip(G.stats.won, "rounds won") + chip(G.stats.lost, "rounds lost") +
    chip(G.stats.bestStreak, "best streak") + chip(G.stats.biggestHit, "biggest hit");
  show("endScreen");
  AudioBox.fanfare(win && !draw);
}
const chip = (n, label) => '<div class="statChip"><b>' + n + "</b><span>" + label + "</span></div>";

/* ---------- the Keeper's brains ---------- */
function keeperChoose() {
  const hand = G.keeper.hand;
  if (G.diff === "cozy") return hand[Math.floor(G.rng() * hand.length)];
  // Guess the player's likely element: Keen reads recent habit, Ruthless
  // also counts which of the player's strong cards are already spent.
  const recent = G.history.slice(G.diff === "ruthless" ? -8 : -4);
  const counts = { ember: 0, verdant: 0, tide: 0 };
  recent.forEach((s) => counts[s]++);
  const feared = Object.keys(counts).sort((a, b) => counts[b] - counts[a])[0];
  const counter = Object.keys(SUITS).find((s) => SUITS[s].beats === feared);
  let best = null, bestScore = -Infinity;
  for (const card of hand) {
    let score = G.rng() * (G.diff === "ruthless" ? 1.2 : 3.2);
    if (card.special === "aegis") score += G.keeper.hp <= 9 ? 5.5 : 0.4;
    else if (card.special === "surge") score += G.player.hp <= 12 ? 5 : 2.4;
    else if (card.special === "echo") score += 3.4;
    else {
      score += card.value * 0.55;
      if (card.suit === counter && counts[feared] > 0) score += 3.6;
      if (G.keeper.streakSuit === card.suit && G.keeper.streak >= 1) score += 1.8;
      if (card.value >= 8 && G.round < 4) score -= 1.6; // save the big guns
      // Ruthless counts: once the challenger's 8s and 9s are spent, press
      // with mid cards instead of hoarding them for a threat that is gone.
      if (G.diff === "ruthless" && G.spentHigh >= 2 && card.value >= 6) score += 1.7;
    }
    if (score > bestScore) { bestScore = score; best = card; }
  }
  return best;
}

/* ---------- rendering ---------- */
const ICONS = {
  ember: '<svg viewBox="0 0 64 64"><path d="M32 4c4 12 16 18 16 32a16 16 0 1 1-32 0c0-8 4-13 8-19 1 5 3 8 6 10-1-8 0-16 2-23z" fill="#d9542b"/><path d="M32 30c3 6 8 9 8 15a8 8 0 1 1-16 0c0-6 5-9 8-15z" fill="#f5b64c"/></svg>',
  tide: '<svg viewBox="0 0 64 64"><path d="M6 26c7-8 14-8 21 0s14 8 21 0 8-6 10-4v10c-7 8-14 8-21 0s-14-8-21 0-8 6-10 4z" fill="#2b7fb8"/><path d="M6 44c7-8 14-8 21 0s14 8 21 0 8-6 10-4v10c-7 8-14 8-21 0s-14-8-21 0-8 6-10 4z" fill="#7cc4ee"/></svg>',
  verdant: '<svg viewBox="0 0 64 64"><path d="M54 8C30 10 14 24 12 50c26-2 40-18 42-42z" fill="#3f9142"/><path d="M14 52C24 36 38 22 52 12" stroke="#e8f5d8" stroke-width="3.5" fill="none" stroke-linecap="round"/></svg>',
  surge: '<svg viewBox="0 0 64 64"><path d="M36 4L14 38h14l-6 22 26-36H32z" fill="#7a4fa3"/></svg>',
  aegis: '<svg viewBox="0 0 64 64"><path d="M32 4l20 7v16c0 15-9 26-20 33C21 53 12 42 12 27V11z" fill="#7a4fa3"/><path d="M32 12l13 4.5V27c0 10-6 18-13 23-7-5-13-13-13-23V16.5z" fill="#cdb1ec"/></svg>',
  echo: '<svg viewBox="0 0 64 64"><circle cx="32" cy="32" r="9" fill="#7a4fa3"/><path d="M18 18a20 20 0 0 0 0 28M46 18a20 20 0 0 1 0 28" stroke="#7a4fa3" stroke-width="5" fill="none" stroke-linecap="round"/></svg>',
};
function cardEl(card) {
  const el = document.createElement("div");
  const kind = card.special || card.suit;
  el.className = "card " + (card.special ? "special" : card.suit);
  const corner = card.special ? SPECIALS[card.special].value || "✦" : card.value;
  const name = card.special ? SPECIALS[card.special].name : SUITS[card.suit].name;
  const text = card.special ? SPECIALS[card.special].text
    : SUITS[card.suit].name + " " + SUITS[card.suit].verb + " " + SUITS[SUITS[card.suit].beats].name + ".";
  el.innerHTML =
    '<div class="corner">' + corner + "</div>" +
    '<div class="pip">' + ICONS[kind] + "</div>" +
    '<div class="cardName">' + name + "</div>" +
    '<div class="cardText">' + text + "</div>" +
    '<div class="corner bottom">' + corner + "</div>";
  el.title = name + (card.special ? "" : " " + card.value) + " — " + text;
  return el;
}
function backEl(small) {
  const el = document.createElement("div");
  el.className = "card back" + (small ? " small" : "");
  el.innerHTML = '<div class="backMoon">☾</div>';
  return el;
}
function renderHands(deal) {
  const kh = $("keeperHand"); kh.innerHTML = "";
  G.keeper.hand.forEach((_, i) => {
    const b = backEl(true);
    b.style.transform = "rotate(" + (i - (G.keeper.hand.length - 1) / 2) * 4 + "deg)";
    if (deal) { b.classList.add("dealt"); b.style.animationDelay = i * 60 + "ms"; }
    kh.appendChild(b);
  });
  const ph = $("playerHand"); ph.innerHTML = "";
  G.player.hand.forEach((card, i) => {
    const el = cardEl(card);
    el.classList.add("playable");
    el.style.transform = "rotate(" + (i - (G.player.hand.length - 1) / 2) * 3.2 + "deg)";
    if (deal) { el.classList.add("dealt"); el.style.animationDelay = i * 70 + "ms"; }
    if (i === G.focusIdx) el.classList.add("focused");
    const hint = document.createElement("div"); hint.className = "keyHint"; hint.textContent = i + 1;
    el.appendChild(hint);
    el.addEventListener("click", () => playCard(i));
    el.addEventListener("mouseenter", () => { G.focusIdx = i; markFocus(); });
    ph.appendChild(el);
  });
  $("deckInfo").textContent = G.deck.length + " cards left in the deck · " +
    (G.player.hand.length + G.keeper.hand.length) + " in hands";
}
function markFocus() {
  [...$("playerHand").children].forEach((el, i) => el.classList.toggle("focused", i === G.focusIdx));
}
function renderBars() {
  for (const who of ["player", "keeper"]) {
    const hp = G[who].hp, fill = $(who + "HpFill");
    fill.style.width = (hp / MAX_HP * 100) + "%";
    fill.classList.toggle("low", hp <= 8);
    $(who + "HpText").textContent = hp;
    const f = G[who];
    $(who + "Streak").textContent = f.streak >= 2 ? "Streak ×" + f.streak + " " + SUITS[f.streakSuit].name : "";
  }
}
function renderScore() {
  $("scoreWon").textContent = G.stats.won;
  $("scoreLost").textContent = G.stats.lost;
  $("scoreClash").textContent = G.stats.clash;
  $("scoreStreak").textContent = G.stats.bestStreak;
  $("scoreHit").textContent = G.stats.biggestHit;
}
function renderAll(deal) { renderHands(deal); renderBars(); renderScore(); if (deal) AudioBox.deal(); }

function floater(anchor, text, color) {
  const r = anchor.getBoundingClientRect(), stage = $("stage").getBoundingClientRect();
  const el = document.createElement("div");
  el.className = "floater"; el.textContent = text; el.style.color = color;
  el.style.left = (r.left - stage.left + r.width / 2 - 20) + "px";
  el.style.top = (r.top - stage.top - 8) + "px";
  $("floaters").appendChild(el);
  setTimeout(() => el.remove(), 1300);
}
function sparks(anchor, color) {
  const r = anchor.getBoundingClientRect(), stage = $("stage").getBoundingClientRect();
  for (let i = 0; i < 16; i++) {
    const s = document.createElement("div");
    s.className = "spark"; s.style.background = color;
    const x = r.left - stage.left + r.width / 2, y = r.top - stage.top + r.height / 2;
    s.style.left = x + "px"; s.style.top = y + "px";
    $("floaters").appendChild(s);
    const ang = Math.random() * Math.PI * 2, dist = 46 + Math.random() * 80;
    s.animate([
      { transform: "translate(0,0)", opacity: 1 },
      { transform: "translate(" + Math.cos(ang) * dist + "px," + (Math.sin(ang) * dist - 30) + "px)", opacity: 0 },
    ], { duration: 750 + Math.random() * 450, easing: "ease-out" }).onfinish = () => s.remove();
  }
}

/* ---------- screens & input ---------- */
function show(id) {
  for (const s of ["titleScreen", "tableScreen", "endScreen"]) $(s).classList.toggle("hidden", s !== id);
}
function buildTitle() {
  const fan = $("titleFan"); fan.innerHTML = "";
  const showCards = [
    { suit: "ember", value: 9, special: null }, { suit: "tide", value: 7, special: null },
    { suit: "special", value: 6, special: "surge" }, { suit: "verdant", value: 8, special: null },
    { suit: "special", value: 3, special: "aegis" },
  ];
  showCards.forEach((c, i) => {
    const el = cardEl(c);
    el.style.transform = "rotate(" + (i - 2) * 9 + "deg) translateY(" + Math.abs(i - 2) * 12 + "px)";
    fan.appendChild(el);
  });
  const lan = $("lanterns");
  [90, 300, 520, 740, 960, 1160].forEach((x, i) => {
    const l = document.createElement("div");
    l.className = "lantern"; l.style.left = x + "px";
    l.style.animationDelay = (i * 0.9) + "s";
    l.style.transform = "scale(" + (0.8 + (i % 3) * 0.22) + ")";
    lan.appendChild(l);
  });
}
document.querySelectorAll(".diffBtn").forEach((b) => b.addEventListener("click", () => {
  G.diff = b.dataset.diff;
  document.querySelectorAll(".diffBtn").forEach((x) => x.classList.toggle("selected", x === b));
  AudioBox.ensure(); AudioBox.deal();
}));
$("startBtn").addEventListener("click", () => { AudioBox.ensure(); startGame(); });
$("againBtn").addEventListener("click", () => startGame());
$("menuBtn").addEventListener("click", () => show("titleScreen"));
$("quitBtn").addEventListener("click", () => { G.over = true; show("titleScreen"); });
$("howBtn").addEventListener("click", () => $("helpOverlay").classList.remove("hidden"));
$("helpClose").addEventListener("click", () => $("helpOverlay").classList.add("hidden"));
$("muteBtn").addEventListener("click", toggleMute);
function toggleMute() {
  AudioBox.muted = !AudioBox.muted;
  $("muteBtn").textContent = "Sound: " + (AudioBox.muted ? "off" : "on");
}
document.addEventListener("keydown", (e) => {
  const helpOpen = !$("helpOverlay").classList.contains("hidden");
  if (e.key === "h" || e.key === "H") { $("helpOverlay").classList.toggle("hidden"); return; }
  if (e.key === "m" || e.key === "M") { toggleMute(); return; }
  if (helpOpen) { if (e.key === "Escape" || e.key === "Enter") $("helpOverlay").classList.add("hidden"); return; }
  if (!$("titleScreen").classList.contains("hidden")) {
    if (e.key === "Enter" || e.key === " ") { AudioBox.ensure(); startGame(); }
    return;
  }
  if (!$("endScreen").classList.contains("hidden")) {
    if (e.key === "Enter" || e.key === " ") startGame();
    return;
  }
  if (G.busy || G.over) return;
  const n = parseInt(e.key, 10);
  if (n >= 1 && n <= G.player.hand.length) playCard(n - 1);
  else if (e.key === "ArrowRight") { G.focusIdx = Math.min(G.player.hand.length - 1, G.focusIdx + 1); markFocus(); }
  else if (e.key === "ArrowLeft") { G.focusIdx = Math.max(0, G.focusIdx - 1); markFocus(); }
  else if (e.key === "Enter" || e.key === " ") playCard(G.focusIdx);
});

/* ---------- screenshot poses (deterministic, for the dossier) ---------- */
function pose(name) {
  if (name === "title") { show("titleScreen"); return; }
  startGame(20261218);
  if (name === "table" || name === "duel") {
    // Stage a mid-duel moment: some light spent, a streak running,
    // one dramatic reveal frozen on the table.
    G.round = 6;
    G.player.hp = 21; G.keeper.hp = 17;
    G.player.streakSuit = "ember"; G.player.streak = 2;
    G.stats = { won: 3, lost: 2, clash: 1, bestStreak: 2, biggestHit: 7 };
    G.player.hand = [
      { id: 901, suit: "ember", value: 8, special: null },
      { id: 902, suit: "tide", value: 5, special: null },
      { id: 903, suit: "special", value: 6, special: "surge" },
      { id: 904, suit: "verdant", value: 9, special: null },
      { id: 905, suit: "special", value: 0, special: "echo" },
    ];
    G.keeper.hand = G.keeper.hand.slice(0, 5);
    $("roundBanner").textContent = "Round 6";
    const mine = { id: 910, suit: "ember", value: 7, special: null };
    const his = { id: 911, suit: "verdant", value: 9, special: null };
    const pEl = cardEl(mine); pEl.classList.add("winner");
    const kEl = cardEl(his); kEl.classList.add("loser");
    $("playerSlot").innerHTML = ""; $("playerSlot").appendChild(pEl);
    $("keeperSlot").innerHTML = ""; $("keeperSlot").appendChild(kEl);
    $("verdict").textContent = "Your Ember 7 (11) beats Verdant 9 (9) — Ember burns Verdant (+4). Keeper −3 (streak ×2).";
    $("logList").innerHTML =
      "<li><b>R6</b> Ember 7 beats Verdant 9 · −3 to Keeper</li>" +
      "<li><b>R5</b> Ember 6 beats Verdant 5 · −5 to Keeper</li>" +
      "<li><b>R4</b> Tide 8 beats Ember 6 · −6 to you</li>" +
      "<li><b>R3</b> Surge beats Tide 4 · −4 to Keeper</li>";
    G.focusIdx = 0;
    renderAll(false);
    return;
  }
  if (name === "win" || name === "loss") {
    G.round = 11;
    G.stats = { won: 7, lost: 4, clash: 1, bestStreak: 3, biggestHit: 9 };
    if (name === "win") { G.keeper.hp = 0; G.player.hp = 14; }
    else { G.player.hp = 0; G.keeper.hp = 11; }
    endGame();
  }
}

buildTitle();
const shot = new URLSearchParams(location.search).get("shot");
if (shot) pose(shot);
