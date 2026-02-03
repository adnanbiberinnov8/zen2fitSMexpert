/**
 * Agent Configuration Card Component
 *
 * Displays and allows editing of individual agent configuration:
 * - Enable/disable toggle
 * - Model selection dropdown
 * - Temperature slider
 * - Max tokens input
 * - System prompt override editor
 */

import { useState } from "react";
import { Bot, Settings, ChevronDown, ChevronUp, Edit2, Wrench } from "lucide-react";
import { SkillEditor } from "./SkillEditor";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { Slider } from "@/components/ui/slider";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { useMutation } from "@tanstack/react-query";
import { apiRequest, queryClient } from "@/lib/queryClient";
import { useToast } from "@/hooks/use-toast";

interface ModelInfo {
  key: string;
  displayName: string;
  pricing: {
    input: string;
    output: string;
  };
  capabilities: string[];
}

interface AgentConfig {
  _id: string;
  agentId: string;
  name: string;
  description: string;
  slashCommand: string;
  category: "orchestrator" | "domain" | "development";
  enabled: boolean;
  model: "opus" | "sonnet" | "haiku";
  temperature: number;
  maxTokens: number;
  systemPromptOverride?: string;
  canDelegateToAgents: string[];
  skills?: { name: string; type: string; description: string }[];
}

interface AgentConfigCardProps {
  config: AgentConfig;
  models: ModelInfo[];
  onUpdate: () => void;
}

