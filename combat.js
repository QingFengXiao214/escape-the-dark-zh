"use strict";

(() => {
  const C = window.TLOU_CONTENT;
  const { Expedition, option, call, matching, resultName } = window.TLOU_RULES;

  class Game extends Expedition {
    startFight(wave = 0, fire = 0) {
      if (this.ended) return;
      const current = this.s.encounter;
      const card = C.chapters[current.id];
      const multi = current.id === 19200;
      const spec = { ...(Array.isArray(card.combat) ? card.combat[multi ? wave : current.branch] : card.combat) };
      const count = current.members.length;
      const drawn = current.boss ? (wave === 0 ? this.s.bossMarkers : []) : [];
      const random = current.boss
        ? drawn.reduce((n, marker) => n + (marker.startsWith("plus") ? Number(marker.slice(4)) : 0), 0)
        : this.at(current.place).threat;
      if (drawn.includes("noListen")) spec.listen = false;
      if (drawn.includes("noSneak")) spec.sneak = false;
      const initial = [..."?".repeat(random), ...(count === 1 ? spec.solo : spec.group.repeat(count))];
      this.s.fight = {
        spec, dice: initial.map(face => face === "?" ? this.chapterDie() : face),
        wave, round: 0, heard: [], hidden: {}, attempts: [], plan: {}, fire, smoke: false, stunned: [],
        actors: [...current.members],
      };
      if (drawn.length) {
        const names = { plus1: "加一颗敌骰", plus2: "加两颗敌骰", plus3: "加三颗敌骰", noListen: "禁止聆听", noSneak: "禁止潜行" };
        this.log("翻开头目标记，" + drawn.map(marker => names[marker]).join("、") + "。", "danger");
      }
      this.log((multi ? "第 " + (wave + 1) + " 波 · " : "") + "布置了 " + initial.length + " 颗敌骰。", "time");
      this.listenMenu();
    }

    get fight() { return this.s.fight; }

    listenMenu() {
      const f = this.fight;
      if (!f.spec.listen || f.heard.length === f.actors.length) return this.sneakMenu();
      const options = f.actors.filter(i => !f.heard.includes(i)).map(i =>
        option(this.name(i) + "聆听", "listenRoll", [i], "智慧可改至多三颗敌骰，绝佳可改五颗。失败添一颗。"));
      options.push(option(f.heard.length ? "结束聆听" : "跳过聆听", "sneakMenu", [], "", "quiet"));
      this.prompt("聆听", "先听清敌人的动静，必要时再让同伴试一次。", options);
    }

    listenRoll(index) {
      const face = this.survivorDie(index);
      this.log(this.name(index) + "聆听掷出「" + resultName(face) + "」。");
      if (!matching(face, "w") && this.s.actors[index].ability === "attuned") {
        this.prompt("敏锐", "这次聆听失败，可以再掷一次。", [
          option("重掷", "listenAgain", [index]), option("接受失败", "finishListen", [index, face]),
        ]);
      } else this.finishListen(index, face);
    }

    listenAgain(index) {
      const face = this.survivorDie(index);
      this.log(this.name(index) + "重掷得到「" + resultName(face) + "」。");
      this.finishListen(index, face);
    }
    finishListen(index, face) {
      this.fight.heard.push(index);
      if (matching(face, "w")) {
        this.milestone(index, "listen");
        this.changeDiceMenu(face.crit ? 5 : 3, []);
      } else {
        this.fight.dice.push(this.chapterDie());
        this.log("聆听失败，增加一颗敌骰。", "danger");
        this.listenMenu();
      }
    }

    changeDiceMenu(amount, used) {
      const options = this.fight.dice.flatMap((face, i) => used.includes(i) ? [] :
        [option("第 " + (i + 1) + " 枚 · " + C.DIE_NAMES[face], "changeDieTo", [i, amount, used])]);
      if (!amount || !options.length) return this.listenMenu();
      options.push(option("完成调整", "listenMenu", [], "", "quiet"));
      this.prompt("调整敌骰", "还可以调整 " + amount + " 颗。先选骰子，再指定它的属性。", options);
    }
    changeDieTo(index, amount, used) {
      this.prompt("第 " + (index + 1) + " 枚敌骰要转到哪一面？", "该面会影响近战命中方式。",
        C.DIE_FACES.filter(face => face !== this.fight.dice[index]).map(face =>
          option(C.DIE_NAMES[face], "changeDie", [index, face, amount, used])));
    }
    changeDie(index, face, amount, used) {
      this.fight.dice[index] = face;
      this.changeDiceMenu(amount - 1, [...used, index]);
    }

    sneakMenu() {
      const f = this.fight;
      if (!f.spec.sneak) return this.beginRound();
      const hidden = Object.keys(f.hidden).map(Number);
      const options = [];
      for (const index of f.actors.filter(i => !f.attempts.includes(i))) {
        options.push(option(this.name(index) + "尝试潜行", "sneakRoll", [index], "机敏或绝佳成功。被发现时，所有参加潜行的人吃到敌人的最高伤害。"));
        for (const id of Object.keys(this.s.actors[index].inv).filter(id => C.gear[id].throwable)) {
          options.push(option(this.name(index) + "用" + C.gear[id].name + "引开敌人", "sneakWithItem", [index, id], "消耗一张，直接通过。"));
        }
      }
      if (hidden.length) options.push(option("发动潜行袭击", "sneakAttackMenu", [hidden], "", "primary"));
      else options.push(option("跳过潜行", "beginRound", [], "", "quiet"));
      this.prompt("潜行", hidden.length ? hidden.map(i => this.name(i)).join("、") + "已藏好。" : "可以试着绕到敌人身后。", options);
    }

    sneakRoll(index) {
      const face = this.survivorDie(index);
      this.log(this.name(index) + "潜行掷出「" + resultName(face) + "」。");
      if (!matching(face, "c") && this.s.actors[index].ability === "stealthy") {
        this.prompt("隐匿", "这次潜行失败，可以再掷一次。", [
          option("重掷", "sneakAgain", [index]), option("接受失败", "finishSneak", [index, face]),
        ]);
      } else this.finishSneak(index, face);
    }
    sneakAgain(index) {
      const face = this.survivorDie(index);
      this.log(this.name(index) + "重掷得到「" + resultName(face) + "」。");
      this.finishSneak(index, face);
    }
    sneakWithItem(index, id) {
      this.loseCard(index, "item", id);
      this.finishSneak(index, { traits: "c", crit: false, block: false });
    }
    finishSneak(index, face) {
      const f = this.fight;
      f.attempts.push(index);
      if (matching(face, "c")) {
        this.milestone(index, "sneak");
        f.hidden[index] = face.crit;
        this.sneakMenu();
      } else {
        const penalty = Math.max(f.spec.ranged, f.spec.melee);
        for (const i of f.attempts) this.combatDamage(i, penalty, "潜行失败，敌人发现了你们。");
        if (!this.ended) this.beginRound();
      }
    }

    sneakAttackMenu(members) {
      if (!this.fight.dice.length) return this.victory();
      if (!members.length) return this.beginRound();
      const options = [];
      for (const i of members) {
        options.push(option(this.name(i) + " · 近战偷袭", "sneakMelee", [i, members, null], "必中，至少移除一颗敌骰。"));
        for (const id of ["switchblade", "shiv"].filter(id => this.itemCount(i, id))) {
          options.push(option(this.name(i) + "用" + C.gear[id].name + "偷袭", "sneakMelee", [i, members, id], "额外移除一颗敌骰。"));
        }
        for (const shot of this.availableShots(i)) {
          options.push(option(this.name(i) + "用" + C.gear[shot.id].name + "偷袭 · " + shot.count + " 发",
            "sneakRange", [i, members, shot]));
        }
        for (const id of Object.keys(this.s.actors[i].inv).filter(id => C.gear[id].throwable)) {
          options.push(option(this.name(i) + "投掷" + C.gear[id].name, "sneakRange", [i, members, { id, count: 1, type: "throw" }]));
        }
      }
      this.prompt("潜行袭击", "选一名藏好的幸存者先手。这一阶段敌人不会反击。", options);
    }
    sneakMelee(index, members, id) {
      if (id === "shiv") this.loseCard(index, "item", id);
      this.add(call("removeAny", 1 + Number(this.fight.hidden[index]) + Number(Boolean(id)), "近战偷袭"),
        call("sneakAttackMenu", members.filter(i => i !== index)));
    }
    sneakRange(index, members, spec) {
      this.spendAttack(index, spec);
      this.rollHits(index, spec.count, 4, true, "sneakRangeResult", [index, members, spec]);
    }
    sneakRangeResult(rolls, index, members, spec) {
      const hits = rolls.filter(Boolean).length;
      this.log(this.name(index) + "潜行袭击，" + hits + " 颗弹药骰命中。");
      this.add(call("sneakAttackMenu", members.filter(i => i !== index)));
      if (!hits) return;
      const extra = Number(this.fight.hidden[index]);
      const gear = C.gear[spec.id];
      if (spec.type === "shoot") this.add(call("removeAny", hits * (gear.sneak ?? gear.damage) + extra, "远程偷袭"));
      else {
        if (extra) this.add(call("removeAny", extra, "绝佳偷袭"));
        this.applyThrow(spec.id);
      }
    }

    availableShots(index) {
      const slot = this.s.actors[index].gear.ranged;
      if (!slot || this.active.disarmed === index) return [];
      const max = Math.min(slot.remaining, C.gear[slot.id].rate);
      return Array.from({ length: max }, (_, n) => ({ type: "shoot", id: slot.id, count: n + 1 }));
    }

    removeAny(count, reason) {
      if (!count || !this.fight?.dice.length || this.ended) return;
      if (count >= this.fight.dice.length) {
        this.removeDice(this.fight.dice.map((_, i) => i), reason);
        return;
      }
      this.prompt(reason, "再选 " + count + " 颗敌骰移除。", this.fight.dice.map((face, i) =>
        option("第 " + (i + 1) + " 枚 · " + C.DIE_NAMES[face], "removeChosen", [i, count, reason])));
    }

    removeChosen(index, count, reason) {
      this.removeDice([index], reason);
      this.add(call("removeAny", count - 1, reason));
    }

    removeDice(indices, reason) {
      const f = this.fight;
      const list = [...new Set(indices)].sort((a, b) => b - a);
      const removed = list.map(i => f.dice.splice(i, 1)[0]).filter(Boolean);
      if (removed.length) this.log(reason + "移除了" + removed.map(face => "「" + C.DIE_NAMES[face] + "」").join("、") + "。", "good");
      return removed.length;
    }

    beginRound() {
      if (this.ended) return;
      const f = this.fight;
      if (!f.dice.length) return this.victory();
      f.round++;
      const smokeFromSneak = f.round === 1 && f.smoke;
      f.smoke = Boolean(smokeFromSneak);
      f.plan = {};
      if (f.stunned.length === f.actors.length) {
        this.hurtGroup(f.actors, 4, "所有人都被巨无霸震晕，无法应对这一击。");
        f.stunned = [];
      }
      if (this.ended) return;
      f.inert = [...f.stunned];
      f.stunned = [];
      this.log("战斗第 " + f.round + " 轮。", "time");
      if (f.fire) this.add(call("removeAny", f.fire, "燃烧瓶持续伤害"), call("planRound"));
      else this.planRound();
    }

    planRound() {
      if (!this.fight.dice.length) return this.victory();
      const f = this.fight;
      const index = f.actors.find(i => !f.inert.includes(i) && !f.plan[i]);
      if (index === undefined) {
        this.add(...f.actors.filter(i => f.plan[i]).map(i => call("rollAction", i)), call("resolveAttacks"));
        return;
      }
      const options = [option("近战", "chooseAction", [index, { type: "melee" }], "用角色骰匹配敌骰。")];
      if (!f.inert.includes(index)) {
        if (f.spec.special !== "stalker" || f.round < 2) {
          for (const shot of this.availableShots(index)) {
            options.push(option("用" + C.gear[shot.id].name + "射击 · " + shot.count + " 发", "chooseAction", [index, shot]));
          }
          for (const id of Object.keys(this.s.actors[index].inv).filter(id => C.gear[id].throwable)) {
            options.push(option("投掷" + C.gear[id].name, "chooseAction", [index, { type: "throw", id, count: 1 }], C.gear[id].description));
          }
        }
        const covered = f.actors.some(i => i !== index && !f.inert.includes(i) && f.plan[i]?.type !== "reload");
        if (covered && this.active.disarmed !== index) {
          const reload = this.maxReload(index, true);
          for (let n = 1; n <= reload; n++) {
            options.push(option("装填 " + n + " 发", "chooseAction", [index, { type: "reload", count: n }], "需要同伴在本轮发起攻击。"));
          }
        }
      }
      for (const i of f.actors) {
        if (this.canCombatKit(i)) {
          options.push(option(this.name(i) + "用医疗包回血", "combatKit", [i], "恢复两点生命，不消耗本轮行动。"));
        }
      }
      if (!this.active.boss && f.inert.length === 0 && !Object.keys(f.plan).length) {
        options.push(option("一起撤退", "withdraw", [], "敌人留在这里。威胁不变。", "quiet"),
          option("一起绕行", "bypass", [], "每人失去两点生命。移除一枚威胁，同时损失一天并增加一枚头目标记。", "quiet"));
      }
      const chosen = Object.keys(f.plan).map(i => this.name(Number(i)) + "已选").join("，");
      this.prompt(this.name(index) + " · 选择本轮行动", chosen ? chosen + "。队伍选完后一起掷骰。" : "所有人选好行动后一起掷骰。", options);
    }

    combatKit(index) {
      this.useKitDuringRound(index);
      this.planRound();
    }

    canCombatKit(index) {
      const f = this.fight;
      return !this.ended && Boolean(f && f.round > 0 && f.actors.includes(index)
        && !f.inert.includes(index) && this.itemCount(index, "medkit") && this.s.actors[index].hp < 14);
    }

    useKitDuringRound(index) {
      if (this.canCombatKit(index)) this.useHeal(index, "medkit", [index], 2);
    }

    chooseAction(index, action) {
      this.fight.plan[index] = { ...action };
      this.planRound();
    }

    spendAttack(index, plan) {
      if (plan.type === "shoot") this.s.actors[index].gear.ranged.remaining -= plan.count;
      if (plan.type === "throw") {
        this.removeItem(index, plan.id);
        this.s.discard.push(plan.id);
      }
    }

    rollAction(index) {
      const attack = this.fight.plan[index];
      if (attack.type === "reload") return;
      if (attack.type === "shoot" || attack.type === "throw") {
        this.spendAttack(index, attack);
        this.rollHits(index, attack.count, 4, true, "recordShots", [index]);
        return;
      }
      const face = this.survivorDie(index);
      const power = this.s.actors[index].ability;
      this.log(this.name(index) + "近战掷出「" + resultName(face) + "」。");
      const rerollTrait = power === "attuned" ? "w" : power === "stealthy" ? "c" : null;
      if (power === "relentless" && face.block) {
        this.meleeAgain(index, face, true);
      } else if (rerollTrait && face.traits.includes(rerollTrait)) {
        this.prompt(this.name(index) + "可以再掷一次", "可以从两个结果里选一个。", [
          option("再掷", "meleeAgain", [index, face, false]), option("使用这次结果", "recordMelee", [index, [face]]),
        ]);
      } else {
        const double = power === "ferocious" && (face.crit || face.traits.length === 1);
        this.recordMelee(index, double ? [face, { ...face }] : [face]);
      }
    }

    meleeAgain(index, face, both) {
      const second = this.survivorDie(index);
      this.log(this.name(index) + "再掷得到「" + resultName(second) + "」。");
      if (both) this.recordMelee(index, [face, second]);
      else this.prompt("选用哪颗骰子？", this.name(index) + "可以保留其中一个结果。", [
        option(resultName(face), "recordMelee", [index, [face]]),
        option(resultName(second), "recordMelee", [index, [second]]),
      ]);
    }

    recordMelee(index, faces) {
      const plan = this.fight.plan[index];
      plan.faces = faces.map(face => ({ ...face, used: false }));
      plan.block = faces.some(face => face.block);
    }
    recordShots(rolls, index) {
      const attack = this.fight.plan[index];
      attack.hits = rolls.filter(Boolean).length;
      this.log(this.name(index) + (attack.type === "shoot" ? "射击" : "投掷") + "，" + attack.hits + " 颗命中，" + (rolls.length - attack.hits) + " 颗落空。");
    }

    resolveAttacks() {
      const f = this.fight;
      if (!f.dice.length) {
        for (const [key, action] of Object.entries(f.plan)) {
          if (action.type !== "reload" || action.done) continue;
          this.reload(Number(key), action.count);
          action.done = true;
        }
        return this.victory();
      }
      const options = [];
      for (const [key, attack] of Object.entries(f.plan)) {
        const index = Number(key);
        if (attack.done) continue;
        const label = attack.type === "melee"
          ? attack.faces.filter(face => !face.used).map(resultName).join(" / ")
          : attack.type === "reload" ? "装填 " + attack.count + " 发" : attack.hits + " 次命中";
        const needsMelee = attack.type === "melee";
        options.push(option(this.name(index) + " · " + (label || "结算近战"), needsMelee ? "meleeMenu" : "resolveOther", [index]));
      }
      if (!options.length) return this.retaliate();
      this.prompt("结算幸存者行动", "可自选结算顺序。近战骰和同伴的近战骰可以配对，敌人仍存活才会反击。", options);
    }

    meleeMenu(index) {
      const f = this.fight;
      const attack = f.plan[index];
      const options = [];
      attack.faces.forEach((face, j) => {
        if (face.used) return;
        const dice = f.dice;
        const actorDie = [index, j];
        const label = resultName(face);
        const apply = (indices, uses, text) => options.push(option(text, "applyMelee", [indices, uses]));
        dice.forEach((enemy, k) => {
          if (face.crit || enemy === face.traits || (enemy.length === 1 && face.traits.includes(enemy))) {
            apply([k], [actorDie], label + " → 第 " + (k + 1) + " 枚" + C.DIE_NAMES[enemy]);
          }
        });
        if (face.traits.length === 2) {
          const [a, b] = [...face.traits].map(trait => dice.indexOf(trait));
          if (a >= 0 && b >= 0) apply([a, b], [actorDie], label + " → 两颗单属性敌骰");
        }
        for (const allyIndex of f.actors) {
          const ally = f.plan[allyIndex];
          if (allyIndex === index || face.crit || ally?.type !== "melee" || ally.done) continue;
          ally.faces.forEach((other, k) => {
            if (other.used || other.crit) return;
            dice.forEach((enemy, l) => {
              if (enemy.length === 2 && ((face.traits.includes(enemy[0]) && other.traits.includes(enemy[1]))
                || (face.traits.includes(enemy[1]) && other.traits.includes(enemy[0])))) {
                apply([l], [actorDie, [allyIndex, k]], "与" + this.name(allyIndex) + "联手 → 第 " + (l + 1) + " 枚" + C.DIE_NAMES[enemy]);
              }
            });
          });
        }
      });
      options.push(option(options.length ? "结束这次近战" : "没有可匹配的敌骰，继续", "closeMelee", [index], "掷出的格挡仍会生效。", "quiet"));
      this.prompt(this.name(index) + " · 近战", "单属性要相同，双属性还可拆成两个单属性。绝佳可以移除任意一颗敌骰。", options);
    }

    applyMelee(indices, uses) {
      const f = this.fight;
      this.removeDice(indices, "近战命中");
      for (const [i, j] of uses) f.plan[i].faces[j].used = true;
      this.add(...uses.map(([i]) => call("weaponBonus", i)), call("resolveAttacks"));
      for (const [i] of uses) if (f.plan[i].faces.every(face => face.used)) f.plan[i].done = true;
    }

    closeMelee(index) {
      this.fight.plan[index].done = true;
      this.resolveAttacks();
    }

    weaponBonus(index) {
      const f = this.fight;
      const attack = f.plan[index];
      const weapon = this.s.actors[index].gear.melee;
      if (!f.dice.length || !weapon || attack.askedBonus || this.active.disarmed === index) return;
      attack.askedBonus = true;
      const gear = C.gear[weapon.id];
      this.prompt("消耗一点武器耐久？", gear.name + "可额外移除 " + gear.damage + " 颗敌骰。耐久用完时丢弃武器。", [
        option("使用" + gear.name, "spendMelee", [index]), option("保留耐久", "noOp", [], "", "quiet"),
      ]);
    }
    spendMelee(index) {
      const weapon = this.s.actors[index].gear.melee;
      const data = C.gear[weapon.id];
      weapon.remaining--;
      if (!weapon.remaining) this.loseCard(index, "melee", weapon.id);
      this.add(call("removeAny", data.damage, "武器伤害"));
    }

    resolveOther(index) {
      const attack = this.fight.plan[index];
      attack.done = true;
      this.add(call("resolveAttacks"));
      if (attack.type === "reload") this.reload(index, attack.count);
      if (attack.type === "shoot" && attack.hits) this.add(call("removeAny", attack.hits * C.gear[attack.id].damage, "射击命中"));
      if (attack.type === "throw" && attack.hits) this.applyThrow(attack.id);
    }

    applyThrow(id) {
      const effect = C.gear[id].throwable;
      if (effect === "smoke") this.fight.smoke = true;
      else if (effect === "fire") this.fight.fire++;
      else this.add(call("removeAny", effect, C.gear[id].name + "命中"));
    }

    retaliate() {
      const f = this.fight;
      const tasks = [];
      for (const [key, attack] of Object.entries(f.plan)) {
        const index = Number(key);
        if (attack.type === "melee" && !attack.block) tasks.push(call("meleeCounter", index));
        if (["shoot", "throw"].includes(attack.type) && f.spec.ranged > 0 && !f.smoke) {
          tasks.push(call("rollHits", index, 1, 3, false, "counterRoll", [index, f.spec.ranged, "远程反击"]));
        }
      }
      if (f.spec.special === "fedra") {
        for (const i of f.actors) tasks.push(call("rollHits", i, 1, 3, false, "counterRoll", [i, 2, "压制火力"]));
      }
      this.prompt("敌人还在反击", "近战没格挡会受伤。射击或投掷时，敌方有远程攻击才会掷命中骰反击。",
        [option("结算反击", "applyCounter", [tasks], "", "primary")]);
    }

    applyCounter(tasks) { this.add(...tasks, call("beginRound")); }
    counterRoll(results, index, amount, label) {
      if (results[0]) this.combatDamage(index, amount, label + "命中。");
      else this.log(label + "没有打中" + this.name(index) + "。");
    }

    meleeCounter(index) {
      const f = this.fight;
      const amount = f.spec.melee;
      const items = f.spec.special === "raiders" ? this.discardChoices([index], false) : [];
      if (items.length && amount) {
        this.prompt(this.name(index) + "会受到近战反击", "弃掉一张物品或武器可以抵消本次伤害。", [
          ...items.map(([i, kind, id]) => option("弃掉" + C.gear[id].name, "loseCard", [i, kind, id])),
          option("承受 " + amount + " 点伤害", "combatDamage", [index, amount, "近战反击。"], "", "quiet"),
        ]);
      } else this.combatDamage(index, amount, "近战反击。");
    }

    combatDamage(index, amount, text) {
      this.damage(index, amount, text);
      if (amount && !this.ended && this.fight.spec.special === "bloater" && !this.fight.stunned.includes(index)) {
        this.fight.stunned.push(index);
        this.log(this.name(index) + "下一轮会眩晕。", "danger");
      }
    }

    victory() {
      if (this.active.boss) {
        if (this.active.id === 19200 && this.fight.wave < 2) {
          const next = this.fight.wave + 1;
          const fire = this.fight.fire;
          this.prompt("这一波已经打退", "路上又涌来更多感染者。", [option("迎战下一波", "startFight", [next, fire], "", "primary")]);
        } else this.end("won", "你们全员活着抵达杰克逊，击败了最后的敌人。");
        return;
      }
      this.log("敌骰已经全部移除。你们赢了这场战斗。", "good");
      if (this.active.members.length === 1) this.milestone(this.active.members[0], "solo");
      this.finishChapter(true);
    }

    withdraw() {
      const loc = this.at(this.active.place);
      loc.retreat = { branch: this.active.branch };
      this.log("你们撤出战斗。遭遇仍在这里，明天可以再回来。");
      this.s.fight = null;
      this.s.encounter = null;
      if (this.s.practice) this.end("practiceDone", "你们选择了撤退。敌人仍然守在原地。");
    }

    bypass() {
      this.hurtGroup(this.active.members, 2, "从敌人旁绕行时受了伤。");
      this.pressure();
      this.finishChapter(false);
    }
  }

  window.TLOU = Game;
})();
