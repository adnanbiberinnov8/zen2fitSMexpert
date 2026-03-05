import { useState } from "react";
import { useQuery, useMutation } from "@tanstack/react-query";
import { apiRequest, queryClient } from "@/lib/queryClient";
import Header from "@/components/Header";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Switch } from "@/components/ui/switch";
import { Badge } from "@/components/ui/badge";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Slider } from "@/components/ui/slider";
import { useToast } from "@/hooks/use-toast";
import { Bot, Save, RotateCcw, BookOpen, Shield, Workflow, Settings, Sparkles, UserCircle, Plus, X, Check } from "lucide-react";

interface AgentConfig {
  id: string;
  agentId: string;
  displayName: string;
  description: string | null;
  instructions: string | null;
  skills: string | null;
  guardrails: string | null;
  workflow: string | null;
  aiModel: string | null;
  temperature: number | null;
  maxTokens: number | null;
  enabled: boolean | null;
  useBrandbook: boolean | null;
  humanModelIds: string[] | null;
}

interface HumanModel {
  id: string;
  name: string;
  gender: string;
  imageUrl: string;
  isActive: boolean;
}

function ModelsGallery({ agentId, assignedIds, onUpdate }: {
  agentId: string;
  assignedIds: string[];
  onUpdate: (ids: string[]) => void;
}) {
  const { data } = useQuery<{ success: boolean; data: HumanModel[] }>({
    queryKey: ["/api/human-models", "active"],
    queryFn: async () => {
      const res = await fetch("/api/human-models?active=true");
      return res.json();
    },
  });

  const models = data?.data || [];
  const assigned = new Set(assignedIds);

  const toggle = (modelId: string) => {
    const next = assigned.has(modelId)
      ? assignedIds.filter((id) => id !== modelId)
      : [...assignedIds, modelId];
    onUpdate(next);
  };

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <div>
          <p className="text-sm font-medium">Human Models</p>
          <p className="text-xs text-muted-foreground">
            Select models to use as reference in generated images. A random model will be picked for each generation.
          </p>
        </div>
        <Badge variant="outline">{assignedIds.length} assigned</Badge>
      </div>

      {models.length === 0 ? (
        <p className="text-sm text-muted-foreground py-8 text-center">
          No human models uploaded yet. Go to Human Models page to add some.
        </p>
      ) : (
        <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-3">
          {models.map((model) => {
            const isAssigned = assigned.has(model.id);
            return (
              <button
                key={model.id}
                onClick={() => toggle(model.id)}
                className={`relative group rounded-lg overflow-hidden border-2 transition-all ${
                  isAssigned
                    ? "border-[#1E3A5F] ring-2 ring-[#1E3A5F]/20"
                    : "border-transparent hover:border-gray-300"
                }`}
              >
                <img
                  src={model.imageUrl}
                  alt={model.name}
                  className="w-full aspect-[3/4] object-cover"
                />
                <div className="absolute inset-0 bg-gradient-to-t from-black/60 to-transparent" />
                <div className="absolute bottom-0 left-0 right-0 p-2">
                  <p className="text-white text-xs font-medium truncate">{model.name}</p>
                  <p className="text-white/70 text-[10px]">{model.gender}</p>
                </div>
                {isAssigned && (
                  <div className="absolute top-2 right-2 w-6 h-6 rounded-full bg-[#1E3A5F] flex items-center justify-center">
                    <Check className="w-3.5 h-3.5 text-white" />
                  </div>
                )}
                {!isAssigned && (
                  <div className="absolute top-2 right-2 w-6 h-6 rounded-full bg-black/40 flex items-center justify-center opacity-0 group-hover:opacity-100 transition">
                    <Plus className="w-3.5 h-3.5 text-white" />
                  </div>
                )}
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}

export default function AgentConfigs() {
  const { toast } = useToast();
  const [selectedAgentId, setSelectedAgentId] = useState<string | null>(null);
  const [editData, setEditData] = useState<Partial<AgentConfig>>({});

  const { data, isLoading } = useQuery<{ success: boolean; data: AgentConfig[] }>({
    queryKey: ["/api/agent-configs-editor"],
  });

  const agents = data?.data || [];
  const selectedAgent = agents.find((a) => a.agentId === selectedAgentId);

  const updateMutation = useMutation({
    mutationFn: async ({ agentId, field, value }: { agentId: string; field: string; value: any }) => {
      if (["instructions", "skills", "guardrails", "workflow"].includes(field)) {
        const res = await apiRequest(`/api/agent-configs-editor/${agentId}/${field}`, "PUT", { [field]: value });
        return res.json();
      }
      const res = await apiRequest(`/api/agent-configs-editor/${agentId}`, "PATCH", { [field]: value });
      return res.json();
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/agent-configs-editor"] });
      toast({ title: "Config saved" });
    },
    onError: (err: any) => {
      toast({ title: "Failed to save", description: err.message, variant: "destructive" });
    },
  });

  const saveFull = useMutation({
    mutationFn: async () => {
      if (!selectedAgentId) return;
      for (const [field, value] of Object.entries(editData)) {
        if (value !== undefined && field !== "id" && field !== "agentId") {
          if (["instructions", "skills", "guardrails", "workflow"].includes(field)) {
            await apiRequest(`/api/agent-configs-editor/${selectedAgentId}/${field}`, "PUT", { [field]: value });
          } else {
            await apiRequest(`/api/agent-configs-editor/${selectedAgentId}`, "PATCH", { [field]: value });
          }
        }
      }
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/agent-configs-editor"] });
      setEditData({});
      toast({ title: "All changes saved" });
    },
  });

  const resetMutation = useMutation({
    mutationFn: async (agentId: string) => {
      const res = await apiRequest(`/api/agent-configs-editor/${agentId}/reset`, "POST");
      return res.json();
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/agent-configs-editor"] });
      setEditData({});
      toast({ title: "Reset to defaults" });
    },
  });

  const selectAgent = (agentId: string) => {
    setSelectedAgentId(agentId);
    setEditData({});
  };

  const getFieldValue = (field: keyof AgentConfig) => {
    if (editData[field] !== undefined) return editData[field];
    return selectedAgent?.[field];
  };

  const setField = (field: string, value: any) => {
    setEditData((prev) => ({ ...prev, [field]: value }));
  };

  return (
    <div className="p-6">
      <Header title="Agent Configurations" subtitle="Edit AI agent prompts, models, and behavior" />

      <div className="mt-6 grid grid-cols-12 gap-6">
        {/* Agent List */}
        <div className="col-span-12 lg:col-span-4">
          <Card>
            <CardHeader><CardTitle className="text-sm">Agents</CardTitle></CardHeader>
            <CardContent className="p-0">
              {isLoading ? (
                <p className="p-4 text-sm text-gray-500">Loading...</p>
              ) : (
                <div className="divide-y">
                  {agents.map((agent) => (
                    <button
                      key={agent.agentId}
                      onClick={() => selectAgent(agent.agentId)}
                      className={`w-full text-left p-4 hover:bg-gray-50 transition ${
                        selectedAgentId === agent.agentId ? "bg-blue-50 border-l-2 border-[#1E3A5F]" : ""
                      }`}
                    >
                      <div className="flex items-center justify-between">
                        <div>
                          <p className="font-medium text-sm">{agent.displayName}</p>
                          <p className="text-xs text-gray-500 mt-0.5">{agent.agentId}</p>
                        </div>
                        <div className="flex items-center gap-2">
                          {agent.useBrandbook && (
                            <Badge variant="outline" className="text-xs">Brand</Badge>
                          )}
                          <Badge variant={agent.enabled ? "default" : "secondary"} className="text-xs">
                            {agent.enabled ? "On" : "Off"}
                          </Badge>
                        </div>
                      </div>
                      <p className="text-xs text-gray-400 mt-1 truncate">{agent.aiModel || "Default model"}</p>
                    </button>
                  ))}
                </div>
              )}
            </CardContent>
          </Card>
        </div>

        {/* Agent Editor */}
        <div className="col-span-12 lg:col-span-8">
          {!selectedAgent ? (
            <Card>
              <CardContent className="p-12 text-center">
                <Bot className="w-12 h-12 text-gray-400 mx-auto mb-4" />
                <p className="text-gray-600">Select an agent to edit its configuration</p>
              </CardContent>
            </Card>
          ) : (
            <Card>
              <CardHeader>
                <div className="flex items-center justify-between">
                  <CardTitle>{selectedAgent.displayName}</CardTitle>
                  <div className="flex gap-2">
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={() => resetMutation.mutate(selectedAgentId!)}
                    >
                      <RotateCcw className="w-3.5 h-3.5 mr-1.5" />
                      Reset
                    </Button>
                    {Object.keys(editData).length > 0 && (
                      <Button size="sm" onClick={() => saveFull.mutate()}>
                        <Save className="w-3.5 h-3.5 mr-1.5" />
                        Save All
                      </Button>
                    )}
                  </div>
                </div>
              </CardHeader>
              <CardContent>
                <Tabs defaultValue="instructions">
                  <TabsList className="mb-4">
                    <TabsTrigger value="instructions"><BookOpen className="w-3.5 h-3.5 mr-1" />Instructions</TabsTrigger>
                    <TabsTrigger value="skills"><Sparkles className="w-3.5 h-3.5 mr-1" />Skills</TabsTrigger>
                    <TabsTrigger value="guardrails"><Shield className="w-3.5 h-3.5 mr-1" />Guardrails</TabsTrigger>
                    <TabsTrigger value="workflow"><Workflow className="w-3.5 h-3.5 mr-1" />Workflow</TabsTrigger>
                    <TabsTrigger value="models"><UserCircle className="w-3.5 h-3.5 mr-1" />Models</TabsTrigger>
                    <TabsTrigger value="settings"><Settings className="w-3.5 h-3.5 mr-1" />Settings</TabsTrigger>
                  </TabsList>

                  <TabsContent value="instructions">
                    <Textarea
                      value={(getFieldValue("instructions") as string) || ""}
                      onChange={(e) => setField("instructions", e.target.value)}
                      rows={20}
                      className="font-mono text-sm"
                      placeholder="Main system prompt for this agent..."
                    />
                  </TabsContent>

                  <TabsContent value="skills">
                    <Textarea
                      value={(getFieldValue("skills") as string) || ""}
                      onChange={(e) => setField("skills", e.target.value)}
                      rows={20}
                      className="font-mono text-sm"
                      placeholder="Skills and capabilities description..."
                    />
                  </TabsContent>

                  <TabsContent value="guardrails">
                    <Textarea
                      value={(getFieldValue("guardrails") as string) || ""}
                      onChange={(e) => setField("guardrails", e.target.value)}
                      rows={20}
                      className="font-mono text-sm"
                      placeholder="Safety guardrails and constraints..."
                    />
                  </TabsContent>

                  <TabsContent value="workflow">
                    <Textarea
                      value={(getFieldValue("workflow") as string) || ""}
                      onChange={(e) => setField("workflow", e.target.value)}
                      rows={20}
                      className="font-mono text-sm"
                      placeholder="Workflow and decision-making process..."
                    />
                  </TabsContent>

                  <TabsContent value="models">
                    <ModelsGallery
                      agentId={selectedAgentId!}
                      assignedIds={(getFieldValue("humanModelIds") as string[]) || []}
                      onUpdate={(ids) => {
                        setField("humanModelIds", ids);
                        updateMutation.mutate({ agentId: selectedAgentId!, field: "humanModelIds", value: ids });
                      }}
                    />
                  </TabsContent>

                  <TabsContent value="settings">
                    <div className="space-y-6">
                      <div className="flex items-center justify-between">
                        <div>
                          <Label>Enabled</Label>
                          <p className="text-xs text-gray-500">Enable or disable this agent</p>
                        </div>
                        <Switch
                          checked={getFieldValue("enabled") as boolean ?? true}
                          onCheckedChange={(v) => {
                            setField("enabled", v);
                            updateMutation.mutate({ agentId: selectedAgentId!, field: "enabled", value: v });
                          }}
                        />
                      </div>

                      <div className="flex items-center justify-between">
                        <div>
                          <Label>Use Brandbook</Label>
                          <p className="text-xs text-gray-500">Inject brand context into system prompt</p>
                        </div>
                        <Switch
                          checked={getFieldValue("useBrandbook") as boolean ?? false}
                          onCheckedChange={(v) => {
                            setField("useBrandbook", v);
                            updateMutation.mutate({ agentId: selectedAgentId!, field: "useBrandbook", value: v });
                          }}
                        />
                      </div>

                      <div>
                        <Label>AI Model</Label>
                        <Select
                          value={(getFieldValue("aiModel") as string) || ""}
                          onValueChange={(v) => setField("aiModel", v)}
                        >
                          <SelectTrigger>
                            <SelectValue placeholder="Default model" />
                          </SelectTrigger>
                          <SelectContent>
                            <SelectItem value="claude-haiku">Claude Haiku (fast)</SelectItem>
                            <SelectItem value="claude-sonnet">Claude Sonnet (balanced)</SelectItem>
                            <SelectItem value="claude-opus">Claude Opus (powerful)</SelectItem>
                          </SelectContent>
                        </Select>
                      </div>

                      <div>
                        <Label>Temperature: {(getFieldValue("temperature") as number)?.toFixed(1) || "0.7"}</Label>
                        <Slider
                          value={[getFieldValue("temperature") as number ?? 0.7]}
                          onValueChange={([v]) => setField("temperature", v)}
                          min={0}
                          max={1}
                          step={0.1}
                          className="mt-2"
                        />
                      </div>

                      <div>
                        <Label>Max Tokens</Label>
                        <Input
                          type="number"
                          value={getFieldValue("maxTokens") as number ?? 2048}
                          onChange={(e) => setField("maxTokens", parseInt(e.target.value))}
                        />
                      </div>
                    </div>
                  </TabsContent>
                </Tabs>
              </CardContent>
            </Card>
          )}
        </div>
      </div>
    </div>
  );
}
