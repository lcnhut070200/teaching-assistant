import type { ReactNode } from "react";
import { CircleUserRound, ChevronDown, LogOut } from "lucide-react";
import { Button } from "./components/ui/button";
import {
  Popover,
  PopoverTrigger,
  PopoverContent,
  PopoverTitle,
} from "./components/ui/popover";

export function AccountMenu({
  user,
  label,
  role,
  unread = 0,
  menu,
  setMenu,
  disabled,
  onLogout,
  children,
}: {
  user: string;
  label: string;
  role?: string;
  unread?: number;
  menu: boolean;
  setMenu: (value: boolean) => void;
  disabled: boolean;
  onLogout: () => void;
  children: ReactNode;
}) {
  return (
    <Popover open={menu} onOpenChange={setMenu}>
      <PopoverTrigger
        render={
          <Button
            variant="ghost"
            className="gap-2 px-2 max-sm:size-8"
            aria-label={label}
            title={user}
          />
        }
      >
        <span className="relative">
          <CircleUserRound aria-hidden className="size-5" />
          {unread > 0 && (
            <span
              aria-hidden
              className="absolute -top-2 -right-2 rounded-full bg-primary px-1 text-xs font-bold text-primary-foreground"
            >
              {unread > 99 ? "99+" : unread}
            </span>
          )}
        </span>
        <span className="hidden max-w-36 truncate sm:block">{user}</span>
        <ChevronDown
          aria-hidden
          className="hidden text-muted-foreground sm:block"
        />
      </PopoverTrigger>
      <PopoverContent align="end" className="w-56 gap-1 p-1.5">
        <PopoverTitle className="truncate border-b px-2 py-2">
          {user}
        </PopoverTitle>
        {role && <p className="px-2 text-xs text-muted-foreground">{role}</p>}
        {children}
        <Button
          variant="ghost"
          className="h-10 justify-start text-destructive"
          disabled={disabled}
          onClick={() => {
            setMenu(false);
            onLogout();
          }}
        >
          <LogOut aria-hidden />
          Đăng xuất
        </Button>
      </PopoverContent>
    </Popover>
  );
}
