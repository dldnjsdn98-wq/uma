import type { IconName } from '@uma/schema';
import type { JSX } from 'preact';
import {
  Activity,
  Archive,
  ArrowUpDown,
  BookOpen,
  CalendarDays,
  Check,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  CircleCheck,
  CircleHelp,
  CircleX,
  Coins,
  Command,
  Download,
  Ellipsis,
  ExternalLink,
  Filter,
  FlaskConical,
  House,
  Image,
  Import,
  Info,
  Layers,
  Map,
  Menu,
  Minus,
  Moon,
  Network,
  PanelLeft,
  Plus,
  Receipt,
  Search,
  Settings,
  SlidersHorizontal,
  SquareStack,
  Star,
  Sun,
  Target,
  Trash2,
  TriangleAlert,
  Trophy,
  Upload,
  Users,
  X,
} from 'lucide-preact';

type LucideIcon = typeof House;

/** 이름 → Lucide 아이콘. 선 굵기 1.5px(docs/05 5.3). */
const ICONS: Record<IconName, LucideIcon> = {
  home: House,
  target: Target,
  users: Users,
  tree: Network,
  deck: Layers,
  book: BookOpen,
  activity: Activity,
  star: Star,
  coins: Coins,
  calendar: CalendarDays,
  archive: Archive,
  map: Map,
  receipt: Receipt,
  import: Import,
  cards: SquareStack,
  image: Image,
  trophy: Trophy,
  settings: Settings,
  help: CircleHelp,
  info: Info,
  warning: TriangleAlert,
  success: CircleCheck,
  error: CircleX,
  search: Search,
  filter: Filter,
  sliders: SlidersHorizontal,
  command: Command,
  close: X,
  check: Check,
  plus: Plus,
  minus: Minus,
  trash: Trash2,
  'chevron-left': ChevronLeft,
  'chevron-right': ChevronRight,
  'chevron-down': ChevronDown,
  'chevron-up': ChevronUp,
  sort: ArrowUpDown,
  menu: Menu,
  more: Ellipsis,
  'panel-left': PanelLeft,
  sun: Sun,
  moon: Moon,
  download: Download,
  upload: Upload,
  external: ExternalLink,
  flask: FlaskConical,
};

export interface IconProps {
  name: IconName;
  /** 스크린리더용 이름. 없으면 장식으로 취급(aria-hidden). */
  label?: string;
  /** 크기(px). 기본은 글자 크기에 맞춤(1.25em) */
  size?: number;
  class?: string;
  style?: JSX.CSSProperties;
}

export function Icon({ name, label, size, class: cls, style }: IconProps) {
  const C = ICONS[name];
  return (
    <C
      class={`uma-icon${cls ? ` ${cls}` : ''}`}
      strokeWidth={1.5}
      absoluteStrokeWidth={size !== undefined}
      {...(size !== undefined ? { size } : {})}
      style={style}
      role={label ? 'img' : undefined}
      aria-label={label}
      aria-hidden={label ? undefined : true}
      focusable="false"
    />
  );
}
