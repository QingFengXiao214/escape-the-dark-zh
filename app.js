"use strict";

(() => {
  const C = window.TLOU_CONTENT;
  const art = window.TLOU_ART;
  const lessons = window.TLOU_TUTORIAL;
  const app = document.querySelector("#app");
  const nav = document.querySelector("#nav");
  const dialog = document.querySelector("#dialog");
  const dialogInner = document.querySelector("#dialog-inner");
  const STORAGE = "escape-dark-zh-solo-v1";
  let game = null;
  let tutorial = null;
  let campaign = null;
  let teaching = false;
  let archiveTab = "downtown";
  let screen = "home";
  let selected = ["joel", "ellie"];
  let playerCount = 1;
  let displayMap = false;
  let storageOk = true;
  let actionFocus = false;
  const names = { melee: "近战武器", ranged: "远程武器", item: "物品", ammo: "弹药", event: "事件" };
  const stages = {
    prelude: "隔离区序幕", travel: "移动阶段", action: "行动阶段", won: "成功抵达", lost: "旅程结束", practiceDone: "练习结束",
  };
  const div = (css, value) => el("div", css, value);
  const text = (value, css = "") => el("p", css, value);

  function el(tag, css = "", value) {
    const element = document.createElement(tag);
    if (css) element.className = css;
    if (value !== undefined) element.textContent = value;
    return element;
  }

  function button(label, onClick, css = "", detail = "") {
    const control = el("button", css);
    control.type = "button";
    control.append(el("span", "button-label", label));
    if (detail) control.append(el("small", "button-detail", detail));
    control.addEventListener("click", onClick);
    return control;
  }

  function pathImage(source, { decorative = true, lazy = true } = {}) {
    const image = el("img", "art-img");
    image.src = source;
    image.alt = decorative ? "" : "卡牌插画";
    if (lazy) image.loading = "lazy";
    image.draggable = false;
    return image;
  }

  function crop(entry, css = "", cover = false) {
    const frame = div("art-frame " + css);
    if (!entry) return frame;
    const { src, box, ratio } = entry;
    const [x, y, w, h] = box;
    const cut = div("art-cut");
    cut.style.aspectRatio = ratio;
    cut.style.setProperty("--crop-ratio", ratio);
    if (cover) frame.classList.add("crop-cover");
    const image = pathImage(src, { lazy: !cover });
    image.style.width = 100 / w + "%";
    image.style.height = 100 / h + "%";
    image.style.left = -100 * x / w + "%";
    image.style.top = -100 * y / h + "%";
    cut.append(image);
    frame.append(cut);
    return frame;
  }

  const preloadControls = artworkPreloadControls();

  function artworkPreloadControls() {
    const paths = new Set();
    function collect(entries) {
      if (entries.src) paths.add(entries.src);
      else for (const entry of Object.values(entries)) collect(entry);
    }
    collect(art);

    const pending = new Set(paths);
    const row = div("preload-row");
    const control = button("预加载全部美术", preload, "text-button preload-button");
    const label = control.querySelector(".button-label");
    const progress = el("progress", "preload-progress");
    progress.max = paths.size;
    progress.hidden = true;
    progress.setAttribute("aria-label", "美术素材预加载进度");
    const count = el("span", "preload-count");
    const status = el("span", "preload-status");
    status.setAttribute("role", "status");
    row.append(control, progress, count, status);

    function updateProgress() {
      progress.value = paths.size - pending.size;
      count.textContent = `${progress.value} / ${paths.size}`;
    }

    async function preload() {
      control.disabled = true;
      label.textContent = "正在预加载…";
      status.textContent = "";
      progress.hidden = false;
      updateProgress();

      const queue = Array.from(pending).values();
      async function loadImages() {
        for (const source of queue) {
          if (await loadArtwork(source)) pending.delete(source);
          updateProgress();
        }
      }
      await Promise.all(Array.from({ length: Math.min(4, pending.size) }, loadImages));

      progress.hidden = true;
      count.textContent = "";
      if (pending.size === 0) {
        control.hidden = true;
        status.textContent = `已加载全部 ${paths.size} 张美术素材`;
      } else {
        control.disabled = false;
        label.textContent = "重试未加载素材";
        status.textContent = `已加载 ${paths.size - pending.size} / ${paths.size} 张，${pending.size} 张加载失败`;
      }
    }

    return row;
  }

  function loadArtwork(source) {
    return new Promise(resolve => {
      const image = new Image();
      const timeout = setTimeout(() => {
        finish(false);
        image.removeAttribute("src");
      }, 45000);
      function finish(loaded) {
        clearTimeout(timeout);
        image.onload = image.onerror = null;
        resolve(loaded);
      }
      image.onload = () => finish(true);
      image.onerror = () => finish(false);
      image.fetchPriority = "low";
      image.src = source;
    });
  }

  function store() {
    if (!game || teaching || game.s.practice) return;
    try {
      localStorage.setItem(STORAGE, JSON.stringify(game.s));
      storageOk = true;
    } catch {
      storageOk = false;
    }
  }

  function restore(content) {
    if (content?.version !== 1 || !Array.isArray(content.actors) || content.actors.length < 2 || content.actors.length > 5
      || new Set(content.actors.map(actor => actor.id)).size !== content.actors.length || content.practice
      || !content.actors.every(actor => C.characters[actor.id] && C.places[actor.place] && actor.hp >= 0 && actor.hp <= 14
        && actor.gear && actor.inv)
      || !stages[content.stage] || !Array.isArray(content.queue) || !Array.isArray(content.log)
      || !Number.isInteger(content.day) || !Number.isInteger(content.deadline) || !content.regions
      || !C.regions.every(id => Array.isArray(content.regions[id]?.chapters)) || !C.chapters[content.boss]
      || !Array.isArray(content.items) || !content.crafted || !content.upgraded) {
      throw new Error("所选文件不是这个版本的游戏存档。");
    }
    game = new window.TLOU(content);
    playerCount = content.actors.length <= 2 ? (content.playerCount === 2 ? 2 : 1) : content.actors.length;
    selected = content.actors.map(actor => actor.id);
  }

  try {
    const saved = localStorage.getItem(STORAGE);
    if (saved) restore(JSON.parse(saved));
  } catch {
    storageOk = false;
  }

  function header() {
    nav.replaceChildren(button("规则", openGuide, "nav-button"),
      ...(screen === "game" ? [button("日志", openLog, "nav-button")] : []),
      screen === "archive" ? button("返回首页", toHome, "nav-button nav-accent")
        : button(teaching ? "教程菜单" : screen === "game" ? "菜单" : "存档", openMenu, "nav-button nav-accent"));
  }

  function render() {
    header();
    if (screen === "home") {
      app.replaceChildren(home());
    } else if (screen === "archive") {
      app.replaceChildren(archivePage());
    } else {
      app.replaceChildren(table());
      if (actionFocus) {
        const title = document.querySelector(teaching ? "#tutorial-heading" : "#action-title");
        const highlighted = document.querySelector(".choices .tutorial-choice");
        if (highlighted) highlighted.scrollIntoView({ block: "nearest" });
        title?.focus({ preventScroll: true });
        if (matchMedia("(max-width: 800px)").matches) title?.scrollIntoView({ block: "nearest" });
        actionFocus = false;
      }
    }
  }

  function home() {
    const page = div("home shell");
    const hero = el("section", "hero");
    hero.append(crop(art.hero, "hero-art", true));
    const intro = div("hero-copy");
    intro.append(el("h1", "", "最后生还者"), el("div", "hero-subtitle", "逃离黑暗"));
    intro.append(text("从隔离区出发。带上同伴，穿过荒废的城区和林地，活着抵达杰克逊。", "hero-desc"));
    const actions = div("hero-actions");
    const start = button("开始旅程", newGame, "primary hero-button");
    start.disabled = selected.length !== teamSize();
    if (game && !game.ended) actions.append(button("继续第 " + game.s.day + " 天", resume, "primary hero-button"), start);
    else actions.append(start);
    actions.append(button(tutorial && tutorial.at < lessons.steps.length ? "继续教程" : "新手教程", () => startTraining(), "secondary tutorial-entry hero-button"));
    actions.append(button("剧情档案", () => goArchive(), "secondary archive-entry hero-button"));
    intro.append(actions, preloadControls);
    hero.append(intro);
    page.append(hero);

    const section = el("section", "roster");
    const top = div("roster-head");
    const modes = div("player-modes");
    modes.setAttribute("aria-label", "玩家人数");
    for (const count of [1, 2, 3, 4, 5]) {
      const control = button(count === 1 ? "单人" : count + " 人", () => selectMode(count),
        "filter-button" + (count === playerCount ? " current" : ""));
      control.dataset.players = String(count);
      control.title = count === 1 ? "一人操控两名角色" : count + " 人同屏合作，每人操控一名角色";
      control.setAttribute("aria-pressed", String(count === playerCount));
      modes.append(control);
    }
    top.append(el("h2", "", "选择幸存者"), modes);
    section.append(top);
    section.append(text((playerCount === 1 ? "单人操控两名角色" : "同屏合作，每人一名角色") +
      " · 已选 " + selected.length + " / " + teamSize(), "roster-note"));
    const grid = div("roster-grid");
    for (const [id, character] of Object.entries(C.characters)) {
      const chosen = selected.includes(id);
      const card = el("button", "roster-card" + (chosen ? " chosen" : ""));
      card.type = "button";
      card.setAttribute("aria-pressed", String(chosen));
      card.setAttribute("aria-label", character.name + (chosen ? "，已选" : "，未选"));
      card.append(crop(art.people[id], "roster-photo"));
      const info = div("roster-info");
      info.append(el("strong", "", character.name), statLine(character.stats));
      card.append(info, el("span", "pick-mark", chosen ? "✓" : "＋"));
      card.addEventListener("click", () => {
        selected = chosen ? selected.filter(value => value !== id) : [...selected.slice(-(teamSize() - 1)), id];
        render();
        const updated = Array.from(document.querySelectorAll(".roster-card"))[Object.keys(C.characters).indexOf(id)];
        updated?.focus({ preventScroll: true });
      });
      grid.append(card);
    }
    section.append(grid);
    page.append(section);
    return page;
  }

  function teamSize() { return Math.max(2, playerCount); }

  function selectionForGame() {
    return [...selected, ...Object.keys(C.characters).filter(id => !selected.includes(id))].slice(0, teamSize());
  }

  function selectMode(count) {
    playerCount = count;
    selected = selectionForGame();
    render();
    document.querySelector('.player-modes [data-players="' + count + '"]')?.focus({ preventScroll: true });
  }

  function resume() {
    screen = "game";
    displayMap = false;
    closeDialog();
    render();
    window.scrollTo(0, 0);
  }

  function startTraining(restart = false) {
    if (!teaching) campaign = game;
    if (restart || !tutorial || tutorial.at >= lessons.steps.length) {
      tutorial = { game: lessons.tutorialGame(), at: 0 };
    }
    teaching = true;
    game = tutorial.game;
    resume();
  }

  function toHome() {
    if (teaching) {
      game = campaign;
      teaching = false;
    }
    if (game?.s.practice) game = campaign;
    closeDialog();
    screen = "home";
    render();
    window.scrollTo(0, 0);
  }

  function lessonStep() { return teaching ? lessons.steps[tutorial.at] : null; }

  function lessonAction(entry) {
    if (!teaching) return true;
    const step = lessonStep();
    const expected = step && lessons.target(game, step);
    return Boolean(expected && entry.method === expected.method && lessons.equal(entry.args, expected.args));
  }
  function newGame() {
    if (selected.length !== teamSize()) return;
    if (game && !game.ended) {
      openDialog("重新开始？", text("新旅程会替换这个浏览器中的自动存档。"),
        [button("保存旧存档到文件", exportSave, "secondary"),
          button("开始新旅程", beginGame, "primary")]);
    } else beginGame();
  }
  function beginGame() {
    game = window.TLOU.create(selected);
    game.s.playerCount = playerCount;
    store();
    resume();
  }

  function table() {
    const wrap = div("shell table");
    wrap.append(calendar());
    const layout = div("table-layout");
    if (game.s.actors.length >= 3) layout.classList.add("large-crew");
    layout.append(crew(), expedition(), actionPanel());
    wrap.append(layout);
    return wrap;
  }

  function calendar() {
    const state = game.s;
    const panel = div("timeline panel");
    const head = div("timeline-head");
    head.append(el("strong", "", state.practice ? "章节练习" : state.stage === "prelude" ? "隔离区序幕" : "第 " + state.day + " 天"),
      el("span", "", state.stage === "prelude" ? "准备出发" : stages[state.stage]));
    const cells = div("days");
    cells.setAttribute("aria-label", "幸存者第 " + state.day + " 天，感染者第 " + state.deadline + " 格");
    for (let i = 1; i <= 17; i++) {
      const marker = div("day" + (window.TLOU_RULES.outbreak.has(i) ? " outbreak" : "") +
        (i < state.day ? " past" : "") + (i === state.day ? " current" : "") + (i === state.deadline ? " deadline" : ""),
      i === 17 ? "×" : i);
      marker.title = i === state.deadline ? "感染者的当前位置" : window.TLOU_RULES.outbreak.has(i) ? "感染暴发日" : "第 " + i + " 天";
      if (window.TLOU_RULES.outbreak.has(i)) marker.append(symbol("threat", "outbreak-symbol"));
      cells.append(marker);
    }
    const limit = div("timeline-limit");
    limit.append(el("strong", "", Math.max(0, state.deadline - state.day) + " 格"), el("span", "", "感染者距离"));
    panel.append(head, cells, limit);
    return panel;
  }

  function statLine(stats) {
    const row = div("stats");
    for (const [i, face] of ["m", "c", "w"].entries()) {
      const stat = div("trait-stat");
      stat.title = C.DIE_NAMES[face] + " " + stats[i];
      stat.setAttribute("aria-label", stat.title);
      stat.append(crop(art.dice[face], "trait-art"), el("span", "", stats[i]));
      row.append(stat);
    }
    return row;
  }

  function symbol(name, css = "") { return crop(art.symbols[name], "original-symbol " + css); }

  function portraitToken(index, css = "") {
    const actor = game.s.actors[index];
    const token = crop(art.tokens[actor.id][actor.done ? "spent" : "ready"], "portrait-token " + css);
    token.title = game.name(index) + (actor.done ? " · 已行动" : " · 可行动");
    token.setAttribute("role", "img");
    token.setAttribute("aria-label", token.title);
    return token;
  }

  function equipmentTile(actor, kind, index) {
    const held = actor.gear[kind];
    const tile = el("button", "equipment-tile" + (held ? "" : " empty"));
    tile.type = "button";
    tile.addEventListener("click", () => openActor(index));
    tile.setAttribute("aria-label", names[kind] + (held ? "，" + C.gear[held.id].name : "，空置"));
    if (held) {
      const status = kind === "ranged" ? "弹药" : "耐久";
      const maximum = C.gear[held.id].capacity ?? C.gear[held.id].durability;
      tile.title = C.gear[held.id].name + " · " + status + " " + held.remaining + " / " + maximum;
      tile.append(crop(art.cards[C.gear[held.id].art], "equipment-photo", true));
      const track = el("span", "equipment-track");
      track.setAttribute("aria-label", status + " " + held.remaining + " / " + maximum);
      for (let slot = 0; slot < maximum; slot++) {
        track.append(symbol(kind === "ranged" ? "ammo" : "durability", slot < held.remaining ? "filled" : "empty-slot"));
      }
      tile.append(track, el("strong", "equipment-name", C.gear[held.id].name));
    } else {
      tile.append(el("span", "equipment-empty", names[kind] + " · 空"));
    }
    return tile;
  }

  function crew() {
    const panel = div("crew");
    const heading = div("section-head");
    heading.append(el("h2", "", "幸存者"), el("span", "muted", game.s.actors.length + " 名"));
    panel.append(heading);
    game.s.actors.forEach((actor, index) => {
      const character = C.characters[actor.id];
      const card = el("article", "actor panel");
      const bio = div("actor-bio");
      bio.append(crop(art.people[actor.id], "actor-photo"));
      const info = div("actor-main");
      info.append(el("h3", "", character.name), statLine(character.stats), text(game.place(actor.place), "actor-location"));
      bio.append(info);
      const vital = div("vital");
      vital.append(el("span", "", "生命"), el("strong", actor.hp <= 4 ? "low" : "", actor.hp + " / 14"));
      const gauge = div("gauge" + (actor.hp <= 4 ? " low" : ""));
      gauge.setAttribute("role", "progressbar");
      gauge.setAttribute("aria-valuemin", "0");
      gauge.setAttribute("aria-valuemax", "14");
      gauge.setAttribute("aria-valuenow", String(actor.hp));
      gauge.setAttribute("aria-label", character.name + "生命");
      const fill = div("gauge-fill");
      fill.style.width = actor.hp / 14 * 100 + "%";
      gauge.append(fill);
      const equipment = div("equipment");
      equipment.append(...["ranged", "melee"].map(kind => equipmentTile(actor, kind, index)));
      const note = actor.ability ? C.abilities[actor.ability][0] : character.flaw + " " + actor.flaw + " / 3";
      const state = game.fight?.inert?.includes(index) ? "眩晕" : actor.done ? "已行动" : actor.moved ? "已移动" : "待命";
      const footer = div("actor-footer");
      const status = div("actor-status");
      status.append(portraitToken(index), el("span", "actor-state" + (actor.done ? " spent" : ""), state));
      footer.append(status, el("span", "", note));
      const inventoryClass = lessonStep()?.actor === index ? "actor-open tutorial-choice" : "actor-open";
      const open = button("查看装备与准备", () => openActor(index), inventoryClass);
      open.dataset.actor = String(index);
      card.append(bio, vital, gauge, equipment, footer, open);
      panel.append(card);
    });
    const signals = div("supplies panel");
    for (const [icon, label, count] of [["item", "公共物品", game.s.items.length], ["boss", "头目标记", game.s.bossMarkers.length + " / 6"]]) {
      const supply = div("supply-item");
      supply.title = label + " " + count;
      supply.append(symbol(icon), el("b", "", count), el("span", "screen-reader", label));
      signals.append(supply);
    }
    panel.append(signals);
    return panel;
  }

  function expedition() {
    const panel = div("expedition-column");
    const head = div("section-head");
    head.append(el("h2", "", game.s.encounter && !displayMap ? "当前遭遇" : "行进路线"));
    if (game.s.encounter) {
      head.append(button(displayMap ? "返回遭遇" : "查看地图", () => { displayMap = !displayMap; render(); }, "text-button"));
    } else head.append(el("span", "muted", "隔离区 → 杰克逊"));
    panel.append(head);
    panel.append(game.s.encounter && !displayMap ? encounter() : map());
    return panel;
  }

  function map() {
    const panel = div("map-wrap panel");
    const map = div("map");
    const canvas = el("canvas", "map-routes");
    canvas.width = 1000;
    canvas.height = 1030;
    canvas.setAttribute("aria-hidden", "true");
    const ctx = canvas.getContext("2d");
    for (const route of C.routes) {
      const [start, end] = route.map(id => C.places[id]);
      const ax = start.x * 10;
      const ay = start.y * 10.3;
      const bx = end.x * 10;
      const by = end.y * 10.3;
      ctx.beginPath();
      ctx.moveTo(ax, ay);
      ctx.bezierCurveTo(ax + (bx - ax) * 0.50, ay, ax + (bx - ax) * 0.50, by, bx, by);
      ctx.strokeStyle = game.blocked(route) ? "#a36756" : "#a6946c";
      ctx.lineWidth = 3;
      ctx.setLineDash(game.blocked(route) ? [8, 9] : []);
      ctx.stroke();
    }
    map.append(canvas);
    for (const [id, loc] of Object.entries(C.places)) {
      const at = game.s.regions[id];
      const team = game.people(id);
      const cls = "map-node" + (team.length ? " occupied" : "") + (id === "jackson" ? " destination" : "") + (at?.cleared ? " cleared" : "");
      const marker = button(loc.name, () => openPlace(id), cls);
      marker.style.left = loc.x + "%";
      marker.style.top = loc.y + "%";
      marker.prepend(crop(art.locations[id], "node-art", true));
      if (at) {
        const danger = div("threats");
        danger.setAttribute("aria-label", "威胁 " + at.threat);
        for (let i = 0; i < 4; i++) {
          if (i < at.threat) danger.append(symbol("threat", "threat-chip" + (i === 1 ? " route-chip" : "")));
          else danger.append(el("i", "threat-slot" + (i === 1 ? " route-slot" : "")));
        }
        marker.append(danger);
      }
      if (team.length) {
        const group = div("node-team");
        group.append(...team.map(i => portraitToken(i)));
        marker.append(group);
      }
      map.append(marker);
    }
    const legend = div("map-legend");
    const threatKey = div("icon-key");
    threatKey.append(symbol("threat", "threat-chip"), el("span", "", "威胁"));
    legend.append(el("span", "key open-key", "可通行"), el("span", "key blocked-key", "封锁"), threatKey);
    panel.append(map, legend);
    return panel;
  }

  function encounter() {
    const active = game.s.encounter;
    const card = C.chapters[active.id];
    const fight = game.s.fight;
    const panel = el("article", "scene panel");
    panel.append(crop(art.cards[card.id], "scene-art", true));
    const story = div("scene-copy");
    story.append(text(game.place(active.place) + " / " + (active.boss ? "终局" : "章节"), "scene-location"));
    story.append(el("h3", "", card.title), text(card.story, "story"));
    if (fight) {
      const counter = div("combat-labels");
      if (card.id === 19200) counter.append(el("span", "", "第 " + (fight.wave + 1) + " 波"));
      counter.append(el("span", "", fight.round > 0 ? "第 " + fight.round + " 轮" : "战前"),
        el("span", "", "近战伤害 " + fight.spec.melee), el("span", "", "远程伤害 " + (fight.smoke ? 0 : fight.spec.ranged)));
      story.append(counter);
      const selections = game.view().options?.filter(option => ["changeDieTo", "removeChosen"].includes(option.method)) || [];
      const dice = div("dice-row");
      fight.dice.forEach((face, index) => {
        const label = "第 " + (index + 1) + " 枚 · " + C.DIE_NAMES[face];
        const choice = selections.find(option => option.args[0] === index && lessonAction(option));
        const css = "enemy-die" + (face.length === 2 ? " paired" : "");
        const item = choice ? el("button", css + " interactive" + (teaching ? " tutorial-choice" : "")) : div(css);
        if (choice) {
          item.type = "button";
          item.addEventListener("click", () => execute(choice));
        }
        item.title = label;
        item.setAttribute("aria-label", label);
        item.append(el("sup", "", index + 1), crop(art.dice[face], "die-art"));
        dice.append(item);
      });
      if (!fight.dice.length) dice.append(text("当前敌骰清空。", "muted"));
      story.append(dice);
    }
    const rules = el("details", "scene-rule");
    rules.append(el("summary", "", "查看章节规则"), text(card.rule));
    story.append(rules);
    panel.append(story);
    return panel;
  }

  function actionPanel() {
    const panel = div("action-column");
    const head = div("section-head");
    head.append(el("h2", "", "行动"));
    if (game.s.practice) head.append(button("返回档案", goArchive, "text-button"));
    else if (!teaching) head.append(el("span", "muted", storageOk ? "已自动存档" : "可导出存档"));
    panel.append(head);
    if (teaching) {
      panel.append(tutorialPanel());
      if (!lessonStep()) return panel;
    }
    const current = game.view();
    const currentPanel = el("section", "action-panel panel");
    const summary = div("action-summary");
    const title = el("h3", "", current.title);
    title.id = "action-title";
    title.tabIndex = -1;
    summary.append(title, text(current.text));
    if (current.loot) summary.append(gearPreview(current.loot));
    currentPanel.append(summary);
    const controls = div("choices");
    if (game.ended) {
      if (game.s.practice) {
        const id = game.s.practice;
        controls.append(button("返回剧情档案", goArchive, "primary"),
          button("再练一次", () => preparePractice(id), "secondary practice-retry"));
      } else controls.append(button("返回选角", toHome, "primary"));
    } else {
      if (game.fight && current.options.some(o => o.method === "removeChosen" || o.method === "changeDieTo")) controls.classList.add("tile-choices");
      controls.append(...current.options.map((entry, i) => command(entry, i)));
    }
    currentPanel.append(controls);
    panel.append(currentPanel);
    const recent = div("recent panel");
    recent.append(el("h3", "", "最近记录"));
    recent.append(...game.s.log.slice(-4).reverse().map(entry => text(entry.text, "log-line " + entry.kind)));
    panel.append(recent);
    return panel;
  }

  function tutorialPanel() {
    const stage = lessonStep();
    const section = el("section", "tutorial-guide panel");
    const rail = div("tutorial-rail");
    const progress = el("progress", "tutorial-progress");
    progress.max = lessons.steps.length;
    progress.value = tutorial.at;
    progress.setAttribute("aria-label", "教程进度");
    if (stage) {
      rail.append(el("span", "", "新手教程 · " + lessons.sections[stage.section]),
        el("span", "", tutorial.at + 1 + " / " + lessons.steps.length));
    } else {
      rail.append(el("span", "", "新手教程"), el("span", "", "已完成"));
    }
    const heading = el("h3", "", stage?.title || "可以开始正式旅程了");
    heading.id = "tutorial-heading";
    heading.tabIndex = -1;
    section.append(rail, progress, heading);
    if (stage) {
      section.append(text(stage.detail));
      if (stage.actor !== undefined) {
        section.append(button("打开" + game.name(stage.actor) + "的装备", () => openActor(stage.actor), "primary tutorial-shortcut"));
      }
      if (!lessons.target(game, stage)) {
        section.append(button("从头重练", () => startTraining(true), "secondary tutorial-shortcut"));
      }
    } else {
      section.append(text("正式局会重新洗牌。记住让两名幸存者在同一天抵达杰克逊，并一起打倒头目。"));
      const actions = div("tutorial-finish");
      actions.append(button("回到选角", toHome, "primary"), button("再练一遍", () => startTraining(true), "secondary"));
      section.append(actions);
    }
    return section;
  }

  function command(entry, index = 0) {
    const control = button(entry.label, () => execute(entry), "choice " + entry.style, entry.detail);
    const icon = choiceIcon(entry);
    if (icon) {
      const lines = div("choice-copy");
      lines.append(...Array.from(control.childNodes));
      control.append(icon, lines);
      control.classList.add("has-icon");
    }
    control.dataset.method = entry.method;
    control.dataset.index = index;
    if (teaching) {
      const active = lessonAction(entry);
      control.disabled = !active;
      if (active) control.classList.add("tutorial-choice");
    }
    return control;
  }

  function choiceIcon(entry) {
    const [first, second] = entry.args;
    switch (entry.method) {
      case "useCamp": return symbol("camp", "choice-icon");
      case "searchDraw": return symbol("item", "choice-icon");
      case "searchPress": return symbol("boss", "choice-icon");
      case "searchKnown": case "searchBlind": case "searchIntel": case "pickIntel":
        return symbol(["university", "lakeside"].includes(first) ? "stash2" : "stash1", "choice-icon");
      case "explore": case "moveBoth":
        return crop(art.locations[first], "choice-icon choice-photo", true);
      case "chooseGroup":
        return entry.args[3] ? symbol("camp", "choice-icon") : crop(art.locations[first], "choice-icon choice-photo", true);
      case "pickExit":
        return crop(art.locations[second === 1 ? "suburbs" : "downtown"], "choice-icon choice-photo", true);
      case "listenRoll": return crop(art.dice.w, "choice-icon choice-die");
      case "sneakRoll": return crop(art.dice.c, "choice-icon choice-die");
      case "changeDie": return crop(art.dice[second], "choice-icon choice-die");
      case "changeDieTo": case "removeChosen":
        return crop(art.dice[game.fight?.dice[first]], "choice-icon choice-die");
      case "reload": return symbol("ammo", "choice-icon ammo-art");
      case "chooseAction":
        if (second.type === "reload") return symbol("ammo", "choice-icon ammo-art");
        if (second.type === "melee") return crop(art.dice.m, "choice-icon choice-die");
        return crop(art.cards[C.gear[second.id].art], "choice-icon choice-photo", true);
      case "putLoot":
        return portraitToken(first, "choice-icon");
      default: return null;
    }
  }
  function execute(entry) {
    if (!lessonAction(entry)) return;
    closeDialog();
    const prior = game.s.encounter?.id;
    game.act(entry);
    if (teaching) tutorial.at++;
    if (game.s.encounter?.id !== prior) displayMap = false;
    store();
    actionFocus = true;
    render();
  }

  function gearDescription(id) {
    const gear = C.gear[id];
    if (gear.kind === "ranged") return "容量 " + gear.capacity + " 发 · 每轮最多射击 " + gear.rate
      + " 发 · 每次命中移除 " + gear.damage + " 颗敌骰。"
      + (gear.freeReload ? "准备时免费装填。潜行袭击命中时移除三颗敌骰。" : "");
    if (gear.kind === "melee") return "耐久 " + gear.durability + "。近战命中后可消耗一点耐久，额外移除 " + gear.damage + " 颗敌骰。";
    return gear.description;
  }

  function gearPreview(id, count = 1) {
    const item = C.gear[id];
    const row = div("gear-preview");
    if (art.cards[item.art]) row.append(crop(art.cards[item.art], "gear-art", true));
    const detail = div("gear-text");
    detail.append(el("strong", "", item.name + (count > 1 ? " × " + count : "")), text(gearDescription(id)));
    row.append(detail);
    return row;
  }

  function openActor(index) {
    const actor = game.s.actors[index];
    const character = C.characters[actor.id];
    const content = div("inventory-dialog");
    const front = div("inventory-front");
    front.append(crop(art.people[actor.id], "inventory-portrait"));
    const stats = div();
    stats.append(text(game.place(actor.place) + " · 生命 " + actor.hp + " / 14"), statLine(character.stats));
    stats.append(el("h3", "", actor.ability ? "特殊能力 · " + C.abilities[actor.ability][0] : "成长 · " + character.flaw));
    if (actor.ability) stats.append(text(C.abilities[actor.ability][1]));
    else {
      const list = el("ol", "growth-list");
      character.goals.forEach((id, step) => list.append(el("li", step < actor.flaw ? "achieved" : "", C.goals[id])));
      stats.append(list);
    }
    front.append(stats);
    content.append(front);
    const items = div("inventory-grid");
    for (const kind of ["ranged", "melee"]) {
      const slot = actor.gear[kind];
      if (slot) items.append(gearPreview(slot.id));
    }
    Object.entries(actor.inv).forEach(([id, amount]) => items.append(gearPreview(id, amount)));
    content.append(el("h3", "", "武器与物品"), items);
    const preparation = game.prep(index);
    if (game.canCombatKit(index)) {
      preparation.push(window.TLOU_RULES.option("使用医疗包", "useKitDuringRound", [index],
        "恢复自己的两点生命，可在敌人反击前使用，不占战斗行动。"));
    }
    if (preparation.length) {
      const controls = div("choices");
      controls.append(...preparation.map(command));
      content.append(el("h3", "", "准备行动"), controls);
    }
    openDialog(character.name + "的装备", content);
  }

  function openPlace(id) {
    const place = C.places[id];
    const at = game.s.regions[id];
    const content = div("place-dialog");
    content.append(crop(art.locations[id], "place-art", true));
    if (at) {
      content.append(text("威胁 " + at.threat + " / 4 · " + (at.cleared ? "已清理" : "剩余 " + at.chapters.length + " 张章节")));
      const surrounding = C.routes.filter(route => route.slice(0, 2).includes(id) && !route.includes("quarantine"));
      surrounding.forEach(route => {
        const next = route[0] === id ? route[1] : route[0];
        content.append(text("通往" + C.places[next].name + " · " + (game.blocked(route) ? "遭封锁，威胁降到一或零时开放" : "可通行"),
          game.blocked(route) ? "blocked-detail" : ""));
      });
      content.append(el("h3", "", "已知藏匿物资"));
      if (at.known.length) content.append(...at.known.map(id => gearPreview(id)));
      else content.append(text("这里还没有公开的物资。还有 " + at.stash.length + " 张未揭示。"));
      if (at.campKnown) {
        content.append(el("h3", "", "营地"));
        game.campActions(id).forEach(key => content.append(text(C.camp[key].name + " · " + (at.used.includes(key) ? "已使用" : C.camp[key].note))));
      }
    } else {
      content.append(text(id === "jackson" ? "全体幸存者必须在同一天沿已开通的路线抵达，并击败最后的敌人。"
        : "队伍最初所在的地方。西出口去市中心，东出口去郊区。"));
    }
    openDialog(place.name, content);
  }

  function openLog() {
    const list = div("full-log");
    const discard = button("查看弃牌堆", openDiscards, "secondary discard-open");
    list.append(discard);
    for (const entry of [...game.s.log].reverse()) {
      const line = div("full-log-row");
      line.append(el("span", "log-date", entry.day ? "第 " + entry.day + " 天" : "序幕"), text(entry.text, entry.kind));
      list.append(line);
    }
    openDialog("行动日志", list);
  }

  function openDiscards() {
    const list = div("discard-list");
    if (!game.s.discard.length) list.append(text("弃牌堆暂时是空的。"));
    for (const id of [...new Set(game.s.discard)].reverse()) {
      const number = game.s.discard.filter(item => item === id).length;
      if (C.gear[id]) list.append(gearPreview(id, number));
      if (C.chapters[id]) {
        const card = C.chapters[id];
        const preview = div("gear-preview");
        preview.append(crop(art.cards[id], "gear-art", true));
        const detail = div("gear-text");
        detail.append(el("strong", "", card.title), text(card.rule));
        preview.append(detail);
        list.append(preview);
      }
    }
    openDialog("弃牌堆", list, [button("返回行动日志", openLog, "secondary")]);
  }

  function goArchive() {
    if (game?.s.practice) game = campaign;
    closeDialog();
    screen = "archive";
    render();
    window.scrollTo(0, 0);
  }

  function archivePage() {
    const page = div("shell archive");
    const header = div("archive-head");
    header.append(el("h1", "", "剧情档案"),
      text("选五个地点里的任意章节或杰克逊的头目，单独练习。正式旅程会为每个地点随机抽取四张。"));
    const tabs = div("archive-nav");
    tabs.setAttribute("aria-label", "内容分类");
    const categories = Object.fromEntries(C.regions.map(id => [id, C.places[id].name]));
    Object.assign(categories, { jackson: "杰克逊头目", setup: "隔离区与营地", gear: "物品与武器", people: "角色与能力" });
    for (const [id, label] of Object.entries(categories)) {
      const tab = button(label, () => {
        archiveTab = id;
        render();
        document.querySelector('.archive-nav [data-tab="' + id + '"]')?.focus({ preventScroll: true });
      }, "filter-button" + (archiveTab === id ? " current" : ""));
      tab.dataset.tab = id;
      tab.setAttribute("aria-pressed", String(archiveTab === id));
      tabs.append(tab);
    }
    header.append(tabs);
    page.append(header);
    if (archiveTab === "setup") return archiveSetup(page);
    if (archiveTab === "gear") return archiveGear(page);
    if (archiveTab === "people") return archivePeople(page);
    const chapters = archiveTab === "jackson" ? C.boss : C.decks[archiveTab];
    const list = div("archive-grid");
    for (const id of chapters) {
      const card = C.chapters[id];
      const tile = el("button", "archive-tile panel");
      tile.type = "button";
      tile.dataset.chapter = String(id);
      tile.append(crop(art.cards[id], "archive-illustration", true), el("strong", "", card.title));
      tile.addEventListener("click", () => showChapter(id));
      list.append(tile);
    }
    page.append(list);
    return page;
  }

  function showChapter(id) {
    const card = C.chapters[id];
    const body = div("archive-detail");
    body.append(crop(art.cards[id], "archive-detail-art", true), text(card.story), el("h3", "", "本章规则"), text(card.rule));
    if (C.outcomes[id]) {
      const details = el("details", "scene-rule");
      details.append(el("summary", "", "查看检定分支"),
        text("成功 · " + C.outcomes[id][0]), text("失败 · " + C.outcomes[id][1]));
      body.append(details);
    }
    openDialog(card.title, body, [button("练习这张牌", () => preparePractice(id), "primary practice-start")]);
  }

  function preparePractice(id) {
    const card = C.chapters[id];
    const boss = card.place === "jackson";
    const team = selectionForGame();
    const details = div("practice-options");
    details.append(text("这局只结算所选章节。每名幸存者额外带两张弹药、一块砖和一个医疗包。"));
    details.append(text("练习队伍 · " + team.map(id => C.characters[id].name).join("、")));
    const selectors = div("practice-selects");
    const threat = el("select");
    const setting = el("label", "", boss ? "随机头目标记" : "起始威胁");
    for (let n = 0; n <= (boss ? 5 : 4); n++) {
      const level = el("option", "", String(n));
      level.value = String(n);
      threat.append(level);
    }
    threat.value = String(boss ? 0 : C.places[card.place].threat);
    threat.id = "practice-threat";
    setting.append(threat);
    selectors.append(setting);
    const lead = el("select");
    if (!boss) {
      const label = el("label", "", "单独探索的角色");
      for (const id of team) {
        const character = el("option", "", C.characters[id].name);
        character.value = id;
        lead.append(character);
      }
      lead.id = "practice-solo";
      label.append(lead);
      selectors.append(label);
    }
    details.append(selectors);
    const actions = [button(boss ? "进入杰克逊" : "整队练习", () => launchPractice(id, team, false, Number(threat.value)), "primary run-group")];
    if (!boss) actions.push(button("单独练习", () => {
      const ids = [lead.value, ...team.filter(id => id !== lead.value)];
      launchPractice(id, ids, true, Number(threat.value));
    }, "secondary run-solo"));
    openDialog("练习 · " + card.title, details, actions);
  }

  function launchPractice(id, ids, solo, threat) {
    if (!game?.s.practice) campaign = game;
    game = window.TLOU.practice(id, ids, { solo, threat, markers: threat });
    resume();
  }

  function archiveSection(page, title) {
    const section = el("section", "archive-section");
    const items = div("archive-facts");
    section.append(el("h2", "", title), items);
    page.append(section);
    return items;
  }

  function archiveFact(title, paragraphs, icon) {
    const item = el("article", "archive-fact panel");
    const name = div("archive-fact-title");
    if (icon) name.append(symbol(icon));
    name.append(el("h3", "", title));
    item.append(name, ...paragraphs.map(line => text(line)));
    return item;
  }

  function archiveSetup(page) {
    const sizes = ["两至三名幸存者", "四至五名幸存者"];
    [C.exits, C.exitsLarge].forEach((deck, index) => {
      const row = archiveSection(page, "隔离区牌 · " + sizes[index]);
      row.append(...deck.map(card => archiveFact(card.name, [card.text], "stash1")));
    });
    [C.camps, C.campsLarge].forEach((deck, index) => {
      const row = archiveSection(page, "营地牌 · " + sizes[index]);
      row.append(...deck.map(actions => archiveFact(actions.map(id => C.camp[id].name).join(" ＋ "),
        actions.map(id => C.camp[id].note), "camp")));
    });
    const clears = archiveSection(page, "地点清理牌");
    clears.append(...C.clear.map(card => archiveFact(
      card.bench ? "医疗、拾荒和工作台" : "医疗和拾荒",
      ["在场的幸存者各恢复 " + card.rest + " 点生命。", "队伍抽 " + card.items + " 张物品。",
        ...(card.bench ? ["为一把远程武器升级或装满弹药。"] : [])], "item")));
    const markers = archiveSection(page, "头目标记");
    markers.append(
      archiveFact("增加敌骰", ["增加一颗的标记有两枚。增加两颗、三颗的各一枚。"], "boss"),
      archiveFact("关闭战前行动", ["禁止聆听、禁止潜行各一枚。"], "boss"),
      archiveFact("翻开时机", ["进入头目战时翻开标记。第五枚使战斗更加危险，第六枚会让全队立即失败。"], "boss"));
    return page;
  }

  function archiveGear(page) {
    const decks = [
      ["公共物品", C.pool.items], ["起始武器", { pistol: 2, revolver: 2, plank: 2 }],
      ["一号藏匿物资", C.pool.stash1], ["二号藏匿物资", C.pool.stash2],
      ["制作物品", C.pool.craft], ["升级武器", C.pool.upgrade],
    ];
    for (const [title, cards] of decks) {
      const section = el("details", "archive-deck panel");
      const count = Object.values(cards).reduce((sum, n) => sum + n, 0);
      section.append(el("summary", "", title + " · " + count + " 张"));
      section.addEventListener("toggle", () => {
        if (!section.open || section.querySelector(".inventory-grid")) return;
        const grid = div("inventory-grid");
        Object.entries(cards).forEach(([id, amount]) => grid.append(gearPreview(id, amount)));
        section.append(grid);
      });
      if (title === "公共物品") section.open = true;
      page.append(section);
    }
    return page;
  }

  function archivePeople(page) {
    const team = archiveSection(page, "六名幸存者");
    for (const [id, actor] of Object.entries(C.characters)) {
      const card = archiveFact(actor.name + " · " + actor.flaw, actor.goals.map(key => C.goals[key]));
      card.prepend(crop(art.people[id], "archive-portrait"));
      card.querySelector(".archive-fact-title").after(statLine(actor.stats));
      team.append(card);
    }
    const powers = archiveSection(page, "特殊能力");
    powers.append(...Object.values(C.abilities).map(([title, description]) => archiveFact(title, [description])));
    return page;
  }

  function openGuide() {
    const content = div("guide");
    const sections = [
      ["求生目标", "单人操控两名幸存者。同屏合作时每人操控一名，最多五人。让全员同日抵达杰克逊并击败头目。任何人生命归零、感染者的标记追上队伍，或出现第六枚头目标记时，全队失败。"],
      ["开局摆放", "每个地点从七张章节里洗出四张。开局翻开两张隔离区卡，并为队伍抽一张终局头目。四到五人使用专用的隔离区和营地牌。两到三名幸存者共用一把九毫米手枪、一把左轮和两块木板。四到五名幸存者各加一把九毫米手枪和左轮。"],
      ["日历与行动", "第一天直接行动。之后每天先移动，每人最多一格，然后在当前地点探索或扎营一次。位置上第二格威胁标记会锁住相连的路线。暴发日给未清理的地点加一枚威胁。"],
      ["探索与搜寻", "同地点每天只能探索一次。让一人带队翻牌，牌上的领队效果只对指定的人生效。探索后若获得搜寻奖励，全队通常可做两次。可以在任意地点打听情报，也可在当前地点取走公开物资、盲抽或拾荒。"],
      ["搜寻的代价", "在一次搜寻开始时，可以让感染者前进一格并增加一枚头目标记，把本次奖励行动从两次增加到四次。六枚头目标记会立即导致失败。"],
      ["准备与物品", "在移动和章节之间，点幸存者的装备栏可以装填、制作、治疗、升级或交换物品。同名物品叠放。弹药和两类武器使用单独的栏位。"],
      ["聆听、潜行和战斗", "聆听用智慧改变敌骰，潜行用机敏抢到先手。战斗每轮先为参加者选择动作，再一起掷骰并自选结算顺序。近战按属性匹配敌骰，射击和投掷用弹药骰。敌骰全部移除时获胜，否则结算反击。"],
      ["性格成长", "每人的角色板有三个顺序固定的条件。完成当前条件才能勾掉一格，完成三格后选一项特殊能力。"],
    ];
    for (const [title, body] of sections) {
      const section = el("section");
      section.append(el("h3", "", title), text(body));
      content.append(section);
    }
    const legend = div("dice-legend");
    for (const face of ["m", "c", "w"]) {
      const entry = div("dice-key");
      entry.append(crop(art.dice[face], "die-art"), el("span", "", C.DIE_NAMES[face]));
      legend.append(entry);
    }
    content.append(legend);
    content.append(text("规则依据为实体版英文规则书。插画与地图取自对应的桌游模拟器工坊模组。", "guide-source"));
    openDialog("玩法速查", content);
  }

  function openMenu() {
    const options = [];
    if (teaching) {
      openDialog("新手教程", text("回到首页后，可以在这次打开的页面里继续练习。"), [
        button("返回选角页", toHome, "secondary"),
        button("从头重练", () => startTraining(true), "secondary"),
      ]);
      return;
    }
    if (game?.s.practice) {
      openDialog("章节练习", text("练习采用选择的章节和初始威胁，正式局的存档仍可从首页继续。"),
        [button("返回剧情档案", goArchive, "primary")]);
      return;
    }
    if (screen === "game") options.push(button("返回选角页", toHome, "secondary"));
    if (game) options.push(button("导出存档", exportSave, "secondary"));
    options.push(button("读取存档文件", () => document.querySelector("#save-file").click(), "secondary"));
    openDialog("存档与菜单", text("每次操作后在当前浏览器保存进度。导出文件可以备份或转移进度。"), options);
  }

  function exportSave() {
    const url = URL.createObjectURL(new Blob([JSON.stringify(game.s, null, 2)], { type: "application/json" }));
    const link = el("a");
    link.href = url;
    link.download = "逃离黑暗-第" + game.s.day + "天-存档.json";
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 1500);
  }

  async function importSave(event) {
    const picker = event.target;
    const file = picker.files[0];
    if (!file) return;
    const previous = game;
    try {
      restore(JSON.parse(await file.text()));
      resume();
      store();
    } catch (error) {
      game = previous;
      openDialog("读取存档失败", text(error instanceof SyntaxError ? "无法识别这个存档文件。" : "此文件无法作为游戏存档读取。"));
    } finally {
      picker.value = "";
    }
  }

  function openDialog(title, content, actions = []) {
    const head = div("dialog-head");
    const label = el("h2", "", title);
    label.id = "dialog-title";
    head.append(label, button("关闭", closeDialog, "nav-button dialog-close"));
    const body = div("dialog-body");
    body.append(content);
    if (actions.length) {
      const footer = div("dialog-actions");
      footer.append(...actions);
      body.append(footer);
    }
    dialogInner.replaceChildren(head, body);
    dialog.scrollTop = 0;
    if (!dialog.open) dialog.showModal();
  }
  function closeDialog() { if (dialog.open) dialog.close(); }
  document.querySelector("#save-file").addEventListener("change", importSave);
  dialog.addEventListener("pointerdown", event => {
    if (event.target === dialog) closeDialog();
  });
  document.querySelector("#brand").addEventListener("click", toHome);

  render();
})();
