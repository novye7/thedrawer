// The instruction a human copies into ChatGPT so it returns a batch the composer understands.
export function buildPromptBrief(albumTitles = []) {
  const existing = [...new Set(albumTitles.filter(Boolean))];
  return [
    '你是「The Drawer」本地生图设备的提示词助手。我们先把方向聊清楚；等我确认后，请只输出下面的格式，',
    '不要任何额外解释、编号或前后文字。',
    '',
    '输出一个 JSON 代码块，形状严格如下：',
    '```json',
    '{',
    '  "title": "图册名",',
    '  "intent": "这批图的共同意图（可省略）",',
    '  "requests": [',
    '    { "name": "短标题", "prompt": "完整的出图指令", "ratio": "4:3", "intent": "单张意图（可省略）" }',
    '  ]',
    '}',
    '```',
    '',
    '规则：',
    '- title：图册名，100 字以内。与已有图册重名就会并入那本图册。',
    '- name：每张图的短标题，必填，1–100 字，例如「雨夜便利店」。',
    '- prompt：必填，1200 字以内。写清主体、动作、构图、风格、光线与配色；中英文均可；不要编号、不要分点。',
    '- ratio：画幅，只能从 1:1、4:3、3:4 里选一个；省略时默认 4:3。',
    '- 数量：一次 4–10 张为宜，最多 50 张。',
    '- 只输出那一个 JSON 代码块，不要额外文字。',
    existing.length ? `\n当前已有图册（若要并入，请使用完全相同的名字）：${existing.join('、')}` : '',
  ].filter(Boolean).join('\n');
}
