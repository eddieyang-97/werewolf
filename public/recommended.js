import { boards, roles, thiefDraw } from './boards.js';

const fourVillagers = Array(4).fill('villager');
const threeWolves = Array(3).fill('wolf');

function customRecommendation(name, fourthWolf, thirdGod, fourthGod) {
  return {
    name,
    board: 'custom',
    preview: [...fourVillagers, ...threeWolves, fourthWolf, 'seer', 'witch', thirdGod, fourthGod],
  };
}

export const recommendedConfigs = {
  ...Object.fromEntries(Object.entries(boards).map(([board, config]) => [board, { ...config, board }])),
  'wolf-king-guard': customRecommendation('狼王守卫', 'wolfKing', 'hunter', 'guard'),
  'wolf-king-dreamer': customRecommendation('狼王摄梦', 'wolfKing', 'hunter', 'dreamer'),
  'wolf-king-magician': customRecommendation('狼王魔术师', 'wolfKing', 'hunter', 'magician'),
  'seer-witch-hunter-knight': customRecommendation('预女猎骑', 'wolf', 'hunter', 'knight'),
  'seer-witch-hunter-fool': customRecommendation('预女猎白', 'wolf', 'hunter', 'fool'),
  'wolf-beauty-knight': customRecommendation('狼美人骑士', 'wolfBeauty', 'knight', 'guard'),
  'animal-dreamland': {
    name: '动物梦境',
    preview: [...Array(4).fill('alpaca'), ...threeWolves, 'wolfBeauty', 'bear', 'foxCub', 'pufferfish', 'whiteCat'],
  },
};

const animalRoles = {
  wolf: { ...roles.wolf, description: '狼人阵营。和同伴在夜间商量并选择刀口。', notes: [] },
  wolfBeauty: { ...roles.wolfBeauty, description: '狼人阵营。夜间可以魅惑其他玩家。在符合条件的情况下出局时，可能带走被魅惑的玩家。', notes: [] },
  alpaca: { name: '羊驼', art: 'animal-alpaca', description: '好人阵营，属于民边。和普通村民一样，夜里没有主动技能，白天参与发言和投票。' },
  bear: { name: '熊', art: 'animal-bear', description: '好人阵营，神职。天亮时公布熊是否咆哮。熊仍存活且两侧最近的存活玩家中至少有一名狼人时，熊会咆哮。' },
  foxCub: {
    name: '子狐', art: 'animal-fox-cub',
    description: '好人阵营，神职。从第二夜起，可在整局中迷惑一名玩家一次。选中狼队成员时，当夜阻止狼刀。选中狼美人时，也阻止她当夜魅惑。',
  },
  pufferfish: {
    name: '河豚', art: 'animal-pufferfish',
    description: '好人阵营，神职。放逐投票后，河豚可以主动翻牌，带走本轮投给自己的所有玩家。河豚一局游戏仅能发动一次技能。',
    notes: ['如果河豚在夜间被狼人刀出局，天亮时翻牌离场，狼美人的技能在当天白天失效。'],
  },
  whiteCat: { name: '白猫', art: 'animal-white-cat', description: '好人阵营，神职。受到原本会使自己出局的效果时翻牌，延迟到自己下一次放逐投票结束后离场。' },
};

export const recommendedArtwork = Object.values(animalRoles).flatMap(role => role.art ? [role.art] : []);

const randomGod = {
  name: '随机神牌',
  description: `从${thiefDraw.map(id => roles[id].name).join('、')}中随机抽出一张给盗宝大师，其余三张发给普通神职座位。`,
};

export function recommendedRole(config, role) {
  if (role === null) return randomGod;
  return (config.board ? roles : animalRoles)[role];
}
