// A short random glyph string, matching the board's scattered-glyph language.
const GLYPHS = '○◆△□●◇▽☉⊕⊗※〄〆〇亠人八冂刀力匕又口土女宀广彳心戈户手日月木止水火爪片牙犬玉瓦甘生用田白皮皿目矢石示禾穴立竹米糸网羊羽老耳肉臣自舌舟色虫血行衣角言谷貝走足身車辛酉里金長門阜雨青非面革音頁風飛食馬骨高鬼魚鳥鹿黑齿龙';

export function randomGlyphs(length = 4) {
  let out = '';
  for (let index = 0; index < length; index++) out += GLYPHS[Math.floor(Math.random() * GLYPHS.length)];
  return out;
}
