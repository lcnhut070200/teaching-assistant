import { useEffect, useId, type ReactNode } from "react";
import { BookOpen, X, type LucideIcon } from "lucide-react";
import {
  Sidebar,
  SidebarContent,
  SidebarFooter,
  SidebarGroup,
  SidebarGroupLabel,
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
  const { setOpenMobile, isMobile, open } = useSidebar();
  useEffect(() => {
    if (!isMobile) setOpenMobile(false);
  }, [isMobile, setOpenMobile]);
  return (
    <Sidebar collapsible="icon">
      <SidebarHeader className="flex-row items-center justify-between border-b border-sidebar-border px-4 h-16 shrink-0 group-data-[collapsible=icon]:justify-center">
        <span className="flex items-center gap-2 font-bold whitespace-nowrap">
          <BookOpen
            aria-hidden
            className="size-7 rounded-lg bg-primary text-primary-foreground p-1"
          />
          <span className="group-data-[collapsible=icon]:hidden">
            Sổ dạy học
          </span>
        </span>
        {isMobile && (
          <SidebarTrigger aria-label="Đóng menu" className="size-11">
            <X />
          </SidebarTrigger>
        )}
      </SidebarHeader>
      <SidebarContent>
        <SidebarGroup>
          <SidebarGroupLabel className="group-data-[collapsible=icon]:hidden">
            ĐIỀU HƯỚNG
          </SidebarGroupLabel>
          <nav aria-label="Điều hướng chính">
            <SidebarMenu className="gap-1">
              {items.map(({ id, label, icon: Icon }) => (
                <SidebarMenuItem key={id} className="flex justify-center">
                  <SidebarMenuButton
                    type="button"
                    aria-label={label}
                    tooltip={{ role: "tooltip", children: label }}
                    className="h-11 gap-3 rounded-lg px-3 [&_svg]:size-5 group-data-[collapsible=icon]:justify-center data-active:bg-primary data-active:text-primary-foreground data-active:hover:bg-primary data-active:hover:text-primary-foreground"
                    isActive={active === id}
                    aria-current={active === id ? "page" : undefined}
                    onClick={() => {
                      onSelect(id);
                      setOpenMobile(false);
                    }}
                  >
                    <Icon aria-hidden />
                    <span className="group-data-[collapsible=icon]:hidden">
                      {label}
                    </span>
                  </SidebarMenuButton>
                </SidebarMenuItem>
              ))}
            </SidebarMenu>
          </nav>
        </SidebarGroup>
      </SidebarContent>
      {!isMobile && (
        <SidebarFooter className="shrink-0 border-t border-sidebar-border group-data-[collapsible=icon]:items-center">
          <SidebarTrigger
            className="size-11 [&_svg]:size-5"
            title={open ? "Thu gọn menu" : "Mở menu"}
            aria-label={open ? "Thu gọn menu" : "Mở menu"}
            aria-expanded={open}
          />
        </SidebarFooter>
      )}
    </Sidebar>
  );
}

function MobileMenuTrigger() {
  const { isMobile, openMobile } = useSidebar();
  return isMobile ? (
    <SidebarTrigger aria-label="Mở menu" aria-expanded={openMobile} />
  ) : null;
}

type HeaderProps = {
  navigation?: Navigation;
  actions?: ReactNode;
  yearSelector?: ReactNode;
  title?: string;
};
export function Header({
  navigation,
  actions,
  yearSelector,
  title = "Sổ dạy học",
}: HeaderProps) {
  return (
    <header className="border-b bg-card">
      <div
        className={cn(
          "mx-auto flex items-center justify-between flex-wrap gap-1 px-1 sm:px-5 py-2",
          navigation ? "min-h-16 sm:py-0" : "max-w-5xl",
        )}
      >
        <div className="flex items-center gap-2 text-sm sm:text-base font-bold">
          {navigation && <MobileMenuTrigger />}
          <span
            className={cn(
              "rounded-xl bg-primary p-2 text-primary-foreground",
              navigation && "hidden",
            )}
          >
            <BookOpen aria-hidden />
          </span>
          {navigation ? (
            <span className="hidden lg:inline whitespace-nowrap text-sm font-medium text-muted-foreground">
              {navigation.active === "home"
                ? "Màn hình chính"
                : navigation.items.find((i) => i.id === navigation.active)
                    ?.label}
            </span>
          ) : (
            title
          )}
        </div>
        <div className="flex min-w-0 flex-1 flex-wrap items-center justify-end gap-1 sm:gap-3">
          {yearSelector}
          <div className="flex items-center justify-end gap-0.5 sm:gap-1">
            {actions}
          </div>
        </div>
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
      </>
    );
  return (
    <SidebarProvider
      style={
        {
          "--sidebar-width": "15rem",
          "--sidebar-width-icon": "4rem",
        } as React.CSSProperties
      }
    >
      {skip}
      <AppSidebar {...header.navigation} />
      <SidebarInset className="min-w-0">
        <Header {...header} />
        <div
          id={id}
          tabIndex={-1}
          className="mx-auto w-full max-w-[1328px] px-4 py-6 sm:px-6"
        >
          {children}
        </div>
      </SidebarInset>
    </SidebarProvider>
  );
}
