import {
  ArrowLeftRight,
  BookOpen,
  Briefcase,
  Car,
  Circle,
  Coins,
  Fuel,
  Gift,
  Heart,
  House,
  Plus,
  Repeat,
  ShoppingBag,
  ShoppingCart,
  Ticket,
  Undo2,
  Utensils,
  Zap,
  type LucideIcon,
} from 'lucide-react'

const icons: Record<string, LucideIcon> = {
  cart: ShoppingCart,
  home: House,
  bolt: Zap,
  car: Car,
  fuel: Fuel,
  fork: Utensils,
  heart: Heart,
  ticket: Ticket,
  bag: ShoppingBag,
  repeat: Repeat,
  book: BookOpen,
  gift: Gift,
  dot: Circle,
  briefcase: Briefcase,
  coins: Coins,
  undo: Undo2,
  plus: Plus,
  transfer: ArrowLeftRight,
}

export function CategoryIcon({ icon, color, size = 32 }: { icon?: string; color?: string; size?: number }) {
  const Icon = icons[icon ?? 'dot'] ?? Circle
  const c = color ?? 'var(--text-muted)'
  return (
    <span
      aria-hidden
      style={{
        display: 'grid',
        placeItems: 'center',
        flex: 'none',
        width: size,
        height: size,
        borderRadius: size * 0.3,
        color: c,
        background: `color-mix(in oklab, ${c} 14%, transparent)`,
      }}
    >
      <Icon size={size * 0.5} strokeWidth={1.8} />
    </span>
  )
}
