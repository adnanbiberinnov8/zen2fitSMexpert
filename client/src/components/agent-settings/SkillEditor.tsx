/**
 * Skill Editor Component
 *
 * Allows creating, editing, and deleting agent skills through a UI.
 * Skills are stored in MongoDB and take effect without server restart.
 */

import { useState } from "react";
import { Plus, Trash2, Edit2, Settings2, Database, Globe, Code, ToggleLeft, ToggleRight } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Badge } from "@/components/ui/badge";
import { Switch } from "@/components/ui/switch";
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
  DialogFooter,
} from "@/components/ui/dialog";
import {
  Accordion,
  AccordionContent,
  AccordionItem,
  AccordionTrigger,
} from "@/components/ui/accordion";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { useQuery, useMutation } from "@tanstack/react-query";
import { apiRequest, queryClient } from "@/lib/queryClient";
import { useToast } from "@/hooks/use-toast";

interface SkillParameter {
  name: string;
  type: "string" | "number" | "boolean" | "enum" | "array" | "object";
  description: string;
  required: boolean;
  default?: any;
  enumValues?: string[];
}

interface Skill {
  _id: string;
  agentId: string;
  name: string;
  displayName: string;
  description: string;
  parameters: SkillParameter[];
  type: "read" | "write" | "delete";
  enabled: boolean;
  order: number;
  template: "mongodb_query" | "mongodb_aggregate" | "mongodb_update" | "mongodb_create" | "api_call" | "custom";
  templateConfig: {
    collection?: string;
    query?: string;
    pipeline?: string;
    projection?: string;
    updateQuery?: string;
    updateData?: string;
    url?: string;
    method?: "GET" | "POST" | "PUT" | "DELETE";
    headers?: Record<string, string>;
    bodyTemplate?: string;
    responseTemplate?: string;
  };
  isBuiltIn: boolean;
}

interface SkillEditorProps {
  agentId: string;
  agentName?: string;
  disabled?: boolean;
  onClose?: () => void;
  /** When true, renders just the content without the outer dialog wrapper */
  embedded?: boolean;
}

const emptySkill: Omit<Skill, "_id" | "agentId" | "isBuiltIn"> = {
  name: "",
  displayName: "",
  description: "",
  parameters: [],
  type: "read",
  enabled: true,
  order: 0,
  template: "mongodb_query",
  templateConfig: {
    collection: "",
    query: "{}",
    responseTemplate: "Found {{count}} results"
  }
};

