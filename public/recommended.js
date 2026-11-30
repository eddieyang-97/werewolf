import { boards } from './boards.js';

const fourVillagers = Array(4).fill('villager');
const threeWolves = Array(3).fill('wolf');

function customRecommendation(name, fourthWolf, thirdGod, fourthGod) {
  return {
    name,
    preview: [...fourVillagers, ...threeWolves, fourthWolf, 'seer', 'witch', thirdGod, fourthGod],
  };
}

export const recommendedConfigs = {
  'wolf-king-guard': customRecommendation('狼王守卫', 'wolfKing', 'hunter', 'guard'),
  'wolf-king-dreamer': customRecommendation('狼王摄梦', 'wolfKing', 'hunter', 'dreamer'),
  'wolf-king-magician': customRecommendation('狼王魔术师', 'wolfKing', 'hunter', 'magician'),
  'wolf-beauty-knight': customRecommendation('狼美骑士', 'wolfBeauty', 'knight', 'guard'),
  'seer-witch-hunter-fool': customRecommendation('预女猎白', 'wolf', 'hunter', 'fool'),
  'animal-dreamland': { ...boards.animal, board: 'animal' },
};
