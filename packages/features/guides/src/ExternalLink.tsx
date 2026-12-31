import { Icon } from '@uma/ui';

/** 새 창으로 여는 원문·참고 링크 */
export function ExternalLink({ href, children }: { href: string; children: string }) {
  return (
    <a class="guides-link" href={href} target="_blank" rel="noopener noreferrer">
      {children}
      <Icon name="external" size={14} />
    </a>
  );
}
