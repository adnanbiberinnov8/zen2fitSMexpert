import { useState, useEffect } from "react";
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
  Shield,
  Upload,
  Sparkles,
  Palette,
  Monitor,
  ChevronRight,
  ChevronLeft,
  X,
  Check,
  Rocket,
} from "lucide-react";
import { Dialog, DialogContent } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Progress } from "@/components/ui/progress";
import { useAuth } from "@/contexts/AuthContext";

interface OnboardingStep {
  id: string;
  title: string;
  subtitle: string;
  description: string;
  icon: any;
  color: string;
  features: string[];
  href?: string;
  illustration: string;
}

const steps: OnboardingStep[] = [
  {
    id: "welcome",
    title: "Welcome to your CDP",
    subtitle: "Your Customer Data Platform",
    description:
      "A powerful platform for managing customer profiles, running targeted campaigns, and automating your marketing — all from one place.",
    icon: Rocket,
    color: "from-blue-600 to-indigo-600",
    features: [
      "Unified customer profiles with deduplication",
      "Rule-based smart segmentation",
      "Email campaigns with real-time analytics",
      "Workflow automation & CRM integrations",
    ],
    illustration: "🚀",
  },
  {
    id: "customer-data",
    title: "Customer Data",
    subtitle: "Your single source of truth",
    description:
      "Import customers from Excel or add them manually. Every contact is deduplicated automatically by email address. Organize them by type: loyalty, newsletter, or cold.",
    icon: Database,
    color: "from-emerald-500 to-teal-600",
    features: [
      "Import thousands of contacts from Excel in minutes",
      "Automatic deduplication — no more duplicates",
      "Three customer types for instant categorization",
      "Full profile history — see every change over time",
    ],
    href: "/",
    illustration: "👥",
  },
  {
    id: "excel-import",
    title: "Excel Import",
    subtitle: "Bulk data in, zero effort",
    description:
      "Upload an .xlsx file and the system auto-detects columns. Map them to the right fields, hit import, and watch thousands of records flow in — with smart deduplication.",
    icon: Upload,
    color: "from-orange-500 to-amber-600",
    features: [
      "Smart column auto-mapping",
      "Batch processing for large files",
      "Upsert logic — updates existing, creates new",
      "Background processing — keep working while it imports",
    ],
    href: "/import",
    illustration: "📊",
  },
  {
    id: "segments",
    title: "Smart Segments",
    subtitle: "Target the right people",
    description:
      "Build dynamic segments with AND/OR rules — combine customer type, country, consent status, and more. Segments auto-refresh daily so they're always up to date.",
    icon: Layers,
    color: "from-violet-500 to-purple-600",
    features: [
      "Visual rule builder with AND/OR logic",
      "Auto-refresh segments daily",
      "Folder organization for clean structure",
      "Historical tracking — see how segments grow over time",
    ],
    href: "/segments",
    illustration: "🎯",
  },
  {
    id: "campaigns",
    title: "Email Campaigns",
    subtitle: "From draft to inbox",
    description:
      "Create campaigns, assign a segment and template, and send. Track deliveries, opens, clicks, bounces, and spam reports in real time via SendGrid webhooks.",
    icon: Mail,
    color: "from-blue-500 to-cyan-600",
    features: [
      "Full campaign lifecycle management",
      "Send to segments — no manual recipient lists",
      "Real-time stats: opens, clicks, bounces",
      "Schedule sends for the perfect timing",
    ],
    href: "/campaigns",
    illustration: "📧",
  },
  {
    id: "email-builder",
    title: "Drag & Drop Email Builder",
    subtitle: "Beautiful emails, no code",
    description:
      "Build professional email templates with 8 module types — hero images, text blocks, product grids, buttons, and more. Drag to reorder, save styles for reuse.",
    icon: Palette,
    color: "from-pink-500 to-rose-600",
    features: [
      "8 module types: hero, text, columns, products, buttons…",
      "Drag & drop reordering",
      "Multi-language support with independent versions",
      "UTM tracking auto-applied to all links",
    ],
    illustration: "🎨",
  },
  {
    id: "workflows",
    title: "Workflow Automation",
    subtitle: "Set it and forget it",
    description:
      "Define automated email sequences triggered when customers enter a segment. Add delays between steps. A 60-minute grace period prevents premature sends.",
    icon: GitBranch,
    color: "from-green-500 to-emerald-600",
    features: [
      "Trigger-based email sequences",
      "Configurable delays between steps",
      "Smart 60-minute grace period",
      "Each customer only receives a message once",
    ],
    href: "/workflows",
    illustration: "⚡",
  },
  {
    id: "analytics",
    title: "Analytics Dashboard",
    subtitle: "Know your numbers",
    description:
      "See customer growth, segment sizes, campaign performance, and email engagement — all in one dashboard with charts and trends.",
    icon: BarChart3,
    color: "from-indigo-500 to-blue-600",
    features: [
      "Customer growth and distribution charts",
      "Segment size trends over time",
      "Campaign performance overview",
      "Email engagement metrics",
    ],
    href: "/customers",
    illustration: "📈",
  },
  {
    id: "images-ai",
    title: "Image Library & AI Generation",
    subtitle: "Powered by AI creativity",
    description:
      "Upload images to a CDN-backed library organized in folders. Use AI to generate lifestyle photos or virtual try-on images with your products.",
    icon: Image,
    color: "from-amber-500 to-yellow-600",
    features: [
      "CDN-backed image library with folders",
      "AI virtual try-on with human models",
      "AI lifestyle scene generation",
      "Track image usage across templates",
    ],
    href: "/email-builder/images",
    illustration: "🖼️",
  },
  {
    id: "social-media",
    title: "Social Media",
    subtitle: "Multi-platform publishing",
    description:
      "Create and schedule posts for Instagram, TikTok, Facebook, and LinkedIn. Connect your Instagram account for direct publishing.",
    icon: Share2,
    color: "from-rose-500 to-pink-600",
    features: [
      "Multi-platform: Instagram, TikTok, Facebook, LinkedIn",
      "Multiple formats: posts, stories, reels, carousels",
      "Direct Instagram publishing via API",
      "Content calendar for planning",
    ],
    href: "/social-media",
    illustration: "📱",
  },
  {
    id: "integrations",
    title: "Integrations & CRM Export",
    subtitle: "Connect your tools",
    description:
      "Export segments to ActiveCampaign with batch processing. Manage opt-outs centrally for GDPR compliance. Connect SendGrid for reliable email delivery.",
    icon: Shield,
    color: "from-teal-500 to-cyan-600",
    features: [
      "ActiveCampaign export with daily auto-sync",
      "GDPR-compliant opt-out management",
      "SendGrid integration for email delivery",
      "CSV export for any segment",
    ],
    illustration: "🔗",
  },
  {
    id: "ai-agents",
    title: "AI Agent System",
    subtitle: "Your AI-powered assistants",
    description:
      "10 specialized AI agents help you across the platform — from writing campaign copy to building segments. Each agent respects your brand guidelines.",
    icon: Sparkles,
    color: "from-purple-500 to-violet-600",
    features: [
      "Specialized agents for each domain",
      "Customizable prompts and AI models",
      "Brand-aware content generation",
      "Usage tracking and cost monitoring",
    ],
    illustration: "🤖",
  },
  {
    id: "ready",
    title: "You're all set!",
    subtitle: "Start exploring your CDP",
    description:
      "You now know everything your CDP can do. Start by importing your customers or exploring the dashboard. You can always revisit this guide from Settings.",
    icon: Check,
    color: "from-green-500 to-emerald-600",
    features: [
      "Import your first customers from Excel",
      "Create your first segment",
      "Design an email template",
      "Launch your first campaign",
    ],
    illustration: "🎉",
  },
];

