/**
 * Agent Test Panel Component
 *
 * Provides an interface to test AI agents:
 * - Agent selector
 * - Test prompt input
 * - Response display with metrics
 * - Orchestrated vs direct testing
 */

import { useState } from "react";
import { Send, Bot, Loader2, Clock, Coins, Zap, ChevronDown } from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { Label } from "@/components/ui/label";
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
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from "@/components/ui/collapsible";
import { useMutation, useQuery } from "@tanstack/react-query";
import { apiRequest } from "@/lib/queryClient";
import { useToast } from "@/hooks/use-toast";

interface AgentInfo {
  feature: string;
  agentId: string;
  skills: { name: string; type: string; description: string }[];
}

interface TestResponse {
  agentId?: string;
  model?: string;
  temperature?: number;
  response: string;
  skillUsed?: string;
  pendingAction?: {
    skillName: string;
    params: any;
    preview: any;
  };
  usage?: {
    tokens: number;
    costCents: number;
    cdpTokens: number;
    latencyMs: number;
  };
  testInfo: {
    sessionId: string;
    latencyMs: number;
    timestamp: string;
  };
  // Orchestrated-specific
  conversationId?: string;
  state?: string;
  involvedAgents?: string[];
}

export function AgentTestPanel() {
  const { toast } = useToast();
  const [selectedAgent, setSelectedAgent] = useState<string>("");
  const [prompt, setPrompt] = useState("");
  const [useOrchestrator, setUseOrchestrator] = useState(true);
  const [response, setResponse] = useState<TestResponse | null>(null);
  const [showSkills, setShowSkills] = useState(false);

  // Fetch available agents
  const { data: agentsData } = useQuery<{ success: boolean; data: AgentInfo[] }>({
    queryKey: ["/api/agent-test/agents"],
  });

  const agents = agentsData?.data || [];
  const selectedAgentInfo = agents.find((a) => a.agentId === selectedAgent);

  // Test mutation
  const testMutation = useMutation({
    mutationFn: async () => {
      if (useOrchestrator) {
        const res = await apiRequest("/api/agent-test/orchestrated", "POST", {
          prompt,
          feature: "general",
        });
        return res.json();
      } else {
        const res = await apiRequest("/api/agent-test", "POST", {
          agentId: selectedAgent,
          prompt,
        });
        return res.json();
      }
    },
    onSuccess: (data) => {
      if (data.success) {
        setResponse(data.data);
      } else {
        toast({
          title: "Test failed",
          description: data.error,
          variant: "destructive",
        });
      }
    },
    onError: (error: any) => {
      toast({
        title: "Test failed",
        description: error.message,
        variant: "destructive",
      });
    },
  });

  const handleTest = () => {
    if (!prompt.trim()) {
      toast({
        title: "Missing prompt",
        description: "Please enter a test prompt",
        variant: "destructive",
      });
      return;
    }

    if (!useOrchestrator && !selectedAgent) {
      toast({
        title: "Missing agent",
        description: "Please select an agent or enable orchestrator",
        variant: "destructive",
      });
      return;
    }

    setResponse(null);
    testMutation.mutate();
  };

  const examplePrompts = [
    "Show me all segments with more than 1000 users",
    "Create a segment for users who spent over 500 EUR",
    "How many users have email consent?",
    "List all active campaigns",
  ];

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <Bot className="h-5 w-5" />
          Agent Test Panel
        </CardTitle>
      </CardHeader>
      <CardContent className="space-y-6">
        {/* Mode Toggle */}
        <div className="flex items-center justify-between p-4 bg-muted rounded-lg">
          <div>
            <Label className="text-base">Use Orchestrator</Label>
            <p className="text-sm text-muted-foreground">
              {useOrchestrator
                ? "Let the orchestrator route your request to the best agent"
                : "Test a specific agent directly"}
            </p>
          </div>
          <Switch
            checked={useOrchestrator}
            onCheckedChange={setUseOrchestrator}
          />
        </div>

        {/* Agent Selector (only if not using orchestrator) */}
        {!useOrchestrator && (
          <div className="space-y-2">
            <Label>Select Agent</Label>
            <Select value={selectedAgent} onValueChange={setSelectedAgent}>
              <SelectTrigger>
                <SelectValue placeholder="Choose an agent to test" />
              </SelectTrigger>
              <SelectContent>
                {agents.map((agent) => (
                  <SelectItem key={agent.agentId} value={agent.agentId}>
                    <div className="flex items-center gap-2">
                      <span>{agent.agentId}</span>
                      <span className="text-xs text-muted-foreground">
                        ({agent.skills.length} skills)
                      </span>
                    </div>
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>

            {/* Skills list */}
            {selectedAgentInfo && (
              <Collapsible open={showSkills} onOpenChange={setShowSkills}>
                <CollapsibleTrigger asChild>
                  <Button variant="ghost" size="sm" className="w-full justify-between">
                    <span>View {selectedAgentInfo.skills.length} available skills</span>
                    <ChevronDown
                      className={`h-4 w-4 transition-transform ${
                        showSkills ? "rotate-180" : ""
                      }`}
                    />
                  </Button>
                </CollapsibleTrigger>
                <CollapsibleContent className="space-y-2 pt-2">
                  {selectedAgentInfo.skills.map((skill) => (
                    <div
                      key={skill.name}
                      className="flex items-start gap-2 text-sm p-2 bg-muted/50 rounded"
                    >
                      <Badge
                        variant={
                          skill.type === "read"
                            ? "secondary"
                            : skill.type === "write"
                            ? "default"
                            : "destructive"
                        }
                        className="text-xs"
                      >
                        {skill.type}
                      </Badge>
                      <div>
                        <p className="font-medium">{skill.name}</p>
                        <p className="text-xs text-muted-foreground">
                          {skill.description}
                        </p>
                      </div>
                    </div>
                  ))}
                </CollapsibleContent>
              </Collapsible>
            )}
          </div>
        )}

        {/* Prompt Input */}
        <div className="space-y-2">
          <Label>Test Prompt</Label>
          <Textarea
            value={prompt}
            onChange={(e) => setPrompt(e.target.value)}
            placeholder="Enter your test prompt..."
            rows={4}
            className="resize-none"
          />
          <div className="flex flex-wrap gap-2">
            <span className="text-xs text-muted-foreground">Try:</span>
            {examplePrompts.map((example, i) => (
              <Button
                key={i}
                variant="outline"
                size="sm"
                className="text-xs h-7"
                onClick={() => setPrompt(example)}
              >
                {example.slice(0, 40)}...
              </Button>
            ))}
          </div>
        </div>

        {/* Submit Button */}
        <Button
          onClick={handleTest}
          disabled={testMutation.isPending || (!useOrchestrator && !selectedAgent)}
          className="w-full"
        >
          {testMutation.isPending ? (
            <>
              <Loader2 className="h-4 w-4 mr-2 animate-spin" />
              Testing...
            </>
          ) : (
            <>
              <Send className="h-4 w-4 mr-2" />
              Run Test
            </>
          )}
        </Button>

        {/* Response Display */}
        {response && (
          <div className="space-y-4 pt-4 border-t">
            {/* Metrics */}
            <div className="flex flex-wrap gap-4">
              {response.agentUsed && (
                <Badge variant="outline">
                  <Bot className="h-3 w-3 mr-1" />
                  {response.agentUsed}
                </Badge>
              )}
              {response.skillUsed && (
                <Badge variant="secondary">
                  <Zap className="h-3 w-3 mr-1" />
                  {response.skillUsed}
                </Badge>
              )}
              {response.state && (
                <Badge variant="outline">State: {response.state}</Badge>
              )}
              {response.testInfo && (
                <Badge variant="outline">
                  <Clock className="h-3 w-3 mr-1" />
                  {response.testInfo.latencyMs}ms
                </Badge>
              )}
              {response.usage && (
                <>
                  <Badge variant="outline">
                    {response.usage.tokens} tokens
                  </Badge>
                  <Badge variant="outline">
                    <Coins className="h-3 w-3 mr-1" />
                    {response.usage.cdpTokens.toFixed(3)} CDP
                  </Badge>
                </>
              )}
            </div>

            {/* Involved Agents */}
            {response.involvedAgents && response.involvedAgents.length > 0 && (
              <div className="flex items-center gap-2 text-sm">
                <span className="text-muted-foreground">Agents involved:</span>
                {response.involvedAgents.map((agent) => (
                  <Badge key={agent} variant="secondary" className="text-xs">
                    {agent}
                  </Badge>
                ))}
              </div>
            )}

            {/* Response Text */}
            <div className="p-4 bg-muted rounded-lg">
              <p className="text-sm whitespace-pre-wrap">{response.response}</p>
            </div>

            {/* Pending Action */}
            {response.pendingAction && (
              <div className="p-4 bg-amber-50 dark:bg-amber-950 border border-amber-200 dark:border-amber-800 rounded-lg">
                <p className="font-medium text-amber-800 dark:text-amber-200">
                  Pending Action: {response.pendingAction.skillName}
                </p>
                <pre className="text-xs mt-2 overflow-x-auto">
                  {JSON.stringify(response.pendingAction.preview, null, 2)}
                </pre>
              </div>
            )}

            {/* Session Info */}
            <div className="text-xs text-muted-foreground">
              Session: {response.testInfo?.sessionId} |
              {response.conversationId && ` Conversation: ${response.conversationId} |`}
              {" "}Tested at: {response.testInfo?.timestamp}
            </div>
          </div>
        )}
      </CardContent>
    </Card>
  );
}
