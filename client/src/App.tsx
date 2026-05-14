import { Switch, Route, Redirect } from "wouter";
import { queryClient } from "./lib/queryClient";
import { QueryClientProvider } from "@tanstack/react-query";
import { Toaster } from "@/components/ui/toaster";
import { TooltipProvider } from "@/components/ui/tooltip";
import { AuthProvider, useAuth } from "@/contexts/AuthContext";
import NotFound from "@/pages/not-found";
import Settings from "@/pages/Settings";
import Login from "@/pages/Login";
import EmailTemplateEditor from "@/pages/EmailTemplateEditor";
import EmailStyles from "@/pages/EmailStyles";
import ModuleLibrary from "@/pages/ModuleLibrary";
import ImageLibrary from "@/pages/ImageLibrary";
import HumanModels from "@/pages/HumanModels";
import VirtualTryOn from "@/pages/VirtualTryOn";
import SceneGeneration from "@/pages/SceneGeneration";
import SocialMedia from "@/pages/SocialMedia";
import ContentCalendar from "@/pages/ContentCalendar";
import AIChat from "@/pages/AIChat";
import Sidebar, { MobileHeader } from "@/components/Sidebar";
import { OnboardingWizard } from "@/components/OnboardingWizard";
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
          <Route path="/"><Redirect to="/social-media" /></Route>
          <Route path="/email-builder/images" component={ImageLibrary} />
          <Route path="/email-builder/global-modules" component={ModuleLibrary} />
          <Route path="/email-builder/:id" component={EmailTemplateEditor} />
          <Route path="/email-styles" component={EmailStyles} />
          <Route path="/ai/models" component={HumanModels} />
          <Route path="/ai/virtual-tryon" component={VirtualTryOn} />
          <Route path="/ai/scene-generation" component={SceneGeneration} />
          <Route path="/social-media" component={SocialMedia} />
          <Route path="/calendar" component={ContentCalendar} />
          <Route path="/ai-chat" component={AIChat} />
          <Route path="/settings" component={Settings} />
          <Route component={NotFound} />
        </Switch>
      </div>
      <OnboardingWizard />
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