export function OnboardingWizard() {
  const [currentStep, setCurrentStep] = useState(0);
  const [open, setOpen] = useState(false);
  const [, navigate] = useLocation();
  const { user } = useAuth();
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
      setOpen(true);
    }
  }, [isLoading, onboardingSetting]);

  const step = steps[currentStep];
  const progress = ((currentStep + 1) / steps.length) * 100;
  const isLastStep = currentStep === steps.length - 1;
  const isFirstStep = currentStep === 0;
  const Icon = step.icon;

  const handleNext = () => {
    if (isLastStep) {
      handleFinish();
    } else {
      setCurrentStep((s) => s + 1);
    }
  };

  const handlePrev = () => {
    if (!isFirstStep) {
      setCurrentStep((s) => s - 1);
    }
  };

  const handleFinish = () => {
    completeMutation.mutate();
    setOpen(false);
  };

  const handleSkip = () => {
    completeMutation.mutate();
    setOpen(false);
  };

  const handleGoToFeature = () => {
    if (step.href) {
      completeMutation.mutate();
      setOpen(false);
      navigate(step.href);
    }
  };

  if (isLoading || onboardingSetting?.value === true) {
    return null;
  }

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogContent className="max-w-2xl p-0 gap-0 overflow-hidden border-0 [&>button]:hidden">
        {/* Progress bar */}
        <div className="px-6 pt-5 pb-0">
          <div className="flex items-center justify-between mb-2">
            <span className="text-xs text-muted-foreground font-medium">
              {currentStep + 1} of {steps.length}
            </span>
            <button
              onClick={handleSkip}
              className="text-xs text-muted-foreground hover:text-foreground transition-colors"
            >
              Skip tour
            </button>
          </div>
          <Progress value={progress} className="h-1" />
        </div>

        {/* Content */}
        <AnimatePresence mode="wait">
          <motion.div
            key={step.id}
            initial={{ opacity: 0, x: 20 }}
            animate={{ opacity: 1, x: 0 }}
            exit={{ opacity: 0, x: -20 }}
            transition={{ duration: 0.25 }}
            className="px-6 pt-6 pb-4"
          >
            {/* Icon + illustration */}
            <div className="flex items-center gap-4 mb-5">
              <div
                className={`w-14 h-14 rounded-2xl bg-gradient-to-br ${step.color} flex items-center justify-center shadow-lg`}
              >
                <Icon className="w-7 h-7 text-white" />
              </div>
              <div className="flex-1">
                <h2 className="text-xl font-bold text-foreground">
                  {step.title}
                </h2>
                <p className="text-sm text-muted-foreground">{step.subtitle}</p>
              </div>
              <span className="text-4xl">{step.illustration}</span>
            </div>

            {/* Description */}
            <p className="text-sm text-muted-foreground leading-relaxed mb-5">
              {step.description}
            </p>

            {/* Feature list */}
            <div className="space-y-2.5">
              {step.features.map((feature, i) => (
                <motion.div
                  key={i}
                  initial={{ opacity: 0, y: 8 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ delay: 0.1 + i * 0.06 }}
                  className="flex items-start gap-3"
                >
                  <div
                    className={`w-5 h-5 rounded-full bg-gradient-to-br ${step.color} flex items-center justify-center flex-shrink-0 mt-0.5`}
                  >
                    <Check className="w-3 h-3 text-white" />
                  </div>
                  <span className="text-sm text-foreground">{feature}</span>
                </motion.div>
              ))}
            </div>
          </motion.div>
        </AnimatePresence>

        {/* Footer */}
        <div className="px-6 py-4 border-t bg-muted/30 flex items-center justify-between">
          <Button
            variant="ghost"
            size="sm"
            onClick={handlePrev}
            disabled={isFirstStep}
            className="gap-1"
          >
            <ChevronLeft className="w-4 h-4" />
            Back
          </Button>

          <div className="flex items-center gap-2">
            {step.href && (
              <Button
                variant="outline"
                size="sm"
                onClick={handleGoToFeature}
                className="gap-1"
              >
                <Monitor className="w-4 h-4" />
                Try it now
              </Button>
            )}
            <Button
              size="sm"
              onClick={handleNext}
              className={`gap-1 bg-gradient-to-r ${step.color} hover:opacity-90 text-white border-0`}
            >
              {isLastStep ? (
                <>
                  Get Started
                  <Rocket className="w-4 h-4" />
                </>
              ) : (
                <>
                  Next
                  <ChevronRight className="w-4 h-4" />
                </>
              )}
            </Button>
          </div>
        </div>

        {/* Step dots */}
        <div className="flex justify-center gap-1 pb-4">
          {steps.map((_, i) => (
            <button
              key={i}
              onClick={() => setCurrentStep(i)}
              className={`w-1.5 h-1.5 rounded-full transition-all ${
                i === currentStep
                  ? "bg-primary w-4"
                  : i < currentStep
                    ? "bg-primary/40"
                    : "bg-muted-foreground/20"
              }`}
            />
          ))}
        </div>
      </DialogContent>
    </Dialog>
  );
}
