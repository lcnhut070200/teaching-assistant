import { LegalLinks } from "../../LegalPage";
import { useEffect, useId, type ReactNode } from "react";
import { BookOpen, type LucideIcon } from "lucide-react";
import {
  Sidebar,
  SidebarContent,
  SidebarGroup,
  SidebarHeader,
  SidebarInset,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
  SidebarProvider,
  SidebarTrigger,
  useSidebar,
} from "../ui/sidebar";
import { cn } from "../../lib/utils";

export type Navigation = {
  items: readonly { id: string; label: string; icon: LucideIcon }[];
  active: string;
  onSelect: (id: string) => void;
};

function AppSidebar({ items, active, onSelect }: Navigation) {
  const { setOpenMobile, isMobile } = useSidebar();
  useEffect(() => {
    if (!isMobile) setOpenMobile(false);
  }, [isMobile, setOpenMobile]);
  return (
    <Sidebar>
      <SidebarHeader className="flex-row items-center justify-between px-5 py-4">
        <span className="font-semibold">Điều hướng</span>
        {isMobile && (
          <SidebarTrigger aria-label="Đóng menu" className="size-11" />
        )}
      </SidebarHeader>
      <SidebarContent>
        <SidebarGroup>
          <nav aria-label="Điều hướng chính">
            <SidebarMenu>
              {items.map(({ id, label, icon: Icon }) => (
                <SidebarMenuItem key={id}>
                  <SidebarMenuButton
                    type="button"
                    size="lg"
                    isActive={active === id}
                    aria-current={active === id ? "page" : undefined}
                    onClick={() => {
                      onSelect(id);
                      setOpenMobile(false);
                    }}
                  >
                    <Icon aria-hidden />
                    <span>{label}</span>
                  </SidebarMenuButton>
                </SidebarMenuItem>
              ))}
            </SidebarMenu>
          </nav>
        </SidebarGroup>
      </SidebarContent>
    </Sidebar>
  );
}

function MenuTrigger() {
  const { isMobile, open, openMobile } = useSidebar();
  const expanded = isMobile ? openMobile : open;
  return (
    <SidebarTrigger
      className="size-11"
      aria-label={expanded ? "Thu gọn menu" : "Mở menu"}
      aria-expanded={expanded}
    />
  );
}

type HeaderProps = {
  navigation?: Navigation;
  actions?: ReactNode;
  title?: string;
};
export function Header({
  navigation,
  actions,
  title = "Sổ dạy học",
}: HeaderProps) {
  return (
    <header className="border-b bg-card">
      <div
        className={cn(
          "mx-auto flex items-center justify-between flex-wrap gap-2 px-4 sm:px-5 py-4",
          !navigation && "max-w-5xl",
        )}
      >
        <div className="flex items-center gap-2 text-sm sm:text-base font-bold">
          {navigation && <MenuTrigger />}
          <span
            className={cn(
              "rounded-xl bg-primary p-2 text-primary-foreground",
              navigation && "hidden md:inline-flex",
            )}
          >
            <BookOpen aria-hidden />
          </span>
          {title}
        </div>
        <div className="flex items-center gap-4">{actions}</div>
      </div>
    </header>
  );
}

export function AppLayout({
  children,
  ...header
}: HeaderProps & { children: ReactNode }) {
  const id = useId();

  const skip = (
    <a
      href={"#" + id}
      className="sr-only focus:not-sr-only focus:fixed focus:top-1 focus:left-1 focus:z-50 focus:bg-card focus:p-3"
    >
      Đến nội dung chính
    </a>
  );
  if (!header.navigation)
    return (
      <>
        {skip}
        <Header {...header} />
        <main
          id={id}
          tabIndex={-1}
          className="mx-auto w-full max-w-5xl px-5 py-8 sm:py-16"
        >
          {children}
        </main>
        <LegalLinks />
      </>
    );
  return (
    <SidebarProvider>
      {skip}
      <AppSidebar {...header.navigation} />
      <SidebarInset className="min-w-0">
        <Header {...header} />
        <div
          id={id}
          tabIndex={-1}
          className="mx-auto w-full max-w-5xl px-5 py-8"
        >
          {children}
        </div>
        <LegalLinks />
      </SidebarInset>
    </SidebarProvider>
  );
}
