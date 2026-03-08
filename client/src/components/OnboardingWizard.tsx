import { useState, useEffect, useCallback } from "react";
import { useLocation } from "wouter";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { motion, AnimatePresence } from "framer-motion";
import {
  Database,
  BarChart3,
  Layers,
  Mail,
  GitBranch,
  Share2,
  Image,
  Settings,
  Upload,
  Sparkles,
  Palette,
  ChevronRight,
  ChevronLeft,
  X,
  Check,
  Rocket,
  Briefcase,
  CalendarDays,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Progress } from "@/components/ui/progress";

interface TourStep {
  id: string;
  route: string;
  title: string;
  description: string;
  icon: any;
  color: string;
  highlights: string[];
  tip?: string;
}

const tourSteps: TourStep[] = [
  {
    id: "welcome",
    route: "/",
    title: "Welcome to your CDP",
    description:
      "This is your Customer Data hub — the home page shows all your contacts with search, filters, and bulk actions. From here you manage your entire customer base.",
    icon: Rocket,
    color: "from-blue-600 to-indigo-600",
    highlights: [
      "Search and filter customers instantly",
      "See customer type distribution at a glance",
      "Click any customer to view their full profile",
      "Use bulk actions for mass updates",
    ],
    tip: "Start by importing your customers from Excel or adding them manually.",
  },
  {
    id: "customer-data",
    route: "/",
    title: "Customer Data",
    description:
      "Every contact is automatically deduplicated by email. Customers are categorized as loyalty, newsletter, or cold — giving you instant segmentation power.",
    icon: Database,
    color: "from-emerald-500 to-teal-600",
    highlights: [
      "Auto-deduplication by email address",
      "Three customer types: loyalty, newsletter, cold",
      "Full profile with history of changes",
      "Custom fields for your specific data needs",
    ],
  },
  {
    id: "import",
    route: "/import",
    title: "Excel Import",
    description:
      "This is where you bulk-import customers. Upload an .xlsx file, map columns to fields, and the system processes everything in the background — even thousands of records.",
    icon: Upload,
    color: "from-orange-500 to-amber-600",
    highlights: [
      "Drag & drop your Excel file here",
      "Smart column auto-mapping suggests field matches",
      "Existing contacts get updated, new ones created",
      "Import runs in the background — keep working",
    ],
    tip: "Prepare your Excel with columns like email, first_name, last_name, country.",
  },
  {
    id: "analytics",
    route: "/customers",
    title: "Analytics Dashboard",
    description:
      "Your analytics overview — see customer growth trends, type distribution, segment sizes, and campaign performance all in one place with interactive charts.",
    icon: BarChart3,
    color: "from-indigo-500 to-blue-600",
    highlights: [
      "Customer growth charts over time",
      "Distribution by type, country, and source",
      "Segment size trends",
      "Campaign engagement metrics",
    ],
  },
  {
    id: "segments",
    route: "/segments",
    title: "Smart Segments",
    description:
      "Build dynamic audience segments with visual rules. Combine conditions with AND/OR logic — like 'loyalty customers in Germany with email consent'. Segments auto-refresh daily.",
    icon: Layers,
    color: "from-violet-500 to-purple-600",
    highlights: [
      "Visual rule builder — no code needed",
      "AND/OR logic for complex targeting",
      "Segments refresh automatically every day",
      "Organize segments into folders",
    ],
    tip: "Segments power everything — campaigns, workflows, and exports all target segments.",
  },
  {
    id: "campaigns",
    route: "/campaigns",
    title: "Email Campaigns",
    description:
      "Create, send, and track email campaigns. Pick a segment, choose a template, and send — then watch real-time stats flow in: opens, clicks, bounces, and more.",
    icon: Mail,
    color: "from-blue-500 to-cyan-600",
    highlights: [
      "Full campaign lifecycle: draft → send → analyze",
      "Target any segment as recipients",
      "Real-time delivery and engagement stats",
      "Schedule sends for optimal timing",
    ],
    tip: "Create a segment first, then build a campaign targeting that segment.",
  },
  {
    id: "workflows",
    route: "/workflows",
    title: "Workflow Automation",
    description:
      "Set up automated email sequences. When a customer enters a segment, the workflow triggers — sending emails with configurable delays between each step.",
    icon: GitBranch,
    color: "from-green-500 to-emerald-600",
    highlights: [
      "Trigger-based: fires when customers enter a segment",
      "Multi-step sequences with custom delays",
      "60-minute grace period prevents false triggers",
      "Each customer receives each message only once",
    ],
    tip: "Great for welcome sequences, re-engagement, or post-purchase follow-ups.",
  },
  {
    id: "images",
    route: "/email-builder/images",
    title: "Image Library",
    description:
      "Your central image hub — upload, organize in folders, and use across all templates and campaigns. Images are served via CDN for fast loading. AI tools let you generate new visuals.",
    icon: Image,
    color: "from-amber-500 to-yellow-600",
    highlights: [
      "Upload and organize images in folders",
      "CDN-backed for fast email delivery",
      "AI virtual try-on with human models",
      "AI lifestyle scene generation",
    ],
  },
  {
    id: "social-media",
    route: "/social-media",
    title: "Social Media",
    description:
      "Create and manage posts for Instagram, TikTok, Facebook, and LinkedIn. Connect your Instagram account to publish directly from the platform.",
    icon: Share2,
    color: "from-rose-500 to-pink-600",
    highlights: [
      "Multi-platform: Instagram, TikTok, Facebook, LinkedIn",
      "Posts, stories, reels, carousels, videos",
      "Direct Instagram publishing via API",
      "Schedule posts for the right time",
    ],
  },
  {
    id: "calendar",
    route: "/calendar",
    title: "Content Calendar",
    description:
      "See all your scheduled campaigns, social posts, and workflows in one calendar view. Plan your marketing activities visually across days, weeks, and months.",
    icon: CalendarDays,
    color: "from-sky-500 to-blue-600",
    highlights: [
      "Visual overview of all marketing activities",
      "Campaigns, social posts, and workflows in one view",
      "Drag to reschedule",
      "Avoid audience fatigue with smart planning",
    ],
  },
  {
    id: "jobs",
    route: "/jobs",
    title: "System Jobs",
    description:
      "Monitor all background tasks — imports, exports, segment recalculations, and more. See progress, logs, and errors for every operation.",
    icon: Briefcase,
    color: "from-slate-500 to-gray-600",
    highlights: [
      "Real-time progress for all background tasks",
      "Detailed logs for troubleshooting",
      "Daily auto-refresh of segments",
      "CSV and CRM export job tracking",
    ],
  },
  {
    id: "settings",
    route: "/settings",
    title: "Settings & Configuration",
    description:
      "Configure your platform — manage admin users, set up integrations (SendGrid, ActiveCampaign), customize your brandbook, and configure AI agents.",
    icon: Settings,
    color: "from-gray-500 to-slate-600",
    highlights: [
      "Admin user management with 2FA",
      "Brandbook: colors, fonts, brand voice",
      "AI agent configuration and prompts",
      "Integration API keys and connections",
    ],
    tip: "Set up your brandbook first — AI agents use it to match your brand tone.",
  },
];

