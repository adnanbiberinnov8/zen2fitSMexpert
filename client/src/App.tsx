import { Switch, Route } from "wouter";
import { queryClient } from "./lib/queryClient";
import { QueryClientProvider } from "@tanstack/react-query";
import { Toaster } from "@/components/ui/toaster";
import { TooltipProvider } from "@/components/ui/tooltip";
import { AuthProvider, useAuth } from "@/contexts/AuthContext";
import NotFound from "@/pages/not-found";
import Dashboard from "@/pages/Dashboard";
import UserProfiles from "@/pages/UserProfiles";
import UsersAggregation from "@/pages/UsersAggregation";
import RuleEngine from "@/pages/RuleEngine";
import Segments from "@/pages/Segments";
import SendGrid from "@/pages/SendGrid";
import Exports from "@/pages/Exports";
import Settings from "@/pages/Settings";
import SheetsEnrichment from "@/pages/SheetsEnrichment";
import Campaigns from "@/pages/Campaigns";
import CampaignCreate from "@/pages/CampaignCreate";
import CampaignDetails from "@/pages/CampaignDetails";
import CampaignEdit from "@/pages/CampaignEdit";
import NewsletterUsers from "@/pages/NewsletterUsers";
import UnifiedUsers from "@/pages/UnifiedUsers";
import Login from "@/pages/Login";
import Sidebar from "@/components/Sidebar";
function Router() {
  const { isAuthenticated } = useAuth();

  if (!isAuthenticated) {
    return <Login />;
  }

  return (
    <div className="flex h-screen bg-gray-50">
      <Sidebar />
      <div className="flex-1 overflow-auto">
        <Switch>
          <Route path="/" component={Dashboard} />
          <Route path="/users" component={UserProfiles} />
          <Route path="/aggregation" component={UsersAggregation} />
          <Route path="/rules" component={RuleEngine} />
          <Route path="/segments" component={Segments} />
          <Route path="/campaigns" component={Campaigns} />
          <Route path="/campaigns/new" component={CampaignCreate} />
          <Route path="/campaigns/:id/edit" component={CampaignEdit} />
          <Route path="/campaigns/:id" component={CampaignDetails} />
          <Route path="/newsletter-users" component={NewsletterUsers} />
          <Route path="/unified-users" component={UnifiedUsers} />
          <Route path="/sendgrid" component={SendGrid} />
          <Route path="/exports" component={Exports} />
          <Route path="/sheets" component={SheetsEnrichment} />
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
        <AuthProvider>
          <Toaster />
          <Router />
        </AuthProvider>
      </TooltipProvider>
    </QueryClientProvider>
  );
}

export default App;
