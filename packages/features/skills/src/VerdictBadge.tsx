import type { SkillJudgement } from '@uma/domain/conditions';
import { Badge } from '@uma/ui';
import { m } from './messages.ts';

/** 판정 배지: 색만으로 구분하지 않도록 아이콘을 함께 쓴다(docs/05) */
export function VerdictBadge({ judgement }: { judgement: SkillJudgement }) {
  const help = m.verdictHelp[judgement.reason];
  if (judgement.reason === 'penalty')
    return (
      <Badge tone="warn" icon="minus" title={help}>
        {m.verdict.penalty}
      </Badge>
    );
  switch (judgement.verdict) {
    case 'ok':
      return (
        <Badge tone="ok" icon="success" title={help}>
          {m.verdict.ok}
        </Badge>
      );
    case 'dynamic':
      return (
        <Badge icon="help" title={help}>
          {m.verdict.dynamic}
        </Badge>
      );
    case 'banned':
      return (
        <Badge tone="danger" icon="error" title={help}>
          {m.verdict.banned}
        </Badge>
      );
    default:
      return (
        <Badge icon="close" title={help}>
          {m.verdict.ng}
        </Badge>
      );
  }
}
