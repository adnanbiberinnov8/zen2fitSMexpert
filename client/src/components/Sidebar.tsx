import { Link, useLocation } from "wouter";
import {
  Users,
  Settings2,
  Layers,
  Mail,
  Settings,
  Database,
  LogOut,
  Briefcase,
  UserX,
  ShoppingCart,
  Menu,
  GitBranch,
  BarChart3,
  Palette,
  Image,
  Upload,
  BookOpen,
  Shirt,
  ImagePlus,
  UserCircle,
  Bot
} from "lucide-react";
import { cn } from "@/lib/utils";
import { useAuth } from "@/contexts/AuthContext";
import { Button } from "@/components/ui/button";
import { Sheet, SheetContent, SheetTrigger } from "@/components/ui/sheet";
import { useIsMobile } from "@/hooks/use-mobile";
import { useState } from "react";
import { useQuery } from "@tanstack/react-query";

const navigation = [
  { name: "Customer Data", href: "/", icon: Database },
  { name: "Import Users", href: "/import", icon: Upload },
  { name: "Analytics", href: "/customers", icon: BarChart3 },
  { name: "Rule Engine", href: "/rules", icon: Settings2 },
  { name: "Segments", href: "/segments", icon: Layers },
  { name: "Campaigns", href: "/campaigns", icon: Mail },
  { name: "Email Builder", href: "/email-builder", icon: Palette },
  { name: "Workflows", href: "/workflows", icon: GitBranch },
  { name: "Brandbook", href: "/brandbook", icon: BookOpen },
  { name: "Virtual Try-On", href: "/ai/virtual-tryon", icon: Shirt },
  { name: "Scene Generation", href: "/ai/scene-generation", icon: ImagePlus },
  { name: "Human Models", href: "/ai/models", icon: UserCircle },
  { name: "Agent Configs", href: "/agent-configs", icon: Bot },
  { name: "Opt Outs", href: "/optouts", icon: UserX },
  { name: "Pixel Orders", href: "/orders", icon: ShoppingCart, pixelOnly: true },
  { name: "Pixel Carts", href: "/carts", icon: ShoppingCart, pixelOnly: true },
  { name: "Jobs", href: "/jobs", icon: Briefcase },
  { name: "Images", href: "/email-builder/images", icon: Image },
  { name: "Settings", href: "/settings", icon: Settings },
] as const;

