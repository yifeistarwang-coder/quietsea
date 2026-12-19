import test from 'node:test';
import assert from 'node:assert/strict';
import { runPersonalAgentChat } from '../server/personal-agent.mjs';

for (const offTopic of [false, true]) {
  test(offTopic ? '偏题时忽略模型生成的派发请求' : '切换主线后回复和子任务仍归发问步骤', async t => {
    const origin = { mainlineId: 'a', parentStepId: 'a1' };
    const state = {
      activeMainlineId: 'a',
      mainlines: [
        { id:'a', title:'研究', steps:[{id:'a1',title:'验证假设',description:'核对证据',note:'查表三'}] },
        { id:'b', title:'数学', steps:[] },
      ],
      personalAgent: { name:'助手', backend:'openai_compat', apiBaseUrl:'https://example.invalid', autoDispatch:true },
      botMessages: [
        { ...origin, text:'同一步骤' },
        { ...origin, parentStepId:'a0', text:'无关步骤' },
        { mainlineId:'b', text:'无关主线' },
        { text:'旧版对话' },
      ],
      quests:[{mainlineId:'b',question:'无关任务'}],
    };
    const tasks = [];
    t.mock.method(globalThis, 'fetch', async (_, init) => {
      const prompt = JSON.parse(init.body).messages[0].content;
      assert.match(prompt,/查表三/);
      assert.match(prompt,/同一步骤/);
      assert.doesNotMatch(prompt,/无关步骤|无关主线|旧版对话|无关任务/);
      state.mainlines[0].steps[0].done = true;
      state.activeMainlineId = 'b';
      const content = JSON.stringify({offTopic,reply:'请核对数据',delegations:[{agent:'pi',question:'找出对照组'}]});
      return Response.json({choices:[{message:{content}}]});
    });
    const result = await runPersonalAgentChat({
      state, agents:[{id:'pi',available:true}], message:'请核查实验数据，对比不同组的结果',
      createAndLaunchQuest(q) {tasks.push(q);return {id:'q'};},
      saveState(){},broadcast(){},
    });
    assert.equal(tasks.length,offTopic ? 0 : 1);
    for (const item of [result.userMsg,result.assistantMsg,...tasks]) {
      assert.equal(item.mainlineId,'a');
      assert.equal(item.parentStepId,'a1');
    }
  });
}

for (const [message, expected] of [
  ['一阶和二阶怎么区分？', 0],
  ['【引用】\n> 请调研多个方案\n\n为什么这样做？', 0],
  ['请核查实验数据，确认差异', 1],
]) {
  test('自动派发只保留独立工作 · ' + message, async t => {
    const state = {
      mainlines: [], quests: [], botMessages: [],
      personalAgent: {backend:'openai_compat',apiBaseUrl:'https://example.invalid',autoDispatch:true},
    };
    t.mock.method(globalThis, 'fetch', async () => Response.json({choices:[{message:{content:
      JSON.stringify({reply:'主脑讲解',delegations:[
        {agent:'pi',question:'生成三道自测题'},
        {agent:'pi',question:'核实表三指标'},
        {agent:'pi',question:'核实表三指标。'},
      ]})
    }}]}));
    const result = await runPersonalAgentChat({
      state, message, agents:[{id:'pi',available:true}],
      createAndLaunchQuest(){return {id:'q'};},saveState(){},broadcast(){},
    });
    assert.equal(result.delegatedQuests.length,expected);
    if (expected) assert.equal(result.delegatedQuests[0].question,'核实表三指标');
  });
}