export function OnboardingWizard() {
  const [currentStep, setCurrentStep] = useState(0);
  const [active, setActive] = useState(false);
  const [location, navigate] = useLocation();
  const queryClient = useQueryClient();

  const { data: onboardingSetting, isLoading } = useQuery<{
    key: string;
    value: any;
  }>({
    queryKey: ["/api/settings/onboarding_completed"],
    queryFn: async () => {
      const res = await fetch("/api/settings/onboarding_completed", {
        credentials: "include",
      });
      return res.json();
    },
  });

  const completeMutation = useMutation({
    mutationFn: async () => {
      const res = await fetch("/api/settings/onboarding_completed", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify({ value: true }),
      });
      return res.json();
    },
    onSuccess: () => {
      queryClient.invalidateQueries({
        queryKey: ["/api/settings/onboarding_completed"],
      });
    },
  });

  useEffect(() => {
    if (!isLoading && onboardingSetting?.value !== true) {
      setActive(true);
      // Navigate to first step's route
      navigate(tourSteps[0].route);
    }
  }, [isLoading, onboardingSetting]);

  const goToStep = useCallback(
    (index: number) => {
      setCurrentStep(index);
      const step = tourSteps[index];
      if (step.route !== location) {
        navigate(step.route);
      }
    },
    [location, navigate]
  );

  const handleNext = () => {
    if (currentStep === tourSteps.length - 1) {
      handleFinish();
    } else {
      goToStep(currentStep + 1);
    }
  };

  const handlePrev = () => {
    if (currentStep > 0) {
      goToStep(currentStep - 1);
    }
  };

  const handleFinish = () => {
    completeMutation.mutate();
    setActive(false);
    navigate("/");
  };

  const handleSkip = () => {
    completeMutation.mutate();
    setActive(false);
  };

  if (!active || isLoading) return null;

  const step = tourSteps[currentStep];
  const progress = ((currentStep + 1) / tourSteps.length) * 100;
  const isLastStep = currentStep === tourSteps.length - 1;
  const isFirstStep = currentStep === 0;
  const Icon = step.icon;

  return (
    <>
      {/* Subtle overlay to focus attention */}
      <div className="fixed inset-0 bg-black/10 z-40 pointer-events-none" />

      {/* Tour panel — fixed at bottom */}
      <div className="fixed bottom-0 left-0 right-0 z-50 md:left-64">
        <AnimatePresence mode="wait">
          <motion.div
            key={step.id}
            initial={{ opacity: 0, y: 30 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: 30 }}
            transition={{ duration: 0.3, ease: "easeOut" }}
            className="mx-4 mb-4 md:mx-8 md:mb-6"
          >
            <div className="bg-background border border-border rounded-2xl shadow-2xl overflow-hidden max-w-3xl mx-auto">
              {/* Progress */}
              <div className="px-5 pt-4">
                <div className="flex items-center justify-between mb-2">
                  <div className="flex items-center gap-2">
                    <div
                      className={`w-8 h-8 rounded-xl bg-gradient-to-br ${step.color} flex items-center justify-center`}
                    >
                      <Icon className="w-4 h-4 text-white" />
                    </div>
                    <div>
                      <span className="text-xs font-medium text-muted-foreground">
                        Step {currentStep + 1} of {tourSteps.length}
                      </span>
                    </div>
                  </div>
                  <button
                    onClick={handleSkip}
                    className="text-muted-foreground hover:text-foreground transition-colors p-1 rounded-lg hover:bg-muted"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>
                <Progress value={progress} className="h-1 mb-3" />
              </div>

              {/* Content */}
              <div className="px-5 pb-3">
                <h3 className="text-lg font-bold text-foreground mb-1">
                  {step.title}
                </h3>
                <p className="text-sm text-muted-foreground leading-relaxed mb-3">
                  {step.description}
                </p>

                {/* Feature grid */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5 mb-3">
                  {step.highlights.map((item, i) => (
                    <motion.div
                      key={i}
                      initial={{ opacity: 0, x: -8 }}
                      animate={{ opacity: 1, x: 0 }}
                      transition={{ delay: 0.05 + i * 0.05 }}
                      className="flex items-start gap-2"
                    >
                      <Check
                        className={`w-3.5 h-3.5 mt-0.5 flex-shrink-0 text-emerald-500`}
                      />
                      <span className="text-xs text-foreground/80">
                        {item}
                      </span>
                    </motion.div>
                  ))}
                </div>

                {/* Tip */}
                {step.tip && (
                  <div className="bg-primary/5 border border-primary/10 rounded-lg px-3 py-2 mb-3">
                    <p className="text-xs text-primary font-medium">
                      <Sparkles className="w-3 h-3 inline mr-1" />
                      {step.tip}
                    </p>
                  </div>
                )}
              </div>

              {/* Navigation */}
              <div className="px-5 py-3 border-t bg-muted/20 flex items-center justify-between">
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={handlePrev}
                  disabled={isFirstStep}
                  className="gap-1 text-xs"
                >
                  <ChevronLeft className="w-3.5 h-3.5" />
                  Back
                </Button>

                {/* Step indicator dots */}
                <div className="hidden sm:flex items-center gap-1">
                  {tourSteps.map((_, i) => (
                    <button
                      key={i}
                      onClick={() => goToStep(i)}
                      className={`h-1.5 rounded-full transition-all duration-300 ${
                        i === currentStep
                          ? "bg-primary w-5"
                          : i < currentStep
                            ? "bg-primary/40 w-1.5"
                            : "bg-muted-foreground/20 w-1.5"
                      }`}
                    />
                  ))}
                </div>

                <Button
                  size="sm"
                  onClick={handleNext}
                  className={`gap-1 text-xs bg-gradient-to-r ${step.color} hover:opacity-90 text-white border-0`}
                >
                  {isLastStep ? (
                    <>
                      Finish Tour
                      <Check className="w-3.5 h-3.5" />
                    </>
                  ) : (
                    <>
                      Next
                      <ChevronRight className="w-3.5 h-3.5" />
                    </>
                  )}
                </Button>
              </div>
            </div>
          </motion.div>
        </AnimatePresence>
      </div>
    </>
  );
}
