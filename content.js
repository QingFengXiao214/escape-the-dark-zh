"use strict";

(() => {
  const characters = {
    joel: { name: "乔尔", stats: [4, 2, 3], double: "mw", shield: "m", flaw: "心灰意冷", goals: ["lead", "blind", "solo"] },
    ellie: { name: "艾莉", stats: [2, 4, 3], double: "cw", shield: "c", flaw: "孤独", goals: ["blind", "lead", "sneak"] },
    tess: { name: "泰丝", stats: [3, 4, 2], double: "mc", shield: "c", flaw: "冷酷决绝", goals: ["lead", "blind", "sneak"] },
    tommy: { name: "汤米", stats: [3, 2, 4], double: "mw", shield: "w", flaw: "摇摆不定", goals: ["blind", "lead", "listen"] },
    bill: { name: "比尔", stats: [4, 3, 2], double: "mc", shield: "m", flaw: "固执封闭", goals: ["blind", "lead", "solo"] },
    marlene: { name: "玛琳", stats: [2, 3, 4], double: "cw", shield: "w", flaw: "倔强", goals: ["lead", "blind", "listen"] },
  };
  const goals = {
    lead: "带队翻开一张章节卡",
    blind: "盲抽一次藏匿物资",
    solo: "独自探索并击败一名敌人",
    listen: "通过一次聆听检定",
    sneak: "通过一次潜行检定",
  };
  const abilities = {
    attuned: ["敏锐", "聆听失败可重掷一次。近战首次掷出智慧时，可以再掷一次并选用其中一个结果。"],
    dependable: ["稳健", "掷弹药骰或命中骰时，可以选任意骰子重掷一次。"],
    ferocious: ["凶猛", "近战掷出单属性或绝佳时，按两个相同结果结算。"],
    stealthy: ["隐匿", "潜行失败可重掷一次。近战首次掷出机敏时，可以再掷一次并选用其中一个结果。"],
    relentless: ["不屈", "每轮近战掷出格挡时，再掷一次，两次结果都生效。"],
  };
  const places = {
    quarantine: { name: "隔离区", x: 50, y: 90 },
    downtown: { name: "市中心", x: 21, y: 73, threat: 3 },
    suburbs: { name: "郊区", x: 79, y: 73, threat: 3 },
    sewers: { name: "下水道", x: 50, y: 51, threat: 2 },
    lakeside: { name: "湖畔", x: 20, y: 30, threat: 1 },
    university: { name: "大学", x: 80, y: 30, threat: 1 },
    jackson: { name: "杰克逊", x: 50, y: 11 },
  };
  const regions = ["downtown", "suburbs", "sewers", "lakeside", "university"];
  // 第三列对应实体版上挡住路线的威胁轨。
  const routes = [
    ["quarantine", "downtown"], ["quarantine", "suburbs"],
    ["downtown", "suburbs"], ["downtown", "sewers", "downtown"], ["suburbs", "sewers", "suburbs"],
    ["sewers", "lakeside", "sewers"], ["sewers", "university", "sewers"], ["lakeside", "university"],
    ["lakeside", "jackson", "lakeside"], ["university", "jackson", "university"],
  ];

  const gear = {};
  function ranged(id, name, art, capacity, rate, damage, extra = {}) {
    gear[id] = { name, art, kind: "ranged", capacity, rate, damage, ...extra };
  }
  function melee(id, name, art, durability, damage, upgrade) {
    gear[id] = { name, art, kind: "melee", durability, damage, upgrade };
  }
  function item(id, name, art, description, extra = {}) {
    gear[id] = { name, art, kind: "item", description, ...extra };
  }
  ranged("pistol", "九毫米手枪", 12700, 2, 1, 1, { upgrade: "pistolPlus" });
  ranged("revolver", "左轮手枪", 12800, 1, 1, 2, { upgrade: "revolverPlus" });
  ranged("shotgun", "霰弹枪", 6100, 2, 2, 1, { upgrade: "shotgunPlus" });
  ranged("rifle", "猎枪", 5600, 2, 1, 2, { upgrade: "riflePlus" });
  ranged("bow", "猎弓", 5500, 1, 1, 1, { sneak: 3, freeReload: true });
  ranged("shorty", "短管霰弹枪", 5900, 2, 2, 2);
  ranged("assault", "突击步枪", 6600, 4, 4, 1);
  ranged("diablo", "恶魔左轮", 6800, 2, 1, 2);
  ranged("flamethrower", "火焰喷射器", 6900, 3, 3, 1);
  ranged("pistolPlus", "九毫米手枪（升级）", 13000, 3, 1, 1);
  ranged("revolverPlus", "左轮手枪（升级）", 13300, 1, 1, 3);
  ranged("shotgunPlus", "霰弹枪（升级）", 13100, 4, 2, 1);
  ranged("riflePlus", "猎枪（升级）", 13600, 2, 1, 3);
  melee("plank", "木板", 12900, 2, 1, "plankPlus");
  melee("pipe", "铁管", 5700, 4, 1, "pipePlus");
  melee("bat", "棒球棍", 6700, 3, 1, "batPlus");
  melee("machete", "砍刀", 7000, 1, 2);
  melee("plankPlus", "木板（升级）", 13200, 1, 2);
  melee("pipePlus", "铁管（升级）", 13500, 3, 2);
  melee("batPlus", "棒球棍（升级）", 13400, 2, 2);
  item("ammo", "弹药", 11600, "弃掉一张，为远程武器装填一发。", { kind: "ammo" });
  item("brick", "砖块", 11700, "可消耗以直接通过潜行。投掷命中时移除一颗敌骰。", { throwable: 1 });
  item("bottle", "玻璃瓶", 12600, "可消耗以直接通过潜行。投掷命中时移除一颗敌骰。", { throwable: 1 });
  item("binding", "绑带", 11800, "与刀片可制作小刀，也可用来升级近战武器。");
  item("snack", "能量棒", 11900, "准备阶段使用，持有人恢复一点生命。", { heal: 1, self: true });
  item("rag", "布条", 12000, "与酒精可制作医疗包或燃烧瓶。");
  item("food", "罐头", 12100, "准备阶段使用，同地点的角色共分配两点恢复。", { heal: 2 });
  item("blade", "刀片", 12200, "可用于制作小刀、钉子炸弹，或升级近战武器。");
  item("alcohol", "酒精", 12300, "与布条可制作医疗包或燃烧瓶。");
  item("sugar", "糖", 12400, "用于制作烟雾弹。");
  item("explosive", "炸药", 12500, "用于制作烟雾弹或钉子炸弹。");
  item("medkit", "医疗包", 16000, "准备阶段，同地点的角色共分配四点恢复。战斗时可随时给自己恢复两点。", { heal: 4 });
  item("smoke", "烟雾弹", 16100, "可消耗以直接通过潜行。投掷命中使本轮敌方远程伤害变为零。", { throwable: "smoke" });
  item("molotov", "燃烧瓶", 16200, "可消耗以直接通过潜行。投掷命中后，每轮开始移除一颗敌骰，直至战斗结束。", { throwable: "fire" });
  item("nail", "钉子炸弹", 16300, "可消耗以直接通过潜行。投掷命中时移除两颗敌骰。", { throwable: 2 });
  item("shiv", "小刀", 16400, "潜行袭击时弃掉，额外移除一颗敌骰。");
  item("switchblade", "弹簧刀", 6200, "潜行袭击时可以额外移除一颗敌骰，使用后保留。");
  item("hunters", "被猎人跟踪", 0, "打听情报时可避开。盲抽触发时损失一天并增加一枚头目标记。", { kind: "event" });
  item("tripwire", "绊线陷阱", 0, "打听情报时可避开。盲抽触发时抽牌角色损失两点生命。", { kind: "event" });
  const recipe = {
    medkit: ["rag", "alcohol"], molotov: ["rag", "alcohol"], smoke: ["sugar", "explosive"],
    nail: ["blade", "explosive"], shiv: ["blade", "binding"],
  };
  const pool = {
    items: { ammo: 6, brick: 3, binding: 3, snack: 3, rag: 3, food: 3, blade: 3, alcohol: 3, sugar: 2, explosive: 2, bottle: 3 },
    stash1: { nail: 1, hunters: 3, bow: 1, rifle: 1, pipe: 1, shorty: 1, plank: 1, shotgun: 1, switchblade: 1, tripwire: 2 },
    stash2: { hunters: 2, tripwire: 1, assault: 1, bat: 1, diablo: 1, flamethrower: 1, machete: 1, molotov: 1 },
    craft: { medkit: 3, smoke: 2, molotov: 3, nail: 2, shiv: 3 },
    upgrade: { pistolPlus: 2, revolverPlus: 2, shotgunPlus: 1, riflePlus: 1, plankPlus: 3, batPlus: 1, pipePlus: 1 },
  };
  const camp = {
    scrap: { name: "废料场", note: "一名角色抽两张物品。", max: 1 },
    med1: { name: "医疗物资", note: "一名角色恢复三点生命。", max: 1, heal: 3 },
    med2: { name: "医疗物资", note: "至多两名角色各恢复三点生命。", max: 2, heal: 3 },
    med1Large: { name: "医疗物资", note: "一名角色恢复两点生命。", max: 1, heal: 2 },
    med2Large: { name: "医疗物资", note: "至多两名角色各恢复两点生命。", max: 2, heal: 2 },
    ammo: { name: "弹药储藏", note: "至多两名角色的远程武器装满。", max: 2 },
    manifest: { name: "物资清单", note: "一名角色打听两个不同地点的情报。", max: 1 },
    sleep: { name: "睡一觉", note: "损失一天，增加一枚头目标记，至多两名角色各恢复五点生命。", max: 2 },
  };
  const camps = [["scrap"], ["med2"], ["scrap", "med1"], ["ammo", "med1"], ["manifest", "med1"], ["sleep"]];
  const campsLarge = [["scrap"], ["med2Large"], ["scrap", "med1Large"], ["ammo", "med1Large"], ["manifest", "med1Large"], ["sleep"]];
  const campCards = [[14200, 14300, 14400, 14500, 14600, 14700], [3800, 3900, 3600, 3500, 4000, 3700]];
  const exits = [
    { name: "联络火萤", intel: ["university", "lakeside"], items: 1, cost: 0, text: "打听大学和湖畔的情报，然后抽一张物品。" },
    { name: "审问联邦灾害应对局的守卫", intel: null, items: 3, cost: 2, text: "打听任意两个不同地点的情报，抽三张物品。每名走这条路线的角色失去两点生命。" },
    { name: "利用走私渠道", intel: ["suburbs", "downtown"], items: 2, cost: 1, text: "打听郊区和市中心的情报，抽两张物品。每名走这条路线的角色失去一点生命。" },
  ];
  const exitsLarge = [
    { ...exits[0], items: 2, text: "打听大学和湖畔的情报，然后抽两张物品。" },
    { ...exits[1], items: 4, cost: 3, text: "打听任意两个不同地点的情报，抽四张物品。每名走这条路线的角色失去三点生命。" },
    { ...exits[2], items: 3, text: "打听郊区和市中心的情报，抽三张物品。每名走这条路线的角色失去一点生命。" },
  ];
  const exitCards = [[15700, 15800, 15900], [4600, 4400, 4700]];
  const clear = [{ rest: 2, items: 3, bench: true }, { rest: 2, items: 3, bench: false },
    { rest: 2, items: 2, bench: true }, { rest: 2, items: 1, bench: true }, { rest: 2, items: 2, bench: false }];
  function enemy(solo, group, ranged, melee, pre = "ls", special = "") {
    return { solo, group, ranged, melee, listen: pre.includes("l"), sneak: pre.includes("s"), special };
  }
  const charge = enemy("m??", "m?", 0, 3, "");
  const bait = enemy("mc???", "mc??", 0, 2);
  const chapters = {};
  const decks = Object.fromEntries(regions.map(place => [place, []]));
  function card(place, id, title, story, kind, rule, combat = null) {
    chapters[id] = { id, place, title, story, kind, rule, combat };
    if (decks[place]) decks[place].push(id);
  }
  card("downtown", 21000, "雨中的奔跑者", "雨声细密。前方废墟深处传来拖沓的脚步和低沉的呻吟。是奔跑者，它们堵住了去路。",
    "combat", "击败敌人后移除一枚威胁标记，再搜寻。", enemy("m??", "m?", 0, 1));
  card("downtown", 20900, "巡逻队", "手电光划过雨幕，电台的杂音越来越近。你们赶在巡逻队前扑进掩体。",
    "patrol", "每名探索者各做一次机敏检定。全员成功则搜寻，否则每人掷等同威胁值的命中骰，每次命中失去一点生命。两种结果都移除一枚威胁。");
  card("downtown", 20800, "唱片店的保险柜", "废弃唱片店几乎被翻空。你撬开一块假墙板，在后面摸到一个生锈的保险柜。",
    "wisdom", "选一人，三次内掷出两次智慧或一次绝佳。无论结果都移除一枚威胁，成功时可以搜寻。");
  card("downtown", 20700, "废墟里的火萤", "几名火萤缩在断墙后，正和联邦灾害应对局的人员交火。他们快撑不住了。",
    "fireflies", "继续赶路可移除一枚威胁。援助火萤则开战，击败敌人后移除一枚威胁并搜寻。", enemy("ww?", "w?", 2, 2));
  card("downtown", 21100, "装甲车的炮火", "一辆装甲车骤然刹停。炮口对准你们所在的楼层，整栋楼随炮声颤动。火萤从暗处还击，终于炸毁了它。",
    "hazard", "探索者每人掷等同威胁值的命中骰，每次命中失去一点生命。幸存后移除一枚威胁，再搜寻。");
  card("downtown", 20600, "路障搜查", "检查哨要求你们举起双手。气氛刚有缓和，一名守卫突然拔枪。",
    "surrender", "交出两张物品、武器或弹药可通过，并移除一枚威胁。拒绝时领队掷一颗命中骰，若命中失去两点生命，然后开战。", enemy("mw?", "m?", 2, 1, ""));
  card("downtown", 20500, "卷闸门后的循声者", "仓库的钢制卷闸门擦过地面，响动引来一只循声者。",
    "charge", "选择冲上去或引诱敌人。引诱可以聆听和潜行，但会增加敌骰。", [charge, bait]);

  card("suburbs", 20300, "床头的日记", "地下室的床头柜上放着一本沾血的日记。翻过几页，你读到另一个人在断粮、寒冷与恐惧中熬过的日子。",
    "safe", "移除一枚威胁，然后搜寻。");
  card("suburbs", 20200, "瓦砾下的幸存者", "一座大宅几乎塌成废墟。瓦砾下伸出一只手。那个人只剩最后几口气，想告诉你们什么。",
    "wisdom", "选一人尝试安抚，三次内掷出两次智慧或一次绝佳。移除一枚威胁，成功后搜寻。");
  card("suburbs", 19900, "荒草里的游乐场", "翻过围栏，你们看见几只满身血污的奔跑者围着刚捕到的猎物。它们齐齐转向你们。",
    "combat", "击败敌人后移除一枚威胁，再搜寻。", enemy("mc?", "m?", 0, 1));
  card("suburbs", 20000, "门廊伏击", "藤蔓覆满门廊。你刚经过台阶，奔跑者撞开纱门直扑过来。",
    "dodge", "领队做一次机敏检定。失败时失去两点生命。随后开战。", enemy("w?", "m?", 0, 1, ""));
  card("suburbs", 20400, "猎人的岗哨", "围网另一头是猎人的指挥哨。一名瞭望者看见你们钻了进来。",
    "combat", "击败敌人后移除一枚威胁，再搜寻。", enemy("mw?", "m?", 2, 1));
  card("suburbs", 20100, "隔壁的响声", "落满灰尘的房子里，隔壁地板轻轻一响。回答你的只有一阵缓慢的咔嗒声。",
    "charge", "选择冲上去或引诱敌人。", [charge, bait]);
  card("suburbs", 19800, "街角的狙击手", "街上静得出奇。楼上有一闪而过的反光。枪声响了，你们从一辆废车后奔向下一辆。",
    "hazard", "探索者每人掷等同威胁值的命中骰，每次命中失去一点生命。幸存后移除一枚威胁，再搜寻。");

  card("sewers", 22500, "维修大厅", "隧道在一间宽阔的维修大厅开阔起来。奔跑者的呻吟在黑暗里回荡，退路已经断了。",
    "combat", "击败敌人后移除一枚威胁，再搜寻。", enemy("m??", "m?", 0, 1));
  card("sewers", 22400, "污水里的脚步", "急促的脚步声踩着污水，在漆黑的通道里越来越近。",
    "dodge", "领队做一次机敏检定。失败时失去两点生命。随后开战。", enemy("mc?", "m?", 0, 1, ""));
  card("sewers", 22300, "潜行者扑袭", "一声尖叫从身后传来。潜行者把你撞倒，又飞快窜进暗处，准备再扑一次。",
    "hurtLead", "领队失去一点生命。第一轮之后无法射击和投掷。", enemy("mw?", "c?", 0, 2, "l", "stalker"));
  card("sewers", 21900, "迎面撞上循声者", "前方突然响起一声刺耳的尖叫。循声者已经站在你面前。",
    "combat", "击败敌人后移除一枚威胁，再搜寻。", enemy("mm??", "mm?", 0, 3));
  card("sewers", 22000, "手电尽头", "手电的光断断续续，你看见一只循声者伏在暗处。它还没发现你。",
    "charge", "选择冲上去或引诱敌人。", [charge, bait]);
  card("sewers", 22100, "武器脱手", "潜行者从阴影里跃出。你向后跌倒，手边的武器滑进黑暗。",
    "disarm", "本章节领队无法使用武器。第一轮之后全体无法射击和投掷。", enemy("mw?", "w?", 0, 2, "l", "stalker"));
  card("sewers", 22200, "劫掠者索要装备", "一伙劫掠者截住你们，命令你们交出武器和物资。",
    "combat", "受近战反击时，可弃掉一张物品或武器来抵消本次伤害。", enemy("mw?", "m?", 2, 2, "ls", "raiders"));

  card("university", 21800, "迎面冲来的奔跑者", "奔跑者不知从哪儿冒出来，几步就逼到眼前。",
    "dodge", "领队做一次机敏检定。失败时失去两点生命。随后开战。", enemy("m???", "m??", 0, 1, ""));
  card("university", 21200, "堵在门口的循声者", "循声者挡住出口。它把头偏向一边，四肢微微抽搐，突然扑了过来。",
    "combat", "击败敌人后移除一枚威胁，再搜寻。", enemy("mm??", "mm?", 0, 3));
  card("university", 21500, "撬动的储藏室门", "感染者开始撞开储藏室的门。趁门还没彻底破开，你们得把它顶回去。",
    "pressure", "同时掷骰，累计智慧达到当前威胁，或掷出一次绝佳。每次未达标全员失去一点生命，最多三次。移除一枚威胁，成功后搜寻。");
  card("university", 21600, "图书馆里的猎人", "穿过图书馆高处的走道，你们看见一伙猎人从下方散开，守住每个出口。",
    "combat", "击败敌人后移除一枚威胁，再搜寻。", enemy("mw??", "m??", 2, 2));
  card("university", 21700, "坍塌的走廊", "低沉的轰隆声越来越近。墙体发颤，整条走廊开始崩塌。",
    "collapse", "探索者各失去两点生命。领队可冒险留下搜寻，再失去一点生命。总共移除两枚威胁。");
  card("university", 21300, "长颈鹿", "长颈鹿在断墙外信步走过。你把一枝叶子递过去，它低头接住。末日里难得安静了片刻。",
    "safe", "移除一枚威胁，然后搜寻。");
  card("university", 21400, "实验室里的回声", "玻璃碎片在脚下咯吱作响。阴暗的实验室深处传来熟悉的咔嗒声。",
    "charge", "选择冲上去或引诱敌人。", [charge, bait]);

  card("lakeside", 18800, "雪中的足迹", "一串脚印通向山口。猎人正在巡逻。如果马上行动，你们还能抢占先机。",
    "combat", "击败敌人后移除一枚威胁，再搜寻。", enemy("w???", "m??", 2, 2));
  card("lakeside", 18500, "案板上的肉", "肮脏的案板上扔着几块来历不明的肉。饿了太久，你们谁也挪不开目光。",
    "food", "每人各自决定要不要吃。吃时做一次智慧检定，成功恢复三点生命，失败失去一点。移除一枚威胁并搜寻。");
  card("lakeside", 18400, "林间循声者", "一只循声者歪着头，跌跌撞撞地出现在你们面前。",
    "charge", "选择冲上去或引诱敌人。", [charge, bait]);
  card("lakeside", 18600, "骑马的猎人", "林子里响起密集的马蹄声。猎人从树后冲出来，直奔你们而来。",
    "ambush", "开战前，探索者各掷等同威胁值的命中骰，每次命中失去一点生命。", enemy("mw??", "w??", 2, 2, ""));
  card("lakeside", 18700, "冻林尖叫", "冻住的树枝在脚下折断。刚刚还安静的树林里，骤然传来一声让人背脊发凉的尖叫。",
    "combat", "击败敌人后移除一枚威胁，再搜寻。", enemy("mm??", "mm?", 0, 3));
  card("lakeside", 18900, "埋在雪里的捕兽夹", "雪下突然响了一声。铁齿咬住你的小腿，每挣一下就扎得更深。",
    "trap", "领队先掷等同威胁值的命中骰，每次命中失去一点生命。可试一次机敏解开机关，或试两次智慧撬开铁齿。失败再失去一点生命。");
  card("lakeside", 18300, "起火的木屋", "门突然被人从外面闩上。烟从缝隙涌进来，紧接着，火烧上了屋梁。",
    "pressure", "同时掷骰，累计智慧达到当前威胁，或掷出一次绝佳。每次未达标全员失去一点生命，最多三次。移除一枚威胁，成功后搜寻。");

  card("jackson", 19000, "联邦灾害应对局的封锁线", "杰克逊的灯火就在眼前。最后一道封锁线挡住了你们的去路。",
    "bossFedra", "领队开战前掷一颗命中骰。每轮正常反击后，所有人再掷一颗。每次命中失去两点生命。", enemy("", "ww????", 2, 3, "ls", "fedra"));
  card("jackson", 19100, "巨无霸", "通往杰克逊的路上，一个庞大的身影从黑暗里转过来，身上的真菌甲壳擦过路边的残骸。",
    "boss", "受敌人伤害的角色下一轮眩晕。若轮开始时全员眩晕，大家各失去四点生命后恢复行动。", enemy("", "mm????", 3, 4, "ls", "bloater"));
  card("jackson", 19200, "三波感染者", "杰克逊近在眼前，一群感染者从谷地涌上道路。后面还有更多。",
    "boss", "依次打退三波感染者。只有首波允许战前聆听和潜行。",
    [enemy("", "cc??", 0, 3, "ls", "wave"), enemy("", "cc?", 0, 2, "", "wave"), enemy("", "c?", 0, 1, "", "wave")]);

  const outcomes = {
    20900: ["贴着暗处走，你们从巡逻队的手电光下溜了出去。", "手电灯光猛然停住。巡逻队朝你们的掩体开火。"],
    20800: ["锁芯终于转动。保险柜里还留着东西。", "锁怎么也打不开，只能把保险柜留在这里。"],
    20200: ["那人终于平静下来，断断续续交代了一条有用的线索。", "他的话说到一半便没了声音。剩下的内容再也没人知道。"],
    20000: ["你避开了扑过来的奔跑者。", "奔跑者把你拖倒在地，你用力踢开它。"],
    22400: ["你侧身闪开，从扑来的奔跑者旁挤过。", "奔跑者把你撞进污水。你挣扎着把它踹开。"],
    21800: ["你俯身避开了第一下扑袭。", "奔跑者把你掀倒，你好不容易挣了出来。"],
    21500: ["你们把档案柜推到门边，暂时挡住了感染者。", "门被撞开，你们只能赶在感染者追上来前逃出大楼。"],
    18300: ["木屋的地板下藏着一道暗门。你们顺着密道逃出去。", "木板四下散落。你们撞开烧坏的墙，咳着冲到屋外。"],
    18900: ["铁齿松开了。你赶紧包扎腿上的伤口。", "铁齿在挣脱时撕开了伤口。你还是把腿拔了出来。"],
  };
  const DIE_NAMES = { m: "力量", c: "机敏", w: "智慧", mc: "力量·机敏", mw: "力量·智慧", cw: "机敏·智慧" };
  const DIE_FACES = ["m", "c", "w", "mc", "mw", "cw"];
  window.TLOU_CONTENT = { characters, goals, abilities, places, regions, routes, gear, recipe, pool, camp,
    camps, campsLarge, campCards, exits, exitsLarge, exitCards, clear, chapters, decks, outcomes,
    boss: [19000, 19100, 19200], DIE_NAMES, DIE_FACES };
})();
