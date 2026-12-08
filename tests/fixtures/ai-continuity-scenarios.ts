export const AI_CONTINUITY_SCENARIOS = [
  { id: 'long-draft-middle', prompt: '继续修改第三段', budget: 12_000, required: '中段人物动机不得删除',
    transcript: '[用户]\n请继续修改。\n[助手]\n' + '开头文字。'.repeat(650) + '中段人物动机不得删除' + '结尾文字。'.repeat(650) },
  { id: 'continuous-exchanges', prompt: '沿用刚才讨论', budget: 4_000, required: '第七步已经完成',
    transcript: Array.from({ length: 18 }, (_, i) => `[${i % 2 ? '助手' : '用户'}]\n${i === 7 ? '第七步已经完成' : '第' + i + '步讨论'}`).join('\n') },
  { id: 'long-user-constraint', prompt: '继续调整', budget: 8_000, required: '日期保持十一月十九日',
    transcript: '[用户]\n' + '需求说明。'.repeat(520) + '日期保持十一月十九日' + '补充说明。'.repeat(520) },
] as const;
