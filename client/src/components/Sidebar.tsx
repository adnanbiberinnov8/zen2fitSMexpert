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
  GitBranch
} from "lucide-react";
import { cn } from "@/lib/utils";
import { useAuth } from "@/contexts/AuthContext";
import { Button } from "@/components/ui/button";
import { Sheet, SheetContent, SheetTrigger } from "@/components/ui/sheet";
import { useIsMobile } from "@/hooks/use-mobile";
import { useState } from "react";

import tomTailorLogo from "@assets/tom-tailor-logo_1766469744141.png";

const navigation = [
  { name: "Customer Data", href: "/", icon: Database },
  { name: "Rule Engine", href: "/rules", icon: Settings2 },
  { name: "Segments", href: "/segments", icon: Layers },
  { name: "Campaigns", href: "/campaigns", icon: Mail },
  { name: "Workflows", href: "/workflows", icon: GitBranch },
  { name: "Opt Outs", href: "/optouts", icon: UserX },
  { name: "Pixel Orders", href: "/orders", icon: ShoppingCart },
  { name: "Pixel Carts", href: "/carts", icon: ShoppingCart },
  { name: "Jobs", href: "/jobs", icon: Briefcase },
  { name: "Settings", href: "/settings", icon: Settings },
];

function SidebarContent({ onNavigate }: { onNavigate?: () => void }) {
  const [location] = useLocation();
  const { logout } = useAuth();

  return (
    <div className="flex flex-col h-full">
      <div className="p-6 border-b border-gray-200 flex items-center justify-center">
        <img src={tomTailorLogo} alt="TOM TAILOR" className="h-10 object-contain" />
      </div>
      <nav className="flex-1 p-4 overflow-y-auto">
        <ul className="space-y-2">
          {navigation.map((item) => {
            const Icon = item.icon;
            const isActive = location === item.href || (item.href !== "/" && location.startsWith(item.href));
            
            return (
              <li key={item.name}>
                <Link 
                  href={item.href} 
                  onClick={onNavigate}
                  className={cn(
                    "flex items-center px-4 py-3 rounded-lg border transition-colors",
                    isActive 
                      ? "bg-blue-600 bg-opacity-10 text-blue-600 border-blue-200" 
                      : "text-gray-700 hover:bg-gray-100 border-transparent hover:border-gray-200"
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
      <div className="p-4 border-t border-gray-200">
        <div className="flex items-center justify-between mb-3">
          <div className="flex items-center">
            <div className="w-8 h-8 bg-gray-300 rounded-full border border-gray-400 flex items-center justify-center flex-shrink-0">
              <Users className="text-gray-600 text-sm" />
            </div>
            <div className="ml-3">
              <p className="text-sm font-medium text-gray-700">Admin User</p>
              <p className="text-xs text-gray-500">Authenticated</p>
            </div>
          </div>
        </div>
        <Button 
          onClick={logout}
          variant="outline" 
          size="sm" 
          className="w-full border-red-200 text-red-600 hover:bg-red-50 hover:border-red-300"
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

  return (
    <div className="md:hidden fixed top-0 left-0 right-0 z-50 bg-white border-b border-gray-200 px-4 py-3 flex items-center justify-between">
      <img src={tomTailorLogo} alt="TOM TAILOR" className="h-6 object-contain" />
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
    <div className="hidden md:flex w-64 bg-white border-r border-gray-200 flex-col flex-shrink-0">
      <SidebarContent />
    </div>
  );
}
