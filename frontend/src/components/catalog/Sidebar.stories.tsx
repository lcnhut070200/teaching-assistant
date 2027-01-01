import { appName } from "../../Brand";
import { useState } from "react";
import { BookOpen, CalendarDays, FolderOpen, History } from "lucide-react";
import {
  Sidebar,
  SidebarProvider,
  SidebarInset,
  SidebarTrigger,
  SidebarGroup,
  SidebarGroupLabel,
  SidebarContent,
  SidebarMenu,
  SidebarMenuItem,
  SidebarMenuButton,
  useSidebar,
} from "../ui/sidebar";
import { TooltipProvider } from "../ui/tooltip";

export default { title: "UI/Sidebar", parameters: { layout: "fullscreen" } };
const items = [
  { label: "Báo giảng", icon: BookOpen, hint: "Tuần 15 · Khối 4" },
  {
    label: "Thời khóa biểu",
    icon: CalendarDays,
    hint: "Học kỳ I · Năm học 2026–2027",
  },
  {
    label: "Tài liệu",
    icon: FolderOpen,
    hint: "Giáo án và phân phối chương trình",
  },
  { label: "Lịch sử", icon: History, hint: "Các báo giảng đã xuất" },
];
function Navigation() {
  const [active, setActive] = useState(items[0]);
  const { setOpenMobile, isMobile, openMobile, open } = useSidebar();
  return (
    <>
      <Sidebar collapsible="icon">
        <SidebarContent>
          <SidebarGroup>
            <SidebarGroupLabel>{appName}</SidebarGroupLabel>
            <nav aria-label="Điều hướng chính">
              <SidebarMenu>
                {items.map((item) => (
                  <SidebarMenuItem key={item.label}>
                    <SidebarMenuButton
                      isActive={active === item}
                      aria-current={active === item ? "page" : undefined}
                      aria-label={item.label}
                      tooltip={item.label}
                      onClick={() => {
                        setActive(item);
                        setOpenMobile(false);
                      }}
                    >
                      <item.icon aria-hidden />
                      <span>{item.label}</span>
                    </SidebarMenuButton>
                  </SidebarMenuItem>
                ))}
              </SidebarMenu>
            </nav>
          </SidebarGroup>
        </SidebarContent>
      </Sidebar>
      <SidebarInset>
        <header className="flex items-center gap-3 border-b p-4">
          <SidebarTrigger
            aria-label="Bật tắt thanh điều hướng"
            aria-expanded={isMobile ? openMobile : open}
          />
          <h1 className="font-semibold">{active.label}</h1>
        </header>
        <p className="p-5 text-sm text-muted-foreground">{active.hint}</p>
      </SidebarInset>
    </>
  );
}
export function Collapsible() {
  return (
    <TooltipProvider>
      <SidebarProvider>
        <Navigation />
      </SidebarProvider>
    </TooltipProvider>
  );
}
Collapsible.storyName = "Thu gọn thành biểu tượng";
