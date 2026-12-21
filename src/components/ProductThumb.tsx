import { useState } from 'react';
import { Coffee, Headphones, Lamp, Laptop, Package, ShoppingBag } from 'lucide-react';

interface ProductThumbProps {
  name: string;
  category: string;
  imageUrl?: string;
  size?: 'sm' | 'md' | 'lg';
}

function getCategoryStyle(category: string) {
  switch (category) {
    case 'Audio & Tech':
      return { bg: 'bg-slate-100 text-slate-600', Icon: Headphones };
    case 'Kitchen & Brew':
      return { bg: 'bg-stone-100 text-stone-600', Icon: Coffee };
    case 'Workspace':
      return { bg: 'bg-blue-50 text-blue-600', Icon: Laptop };
    case 'Carry & Travel':
      return { bg: 'bg-emerald-50 text-emerald-700', Icon: ShoppingBag };
    case 'Lighting':
      return { bg: 'bg-amber-50 text-amber-700', Icon: Lamp };
    default:
      return { bg: 'bg-slate-100 text-slate-600', Icon: Package };
  }
}

export function ProductThumb({ name, category, imageUrl, size = 'md' }: ProductThumbProps) {
  const [failed, setFailed] = useState(false);
  const { bg, Icon } = getCategoryStyle(category);

  const dims =
    size === 'sm'
      ? 'w-9 h-9 rounded-md'
      : size === 'lg'
        ? 'w-20 h-20 rounded-lg'
        : 'w-11 h-11 rounded-md';

  const iconSize = size === 'sm' ? 'w-4 h-4' : size === 'lg' ? 'w-7 h-7' : 'w-5 h-5';

  if (imageUrl && !failed) {
    return (
      <img
        src={imageUrl}
        alt={name}
        referrerPolicy="no-referrer"
        onError={() => setFailed(true)}
        className={`${dims} object-cover border border-slate-200 bg-slate-100 shrink-0`}
      />
    );
  }

  return (
    <div
      className={`${dims} ${bg} border border-slate-200/80 flex items-center justify-center shrink-0`}
      aria-label={name}
    >
      <Icon className={iconSize} />
    </div>
  );
}
