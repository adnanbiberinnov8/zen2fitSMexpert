import { Switch, Route } from "wouter";
import { queryClient } from "./lib/queryClient";
import { QueryClientProvider } from "@tanstack/react-query";
import { Toaster } from "@/components/ui/toaster";
import { TooltipProvider } from "@/components/ui/tooltip";
import NotFound from "@/pages/not-found";
import Dashboard from "@/pages/DashboardTT";
import UserProfiles from "@/pages/UserProfilesTT";
import RuleEngine from "@/pages/RuleEngine";
import Segments from "@/pages/Segments";
import SendGrid from "@/pages/SendGrid";
import Exports from "@/pages/Exports";
import Settings from "@/pages/Settings";
import { TomTailorSidebar } from "@/components/TomTailorSidebar";

function Router() {
  return (
    <div className="flex h-screen bg-background">
      <TomTailorSidebar />
      <div className="flex-1 overflow-auto">
        <Switch>
          <Route path="/" component={Dashboard} />
          <Route path="/users" component={UserProfiles} />
          <Route path="/rules" component={RuleEngine} />
          <Route path="/segments" component={Segments} />
          <Route path="/sendgrid" component={SendGrid} />
          <Route path="/exports" component={Exports} />
          <Route path="/settings" component={Settings} />
          <Route component={NotFound} />
        </Switch>
      </div>
    </div>
  );
}

function App() {
  return (
    <QueryClientProvider client={queryClient}>
      <TooltipProvider>
        <Toaster />
        <Router />
      </TooltipProvider>
    </QueryClientProvider>
  );
}

export default App;
