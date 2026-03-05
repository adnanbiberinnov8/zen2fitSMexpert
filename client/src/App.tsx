import { Switch, Route } from "wouter";
import { queryClient } from "./lib/queryClient";
import { QueryClientProvider } from "@tanstack/react-query";
import { Toaster } from "@/components/ui/toaster";
import { TooltipProvider } from "@/components/ui/tooltip";
import { AuthProvider, useAuth } from "@/contexts/AuthContext";
import NotFound from "@/pages/not-found";
import Dashboard from "@/pages/Dashboard";
import UserProfiles from "@/pages/UserProfiles";
import RuleEngine from "@/pages/RuleEngine";
import Segments from "@/pages/Segments";
import SendGrid from "@/pages/SendGrid";
import Exports from "@/pages/Exports";
import ExportJobs from "@/pages/ExportJobs";
import Jobs from "@/pages/Jobs";
import Settings from "@/pages/Settings";
import SheetsEnrichment from "@/pages/SheetsEnrichment";
import Campaigns from "@/pages/Campaigns";
import CampaignCreate from "@/pages/CampaignCreate";
import CampaignDetails from "@/pages/CampaignDetails";
import CampaignEdit from "@/pages/CampaignEdit";
import Login from "@/pages/Login";
import OptOuts from "@/pages/OptOuts";
import Orders from "@/pages/Orders";
import Carts from "@/pages/Carts";
import Workflows from "@/pages/Workflows";
import WorkflowEdit from "@/pages/WorkflowEdit";
import CustomersDashboard from "@/pages/CustomersDashboard";
import EmailBuilder from "@/pages/EmailBuilder";
import EmailTemplateEditor from "@/pages/EmailTemplateEditor";
import EmailStyles from "@/pages/EmailStyles";
import ModuleLibrary from "@/pages/ModuleLibrary";
import ImageLibrary from "@/pages/ImageLibrary";
import ImportUsers from "@/pages/ImportUsers";
import Brandbook from "@/pages/Brandbook";
import AgentConfigs from "@/pages/AgentConfigs";
import HumanModels from "@/pages/HumanModels";
import VirtualTryOn from "@/pages/VirtualTryOn";
import SceneGeneration from "@/pages/SceneGeneration";
import SocialMedia from "@/pages/SocialMedia";
import ContentCalendar from "@/pages/ContentCalendar";
import Sidebar, { MobileHeader } from "@/components/Sidebar";
import { GlobalAIAssistant } from "@/components/global-ai/GlobalAIAssistant";
import { useBrandTheme } from "@/hooks/use-brand-theme";
function Router() {
  useBrandTheme();
  const { isAuthenticated, isLoading } = useAuth();

  if (isLoading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-gray-50">
        <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-blue-600"></div>
      </div>
    );
  }

  if (!isAuthenticated) {
    return <Login />;
  }

  return (
    <div className="flex h-screen bg-gray-50">
      <MobileHeader />
      <Sidebar />
      <div className="flex-1 overflow-auto pt-14 md:pt-0">
        <Switch>
          <Route path="/" component={Dashboard} />
          <Route path="/users" component={Dashboard} />
          <Route path="/user-profiles" component={UserProfiles} />
          <Route path="/rules" component={RuleEngine} />
          <Route path="/segments" component={Segments} />
          <Route path="/campaigns" component={Campaigns} />
          <Route path="/campaigns/new" component={CampaignCreate} />
          <Route path="/campaigns/:id/edit" component={CampaignEdit} />
          <Route path="/campaigns/:id" component={CampaignDetails} />
          <Route path="/workflows" component={Workflows} />
          <Route path="/workflows/:id/edit" component={WorkflowEdit} />
          <Route path="/workflows/:id" component={WorkflowEdit} />
          <Route path="/sendgrid" component={SendGrid} />
          <Route path="/exports" component={Exports} />
          <Route path="/export-jobs" component={ExportJobs} />
          <Route path="/jobs" component={Jobs} />
          <Route path="/sheets" component={SheetsEnrichment} />
          <Route path="/optouts" component={OptOuts} />
          <Route path="/orders" component={Orders} />
          <Route path="/carts" component={Carts} />
          <Route path="/import" component={ImportUsers} />
          <Route path="/customers" component={CustomersDashboard} />
          <Route path="/email-builder" component={EmailBuilder} />
          <Route path="/email-builder/images" component={ImageLibrary} />
          <Route path="/email-builder/global-modules" component={ModuleLibrary} />
          <Route path="/email-builder/:id" component={EmailTemplateEditor} />
          <Route path="/email-styles" component={EmailStyles} />
          <Route path="/brandbook" component={Brandbook} />
          <Route path="/agent-configs" component={AgentConfigs} />
          <Route path="/ai/models" component={HumanModels} />
          <Route path="/ai/virtual-tryon" component={VirtualTryOn} />
          <Route path="/ai/scene-generation" component={SceneGeneration} />
          <Route path="/social-media" component={SocialMedia} />
          <Route path="/calendar" component={ContentCalendar} />
          <Route path="/settings" component={Settings} />
          <Route component={NotFound} />
        </Switch>
      </div>
      <GlobalAIAssistant />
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
