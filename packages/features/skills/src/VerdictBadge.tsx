import { Badge } from '@uma/ui';
import { m } from './messages.ts';
import type { SkillRow } from './model.ts';

/**
 * 판정 배지: 색만으로 구분하지 않도록 아이콘을 함께 쓴다(docs/05).
 * 레이스 중 조건이 남은 스킬은 '확인 필요' 대신 남은 조건을 짧게 보인다(SKL-02).
 */
export function VerdictBadge({
  row: { judgement, remaining },
}: {
  row: Pick<SkillRow, 'judgement' | 'remaining'>;
}) {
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
      // 상태가 아니라 설명이라 배지로 두르지 않는다. 폰에서는 줄을 바꿔 표가 넘치지 않는다
      if (remaining)
        return (
          <span
            class="skills-remaining"
            title={[m.remainingHelp[remaining.basis], ...remaining.details].join('\n')}
          >
            {remaining.label}
          </span>
        );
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
