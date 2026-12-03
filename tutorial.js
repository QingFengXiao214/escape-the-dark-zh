"use strict";

(() => {
  const Game = window.TLOU;
  const order = (pool, ...first) => [...first, ...pool.filter(item => !first.includes(item))];
  const equal = (a, b) => JSON.stringify(a) === JSON.stringify(b);

  function tutorialGame(seed = 9) {
    const game = Game.create(["joel", "ellie"], seed);
    game.s.exits = [0, 2];
    const suburbs = game.at("suburbs");
    const downtown = game.at("downtown");
    const camp = Object.values(game.s.regions).find(region => region.camp === 2);
    if (camp) camp.camp = suburbs.camp;
    suburbs.camp = 2;
    suburbs.chapters = order([20300, 20200, 19900, 20000], 20300);
    downtown.chapters = order([21000, 20900, 20800, 20700], 21000);
    const bow = ["suburbs", "downtown", "sewers"].map(place => game.at(place))
      .find(region => region.stash.includes("bow"));
    if (bow && bow !== suburbs) bow.stash[bow.stash.indexOf("bow")] = suburbs.stash[0];
    if (!bow || bow !== suburbs) suburbs.stash[0] = "bow";
    suburbs.stash = order(suburbs.stash, "bow");
    for (const id of ["ammo", "snack", "brick"]) {
      game.s.items.splice(game.s.items.indexOf(id), 1);
      game.s.items.unshift(id);
    }
    return game;
  }

  const sections = ["离开隔离区", "扎营、探索与搜寻", "移动与战前准备", "战斗与反击"];
  const steps = [];
  function step(section, title, detail, method, args = [], special = {}) {
    steps.push({section, title, detail, method, args, ...special});
  }
  step(0, "先为乔尔选出口", "跟着金色边框操作。单人局由你操控两名角色，出口卡决定开局能领什么。先选东出口去郊区。", "pickExit", [0, 1]);
  step(0, "让艾莉走同一条路", "队伍可以分开走。同行时，路线奖励全队领一次，牌上写给每个人的代价则各自承担。", "pickExit", [1, 1]);
  step(0, "离开隔离区", "走私路线会揭示两个地点的藏匿物资，还会发两张物品。注意角色棋子会移到郊区。", "leave");
  step(0, "砖块给艾莉", "同地点的角色可以分配物品。砖块稍后可以用来引开敌人。", "putLoot", [1, "brick"]);
  step(0, "能量棒给乔尔", "能量棒可在章节之间使用，恢复持有者一点生命。", "putLoot", [0, "snack"]);
  step(1, "让乔尔在营地治疗", "走私路线让每人失去一点生命。找带篝火图案的扎营选项。选医疗物资后，乔尔用掉今天的行动。", "useCamp", ["suburbs", [0], "med1"]);
  step(1, "艾莉今天去探索", "同一地点一天只探索一次。今天乔尔已经扎营，艾莉独自翻牌。", "explore", ["suburbs", [1]]);
  step(1, "读完章节并结算", "章节卡告诉你谁受影响、要不要检定和能否搜寻。这次翻到日记，移除一枚威胁，获得搜寻机会。", "resolveChapter");
  step(1, "搜走已经公开的藏品", "搜寻是奖励行动。通常有两次。先前打听了郊区的情报，所以这里有一张可以直接拿的牌。", "searchKnown", ["suburbs"]);
  step(1, "取出猎弓", "同地点的所有人都能分到搜寻所得，即使那个人今天选择了扎营。", "raid", ["suburbs", 0]);
  step(1, "把猎弓交给乔尔", "武器分近战和远程，各有一个栏位。猎弓和现有手枪都占远程武器栏。", "putLoot", [0, "bow"]);
  step(1, "用猎弓换下手枪", "换下的武器进入弃牌堆。新武器按牌上容量装满。", "acceptLoot", [0, "bow"]);
  step(1, "用第二次搜寻拾荒", "拾荒从公共物品堆抽一张牌。盲抽来自地点的藏匿物资，可能触发陷阱。", "searchDraw", ["suburbs", 1]);
  step(1, "弹药交给艾莉", "弹药牌放在背包。准备时要用它补充枪里的弹药标记。", "putLoot", [1, "ammo"]);
  step(1, "结束第一天", "两名角色都已用过行动。实体桌上翻到黑面的角色棋子表示今天已经行动。", "nextDay");
  step(2, "沿开放路线到市中心", "看日期轨和地图。虚线代表路线封锁。每人每天可先移动一格，这里让两人一起走。", "moveBoth", ["downtown"]);
  step(2, "结束移动", "两人的棋子都已到市中心。确认开始当天的行动阶段。", "beginAction");
  step(2, "这次由两人一起探索", "选好了探索的人，再指定一名领队。战斗时只有本次参加探索的人出手。", "explore", ["downtown", [0, 1]]);
  step(2, "选乔尔带队", "领队翻牌，牌上只写给领队的效果由他承担。不同角色通过检定的机会不同。", "beginExplore", ["downtown", [0, 1], 0]);
  step(2, "看敌人用到哪些骰子", "这里是奔跑者。按队伍栏和当前威胁布置敌骰。清空敌骰就能赢下战斗。", "resolveChapter");
  step(2, "让乔尔聆听", "战前聆听可跳过。掷出智慧可调整至多三颗敌骰，绝佳可调五颗，失败会加一颗。", "listenRoll", [0]);
  step(2, "选一颗双属性敌骰", "双属性骰需要相同双属性、队友配合或武器等手段。听清敌情后，把一颗双属性改成单属性。", "changeDieTo", [], { pick: "double" });
  step(2, "把它转成力量", "拳头是力量，眼睛是机敏，星形是智慧。图样和实体骰一致。", "changeDie", [], { argAt: [1, "m"] });
  step(2, "确认调整完毕", "聆听成功后可以再调整几颗。练习里只调整这一颗。", "listenMenu");
  step(2, "结束这次聆听", "还可以让同伴听一次。练习接着做潜行。", "sneakMenu");
  step(2, "用砖块让艾莉潜行", "花掉一张可投掷物品可以直接通过潜行。掷骰的话，机敏或绝佳才成功。", "sneakWithItem", [1, "brick"]);
  step(2, "发起潜行袭击", "只有藏好的角色能偷袭。潜行失败时，尝试过的角色会受到敌人的最高攻击伤害。", "sneakAttackMenu");
  step(2, "用近战偷袭", "近战偷袭自动命中，至少移除一颗任意敌骰。这一步敌人不会反击。", "sneakMelee", [1, [1], null]);
  step(2, "移除一颗难对付的敌骰", "可以点棋盘上的高亮敌骰，也可以点右侧的对应按钮。", "removeChosen", [], { pick: "first" });
  step(3, "为乔尔选择近战", "每轮每人选一个战斗行动，所有人选完后一起掷骰，再决定结算顺序。近战可以空手进行。", "chooseAction", [0, { type: "melee" }]);
  step(3, "为艾莉选择射击", "射击先消耗枪中的弹药标记。每发弹药对应一颗弹药骰，左轮每命中一次移除两颗敌骰。", "chooseAction", [1, { type: "shoot", id: "revolver", count: 1 }]);
  step(3, "先结算乔尔的近战", "单属性可消掉同属性敌骰。双属性可一次移除两颗匹配的单属性骰，或一颗匹配的双属性骰。", "meleeMenu", [0]);
  step(3, "让属性匹配的敌骰退场", "掷出格挡还能防住这一轮的近战反击。绝佳可以匹配任意一颗敌骰。", "applyMelee", [], { pick: "first" });
  step(3, "用木板追加伤害", "近战命中后，可以花一点耐久来加伤害。最后一点用完，武器会弃掉。", "spendMelee", [0]);
  step(3, "选一颗敌骰移除", "木板的伤害可以用在任意敌骰上。", "removeChosen", [], { pick: "first" });
  step(3, "结算艾莉的射击", "射击不用匹配属性。敌人若有远程反击伤害，射击者和投掷者可能会中招。", "resolveOther", [1]);
  step(3, "兑现射击的命中", "按枪卡给出的伤害移除敌骰。接下来把剩余的敌骰打完。", "removeChosen", [], { pick: "first" });
  step(3, "再移除一颗", "左轮一次命中可去掉两颗敌骰。", "removeChosen", [], { pick: "first" });
  step(3, "处理余下的战斗", "只要还剩敌骰，就要处理敌方反击。奔跑者会伤到本轮近战且没格挡的人。", "applyCounter");
  step(3, "用乔尔的猎弓补一击", "猎弓在准备时可以免费装填。普通射击命中移除一颗敌骰。", "chooseAction", [0, { type: "shoot", id: "bow", count: 1 }]);
  step(3, "艾莉近战", "艾莉的左轮已经空了。有队友攻击时也可以装填，这次练习用近战补上。", "chooseAction", [1, { type: "melee" }]);
  step(3, "结算乔尔的射击", "优先移除双属性敌骰，能让之后的近战更容易匹配。", "resolveOther", [0]);
  step(3, "用猎弓命中一颗敌骰", "按下棋盘上的敌骰即可移除。", "removeChosen", [], { pick: "first" });
  step(3, "结算艾莉的近战", "队友的行动可以先结算。剩下的敌骰靠匹配处理。", "meleeMenu", [1]);
  step(3, "打倒最后的敌人", "先清空敌骰就没有这轮反击。胜利后移除该地点一枚威胁并获得搜寻。", "applyMelee", [], { pick: "first" });
  step(3, "暂时结束搜寻", "你已经实际练过搜寻。准备行动要等这张章节卡结算完再做。", "closeChapter", ["downtown"]);
  step(3, "给艾莉的左轮装填", "按高亮按钮打开艾莉的装备。花掉一张弹药牌，把枪里的弹药补回一发。准备行动不占每日行动。", "reload", [1, 1], { actor: 1 });
  step(3, "走到第三天，观察感染暴发", "感染者没有停止推进。到达标有惊叹号的一天，未清理的地点各加一枚威胁，原先通畅的路可能重新封住。", "nextDay");

  function match(step, entry) {
    return entry.method === step.method && step.args.every((arg, index) => equal(arg, entry.args[index]))
      && (!step.argAt || equal(step.argAt[1], entry.args[step.argAt[0]]));
  }

  function target(game, step, options = step.actor === undefined ? game.view().options : game.prep(step.actor)) {
    const choices = options.filter(entry => match(step, entry));
    if (step.pick === "double") return choices.find(entry => game.fight?.dice[entry.args[0]].length === 2) || choices[0];
    return choices[0];
  }

  window.TLOU_TUTORIAL = { steps, sections, tutorialGame, target, equal };
})();