export function SkillEditor({ agentId, agentName, disabled, onClose, embedded = false }: SkillEditorProps) {
  const { toast } = useToast();
  const [isOpen, setIsOpen] = useState(false);
  const [isEditDialogOpen, setIsEditDialogOpen] = useState(false);
  const [editingSkill, setEditingSkill] = useState<Skill | null>(null);
  const [newSkill, setNewSkill] = useState(emptySkill);

  // Fetch skills for this agent
  const { data: skillsData, isLoading } = useQuery<{
    success: boolean;
    data: {
      skills: Skill[];
      hardcodedSkillNames: string[];
    };
  }>({
    queryKey: [`/api/agent-skills/${agentId}`],
    enabled: isOpen,
  });

  // Fetch available collections
  const { data: collectionsData } = useQuery<{
    success: boolean;
    data: string[];
  }>({
    queryKey: ["/api/agent-skills/meta/collections"],
    enabled: isOpen,
  });

  // Create skill mutation
  const createMutation = useMutation({
    mutationFn: async (skill: typeof newSkill) => {
      const res = await apiRequest(`/api/agent-skills/${agentId}`, "POST", skill);
      return res.json();
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: [`/api/agent-skills/${agentId}`] });
      setNewSkill(emptySkill);
      setIsEditDialogOpen(false);
      toast({ title: "Skill created", description: "The new skill has been added." });
    },
    onError: (error: any) => {
      toast({ title: "Failed to create skill", description: error.message, variant: "destructive" });
    },
  });

  // Update skill mutation
  const updateMutation = useMutation({
    mutationFn: async ({ skillId, updates }: { skillId: string; updates: Partial<Skill> }) => {
      const res = await apiRequest(`/api/agent-skills/${agentId}/${skillId}`, "PUT", updates);
      return res.json();
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: [`/api/agent-skills/${agentId}`] });
      setEditingSkill(null);
      setIsEditDialogOpen(false);
      toast({ title: "Skill updated", description: "The skill has been saved." });
    },
    onError: (error: any) => {
      toast({ title: "Failed to update skill", description: error.message, variant: "destructive" });
    },
  });

  // Delete skill mutation
  const deleteMutation = useMutation({
    mutationFn: async (skillId: string) => {
      const res = await apiRequest(`/api/agent-skills/${agentId}/${skillId}`, "DELETE", {});
      return res.json();
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: [`/api/agent-skills/${agentId}`] });
      toast({ title: "Skill deleted" });
    },
    onError: (error: any) => {
      toast({ title: "Failed to delete skill", description: error.message, variant: "destructive" });
    },
  });

  // Toggle skill mutation
  const toggleMutation = useMutation({
    mutationFn: async (skillId: string) => {
      const res = await apiRequest(`/api/agent-skills/${agentId}/${skillId}/toggle`, "PATCH", {});
      return res.json();
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: [`/api/agent-skills/${agentId}`] });
    },
    onError: (error: any) => {
      toast({ title: "Failed to toggle skill", description: error.message, variant: "destructive" });
    },
  });

  const handleEditSkill = (skill: Skill) => {
    setEditingSkill(skill);
    setNewSkill({
      name: skill.name,
      displayName: skill.displayName,
      description: skill.description,
      parameters: skill.parameters,
      type: skill.type,
      enabled: skill.enabled,
      order: skill.order,
      template: skill.template,
      templateConfig: skill.templateConfig,
    });
    setIsEditDialogOpen(true);
  };

  const handleSaveSkill = () => {
    if (editingSkill) {
      updateMutation.mutate({ skillId: editingSkill._id, updates: newSkill });
    } else {
      createMutation.mutate(newSkill);
    }
  };

  const handleAddParameter = () => {
    setNewSkill(prev => ({
      ...prev,
      parameters: [...prev.parameters, {
        name: "",
        type: "string",
        description: "",
        required: false
      }]
    }));
  };

  const handleRemoveParameter = (index: number) => {
    setNewSkill(prev => ({
      ...prev,
      parameters: prev.parameters.filter((_, i) => i !== index)
    }));
  };

  const handleParameterChange = (index: number, field: keyof SkillParameter, value: any) => {
    setNewSkill(prev => ({
      ...prev,
      parameters: prev.parameters.map((p, i) =>
        i === index ? { ...p, [field]: value } : p
      )
    }));
  };

  const skills = skillsData?.data?.skills || [];
  const collections = collectionsData?.data || [];

  const getTemplateIcon = (template: string) => {
    switch (template) {
      case "mongodb_query":
      case "mongodb_aggregate":
      case "mongodb_update":
      case "mongodb_create":
        return <Database className="h-4 w-4" />;
      case "api_call":
        return <Globe className="h-4 w-4" />;
      case "custom":
        return <Code className="h-4 w-4" />;
      default:
        return <Settings2 className="h-4 w-4" />;
    }
  };

  const getTypeColor = (type: string) => {
    switch (type) {
      case "read":
        return "bg-blue-100 text-blue-800 dark:bg-blue-900 dark:text-blue-200";
      case "write":
        return "bg-amber-100 text-amber-800 dark:bg-amber-900 dark:text-amber-200";
      case "delete":
        return "bg-red-100 text-red-800 dark:bg-red-900 dark:text-red-200";
      default:
        return "";
    }
  };

  // The main skills list content (used in both modes)
  const skillsContent = (
    <div className="py-4">
      <div className="flex justify-between items-center mb-4">
        <p className="text-sm text-muted-foreground">
          {skills.length} skill{skills.length !== 1 ? "s" : ""} configured
        </p>
        <Button
          size="sm"
          onClick={() => {
            setEditingSkill(null);
            setNewSkill(emptySkill);
            setIsEditDialogOpen(true);
          }}
        >
          <Plus className="h-4 w-4 mr-1" />
          Add Skill
        </Button>
      </div>

      {isLoading ? (
        <div className="text-center py-8 text-muted-foreground">Loading skills...</div>
      ) : skills.length === 0 ? (
        <div className="text-center py-8 text-muted-foreground">
          No custom skills defined. Click "Add Skill" to create one.
        </div>
      ) : (
        <div className="space-y-2">
          {skills.map((skill) => (
            <div
              key={skill._id}
              className={`p-3 rounded-lg border ${
                skill.enabled ? "bg-card" : "bg-muted/50 opacity-60"
              }`}
            >
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  {getTemplateIcon(skill.template)}
                  <span className="font-medium">{skill.displayName}</span>
                  <Badge variant="outline" className={getTypeColor(skill.type)}>
                    {skill.type}
                  </Badge>
                  {skill.isBuiltIn && (
                    <Badge variant="secondary">Built-in</Badge>
                  )}
                </div>
                <div className="flex items-center gap-2">
                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={() => toggleMutation.mutate(skill._id)}
                    disabled={toggleMutation.isPending}
                  >
                    {skill.enabled ? (
                      <ToggleRight className="h-4 w-4 text-green-600" />
                    ) : (
                      <ToggleLeft className="h-4 w-4 text-muted-foreground" />
                    )}
                  </Button>
                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={() => handleEditSkill(skill)}
                  >
                    <Edit2 className="h-4 w-4" />
                  </Button>
                  {!skill.isBuiltIn && (
                    <Button
                      variant="ghost"
                      size="sm"
                      onClick={() => deleteMutation.mutate(skill._id)}
                      disabled={deleteMutation.isPending}
                    >
                      <Trash2 className="h-4 w-4 text-red-500" />
                    </Button>
                  )}
                </div>
              </div>
              <p className="text-sm text-muted-foreground mt-1">
                {skill.description}
              </p>
              <div className="flex gap-1 mt-2">
                {skill.parameters.map((param) => (
                  <Badge key={param.name} variant="outline" className="text-xs">
                    {param.name}: {param.type}
                    {param.required && " *"}
                  </Badge>
                ))}
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );

  // The edit/create dialog content (used in both modes)
  const editDialog = (
    <Dialog open={isEditDialogOpen} onOpenChange={setIsEditDialogOpen}>
      <DialogContent className="max-w-3xl max-h-[85vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>
            {editingSkill ? `Edit Skill: ${editingSkill.displayName}` : "Create New Skill"}
          </DialogTitle>
        </DialogHeader>

        <Tabs defaultValue="basic" className="mt-4">
          <TabsList className="grid w-full grid-cols-3">
            <TabsTrigger value="basic">Basic Info</TabsTrigger>
            <TabsTrigger value="parameters">Parameters</TabsTrigger>
            <TabsTrigger value="template">Template Config</TabsTrigger>
          </TabsList>

          <TabsContent value="basic" className="space-y-4 mt-4">
            <div className="grid grid-cols-2 gap-4">
              <div className="space-y-2">
                <Label>Skill Name (lowercase_underscore)</Label>
                <Input
                  value={newSkill.name}
                  onChange={(e) => setNewSkill(prev => ({ ...prev, name: e.target.value.toLowerCase().replace(/\s+/g, '_') }))}
                  placeholder="get_user_orders"
                  disabled={editingSkill?.isBuiltIn}
                />
              </div>
              <div className="space-y-2">
                <Label>Display Name</Label>
                <Input
                  value={newSkill.displayName}
                  onChange={(e) => setNewSkill(prev => ({ ...prev, displayName: e.target.value }))}
                  placeholder="Get User Orders"
                />
              </div>
            </div>

            <div className="space-y-2">
              <Label>Description (shown to AI)</Label>
              <Textarea
                value={newSkill.description}
                onChange={(e) => setNewSkill(prev => ({ ...prev, description: e.target.value }))}
                placeholder="Retrieves orders for a user by their email address..."
                rows={3}
              />
            </div>

            <div className="grid grid-cols-2 gap-4">
              <div className="space-y-2">
                <Label>Operation Type</Label>
                <Select
                  value={newSkill.type}
                  onValueChange={(v: any) => setNewSkill(prev => ({ ...prev, type: v }))}
                >
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="read">Read (immediate)</SelectItem>
                    <SelectItem value="write">Write (requires confirmation)</SelectItem>
                    <SelectItem value="delete">Delete (requires confirmation)</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-2">
                <Label>Template Type</Label>
                <Select
                  value={newSkill.template}
                  onValueChange={(v: any) => setNewSkill(prev => ({ ...prev, template: v }))}
                >
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="mongodb_query">MongoDB Query</SelectItem>
                    <SelectItem value="mongodb_aggregate">MongoDB Aggregate</SelectItem>
                    <SelectItem value="mongodb_create">MongoDB Create</SelectItem>
                    <SelectItem value="mongodb_update">MongoDB Update</SelectItem>
                    <SelectItem value="api_call">API Call</SelectItem>
                    <SelectItem value="custom">Custom (Built-in only)</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            </div>

            <div className="flex items-center gap-2">
              <Switch
                checked={newSkill.enabled}
                onCheckedChange={(v) => setNewSkill(prev => ({ ...prev, enabled: v }))}
              />
              <Label>Enabled</Label>
            </div>
          </TabsContent>

          <TabsContent value="parameters" className="space-y-4 mt-4">
            <div className="flex justify-between items-center">
              <p className="text-sm text-muted-foreground">
                Define parameters that the AI can pass to this skill
              </p>
              <Button size="sm" variant="outline" onClick={handleAddParameter}>
                <Plus className="h-4 w-4 mr-1" />
                Add Parameter
              </Button>
            </div>

            {newSkill.parameters.length === 0 ? (
              <div className="text-center py-8 text-muted-foreground border rounded-lg">
                No parameters defined. This skill will take no input.
              </div>
            ) : (
              <div className="space-y-4">
                {newSkill.parameters.map((param, index) => (
                  <div key={index} className="p-4 border rounded-lg space-y-3">
                    <div className="flex justify-between items-start">
                      <div className="grid grid-cols-3 gap-3 flex-1">
                        <div className="space-y-1">
                          <Label className="text-xs">Name</Label>
                          <Input
                            value={param.name}
                            onChange={(e) => handleParameterChange(index, "name", e.target.value)}
                            placeholder="email"
                          />
                        </div>
                        <div className="space-y-1">
                          <Label className="text-xs">Type</Label>
                          <Select
                            value={param.type}
                            onValueChange={(v: any) => handleParameterChange(index, "type", v)}
                          >
                            <SelectTrigger>
                              <SelectValue />
                            </SelectTrigger>
                            <SelectContent>
                              <SelectItem value="string">String</SelectItem>
                              <SelectItem value="number">Number</SelectItem>
                              <SelectItem value="boolean">Boolean</SelectItem>
                              <SelectItem value="enum">Enum</SelectItem>
                              <SelectItem value="array">Array</SelectItem>
                              <SelectItem value="object">Object</SelectItem>
                            </SelectContent>
                          </Select>
                        </div>
                        <div className="space-y-1">
                          <Label className="text-xs">Required</Label>
                          <div className="flex items-center h-10">
                            <Switch
                              checked={param.required}
                              onCheckedChange={(v) => handleParameterChange(index, "required", v)}
                            />
                          </div>
                        </div>
                      </div>
                      <Button
                        variant="ghost"
                        size="sm"
                        onClick={() => handleRemoveParameter(index)}
                      >
                        <Trash2 className="h-4 w-4 text-red-500" />
                      </Button>
                    </div>
                    <div className="space-y-1">
                      <Label className="text-xs">Description</Label>
                      <Input
                        value={param.description}
                        onChange={(e) => handleParameterChange(index, "description", e.target.value)}
                        placeholder="The user's email address"
                      />
                    </div>
                    {param.type === "enum" && (
                      <div className="space-y-1">
                        <Label className="text-xs">Enum Values (comma-separated)</Label>
                        <Input
                          value={param.enumValues?.join(", ") || ""}
                          onChange={(e) => handleParameterChange(index, "enumValues", e.target.value.split(",").map(s => s.trim()).filter(Boolean))}
                          placeholder="option1, option2, option3"
                        />
                      </div>
                    )}
                  </div>
                ))}
              </div>
            )}
          </TabsContent>

          <TabsContent value="template" className="space-y-4 mt-4">
            {(newSkill.template === "mongodb_query" || newSkill.template === "mongodb_aggregate") && (
              <>
                <div className="space-y-2">
                  <Label>Collection</Label>
                  <Select
                    value={newSkill.templateConfig.collection || ""}
                    onValueChange={(v) => setNewSkill(prev => ({
                      ...prev,
                      templateConfig: { ...prev.templateConfig, collection: v }
                    }))}
                  >
                    <SelectTrigger>
                      <SelectValue placeholder="Select collection..." />
                    </SelectTrigger>
                    <SelectContent>
                      {collections.map((c) => (
                        <SelectItem key={c} value={c}>{c}</SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>

                {newSkill.template === "mongodb_query" && (
                  <>
                    <div className="space-y-2">
                      <Label>Query (JSON with {"{{param}}"} placeholders)</Label>
                      <Textarea
                        value={newSkill.templateConfig.query || "{}"}
                        onChange={(e) => setNewSkill(prev => ({
                          ...prev,
                          templateConfig: { ...prev.templateConfig, query: e.target.value }
                        }))}
                        placeholder={'{"email": "{{email}}"}'}
                        rows={4}
                        className="font-mono text-sm"
                      />
                    </div>
                    <div className="space-y-2">
                      <Label>Projection (optional, JSON)</Label>
                      <Input
                        value={newSkill.templateConfig.projection || ""}
                        onChange={(e) => setNewSkill(prev => ({
                          ...prev,
                          templateConfig: { ...prev.templateConfig, projection: e.target.value }
                        }))}
                        placeholder={'{"email": 1, "name": 1}'}
                        className="font-mono text-sm"
                      />
                    </div>
                  </>
                )}

                {newSkill.template === "mongodb_aggregate" && (
                  <div className="space-y-2">
                    <Label>Pipeline (JSON array)</Label>
                    <Textarea
                      value={newSkill.templateConfig.pipeline || "[]"}
                      onChange={(e) => setNewSkill(prev => ({
                        ...prev,
                        templateConfig: { ...prev.templateConfig, pipeline: e.target.value }
                      }))}
                      placeholder={'[{"$match": {"country": "{{country}}"}}, {"$group": {"_id": null, "count": {"$sum": 1}}}]'}
                      rows={6}
                      className="font-mono text-sm"
                    />
                  </div>
                )}
              </>
            )}

            {(newSkill.template === "mongodb_create" || newSkill.template === "mongodb_update") && (
              <>
                <div className="space-y-2">
                  <Label>Collection</Label>
                  <Select
                    value={newSkill.templateConfig.collection || ""}
                    onValueChange={(v) => setNewSkill(prev => ({
                      ...prev,
                      templateConfig: { ...prev.templateConfig, collection: v }
                    }))}
                  >
                    <SelectTrigger>
                      <SelectValue placeholder="Select collection..." />
                    </SelectTrigger>
                    <SelectContent>
                      {collections.map((c) => (
                        <SelectItem key={c} value={c}>{c}</SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>

                {newSkill.template === "mongodb_update" && (
                  <div className="space-y-2">
                    <Label>Update Query (JSON)</Label>
                    <Textarea
                      value={newSkill.templateConfig.updateQuery || "{}"}
                      onChange={(e) => setNewSkill(prev => ({
                        ...prev,
                        templateConfig: { ...prev.templateConfig, updateQuery: e.target.value }
                      }))}
                      placeholder={'{"_id": "{{id}}"}'}
                      rows={3}
                      className="font-mono text-sm"
                    />
                  </div>
                )}

                <div className="space-y-2">
                  <Label>{newSkill.template === "mongodb_create" ? "Document Data" : "Update Data"} (JSON)</Label>
                  <Textarea
                    value={newSkill.templateConfig.updateData || "{}"}
                    onChange={(e) => setNewSkill(prev => ({
                      ...prev,
                      templateConfig: { ...prev.templateConfig, updateData: e.target.value }
                    }))}
                    placeholder={newSkill.template === "mongodb_create"
                      ? '{"name": "{{name}}", "email": "{{email}}"}'
                      : '{"$set": {"status": "{{status}}"}}'
                    }
                    rows={4}
                    className="font-mono text-sm"
                  />
                </div>
              </>
            )}

            {newSkill.template === "api_call" && (
              <>
                <div className="grid grid-cols-4 gap-4">
                  <div className="space-y-2">
                    <Label>Method</Label>
                    <Select
                      value={newSkill.templateConfig.method || "GET"}
                      onValueChange={(v: any) => setNewSkill(prev => ({
                        ...prev,
                        templateConfig: { ...prev.templateConfig, method: v }
                      }))}
                    >
                      <SelectTrigger>
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="GET">GET</SelectItem>
                        <SelectItem value="POST">POST</SelectItem>
                        <SelectItem value="PUT">PUT</SelectItem>
                        <SelectItem value="DELETE">DELETE</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>
                  <div className="col-span-3 space-y-2">
                    <Label>URL</Label>
                    <Input
                      value={newSkill.templateConfig.url || ""}
                      onChange={(e) => setNewSkill(prev => ({
                        ...prev,
                        templateConfig: { ...prev.templateConfig, url: e.target.value }
                      }))}
                      placeholder="https://api.example.com/{{endpoint}}"
                    />
                  </div>
                </div>
                <div className="space-y-2">
                  <Label>Request Body Template (for POST/PUT)</Label>
                  <Textarea
                    value={newSkill.templateConfig.bodyTemplate || ""}
                    onChange={(e) => setNewSkill(prev => ({
                      ...prev,
                      templateConfig: { ...prev.templateConfig, bodyTemplate: e.target.value }
                    }))}
                    placeholder={'{"query": "{{searchTerm}}"}'}
                    rows={4}
                    className="font-mono text-sm"
                  />
                </div>
              </>
            )}

            <div className="space-y-2">
              <Label>Response Message Template</Label>
              <Textarea
                value={newSkill.templateConfig.responseTemplate || ""}
                onChange={(e) => setNewSkill(prev => ({
                  ...prev,
                  templateConfig: { ...prev.templateConfig, responseTemplate: e.target.value }
                }))}
                placeholder="Found {{count}} results for {{email}}"
                rows={2}
              />
              <p className="text-xs text-muted-foreground">
                Available variables: {"{{count}}"}, {"{{results}}"}, and any parameter names
              </p>
            </div>
          </TabsContent>
        </Tabs>

        <DialogFooter className="mt-6">
          <Button variant="outline" onClick={() => setIsEditDialogOpen(false)}>
            Cancel
          </Button>
          <Button
            onClick={handleSaveSkill}
            disabled={!newSkill.name || !newSkill.description || createMutation.isPending || updateMutation.isPending}
          >
            {editingSkill ? "Save Changes" : "Create Skill"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );

  // In embedded mode, just render the content directly (dialog wrapper is provided by parent)
  if (embedded) {
    return (
      <>
        {skillsContent}
        {editDialog}
      </>
    );
  }

  return (
    <>
      <Dialog open={isOpen} onOpenChange={setIsOpen}>
        <DialogTrigger asChild>
          <Button variant="outline" size="sm" disabled={disabled}>
            <Settings2 className="h-4 w-4 mr-1" />
            Edit Skills
          </Button>
        </DialogTrigger>
        <DialogContent className="max-w-4xl max-h-[80vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <Settings2 className="h-5 w-5" />
              Skills Editor{agentName ? ` - ${agentName}` : ""}
            </DialogTitle>
          </DialogHeader>
          {skillsContent}
        </DialogContent>
      </Dialog>
      {editDialog}
    </>
  );
}
