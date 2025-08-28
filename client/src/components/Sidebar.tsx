import { Link, useLocation } from "wouter";
import { 
  BarChart3, 
  Users, 
  Settings2, 
  Layers, 
  Mail, 
  Download, 
  Settings,
  Database,
  LogOut,
  FileSpreadsheet,
  UserPlus
} from "lucide-react";
import { cn } from "@/lib/utils";
import { useAuth } from "@/contexts/AuthContext";
import { Button } from "@/components/ui/button";

import logotomtailor_ikona from "@assets/logotomtailor-ikona.png";

export default function Sidebar() {
  const [location] = useLocation();
  const { logout } = useAuth();

  const navigation = [
    { name: "Dashboard", href: "/", icon: BarChart3 },
    { name: "User Profiles", href: "/users", icon: Users },
    { name: "Users Aggregation", href: "/aggregation", icon: Database },
    { name: "Newsletter Users", href: "/newsletter-users", icon: UserPlus },
    { name: "Rule Engine", href: "/rules", icon: Settings2 },
    { name: "Segments", href: "/segments", icon: Layers },
    { name: "Campaigns", href: "/campaigns", icon: Mail },
    { name: "SendGrid", href: "/sendgrid", icon: Mail },
    { name: "Exports", href: "/exports", icon: Download },
    { name: "Sheets Enrichment", href: "/sheets", icon: FileSpreadsheet },
    { name: "Settings", href: "/settings", icon: Settings },
  ];

  return (
    <div className="w-64 bg-white border-r border-gray-200 flex flex-col">
      <div className="p-6 border-b border-gray-200">
        <div className="flex items-center">
          <div className="w-10 h-10 bg-white rounded-lg border border-gray-300 flex items-center justify-center p-2">
            <img src={logotomtailor_ikona} alt="Logo" className="w-full h-full object-contain" />
          </div>
          <div className="ml-3">
            <h1 className="text-xl font-medium text-gray-900">CDP Admin</h1>
            <p className="text-sm text-gray-500">Customer Data Platform</p>
          </div>
        </div>
      </div>
      <nav className="flex-1 p-4">
        <ul className="space-y-2">
          {navigation.map((item) => {
            const Icon = item.icon;
            const isActive = location === item.href || (item.href !== "/" && location.startsWith(item.href));
            
            return (
              <li key={item.name}>
                <Link href={item.href}>
                  <a className={cn(
                    "flex items-center px-4 py-3 rounded-lg border transition-colors",
                    isActive 
                      ? "bg-blue-600 bg-opacity-10 text-blue-600 border-blue-200" 
                      : "text-gray-700 hover:bg-gray-100 border-transparent hover:border-gray-200"
                  )}>
                    <Icon className="w-5 h-5 mr-3" />
                    {item.name}
                  </a>
                </Link>
              </li>
            );
          })}
        </ul>
      </nav>
      <div className="p-4 border-t border-gray-200">
        <div className="flex items-center justify-between mb-3">
          <div className="flex items-center">
            <div className="w-8 h-8 bg-gray-300 rounded-full border border-gray-400 flex items-center justify-center">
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
        >
          <LogOut className="w-4 h-4 mr-2" />
          Sign Out
        </Button>
      </div>
    </div>
  );
}
