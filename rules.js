"use strict";

(() => {
  const C = window.TLOU_CONTENT;
  const option = (label, method, args = [], detail = "", style = "") => ({ label, method, args, detail, style });
  const call = (method, ...args) => [method, ...args];
  const names = (members, game) => members.map(i => game.name(i)).join("与");
  const copies = counts => Object.entries(counts).flatMap(([name, count]) => Array(count).fill(name));
  const outbreak = new Set([3, 5, 8, 10]);
  const bosses = ["plus1", "plus1", "plus2", "plus3", "noListen", "noSneak"];
  const matching = (face, trait) => face.crit || face.traits.includes(trait);
  const resultName = face => face.crit ? "绝佳·格挡" : C.DIE_NAMES[face.traits] + (face.block ? "·格挡" : "");
  const weaponSlots = ["ranged", "melee"];

  class Expedition {
    constructor(state) {
      this.s = state;
    }

    static create(ids, seed = crypto.getRandomValues(new Uint32Array(1))[0]) {
      if (ids.length < 2 || ids.length > 5 || new Set(ids).size !== ids.length || !ids.every(id => C.characters[id])) {
        throw new Error("请选择两到五名不同的幸存者。");
      }
      const actors = ids.map(id => ({
        id, hp: 14, place: "quarantine", moved: false, done: false, flaw: 0, ability: null,
        gear: { melee: null, ranged: null },
        inv: {},
      }));
      const firearms = ids.length >= 4 ? ["pistol", "revolver", "pistol", "revolver"] : ["pistol", "revolver"];
      firearms.forEach((id, i) => { actors[i].gear.ranged = { id, remaining: C.gear[id].capacity }; });
      actors.slice(0, 2).forEach(actor => { actor.gear.melee = { id: "plank", remaining: C.gear.plank.durability }; });
      const game = new this({
        version: 1, rng: seed || 1, stage: "prelude", day: 1, deadline: 17, actors,
        regions: {}, log: [], queue: [], exits: [], chosen: ids.map(() => null),
        items: [], discard: [], bossMarkers: [], bossSupply: [], boss: null, encounter: null,
        fight: null, crafted: { ...C.pool.craft }, upgraded: { ...C.pool.upgrade }, powers: Object.keys(C.abilities),
      });
      const camps = game.shuffle(C.camps.map((_, i) => i));
      const clear = game.shuffle(C.clear.map((_, i) => i));
      const stash1 = game.shuffle(copies(C.pool.stash1));
      const stash2 = game.shuffle(copies(C.pool.stash2));
      C.regions.forEach((id, i) => {
        game.s.regions[id] = {
          threat: C.places[id].threat, chapters: game.shuffle(C.decks[id]).slice(0, 4),
          camp: camps[i], campKnown: false, used: [], clear: clear[i], cleared: false,
          stash: (i < 3 ? stash1 : stash2).splice(0, 4), known: [], explored: false, retreat: null,
        };
      });
      game.s.items = game.shuffle(copies(C.pool.items));
      game.s.exits = game.shuffle([0, 1, 2]).slice(0, 2);
      game.s.boss = game.shuffle(C.boss)[0];
      game.s.bossSupply = game.shuffle(bosses);
      game.log("你们备好了武器，准备离开隔离区。", "time");
      return game;
    }

    static practice(cardId, ids, { seed, solo = false, threat = 1, markers = 0 } = {}) {
      const card = C.chapters[cardId];
      if (!card) throw new Error("找不到这张章节卡。");
      const game = this.create(ids, seed);
      game.s.practice = card.id;
      game.s.log = [];
      for (const actor of game.s.actors) actor.inv = { ammo: 2, brick: 1, medkit: 1 };
      game.log("章节练习。幸存者带有练习物资，采用所选的地点威胁。", "time");
      if (card.place === "jackson") {
        game.at("university").threat = 1;
        game.s.actors.forEach(actor => { actor.place = "university"; });
        game.s.stage = "travel";
        game.s.boss = card.id;
        const count = Math.max(0, Math.min(5, Math.trunc(markers)));
        game.s.bossMarkers = game.s.bossSupply.splice(0, count);
        game.enterJackson();
      } else {
        const location = game.at(card.place);
        location.chapters = [card.id, ...C.decks[card.place].filter(id => id !== card.id).slice(0, 3)];
        location.threat = Math.max(0, Math.min(4, Math.trunc(threat)));
        location.campKnown = true;
        game.s.actors.forEach(actor => { actor.place = card.place; });
        game.s.stage = "action";
        if (solo) game.beginExplore(card.place, [0], 0);
        else game.explore(card.place, game.people(card.place));
      }
      game.advance();
      return game;
    }

    get ended() { return ["won", "lost", "practiceDone"].includes(this.s.stage); }
    get active() { return this.s.encounter; }
    get largeParty() { return this.s.actors.length >= 4; }
    name(i) { return C.characters[this.s.actors[i].id].name; }
    place(id) { return C.places[id].name; }
    at(id) { return this.s.regions[id]; }
    campActions(place) { return (this.largeParty ? C.campsLarge : C.camps)[this.at(place).camp]; }
    exitCard(index) { return (this.largeParty ? C.exitsLarge : C.exits)[index]; }
    people(place) { return this.s.actors.map((p, i) => p.place === place ? i : -1).filter(i => i >= 0); }
    roll(n) {
      let value = this.s.rng | 0;
      value ^= value << 13;
      value ^= value >>> 17;
      value ^= value << 5;
      this.s.rng = value >>> 0;
      return Math.floor(this.s.rng / 4294967296 * n);
    }

    shuffle(input) {
      const values = [...input];
      for (let i = values.length - 1; i > 0; i--) {
        const j = this.roll(i + 1);
        [values[i], values[j]] = [values[j], values[i]];
      }
      return values;
    }

    survivorDie(index) {
      const actor = C.characters[this.s.actors[index].id];
      const faces = ["m", "c", "w", actor.double, actor.shield, ""];
      const side = this.roll(6);
      return { traits: faces[side], block: side >= 4, crit: side === 5 };
    }

    chapterDie() { return C.DIE_FACES[this.roll(6)]; }
    log(text, kind = "") {
      this.s.log.push({ day: this.s.stage === "prelude" ? 0 : this.s.day, text, kind });
      if (this.s.log.length > 360) this.s.log.shift();
    }

    add(...tasks) {
      if (!this.ended) this.s.queue.unshift(...tasks);
    }

    prompt(title, text, options, extra = {}) {
      this.add({ title, text, options, ...extra });
    }

    act(action) {
      if (this.ended || !action) return;
      if (action.method === "useKitDuringRound") {
        this.useKitDuringRound(...action.args);
        return;
      }
      const queued = this.s.queue[0];
      if (queued) {
        if (!queued.options?.includes(action)) return;
        this.s.queue.shift();
      }
      this[action.method](...action.args);
      this.advance();
    }

    advance() {
      while (!this.ended) {
        const qualified = this.s.actors.findIndex(p => p.flaw === 3 && !p.ability && !p.powerPrompt);
        if (qualified >= 0 && this.s.powers.length) {
          this.s.actors[qualified].powerPrompt = true;
          this.prompt(this.name(qualified) + "克服了性格弱点", "选择一张特殊能力，此后可以在符合条件时使用。",
            this.s.powers.map(id => option(C.abilities[id][0], "learn", [qualified, id], C.abilities[id][1])));
        }
        const next = this.s.queue[0];
        if (!Array.isArray(next)) break;
        const [method, ...args] = this.s.queue.shift();
        this[method](...args);
      }
    }

    noOp() {}
    end(stage, reason) {
      this.s.stage = stage;
      this.s.reason = reason;
      this.s.queue = [];
      this.log(reason, stage === "won" ? "good" : "danger");
    }

    damage(i, amount, note) {
      if (amount < 1 || this.ended) return;
      const p = this.s.actors[i];
      p.hp = Math.max(0, p.hp - amount);
      this.log(this.name(i) + "失去 " + amount + " 点生命。" + (note || ""), "danger");
      if (p.hp === 0) this.end("lost", this.name(i) + "没能活下来。");
    }

    heal(i, amount) {
      const p = this.s.actors[i];
      const restored = Math.min(14 - p.hp, amount);
      if (!restored) return;
      p.hp += restored;
      this.log(this.name(i) + "恢复 " + restored + " 点生命。", "good");
    }

    pressure() {
      if (this.ended) return;
      this.s.deadline--;
      const marker = this.s.bossSupply.pop();
      this.s.bossMarkers.push(marker);
      this.log("感染推进一格，在杰克逊旁放上一枚面朝下的头目标记。", "danger");
      this.checkEnd();
    }

    checkEnd() {
      if (this.s.day >= this.s.deadline) this.end("lost", "感染者追上了队伍。日历上的两枚标记相遇了。");
      else if (this.s.bossMarkers.length >= 6) this.end("lost", "第六枚头目标记落下，杰克逊已被攻陷。");
    }

    threat(place, delta) {
      const at = this.at(place);
      if (!at) return;
      const was = at.threat;
      at.threat = Math.max(0, Math.min(4, at.threat + delta));
      if (was !== at.threat) this.log(this.place(place) + "威胁从 " + was + " 降到 " + at.threat + "。", "good");
    }

    milestone(index, goal) {
      const p = this.s.actors[index];
      if (C.characters[p.id].goals[p.flaw] !== goal) return;
      p.flaw++;
      this.log(this.name(index) + "完成成长条件「" + C.goals[goal] + "」。", "good");
    }

    learn(index, id) {
      this.s.actors[index].ability = id;
      this.s.powers.splice(this.s.powers.indexOf(id), 1);
      this.log(this.name(index) + "习得「" + C.abilities[id][0] + "」。", "good");
    }

    blocked(route) { return Boolean(route[2] && this.at(route[2]).threat >= 2); }
    moves(index) {
      const p = this.s.actors[index];
      if (this.s.stage !== "travel" || p.moved) return [];
      return C.routes.filter(route => route.slice(0, 2).includes(p.place) && !this.blocked(route))
        .map(route => route[0] === p.place ? route[1] : route[0])
        .filter(place => !["quarantine", "jackson"].includes(place));
    }

    canReachJackson() {
      return this.s.stage === "travel" && this.s.actors.every(p => !p.moved && C.routes.some(
        route => route[0] === p.place && route[1] === "jackson" && !this.blocked(route)));
    }

    groups(local, max = 2) {
      const groups = local.map(i => [i]);
      if (max === 2 && local.length === 2) groups.unshift(local);
      return groups;
    }

    view() {
      if (this.ended) {
        const title = this.s.practice ? (this.s.stage === "lost" ? "练习止步于此" : "章节练习结束")
          : this.s.stage === "won" ? "杰克逊的灯亮着" : "旅程止步于此";
        return { title, text: this.s.reason, options: [] };
      }
      if (this.s.queue.length) return this.s.queue[0];
      if (this.s.stage === "prelude") return this.preludeView();
      if (this.s.stage === "travel") return this.travelView();
      return this.actionView();
    }

    preludeView() {
      const options = [option("互换初始枪械", "swap", [], "每人各拿一块木板，手枪和左轮可以互换。")];
      if (this.s.actors.length > 2) {
        options.splice(0, 1, option("分配起始武器", "startingWeapons", [], "可以把装备交给其他幸存者，保留武器的装填和耐久。"));
      }
      this.s.actors.forEach((_, i) => {
        this.s.exits.forEach((id, exit) => {
          const direction = exit === 0 ? "西出口 · 市中心" : "东出口 · 郊区";
          const picked = this.s.chosen[i] === exit;
          const card = this.exitCard(id);
          options.push(option((picked ? "✓ " : "") + this.name(i) + "走" + direction, "pickExit", [i, exit],
            card.name + "。 " + card.text, picked ? "selected" : ""));
        });
      });
      if (this.s.chosen.every(side => side !== null)) options.unshift(option("确认离开隔离区", "leave", [], "", "primary"));
      return { title: "离开隔离区", text: "分别为每名角色选一条出路。同行时共享这条路线给出的物品。", options };
    }

    swap() {
      const [a, b] = this.s.actors;
      [a.gear.ranged, b.gear.ranged] = [b.gear.ranged, a.gear.ranged];
    }
    startingWeapons() {
      const options = [];
      for (const [index, actor] of this.s.actors.entries()) {
        for (const type of weaponSlots) {
          const slot = actor.gear[type];
          if (slot) options.push(option(this.name(index) + " · " + C.gear[slot.id].name,
            "startingReceiver", [index, type]));
        }
      }
      options.push(option("完成分配", "noOp", [], "", "primary"));
      this.prompt("分配起始武器", "选择谁的哪件武器要换人。起始武器已经装满。", options);
    }

    startingReceiver(index, type) {
      const options = this.s.actors.flatMap((actor, recipient) => recipient === index ? [] : [
        option((actor.gear[type] ? "与" : "交给") + this.name(recipient) + (actor.gear[type] ? "交换" : ""),
          "assignStarting", [index, recipient, type]),
      ]);
      options.push(option("返回", "startingWeapons", [], "", "quiet"));
      this.prompt("由谁携带？", "对方已有同类武器时，两人交换。", options);
    }

    assignStarting(from, to, type) {
      this.tradeWeapons(from, to, type);
      this.startingWeapons();
    }
    pickExit(index, exit) { this.s.chosen[index] = exit; }

    leave() {
      const used = [0, 1].filter(side => this.s.chosen.includes(side));
      if (used.length === 2) {
        this.prompt("先结算哪条出口？", "两队分别领取各自路线的奖励和代价。", [
          option("先结算西出口", "resolveExits", [[0, 1]]),
          option("先结算东出口", "resolveExits", [[1, 0]]),
        ]);
      } else {
        this.resolveExits(used);
      }
    }

    resolveExits(sides) {
      const tasks = [];
      sides.forEach(side => {
        const place = side ? "suburbs" : "downtown";
        const members = this.s.chosen.flatMap((choice, i) => choice === side ? [i] : []);
        const route = this.exitCard(this.s.exits[side]);
        for (const i of members) this.s.actors[i].place = place;
        this.at(place).campKnown = true;
        this.log(names(members, this) + "从" + (side ? "东" : "西") + "出口抵达" + this.place(place) + "。");
        if (route.intel) tasks.push(...route.intel.map(loc => call("intel", loc)));
        else tasks.push(call("chooseIntel", 2, []));
        tasks.push(call("drawItems", members, route.items, route.name), call("hurtGroup", members, route.cost, route.name));
      });
      this.add(...tasks, call("beginAction"));
    }

    travelView() {
      const options = [];
      this.s.actors.forEach((_, i) => this.moves(i).forEach(place => options.push(
        option(this.name(i) + " → " + this.place(place), "move", [i, place]))));
      const origin = this.s.actors[0].place;
      if (this.s.actors.every(actor => actor.place === origin && !actor.moved)) {
        for (const place of this.moves(0)) options.unshift(option("全队 → " + this.place(place), "moveBoth", [place]));
      }
      if (this.canReachJackson()) options.unshift(option("全队前往杰克逊", "enterJackson", [], "终局战斗。所有幸存者必须这一天一起抵达。", "primary"));
      options.push(option("结束移动，开始行动", "beginAction", [], "可以原地停留。"));
      return { title: "移动阶段", text: "每名幸存者可以沿未封锁的路线移动一格。", options };
    }

    move(index, place) {
      if (!this.moves(index).includes(place)) return;
      const p = this.s.actors[index];
      p.place = place;
      p.moved = true;
      this.at(place).campKnown = true;
      this.log(this.name(index) + "抵达" + this.place(place) + "。");
    }

    moveBoth(place) {
      if (!this.s.actors.every((_, index) => this.moves(index).includes(place))) return;
      this.s.actors.forEach((_, index) => this.move(index, place));
    }
    beginAction() { this.s.stage = "action"; }

    actionView() {
      const options = [];
      for (const loc of C.regions) {
        const here = this.people(loc).filter(i => !this.s.actors[i].done);
        if (!here.length) continue;
        const at = this.at(loc);
        if (!at.explored && at.chapters.length) {
          const detail = at.retreat ? "与上次撤退时留下的敌人再战。" : "翻开这里的下一张章节卡。";
          if (here.length > 2) {
            options.push(option("探索" + this.place(loc), "chooseGroup", [loc, here, "explore", null, here], detail, "expedition"));
          } else {
            for (const group of this.groups(here)) {
              options.push(option(names(group, this) + "探索" + this.place(loc), "explore", [loc, group], detail, "expedition"));
            }
          }
        }
        for (const key of this.campActions(loc).filter(id => !at.used.includes(id))) {
          const camp = C.camp[key];
          const eligible = here.filter(i => key !== "ammo" || this.s.actors[i].gear.ranged);
          if (eligible.length > 2) {
            options.push(option(this.place(loc) + " · " + camp.name, "chooseGroup", [loc, eligible, "useCamp", key, []], camp.note));
          } else {
            for (const group of this.groups(eligible, camp.max)) {
              options.push(option(names(group, this) + " · " + camp.name, "useCamp", [loc, group, key], camp.note));
            }
          }
        }
      }
      const stillReady = this.s.actors.some(p => !p.done);
      options.push(option(stillReady ? "跳过余下行动，结束今天" : "结束今天", "nextDay", [], "", stillReady ? "quiet" : "primary"));
      return { title: "行动阶段", text: "每人今天可扎营或探索一次。同一地点每天只翻一张章节卡。", options };
    }

    chooseGroup(place, eligible, action, key, selected) {
      const maximum = key ? C.camp[key].max : eligible.length;
      const options = eligible.flatMap(i => {
        const checked = selected.includes(i);
        if (!checked && selected.length === maximum && maximum !== 1) return [];
        const next = checked ? selected.filter(index => index !== i) : maximum === 1 ? [i] : [...selected, i];
        return [option((checked ? "✓ " : "＋ ") + this.name(i), "chooseGroup",
          [place, eligible, action, key, next], "", checked ? "selected" : "")];
      });
      if (selected.length) {
        const group = eligible.filter(i => selected.includes(i));
        options.unshift(option(key ? "确认使用" + C.camp[key].name : "确认探索", action,
          key ? [place, group, key] : [place, group], "", "primary"));
      }
      options.push(option("返回行动", "noOp", [], "", "quiet"));
      this.prompt("谁去" + (key ? "扎营" : "探索") + "？", "已选 " + selected.length + " 人，最多 " + maximum + " 人。", options);
    }

    nextDay() {
      this.s.day++;
      this.s.actors.forEach(p => { p.done = false; p.moved = false; });
      Object.values(this.s.regions).forEach(at => { at.explored = false; });
      this.s.stage = "travel";
      this.checkEnd();
      if (this.ended) return;
      if (outbreak.has(this.s.day)) {
        for (const region of Object.values(this.s.regions)) {
          if (!region.cleared) region.threat = Math.min(4, region.threat + 1);
        }
        this.log("感染暴发。每处未清理的地点增加一枚威胁，最多四枚。", "danger");
      } else {
        this.log("第 " + this.s.day + " 天开始。", "time");
      }
    }

    useCamp(place, group, key) {
      this.at(place).used.push(key);
      group.forEach(i => { this.s.actors[i].done = true; });
      this.log(names(group, this) + "在" + this.place(place) + "使用了「" + C.camp[key].name + "」。");
      if (key === "scrap") this.drawItems(group, 2, "废料场");
      if (C.camp[key].heal) group.forEach(i => this.heal(i, C.camp[key].heal));
      if (key === "sleep") {
        this.pressure();
        if (!this.ended) group.forEach(i => this.heal(i, 5));
      }
      if (key === "ammo") group.forEach(i => this.refill(i));
      if (key === "manifest") this.chooseIntel(2, []);
    }

    intel(place) {
      const at = this.at(place);
      const id = at.stash.shift();
      if (!id) {
        this.log(this.place(place) + "没有未揭示的物资。");
      } else if (C.gear[id].kind === "event") {
        this.s.discard.push(id);
        this.log("在" + this.place(place) + "识破「" + C.gear[id].name + "」，顺利避开了危险。", "good");
      } else {
        at.known.push(id);
        this.log("情报显示" + this.place(place) + "藏有「" + C.gear[id].name + "」。", "good");
      }
    }

    chooseIntel(count, previous) {
      if (count === 0) return;
      const options = C.regions.filter(place => !previous.includes(place) && this.at(place).stash.length)
        .map(place => option(this.place(place), "pickIntel", [place, count, previous]));
      if (!options.length) return;
      this.prompt("打听情报", "还有 " + count + " 次机会。可以揭示远处的一张藏匿物资。", options);
    }

    pickIntel(place, count, previous) {
      this.intel(place);
      this.chooseIntel(count - 1, [...previous, place]);
    }

    itemCount(index, id) { return this.s.actors[index].inv[id] || 0; }
    freeSlot(index, id) {
      const inv = this.s.actors[index].inv;
      return id === "ammo" || inv[id] > 0 || Object.keys(inv).filter(key => key !== "ammo").length < 3;
    }

    removeItem(index, id) {
      const inventory = this.s.actors[index].inv;
      if (!inventory[id]) return;
      if (--inventory[id] === 0) delete inventory[id];
    }

    drawItems(members, amount, source) {
      const count = Math.min(amount, this.s.items.length);
      const loot = this.s.items.splice(0, count);
      if (count < amount) this.log("公共物品牌堆已经见底。", "time");
      this.add(...loot.map(id => call("giveLoot", id, members, source)));
    }

    giveLoot(id, members, source, returnTo = null) {
      const gear = C.gear[id];
      const options = members.map(i => option("分给" + this.name(i), "putLoot", [i, id, returnTo], this.inventoryHint(i, id)));
      if (returnTo) options.push(option("留在" + this.place(returnTo) + "，保持公开", "leaveLoot", [returnTo, id]));
      options.push(option("弃置", "discardLoot", [id], "", "quiet"));
      this.prompt("发现" + gear.name, source + "。选择谁携带。", options, { loot: id });
    }

    discardLoot(id) { this.s.discard.push(id); this.log("弃置了「" + C.gear[id].name + "」。"); }
    consumeLoot(id, recipients, amount) {
      this.discardLoot(id);
      this.allocateHeal(recipients, amount);
    }
    leaveLoot(place, id) {
      this.at(place).known.push(id);
      this.log("把「" + C.gear[id].name + "」留在" + this.place(place) + "。");
    }

    inventoryHint(index, id) {
      const p = this.s.actors[index];
      const kind = C.gear[id].kind;
      if (kind === "melee" || kind === "ranged") {
        return p.gear[kind] ? "该栏已有" + C.gear[p.gear[kind].id].name + "。" : "有空置的装备栏。";
      }
      return this.freeSlot(index, id) ? "可以放入背包。" : "物品栏已满，可以置换。";
    }

    putLoot(index, id, returnTo) {
      const p = this.s.actors[index];
      const gear = C.gear[id];
      const kind = gear.kind;
      if ((kind === "melee" || kind === "ranged") && p.gear[kind]) {
        const options = [option("替换「" + C.gear[p.gear[kind].id].name + "」", "acceptLoot", [index, id])];
        const nearby = this.people(p.place).filter(i => i !== index && !this.s.actors[i].gear[kind]);
        nearby.forEach(i => options.push(option("改给" + this.name(i), "putLoot", [i, id, returnTo])));
        if (returnTo) options.push(option("留在原地", "leaveLoot", [returnTo, id]));
        options.push(option("弃置新装备", "discardLoot", [id], "", "quiet"));
        this.prompt(this.name(index) + "的装备栏已满", "拿到新武器时，原先的武器会放进弃牌堆。", options, { loot: id });
        return;
      }
      if (kind === "item" && !this.freeSlot(index, id)) {
        const options = Object.keys(p.inv).filter(key => key !== "ammo").map(
          key => option("清出「" + C.gear[key].name + "」这一栏", "replaceItem", [index, key, id]));
        const nearby = this.people(p.place);
        for (const [existing, count] of Object.entries(p.inv)) {
          const aid = C.gear[existing];
          const recipients = aid.self ? [index] : nearby;
          if (count === 1 && aid.heal && recipients.some(i => this.s.actors[i].hp < 14)) {
            options.push(option("用掉「" + aid.name + "」腾出一栏", "consumeAndTake", [index, existing, recipients, id]));
          }
        }
        if (gear.heal) options.push(option("直接使用", "consumeLoot", [id, gear.self ? [index] : this.people(p.place), gear.heal]));
        for (const i of nearby.filter(i => i !== index && this.freeSlot(i, id))) {
          options.push(option("改给" + this.name(i), "putLoot", [i, id, returnTo]));
        }
        if (returnTo) options.push(option("留在原地", "leaveLoot", [returnTo, id]));
        options.push(option("弃置", "discardLoot", [id], "", "quiet"));
        this.prompt(this.name(index) + "的三个物品栏已满", "同名物品可以叠放，弹药单独存放。", options, { loot: id });
        return;
      }
      this.acceptLoot(index, id);
    }

    replaceItem(index, old, next) {
      const inv = this.s.actors[index].inv;
      for (let n = inv[old]; n > 0; n--) this.s.discard.push(old);
      delete inv[old];
      this.acceptLoot(index, next);
    }

    consumeAndTake(index, existing, recipients, id) {
      this.add(call("acceptLoot", index, id));
      this.useHeal(index, existing, recipients);
    }

    acceptLoot(index, id) {
      const actor = this.s.actors[index];
      const gear = C.gear[id];
      if (gear.kind === "melee" || gear.kind === "ranged") {
        if (actor.gear[gear.kind]) this.s.discard.push(actor.gear[gear.kind].id);
        actor.gear[gear.kind] = { id, remaining: gear.capacity ?? gear.durability };
      } else {
        actor.inv[id] = (actor.inv[id] || 0) + 1;
      }
      this.log(this.name(index) + "获得「" + gear.name + "」。", "good");
    }

    allocateHeal(members, amount) {
      members = members.filter(i => this.s.actors[i].hp < 14);
      const missing = members.map(i => 14 - this.s.actors[i].hp);
      const count = Math.min(amount, missing.reduce((a, b) => a + b, 0));
      if (!count) return;
      if (members.length === 1) {
        this.heal(members[0], count);
        return;
      }
      if (members.length > 2) {
        this.chooseHealShare(members, count, []);
        return;
      }
      const choices = [];
      for (let first = Math.min(count, missing[0]); first >= Math.max(0, count - missing[1]); first--) {
        choices.push(option(this.name(members[0]) + " +" + first + " / " + this.name(members[1]) + " +" + (count - first),
          "healDistribution", [members, [first, count - first]]));
      }
      this.prompt("分配恢复量", "同地点的角色可以共享物资带来的恢复。", choices);
    }

    chooseHealShare(members, remaining, assigned) {
      const index = assigned.length;
      const person = members[index];
      if (index === members.length - 1 || !remaining) {
        const result = members.map((_, i) => i < index ? assigned[i] : i === index ? remaining : 0);
        this.healDistribution(members, result);
        return;
      }
      const space = members.slice(index + 1).reduce((total, i) => total + 14 - this.s.actors[i].hp, 0);
      const minimum = Math.max(0, remaining - space);
      const maximum = Math.min(14 - this.s.actors[person].hp, remaining);
      const options = [];
      for (let number = maximum; number >= minimum; number--) {
        options.push(option(this.name(person) + "恢复 " + number + " 点", "chooseHealShare",
          [members, remaining - number, [...assigned, number]]));
      }
      this.prompt("分配恢复量", "还有 " + remaining + " 点可分给此地幸存者。", options);
    }

    healDistribution(members, amounts) { members.forEach((i, j) => this.heal(i, amounts[j])); }
    hurtGroup(members, cost, text) {
      for (const i of members) this.damage(i, cost, text);
    }

    refill(index) {
      const slot = this.s.actors[index].gear.ranged;
      if (!slot) return;
      slot.remaining = C.gear[slot.id].capacity;
      this.log(this.name(index) + "装满了「" + C.gear[slot.id].name + "」。", "good");
    }

    maxReload(index, inCombat = false) {
      const slot = this.s.actors[index].gear.ranged;
      if (!slot) return 0;
      const gear = C.gear[slot.id];
      if (gear.freeReload && inCombat) return 0;
      return Math.min(gear.capacity - slot.remaining, gear.freeReload ? gear.capacity : this.itemCount(index, "ammo"));
    }

    reload(index, amount) {
      const slot = this.s.actors[index].gear.ranged;
      if (!C.gear[slot.id].freeReload) {
        for (let i = 0; i < amount; i++) {
          this.removeItem(index, "ammo");
          this.s.discard.push("ammo");
        }
      }
      slot.remaining += amount;
      this.log(this.name(index) + "为「" + C.gear[slot.id].name + "」装填 " + amount + " 发。", "good");
    }

    prep(index) {
      const options = [];
      if (this.s.queue.length || !["travel", "action"].includes(this.s.stage)) return options;
      const p = this.s.actors[index];
      const nearby = this.people(p.place);
      const ready = this.maxReload(index);
      for (let n = ready; n > 0; n--) options.push(option("装填弹药 · " + n + " 发", "reload", [index, n]));
      for (const id of Object.keys(p.inv)) {
        const detail = C.gear[id];
        const recipients = detail.self ? [index] : nearby;
        if (detail.heal && recipients.some(i => this.s.actors[i].hp < 14)) {
          options.push(option("使用" + detail.name, "useHeal", [index, id, recipients], detail.description));
        }
      }
      for (const [id, parts] of Object.entries(C.recipe)) {
        if (this.s.crafted[id] && parts.every(part => this.itemCount(index, part))) {
          options.push(option("制作" + C.gear[id].name, "craft", [index, id], parts.map(part => C.gear[part].name).join(" ＋ ")));
        }
      }
      const melee = p.gear.melee;
      if (melee && this.s.upgraded[C.gear[melee.id].upgrade] && this.itemCount(index, "binding") && this.itemCount(index, "blade")) {
        options.push(option("升级" + C.gear[melee.id].name, "upgrade", [index, "melee"], "消耗绑带与刀片，按升级后的耐久重新装配。"));
      }
      for (const other of nearby.filter(i => i !== index)) {
        for (const id of Object.keys(p.inv).filter(id => this.freeSlot(other, id))) {
          options.push(option("给" + this.name(other) + "一张" + C.gear[id].name, "trade", [index, other, id]));
        }
        for (const type of ["melee", "ranged"].filter(type => p.gear[type])) {
          const name = C.gear[p.gear[type].id].name;
          const existing = this.s.actors[other].gear[type];
          options.push(option(existing ? "与" + this.name(other) + "交换" + name : "给" + this.name(other) + name,
            "tradeWeapons", [index, other, type], "保留武器当前的弹药和耐久。"));
        }
      }
      if (this.discardChoices([index], true).length) {
        options.push(option("整理并弃置装备", "chooseDiscard", [index], "", "quiet"));
      }
      return options;
    }

    chooseDiscard(index) {
      const options = this.discardChoices([index], true).map(([i, kind, id]) =>
        option("弃掉" + C.gear[id].name, "loseCard", [i, kind, id]));
      options.push(option("返回", "noOp", [], "", "quiet"));
      this.prompt(this.name(index) + " · 整理装备", "弃掉的牌会放进弃牌堆。", options);
    }

    useHeal(index, id, recipients, amount = C.gear[id].heal) {
      this.removeItem(index, id);
      this.s.discard.push(id);
      this.log(this.name(index) + "使用「" + C.gear[id].name + "」。", "good");
      this.allocateHeal(recipients, amount);
    }

    craft(index, id) {
      C.recipe[id].forEach(part => {
        this.removeItem(index, part);
        this.s.discard.push(part);
      });
      this.s.crafted[id]--;
      this.log(this.name(index) + "合成了「" + C.gear[id].name + "」。", "good");
      this.putLoot(index, id, null);
    }

    upgrade(index, type) {
      const p = this.s.actors[index];
      const slot = p.gear[type];
      const upgraded = C.gear[slot.id].upgrade;
      if (!upgraded || !this.s.upgraded[upgraded]) return;
      if (type === "melee") ["binding", "blade"].forEach(id => {
        this.removeItem(index, id);
        this.s.discard.push(id);
      });
      this.s.upgraded[upgraded]--;
      this.acceptLoot(index, upgraded);
    }

    trade(from, to, id) { this.removeItem(from, id); this.acceptLoot(to, id); }
    tradeWeapons(from, to, kind) {
      const a = this.s.actors[from].gear;
      const b = this.s.actors[to].gear;
      [a[kind], b[kind]] = [b[kind], a[kind]];
      this.log(this.name(from) + "和" + this.name(to) + "交换了装备。");
    }

    explore(place, group) {
      if (group.length === 1) this.beginExplore(place, group, group[0]);
      else this.prompt("谁来带队？", "章节卡上写给领队的效果只由这一人结算。",
        group.map(i => option(this.name(i) + "带队", "beginExplore", [place, group, i])));
    }

    beginExplore(place, members, leader) {
      const loc = this.at(place);
      loc.explored = true;
      members.forEach(i => { this.s.actors[i].done = true; });
      const id = loc.chapters[0];
      this.s.encounter = { id, place, members, leader, branch: loc.retreat?.branch ?? 0, boss: false };
      const card = C.chapters[id];
      if (loc.retreat) {
        this.log(names(members, this) + "回到「" + card.title + "」的遭遇。");
        this.prompt(card.title, "上次撤退时留下的敌人还在这里。重新设置敌骰，跳过登场效果。",
          [option("重新开战", "startFight", [], "", "primary")]);
      } else {
        this.milestone(leader, "lead");
        this.log(this.name(leader) + "翻开「" + card.title + "」。");
        this.prompt(card.title, card.rule, [option("结算章节", "resolveChapter", [], "", "primary")]);
      }
    }

    enterJackson() {
      if (!this.canReachJackson()) return;
      this.s.actors.forEach(p => { p.place = "jackson"; p.moved = true; });
      this.s.encounter = { id: this.s.boss, place: "jackson", members: this.people("jackson"), leader: 0, branch: 0, boss: true };
      const card = C.chapters[this.s.boss];
      this.log("全队同日抵达杰克逊。最后一道关卡就在前面。", "time");
      if (card.kind === "bossFedra") {
        this.prompt("谁走在前面？", card.rule, this.s.actors.map((_, i) => option(this.name(i), "pickBossLeader", [i])));
      } else {
        this.prompt(card.title, card.rule, [option("开战", "startFight", [], "", "primary")]);
      }
    }

    pickBossLeader(leader) { this.active.leader = leader; this.resolveChapter(); }

    resolveChapter() {
      const { id, place, members, leader } = this.active;
      const card = C.chapters[id];
      const threat = this.at(place)?.threat || 0;
      const fight = call("startFight");
      const search = call("finishChapter", true);
      const clear = call("finishChapter", false);
      const hazard = (team = members, dice = threat, damage = 1) => call("hazard", team, dice, damage, card.title);
      switch (card.kind) {
        case "combat": case "boss": this.startFight(); break;
        case "safe": this.finishChapter(true); break;
        case "hazard": this.add(hazard(), search); break;
        case "ambush": this.add(hazard(), fight); break;
        case "bossFedra": this.add(hazard([leader], 1, 2), fight); break;
        case "hurtLead":
          this.damage(leader, 1, card.title);
          this.startFight();
          break;
        case "disarm":
          this.active.disarmed = leader;
          this.startFight();
          break;
        case "charge":
          this.prompt("怎么对付循声者？", "正面冲击的敌骰较少，诱敌则能先聆听、潜行。", [
            option("冲上去", "pickBranch", [0], "近战伤害三点。"),
            option("引诱敌人", "pickBranch", [1], "近战伤害两点。"),
          ]);
          break;
        case "fireflies":
          this.prompt("火萤还在交火", "决定要不要停下帮他们。", [
            option("援助火萤", "startFight", [], "", "primary"), option("继续赶路", "walkOn", [], "你们从交火声旁绕开。"),
          ]);
          break;
        case "surrender": {
          const options = [option("拒绝搜查", "refuse", [], "领队先掷一颗命中骰，然后开战。")];
          if (this.discardChoices(members, true).length || members.some(i => this.itemCount(i, "ammo"))) {
            const cardCount = members.reduce((n, i) => n + Object.values(this.s.actors[i].inv).reduce((a, b) => a + b, 0)
              + Object.values(this.s.actors[i].gear).filter(Boolean).length, 0);
            if (cardCount >= 2) options.unshift(option("交出两张牌", "giveUpCards", [2, members], "守卫会让你们通过。"));
          }
          this.prompt("要交出装备吗？", "交出两张牌或拒绝搜查。", options);
          break;
        }
        case "wisdom":
          this.prompt("由谁来尝试？", "三次内累计两次智慧，或掷出一次绝佳。", members.map(i =>
            option(this.name(i) + "进行检定", "traitTest", [[i], "w", 3, 2, false, 0, search, clear])));
          break;
        case "dodge":
          this.traitTest([leader], "c", 1, 1, false, 0, fight, call("failedDodge", leader));
          break;
        case "patrol":
          this.traitTest(members, "c", 1, members.length, false, 0, search, call("failedPatrol"));
          break;
        case "pressure":
          this.traitTest(members, "w", 3, threat, true, 1, search, clear);
          break;
        case "food": this.foodDecision([...members]); break;
        case "trap": this.add(hazard([leader]), call("trapDecision", leader)); break;
        case "collapse":
          this.hurtGroup(members, 2, "坍塌的碎石砸了下来。");
          if (!this.ended) this.prompt("现在撤离，还是搜一下房间？", "两种选择都移除两枚威胁。", [
            option("立刻撤离", "finishChapter", [false, 2]),
            option(this.name(leader) + "进去搜", "searchCollapse", [leader], "再失去一点生命，然后可以搜寻。"),
          ]);
          break;
        default: throw new Error("未找到本章节的规则。");
      }
    }

    pickBranch(branch) { this.active.branch = branch; this.startFight(); }
    walkOn() {
      this.log("你们避开火萤与守卫的交火，从废墟旁绕行。");
      this.finishChapter(false);
    }
    failedDodge(leader) { this.damage(leader, 2, "没能闪开。"); this.startFight(); }
    failedPatrol() {
      this.add(call("hazard", this.active.members, this.at(this.active.place).threat, 1, "巡逻队开火"), call("finishChapter", false));
    }
    refuse() { this.add(call("hazard", [this.active.leader], 1, 2, "守卫开火"), call("startFight")); }
    searchCollapse(index) { this.damage(index, 1, "离开房间时被落石刮伤。"); this.finishChapter(true, 2); }

    trapDecision(leader) {
      const finish = call("finishChapter", true);
      const fail = call("failedTrap", leader);
      this.prompt("怎么把腿从捕兽夹里抽出来？", "失败再失去一点生命。", [
        option("解开机关", "traitTest", [[leader], "c", 1, 1, false, 0, finish, fail], "一次机敏。"),
        option("撬开铁齿", "traitTest", [[leader], "w", 2, 2, false, 0, finish, fail], "两次内累计两次智慧。"),
      ]);
    }

    failedTrap(index) { this.damage(index, 1, "绷紧的铁齿撕开了伤口。"); this.finishChapter(true); }
    foodDecision(members) {
      if (!members.length) return this.finishChapter(true);
      const [index, ...rest] = members;
      this.prompt(this.name(index) + "要吃吗？", "尝一口需做一次智慧检定。成功恢复三点生命，失败损失一点。",
        [option("试吃", "eat", [index, rest]), option("走开", "foodDecision", [rest])]);
    }

    eat(index, rest) {
      const face = this.survivorDie(index);
      this.log(this.name(index) + "掷出「" + resultName(face) + "」。");
      if (matching(face, "w")) {
        this.log("你挑中了新鲜的鹿肉。", "good");
        this.heal(index, 3);
      } else this.damage(index, 1, "咬过才知道不是兽肉。你在一旁吐了出来。");
      if (!this.ended) this.foodDecision(rest);
    }

    traitTest(members, trait, attempts, target, cumulative, penalty, success, failure, score = 0) {
      if (target === 0) return this.testResult(true, success);
      this.prompt("进行" + C.DIE_NAMES[trait] + "检定", "需要 " + target + " 次成功，已累计 " + score + " 次。还有 " + attempts + " 轮。",
        [option("掷角色骰", "rollTest", [members, trait, attempts, target, cumulative, penalty, success, failure, score], "", "primary")]);
    }

    rollTest(members, trait, attempts, target, cumulative, penalty, success, failure, score) {
      const faces = members.map(i => this.survivorDie(i));
      this.log(faces.map((face, j) => this.name(members[j]) + "掷出「" + resultName(face) + "」").join("，") + "。");
      score += faces.filter(face => matching(face, trait)).length;
      if (faces.some(face => face.crit) || score >= target) {
        this.testResult(true, success);
        return;
      }
      if (penalty) this.hurtGroup(members, penalty, "这一轮还没能脱险。");
      if (this.ended) return;
      if (attempts === 1) {
        this.testResult(false, failure);
      } else {
        this.traitTest(members, trait, attempts - 1, target, cumulative, penalty, success, failure, score);
      }
    }

    testResult(passed, consequence) {
      this.log(passed ? "检定成功。" : "检定失败。", passed ? "good" : "danger");
      const outcome = C.outcomes[this.active.id]?.[passed ? 0 : 1];
      if (outcome) this.log(outcome);
      this.add(consequence);
    }

    discardChoices(members, ammo) {
      const entries = [];
      for (const index of members) {
        const p = this.s.actors[index];
        for (const id of Object.keys(p.inv).filter(id => id !== "ammo" || ammo)) entries.push([index, "item", id]);
        for (const kind of ["ranged", "melee"].filter(type => p.gear[type])) entries.push([index, kind, p.gear[kind].id]);
      }
      return entries;
    }

    loseCard(index, kind, id) {
      if (kind === "item") this.removeItem(index, id);
      else this.s.actors[index].gear[kind] = null;
      this.s.discard.push(id);
      this.log(this.name(index) + "弃掉「" + C.gear[id].name + "」。");
    }

    giveUpCards(count, members) {
      if (!count) return this.finishChapter(false);
      this.prompt("还要交出 " + count + " 张牌", "可以交出探索者携带的物品、枪械、近战武器或弹药。",
        this.discardChoices(members, true).map(([i, kind, id]) =>
          option(this.name(i) + "交出" + C.gear[id].name, "giveCard", [i, kind, id, count, members])));
    }

    giveCard(index, kind, id, count, members) {
      this.loseCard(index, kind, id);
      this.giveUpCards(count - 1, members);
    }

    finishChapter(search, removed = 1) {
      if (this.ended) return;
      const loc = this.active.place;
      this.s.fight = null;
      this.threat(loc, -removed);
      this.add(search ? call("searchMenu", loc, 2, true) : call("closeChapter", loc));
    }

    closeChapter(place) {
      const at = this.at(place);
      this.s.discard.push(at.chapters.shift());
      at.retreat = null;
      this.s.encounter = null;
      this.s.fight = null;
      if (this.s.practice) {
        this.end("practiceDone", "这张章节牌已经结算。可以返回剧情档案，重练这张或换一张。");
        return;
      }
      if (!at.chapters.length) {
        at.cleared = true;
        this.log(this.place(place) + "已清理。这里不会再增加威胁。", "good");
        this.clearMenu(place, ["rest", "items", ...(C.clear[at.clear].bench ? ["bench"] : [])]);
      }
    }

    searchMenu(place, remaining, first = false) {
      if (!remaining) return this.closeChapter(place);
      const at = this.at(place);
      const options = [];
      if (first) options.push(option("冒险多搜两次", "searchPress", [place], "损失一天，并增加一枚头目标记。"));
      if (C.regions.some(id => this.at(id).stash.length)) {
        options.push(option("打听情报", "searchIntel", [place, remaining], "揭示任意地点下一张藏匿物资，遇到陷阱可避开。"));
      }
      if (at.known.length) options.push(option("取走已知物资", "searchKnown", [place, remaining]));
      if (at.stash.length) options.push(option("盲抽这里的藏匿物资", "searchBlind", [place, remaining], "抽到危险时会立即触发。"));
      if (this.s.items.length) options.push(option("拾荒，抽一张物品", "searchDraw", [place, remaining]));
      options.push(option("结束搜寻", "closeChapter", [place], "", "quiet"));
      this.prompt("在" + this.place(place) + "搜寻", "全队还有 " + remaining + " 次奖励行动。同一地点的幸存者都可以领用战利品。", options);
    }

    searchPress(place) { this.pressure(); if (!this.ended) this.searchMenu(place, 4); }
    searchIntel(place, remaining) {
      this.add(call("chooseIntel", 1, []), call("searchMenu", place, remaining - 1, false));
    }
    searchDraw(place, remaining) {
      this.add(call("drawItems", this.people(place), 1, "搜寻"), call("searchMenu", place, remaining - 1, false));
    }
    searchKnown(place, remaining) {
      this.prompt("取走哪件物资？", "这里已公开的物资可以直接分给同地点的幸存者。",
        this.at(place).known.map((id, i) => option(C.gear[id].name, "raid", [place, i, remaining])));
    }
    raid(place, index, remaining) {
      const [id] = this.at(place).known.splice(index, 1);
      this.add(call("giveLoot", id, this.people(place), "取走藏匿物资"), call("searchMenu", place, remaining - 1, false));
    }
    searchBlind(place, remaining) {
      this.prompt("谁来盲抽？", "如果翻到陷阱，选中的角色承担牌上写给抽牌人的伤害。",
        this.people(place).map(i => option(this.name(i) + "盲抽", "blind", [i, place, remaining])));
    }
    blind(index, place, remaining) {
      this.milestone(index, "blind");
      const id = this.at(place).stash.shift();
      this.log(this.name(index) + "盲抽到「" + C.gear[id].name + "」。");
      this.add(call("searchMenu", place, remaining - 1, false));
      if (id === "hunters") {
        this.s.discard.push(id);
        this.pressure();
      } else if (id === "tripwire") {
        this.s.discard.push(id);
        this.damage(index, 2, "绊线陷阱。");
      } else {
        this.add(call("giveLoot", id, this.people(place), "盲抽藏匿物资", place));
      }
    }

    clearMenu(place, available) {
      if (!available.length) return;
      const reward = C.clear[this.at(place).clear];
      const actions = {
        rest: ["使用医疗物资", "在场角色各恢复 " + reward.rest + " 点生命。"],
        items: ["拾荒", "抽 " + reward.items + " 张物品。"],
        bench: ["使用工作台", "为一把远程武器升级或补满弹药。"],
      };
      const options = available.map(key => option(actions[key][0], "clearReward", [place, key, available], actions[key][1]));
      options.push(option("结束奖励行动", "noOp", [], "", "quiet"));
      this.prompt("已清理" + this.place(place), "这些奖励只能在现在领取。", options);
    }

    clearReward(place, key, available) {
      const members = this.people(place);
      const reward = C.clear[this.at(place).clear];
      this.add(call("clearMenu", place, available.filter(value => key !== value)));
      if (key === "rest") members.forEach(i => this.heal(i, reward.rest));
      if (key === "items") this.drawItems(members, reward.items, "地点清理奖励");
      if (key === "bench") {
        const options = [];
        for (const i of members) {
          const slot = this.s.actors[i].gear.ranged;
          if (!slot) continue;
          const gear = C.gear[slot.id];
          options.push(option("装满" + this.name(i) + "的" + gear.name, "refill", [i]));
          if (this.s.upgraded[gear.upgrade]) options.push(option("升级" + this.name(i) + "的" + gear.name, "upgrade", [i, "ranged"]));
        }
        options.push(option("继续", "noOp", [], "", "quiet"));
        this.prompt("工作台", "选择一把在场角色持有的远程武器。", options);
      }
    }

    hazard(members, count, damage, source) {
      for (const i of [...members].reverse()) this.add(call("rollHits", i, count, 3, false, "hazardResult", [i, damage, source]));
    }

    hazardResult(rolls, index, damage, source) {
      const hits = rolls.filter(Boolean).length;
      this.log(this.name(index) + "在「" + source + "」中掷 " + rolls.length + " 颗命中骰，" + hits + " 颗命中。");
      this.damage(index, hits * damage, source + "。");
    }

    rollHits(index, count, sides, wantsHit, callback, args) {
      const rolls = Array.from({ length: count }, () => this.roll(6) < sides);
      if (rolls.length && this.s.actors[index].ability === "dependable") {
        this.pickReroll(index, rolls, sides, wantsHit, callback, args, []);
      } else {
        this[callback](rolls, ...args);
      }
    }

    pickReroll(index, rolls, sides, wantsHit, callback, args, checked) {
      const buttons = rolls.map((hit, j) => option((checked.includes(j) ? "✓ " : "") + "第 " + (j + 1) + " 枚 · " + (hit ? "命中" : "落空"),
        "toggleReroll", [index, rolls, sides, wantsHit, callback, args, checked, j], "", checked.includes(j) ? "selected" : ""));
      buttons.push(option(checked.length ? "重掷所选骰子" : "保留结果", "applyReroll",
        [rolls, sides, callback, args, checked], "", "primary"));
      this.prompt(this.name(index) + "可发动「稳健」", wantsHit ? "可以重掷落空的骰子。" : "可以重掷命中你的骰子。", buttons);
    }
    toggleReroll(index, rolls, sides, wantsHit, callback, args, checked, j) {
      const next = checked.includes(j) ? checked.filter(k => k !== j) : [...checked, j];
      this.pickReroll(index, rolls, sides, wantsHit, callback, args, next);
    }
    applyReroll(rolls, sides, callback, args, checked) {
      this[callback](rolls.map((hit, j) => checked.includes(j) ? this.roll(6) < sides : hit), ...args);
    }
  }

  window.TLOU_RULES = { Expedition, option, call, matching, resultName, names, outbreak };
})();
