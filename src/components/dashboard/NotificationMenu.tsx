'use client';

import { useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { Bell, CheckCheck } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel, DropdownMenuSeparator, DropdownMenuTrigger } from '@/components/ui/dropdown-menu';
import { markAllNotificationsReadAction, markNotificationReadAction } from '@/lib/notifyActions';
import type { NotificationItem } from '@/lib/notify';
import { cn } from '@/lib/utils';

function ago(iso: string): string {
  const minutes = Math.max(0, Math.round((Date.now() - new Date(iso).getTime()) / 60000));
  if (minutes < 1) return 'Just now';
  if (minutes < 60) return `${minutes} min ago`;
  const hours = Math.round(minutes / 60);
  if (hours < 24) return `${hours} hr ago`;
  const days = Math.round(hours / 24);
  if (days < 30) return days === 1 ? 'Yesterday' : `${days} days ago`;
  return new Date(iso).toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
}

/** The bell and its list. Tapping a line opens it and marks it read. */
export function NotificationMenu({ items, unread }: { items: NotificationItem[]; unread: number }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  // Lines read in this session, so the dot clears before the server answers.
  const [readHere, setReadHere] = useState<Set<string>>(new Set());
  const [allRead, setAllRead] = useState(false);
  const [, startTransition] = useTransition();

  const isRead = (item: NotificationItem) => allRead || item.read || readHere.has(item.id);
  const left = allRead ? 0 : Math.max(0, unread - items.filter((item) => !item.read && readHere.has(item.id)).length);

  function openItem(item: NotificationItem) {
    setOpen(false);
    if (!isRead(item)) {
      setReadHere((current) => new Set(current).add(item.id));
      startTransition(async () => {
        await markNotificationReadAction(item.id);
        router.refresh();
      });
    }
    router.push(item.href);
  }

  function readAll() {
    setAllRead(true);
    startTransition(async () => {
      await markAllNotificationsReadAction();
      router.refresh();
    });
  }

  return (
    <DropdownMenu open={open} onOpenChange={setOpen}>
      <DropdownMenuTrigger asChild>
        <Button
          type="button"
          variant="ghost"
          size="icon"
          aria-label={left > 0 ? `Notifications, ${left} unread` : 'Notifications'}
          className="relative size-9 text-zinc-600 dark:text-zinc-400"
        >
          <Bell aria-hidden="true" />
          {left > 0 ? (
            <span
              aria-hidden="true"
              className="absolute top-0.5 right-0.5 flex h-4 min-w-4 items-center justify-center rounded-full bg-amber-500 px-1 text-[10px] leading-none font-semibold text-white tabular-nums"
            >
              {left > 9 ? '9+' : left}
            </span>
          ) : null}
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-[min(22rem,calc(100vw-1rem))]">
        <div className="flex items-center justify-between gap-2 px-2 py-1">
          <DropdownMenuLabel className="p-0 text-sm font-semibold">Notifications</DropdownMenuLabel>
          {left > 0 ? (
            <Button type="button" variant="ghost" size="sm" onClick={readAll} className="h-9 px-2 text-xs text-green-700 dark:text-green-400">
              <CheckCheck aria-hidden="true" />
              Mark all read
            </Button>
          ) : null}
        </div>
        <DropdownMenuSeparator />
        {items.length === 0 ? (
          <p className="px-3 py-6 text-center text-sm text-zinc-500 dark:text-zinc-400">
            Nothing yet. New applications, decisions and team changes show up here.
          </p>
        ) : (
          <div className="max-h-[min(26rem,60dvh)] overflow-y-auto">
            {items.map((item) => {
              const read = isRead(item);
              return (
                <DropdownMenuItem
                  key={item.id}
                  onSelect={(event) => {
                    event.preventDefault();
                    openItem(item);
                  }}
                  className="min-h-14 cursor-pointer items-start gap-2.5 px-2 py-2.5"
                >
                  <span
                    aria-hidden="true"
                    className={cn('mt-1.5 size-2 shrink-0 rounded-full', read ? 'bg-transparent' : 'bg-amber-500')}
                  />
                  <span className="min-w-0 flex-1">
                    <span className={cn('block text-sm leading-5 break-words', read ? 'text-zinc-600 dark:text-zinc-400' : 'font-medium text-zinc-900 dark:text-zinc-50')}>
                      {item.title}
                      {read ? null : <span className="sr-only"> (unread)</span>}
                    </span>
                    {item.body ? <span className="mt-0.5 block text-xs leading-4 break-words text-zinc-500 dark:text-zinc-400">{item.body}</span> : null}
                    <span className="mt-0.5 block text-xs text-zinc-400 dark:text-zinc-500">{ago(item.createdAt)}</span>
                  </span>
                </DropdownMenuItem>
              );
            })}
          </div>
        )}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
