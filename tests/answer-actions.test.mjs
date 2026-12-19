import test from 'node:test';
import assert from 'node:assert/strict';
import { parseQuiz, actionQuestion } from '../server/answer-actions.mjs';
import { buildQuestPrompt } from '../server/agent-adapters.mjs';

test('自测严格校验三道不同的题并移除模型预填答案', () => {
  const questions = [1,2,3].map(i => ({
    question: '题目'+i, options:['一','二'], correctIndex:1, explanation:'判断依据', selectedIndex:0,
  }));
  const parse = items => parseQuiz(JSON.stringify({ questions: items }));
  assert.equal(parse(questions)[0].selectedIndex, undefined);
  assert.throws(() => parse(questions.slice(1)));
  assert.throws(() => parse([questions[0],questions[0],questions[1]]));
  questions[0].correctIndex = 2;
  assert.throws(() => parse(questions));
});

test('深入探索跳过普通知识卡模板，复习标题取实际追问', () => {
  const prompt = buildQuestPrompt({question:'补充边界',priorAnswer:'讲过的内容'});
  assert.match(prompt,/讲过的内容/);
  assert.doesNotMatch(prompt,/"challenge"/);
  assert.equal(actionQuestion('review','【引用】\n> 第一行\n> 第二行\n\n怎么区分？'),'复习 · 怎么区分？');
});