function SidebarContent({ onNavigate }: { onNavigate?: () => void }) {
  const [location] = useLocation();
  const { logout } = useAuth();

  const { data: pixelSetting } = useQuery<{ key: string; value: any }>({
    queryKey: ["/api/settings/pixel_enabled"],
    queryFn: async () => {
      const res = await fetch("/api/settings/pixel_enabled");
      return res.json();
    },
    staleTime: 60_000,
  });

  const { data: brandSetting } = useQuery<{ key: string; value: any }>({
    queryKey: ["/api/settings/brand"],
    queryFn: async () => {
      const res = await fetch("/api/settings/brand");
      return res.json();
    },
    staleTime: 60_000,
  });

  const pixelEnabled = pixelSetting?.value !== false;
  const brand = brandSetting?.value;
  const filteredNav = navigation.filter((item) => !("pixelOnly" in item && item.pixelOnly) || pixelEnabled);

  return (
    <div className="flex flex-col h-full">
      <div className="p-6 border-b border-[rgba(30,58,95,0.08)] flex items-center justify-center">
        <div className="relative">
          {brand?.logoUrl ? (
            <img src={brand.logoUrl} alt={brand.brandName || "CDP"} className="h-10 object-contain" />
          ) : (
            <span className="text-xl font-bold text-[#1E3A5F]">{brand?.brandName || "CDP"}</span>
          )}
          <span className="absolute -right-9 top-1/2 -translate-y-1/2 text-[10px] font-bold text-[#1E3A5F] tracking-wider bg-[#F5F6F8] px-1.5 py-0.5 rounded">CDP</span>
        </div>
      </div>
      <nav className="flex-1 p-4 overflow-y-auto">
        <ul className="space-y-2">
          {filteredNav.map((item) => {
            const Icon = item.icon;
            const isActive = location === item.href || (item.href !== "/" && location.startsWith(item.href));
            
            return (
              <li key={item.name}>
                <Link 
                  href={item.href} 
                  onClick={onNavigate}
                  className={cn(
                    "flex items-center px-4 py-3 rounded-xl transition-all",
                    isActive 
                      ? "bg-[#1E3A5F] text-white shadow-md" 
                      : "text-[#4B5563] hover:bg-[rgba(30,58,95,0.05)] hover:text-[#1E3A5F]"
                  )}
                >
                  <Icon className="w-5 h-5 mr-3 flex-shrink-0" />
                  <span className="truncate">{item.name}</span>
                </Link>
              </li>
            );
          })}
        </ul>
      </nav>
      <div className="p-4 border-t border-[rgba(30,58,95,0.08)]">
        <div className="flex items-center justify-between mb-3">
          <div className="flex items-center">
            <div className="w-8 h-8 bg-[#F5F6F8] rounded-full border border-[rgba(30,58,95,0.08)] flex items-center justify-center flex-shrink-0">
              <Users className="text-[#4B5563] text-sm" />
            </div>
            <div className="ml-3">
              <p className="text-sm font-medium text-[#1E3A5F]">Admin User</p>
              <p className="text-xs text-[#9CA3AF]">Authenticated</p>
            </div>
          </div>
        </div>
        <Button 
          onClick={logout}
          variant="outline" 
          size="sm" 
          className="w-full border-[#DC2626] text-[#DC2626] hover:bg-red-50 hover:border-[#DC2626]"
          data-testid="button-signout"
        >
          <LogOut className="w-4 h-4 mr-2" />
          Sign Out
        </Button>
      </div>
    </div>
  );
}

export function MobileHeader() {
  const [open, setOpen] = useState(false);

  const { data: brandSetting } = useQuery<{ key: string; value: any }>({
    queryKey: ["/api/settings/brand"],
    queryFn: async () => {
      const res = await fetch("/api/settings/brand");
      return res.json();
    },
    staleTime: 60_000,
  });
  const brand = brandSetting?.value;

  return (
    <div className="md:hidden fixed top-0 left-0 right-0 z-50 bg-white border-b border-[rgba(30,58,95,0.08)] px-4 py-3 flex items-center justify-between">
      <div className="relative -ml-2">
        {brand?.logoUrl ? (
          <img src={brand.logoUrl} alt={brand.brandName || "CDP"} className="h-6 object-contain mr-2.5" />
        ) : (
          <span className="text-lg font-bold text-[#1E3A5F] mr-2.5">{brand?.brandName || "CDP"}</span>
        )}
        <span className="absolute -right-5 top-1/2 -translate-y-1/2 text-[8px] font-bold text-[#1E3A5F] tracking-wider bg-[#F5F6F8] px-1 py-0.5 rounded">CDP</span>
      </div>
      <Sheet open={open} onOpenChange={setOpen}>
        <SheetTrigger asChild>
          <Button variant="ghost" size="icon" data-testid="button-mobile-menu">
            <Menu className="h-6 w-6" />
          </Button>
        </SheetTrigger>
        <SheetContent side="left" className="p-0 w-72">
          <SidebarContent onNavigate={() => setOpen(false)} />
        </SheetContent>
      </Sheet>
    </div>
  );
}

export default function Sidebar() {
  const isMobile = useIsMobile();

  if (isMobile) {
    return null;
  }

  return (
    <div className="hidden md:flex w-64 bg-white border-r border-[rgba(30,58,95,0.08)] flex-col flex-shrink-0">
      <SidebarContent />
    </div>
  );
}
