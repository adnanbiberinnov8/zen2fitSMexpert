import React from 'react';
import { useLocation } from 'wouter';
import { Link } from 'wouter';
import { 
  LayoutDashboard, 
  Users, 
  Target, 
  Settings, 
  Mail, 
  Download,
  Filter,
  Zap
} from 'lucide-react';

const sidebarItems = [
  {
    title: "Dashboard",
    href: "/",
    icon: LayoutDashboard,
  },
  {
    title: "User Profiles", 
    href: "/users",
    icon: Users,
  },
  {
    title: "Segments",
    href: "/segments", 
    icon: Target,
  },
  {
    title: "Rule Engine",
    href: "/rules",
    icon: Filter,
  },
  {
    title: "SendGrid",
    href: "/sendgrid",
    icon: Mail,
  },
  {
    title: "Exports",
    href: "/exports",
    icon: Download,
  },
  {
    title: "Settings",
    href: "/settings", 
    icon: Settings,
  }
];

export const TomTailorSidebar: React.FC = () => {
  const [location] = useLocation();

  return (
    <div className="tt-nav-dark w-64 min-h-screen flex flex-col">
      {/* CDP Title */}
      <div className="p-6 border-b border-white/20">
        <div className="flex items-center space-x-2">
          <Zap className="h-6 w-6 text-white" />
          <h1 className="text-white text-lg font-semibold">Tom Tailor CDP</h1>
        </div>
        <p className="text-white/70 text-sm mt-1">Customer Data Platform</p>
      </div>

      {/* Navigation */}
      <nav className="flex-1 p-4">
        <ul className="space-y-2">
          {sidebarItems.map((item) => {
            const isActive = location === item.href || 
              (item.href !== '/' && location.startsWith(item.href));
            
            return (
              <li key={item.href}>
                <Link href={item.href}>
                  <div 
                    className={`flex items-center space-x-3 px-3 py-2 rounded-sm text-sm font-medium transition-colors cursor-pointer ${
                      isActive
                        ? 'bg-white/10 text-white'
                        : 'text-white/70 hover:text-white hover:bg-white/5'
                    }`}
                  >
                    <item.icon className="h-4 w-4" />
                    <span>{item.title}</span>
                  </div>
                </Link>
              </li>
            );
          })}
        </ul>
      </nav>

      {/* Footer */}
      <div className="p-4 border-t border-white/20">
        <div className="text-white/50 text-xs">
          <p>Tom Tailor Admin v1.0</p>
          <p className="mt-1">Customer Management</p>
        </div>
      </div>
    </div>
  );
};