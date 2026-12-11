import { FolderOpen } from 'lucide-react';
import { cn } from '@/lib/utils';

/**
 * A collection's picture: up to four of its recipes' pictures in a square,
 * like an album. One picture fills it, two sit side by side, three are one
 * large and two small; none is a folder on green.
 */
export function CollectionCover({ pictures, className }: { pictures: string[]; className?: string }) {
  const shown = pictures.filter(Boolean).slice(0, 4);
  const frame = cn('overflow-hidden bg-sk-surface-low dark:bg-muted', className);
  if (shown.length === 0) {
    return (
      <div className={cn(frame, 'flex items-center justify-center bg-sk-primary-fixed/45 dark:bg-primary/15 text-sk-primary dark:text-primary')}>
        <FolderOpen className="w-1/3 h-1/3" aria-hidden="true" />
      </div>
    );
  }
  if (shown.length === 1) {
    return <div className={frame}><img src={shown[0]} alt="" className="w-full h-full object-cover" /></div>;
  }
  return (
    <div className={cn(frame, 'grid gap-0.5', shown.length === 2 ? 'grid-cols-2' : 'grid-cols-2 grid-rows-2')}>
      {shown.map((src, i) => (
        <img
          key={src + i}
          src={src}
          alt=""
          className={cn('w-full h-full object-cover min-h-0', shown.length === 3 && i === 0 && 'row-span-2')}
        />
      ))}
    </div>
  );
}
