const actions = {
  start: '先用一个小问题摸清学习者的起点。停下来等他回答，只给当前这一步必要的信息。',
  respond: '根据学习者的尝试指出具体卡点，调整难度。只推进一个可完成的小步骤，留一个需要他回应的检查点。',
  hint: '针对正在卡住的步骤给一条最小提示。保留答案，停下来让学习者再试一次。',
  next: '学习者选择跳过当前检查点。简短交代跳过处的要点，推进一个新步骤并停下来。',
  goal: '以学习者刚提出的目标为准，重选当前的第一个小步骤。先用一个简短的检查问题了解起点。',
};

export function guidedInstruction(action, goal) {
  if (!Object.hasOwn(actions, action)) return '';
  return '【循序渐进教学】当前目标：' + goal + '\n' + actions[action] +
    ' 只输出当前一步，依然使用回答格式的 JSON 行。文字简短，图解只用于当前一步。遇到练习时把完整解法留到学习者请求或作答之后。';
}
