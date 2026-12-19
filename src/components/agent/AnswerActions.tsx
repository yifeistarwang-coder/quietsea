import { useState } from 'react';
import { Bookmark, BookOpenCheck, Compass, MessageSquare } from 'lucide-react';
import { AGENT_CREATURE_META, type BotMessage, type SideQuest } from '../../types';
import { MarkdownMath } from '../ui/MarkdownMath';

type Action = 'quiz' | 'explore' | 'review' | 'answer';

export function AnswerActions({ message, quests, onFollowUp, onOpenQuest }: {
  message: BotMessage;
  quests: SideQuest[];
  onFollowUp: () => void;
  onOpenQuest: (id: string) => void;
}) {
  const [pending, setPending] = useState<Action | null>(null);
  const [error, setError] = useState('');
  const [expanded, setExpanded] = useState(false);
  const quiz = message.quiz;
  const findTask = (action: Action) => quests.find(q =>
    q.sourceAnswerId === message.id && q.answerAction === action);
  const review = findTask('review');
  const exploration = findTask('explore');

  const run = async (action: Action, questionIndex?: number, optionIndex?: number) => {
    if (pending) return;
    setError('');
    const existing = findTask(action);
    if (existing) return onOpenQuest(existing.id);
    if (action === 'quiz' && quiz) return setExpanded(!expanded);
    setPending(action);
    try {
      const response = await fetch('/api/bot/answer-action', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action, messageId: message.id, questionIndex, optionIndex }),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || '操作失败，请重试');
      if (action === 'quiz') setExpanded(true);
      if (action === 'explore') onOpenQuest(data.quest.id);
    } catch (e) {
      setError(e instanceof Error ? e.message : '请求失败，请重试');
    } finally {
      setPending(null);
    }
  };

  const answered = quiz?.filter(q => q.selectedIndex !== undefined).length;
  return <>
    <div className="answer-actions">
      <button disabled={!!pending} onClick={() => run('quiz')} aria-expanded={expanded}>
        <BookOpenCheck size={13}/>{pending === 'quiz' ? '正在出题…' : quiz ? expanded ? '收起自测' : '查看自测' : '出题自测'}
      </button>
      <button disabled={!!pending} onClick={() => run('explore')}>
        <Compass size={13}/>{exploration ? '查看深入探索' : '深入探索'}
      </button>
      <button disabled={!!pending} onClick={() => run('review')} title="保存到探索任务，支持闭卷复述">
        <Bookmark size={13}/>{review ? '已加入复习 · 查看' : '加入复习'}
      </button>
      <button onClick={onFollowUp}><MessageSquare size={13}/>继续追问</button>
    </div>
    {error && <small role="alert">{error}</small>}
    {expanded && quiz && <section className="answer-quiz" aria-label="回答自测">
      <strong>{message.quizAgent && AGENT_CREATURE_META[message.quizAgent].name} · 已答 {answered}/{quiz.length}
        {answered === quiz.length && ` · 答对 ${quiz.filter(q => q.correctIndex === q.selectedIndex).length} 题`}
      </strong>
      {quiz.map((q, i) => {
        const done = q.selectedIndex !== undefined;
        return <div key={i} className="answer-question">
          <MarkdownMath>{`${i + 1}、${q.question}`}</MarkdownMath>
          <div className="qt-quiz-options">
            {q.options.map((option, j) => (
              <button key={j} disabled={!!pending || done}
                className={`qt-quiz-opt ${!done ? '' : j === q.correctIndex ? 'is-correct' : j === q.selectedIndex ? 'is-wrong' : 'is-muted'}`}
                onClick={() => run('answer', i, j)}>
                <span>{String.fromCharCode(65 + j)}</span><MarkdownMath>{option}</MarkdownMath>
              </button>
            ))}
          </div>
          {done && <div className="answer-feedback" role="status">
            <strong>{q.selectedIndex === q.correctIndex ? '回答正确' : `选了 ${String.fromCharCode(65 + q.selectedIndex!)}，正确答案是 ${String.fromCharCode(65 + q.correctIndex)}`}</strong>
            <MarkdownMath>{q.explanation}</MarkdownMath>
          </div>}
        </div>;
      })}
    </section>}
  </>;
}
