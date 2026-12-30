// 本層所有 glb 都從這裡載入，貼圖記憶體控制在 180 MB 內。縮圖做法在共用模組 docs/shared/models/texture-budget.js，這裡只有本層的檔案清單。
import { GLTFLoader } from '../floor-010/vendor/loaders/GLTFLoader.js';
import { limitTextures } from '../../shared/models/texture-budget.js';

// 村民、路人、魔物、小道具與石窟門用 512；主角、Boss、希爾文、建築與岩壁維持原尺寸
const SMALLER = /(^|\/)(npc_|foe_|crowd_|grotto-gate-kit)|\/props\//;
export const capOf = (url) => (SMALLER.test(url) ? 512 : 0);
export const glb = limitTextures(new GLTFLoader(), capOf);

// 一進來就同時開始下載全部模型，不必等前一批用完才下載下一批。之後照常呼叫 glb.loadAsync，同一個檔第一次會拿到這裡先載好的那一份
const early = new Map(), load = glb.loadAsync;
glb.loadAsync = (url, ...rest) => { const p = early.get(url); early.delete(url); return p || load(url, ...rest); };
/** 開始下載；每好一個（或失敗，之後由使用的人處理）就呼叫 one()。全部有結果時完成 */
export function loadEarly(urls, one) {
  return Promise.all(urls.map((url) => { const p = load(url); early.set(url, p); return p.then(one, one); }));
}