export function AgentConfigCard({ config, models, onUpdate }: AgentConfigCardProps) {
  const { toast } = useToast();
  const [expanded, setExpanded] = useState(false);
  const [isPromptDialogOpen, setIsPromptDialogOpen] = useState(false);
  const [isSkillEditorOpen, setIsSkillEditorOpen] = useState(false);
  const [localConfig, setLocalConfig] = useState({
    enabled: config.enabled,
    model: config.model,
    temperature: config.temperature,
    maxTokens: config.maxTokens,
    systemPromptOverride: config.systemPromptOverride || "",
  });

  const updateMutation = useMutation({
    mutationFn: async (updates: Partial<typeof localConfig>) => {
      const res = await apiRequest(
        `/api/agent-config/${config.agentId}`,
        "PUT",
        updates
      );
      return res.json();
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/agent-config"] });
      onUpdate();
      toast({
        title: "Configuration updated",
        description: `${config.name} settings have been saved.`,
      });
    },
    onError: (error: any) => {
      toast({
        title: "Update failed",
        description: error.message,
        variant: "destructive",
      });
    },
  });

  const handleToggleEnabled = (enabled: boolean) => {
    setLocalConfig((prev) => ({ ...prev, enabled }));
    updateMutation.mutate({ enabled });
  };

  const handleModelChange = (model: "opus" | "sonnet" | "haiku") => {
    setLocalConfig((prev) => ({ ...prev, model }));
    updateMutation.mutate({ model });
  };

  const handleTemperatureChange = (value: number[]) => {
    setLocalConfig((prev) => ({ ...prev, temperature: value[0] }));
  };

  const handleTemperatureCommit = () => {
    updateMutation.mutate({ temperature: localConfig.temperature });
  };

  const handleMaxTokensChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const maxTokens = parseInt(e.target.value) || 2048;
    setLocalConfig((prev) => ({ ...prev, maxTokens }));
  };

  const handleMaxTokensBlur = () => {
    const clamped = Math.max(256, Math.min(8192, localConfig.maxTokens));
    setLocalConfig((prev) => ({ ...prev, maxTokens: clamped }));
    updateMutation.mutate({ maxTokens: clamped });
  };

  const handlePromptSave = () => {
    updateMutation.mutate({
      systemPromptOverride: localConfig.systemPromptOverride || undefined,
    });
    setIsPromptDialogOpen(false);
  };

  const selectedModel = models.find((m) => m.key === localConfig.model);

  const getCategoryColor = (category: string) => {
    switch (category) {
      case "orchestrator":
        return "bg-purple-100 text-purple-800 dark:bg-purple-900 dark:text-purple-200";
      case "domain":
        return "bg-blue-100 text-blue-800 dark:bg-blue-900 dark:text-blue-200";
      case "development":
        return "bg-green-100 text-green-800 dark:bg-green-900 dark:text-green-200";
      default:
        return "bg-gray-100 text-gray-800";
    }
  };

  return (
    <Card
      className={`material-shadow-1 transition-opacity ${
        !localConfig.enabled ? "opacity-60" : ""
      }`}
    >
      <CardHeader className="pb-2">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="p-2 bg-primary/10 rounded-lg">
              <Bot className="h-5 w-5 text-primary" />
            </div>
            <div>
              <CardTitle className="text-lg flex items-center gap-2">
                {config.name}
                <Badge variant="outline" className={getCategoryColor(config.category)}>
                  {config.category}
                </Badge>
              </CardTitle>
              <p className="text-sm text-muted-foreground">
                {config.slashCommand}
              </p>
            </div>
          </div>
          <div className="flex items-center gap-4">
            <Switch
              checked={localConfig.enabled}
              onCheckedChange={handleToggleEnabled}
              disabled={updateMutation.isPending}
            />
            <Button
              variant="ghost"
              size="sm"
              onClick={() => setExpanded(!expanded)}
            >
              {expanded ? (
                <ChevronUp className="h-4 w-4" />
              ) : (
                <ChevronDown className="h-4 w-4" />
              )}
            </Button>
          </div>
        </div>
      </CardHeader>
      <CardContent>
        <p className="text-sm text-muted-foreground mb-4">
          {config.description}
        </p>

        {/* Model Selection */}
        <div className="flex items-center justify-between mb-4">
          <div className="flex items-center gap-2">
            <Label>Model</Label>
            <Badge variant="secondary">{selectedModel?.displayName || localConfig.model}</Badge>
          </div>
          <Select
            value={localConfig.model}
            onValueChange={(v) => handleModelChange(v as any)}
            disabled={!localConfig.enabled || updateMutation.isPending}
          >
            <SelectTrigger className="w-[180px]">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {models.map((model) => (
                <SelectItem key={model.key} value={model.key}>
                  <div className="flex flex-col">
                    <span>{model.displayName}</span>
                    <span className="text-xs text-muted-foreground">
                      {model.pricing.input} in / {model.pricing.output} out
                    </span>
                  </div>
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>

        {expanded && (
          <div className="space-y-4 pt-4 border-t">
            {/* Temperature */}
            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <Label>Temperature</Label>
                <span className="text-sm text-muted-foreground">
                  {localConfig.temperature.toFixed(2)}
                </span>
              </div>
              <Slider
                value={[localConfig.temperature]}
                onValueChange={handleTemperatureChange}
                onValueCommit={handleTemperatureCommit}
                min={0}
                max={1}
                step={0.05}
                disabled={!localConfig.enabled || updateMutation.isPending}
              />
              <p className="text-xs text-muted-foreground">
                Lower values = more focused, higher = more creative
              </p>
            </div>

            {/* Max Tokens */}
            <div className="space-y-2">
              <Label>Max Tokens</Label>
              <Input
                type="number"
                value={localConfig.maxTokens}
                onChange={handleMaxTokensChange}
                onBlur={handleMaxTokensBlur}
                min={256}
                max={8192}
                disabled={!localConfig.enabled || updateMutation.isPending}
              />
              <p className="text-xs text-muted-foreground">
                Maximum response length (256 - 8192)
              </p>
            </div>

            {/* System Prompt Override */}
            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <Label>System Prompt Override</Label>
                <Dialog open={isPromptDialogOpen} onOpenChange={setIsPromptDialogOpen}>
                  <DialogTrigger asChild>
                    <Button
                      variant="outline"
                      size="sm"
                      disabled={!localConfig.enabled}
                    >
                      <Edit2 className="h-4 w-4 mr-1" />
                      {localConfig.systemPromptOverride ? "Edit" : "Add"}
                    </Button>
                  </DialogTrigger>
                  <DialogContent className="max-w-2xl">
                    <DialogHeader>
                      <DialogTitle>
                        System Prompt Override - {config.name}
                      </DialogTitle>
                    </DialogHeader>
                    <div className="space-y-4 py-4">
                      <p className="text-sm text-muted-foreground">
                        Override the default system prompt for this agent. Leave
                        empty to use the default.
                      </p>
                      <Textarea
                        value={localConfig.systemPromptOverride}
                        onChange={(e) =>
                          setLocalConfig((prev) => ({
                            ...prev,
                            systemPromptOverride: e.target.value,
                          }))
                        }
                        placeholder="Enter custom system prompt..."
                        rows={15}
                        className="font-mono text-sm"
                      />
                      <div className="flex justify-end gap-2">
                        <Button
                          variant="outline"
                          onClick={() => setIsPromptDialogOpen(false)}
                        >
                          Cancel
                        </Button>
                        <Button
                          onClick={handlePromptSave}
                          disabled={updateMutation.isPending}
                        >
                          Save
                        </Button>
                      </div>
                    </div>
                  </DialogContent>
                </Dialog>
              </div>
              {localConfig.systemPromptOverride && (
                <p className="text-xs text-amber-600 dark:text-amber-400">
                  Using custom prompt ({localConfig.systemPromptOverride.length} chars)
                </p>
              )}
            </div>

            {/* Skills Info */}
            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <Label>Available Skills</Label>
                <Dialog open={isSkillEditorOpen} onOpenChange={setIsSkillEditorOpen}>
                  <DialogTrigger asChild>
                    <Button
                      variant="outline"
                      size="sm"
                      disabled={!localConfig.enabled}
                    >
                      <Wrench className="h-4 w-4 mr-1" />
                      Edit Skills
                    </Button>
                  </DialogTrigger>
                  <DialogContent className="max-w-4xl max-h-[90vh] overflow-y-auto">
                    <DialogHeader>
                      <DialogTitle>
                        Skills Editor - {config.name}
                      </DialogTitle>
                    </DialogHeader>
                    <SkillEditor
                      agentId={config.agentId}
                      onClose={() => setIsSkillEditorOpen(false)}
                      embedded={true}
                    />
                  </DialogContent>
                </Dialog>
              </div>
              {config.skills && config.skills.length > 0 && (
                <div className="flex flex-wrap gap-1">
                  {config.skills.map((skill) => (
                    <Badge
                      key={skill.name}
                      variant="outline"
                      className="text-xs"
                      title={skill.description}
                    >
                      {skill.name}
                      <span className="ml-1 opacity-50">({skill.type})</span>
                    </Badge>
                  ))}
                </div>
              )}
              {(!config.skills || config.skills.length === 0) && (
                <p className="text-xs text-muted-foreground">No hardcoded skills. Click Edit Skills to add custom skills.</p>
              )}
            </div>

            {/* Delegation */}
            {config.canDelegateToAgents.length > 0 && (
              <div className="space-y-2">
                <Label>Can Delegate To</Label>
                <div className="flex flex-wrap gap-1">
                  {config.canDelegateToAgents.map((agentId) => (
                    <Badge key={agentId} variant="secondary" className="text-xs">
                      {agentId}
                    </Badge>
                  ))}
                </div>
              </div>
            )}
          </div>
        )}
      </CardContent>
    </Card>
  );
}
