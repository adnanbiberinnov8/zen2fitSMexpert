import { useQuery } from "@tanstack/react-query";
import { Button } from "@/components/ui/button";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Input } from "@/components/ui/input";
import { Card, CardContent } from "@/components/ui/card";
import { Plus, Trash2, Eye, Loader2 } from "lucide-react";
import type { SegmentRule } from "@shared/schema";

interface FieldDef {
  field: string;
  label: string;
  type: string;
  category: string;
}

interface RuleBuilderProps {
  rules: SegmentRule[];
  onChange: (rules: SegmentRule[]) => void;
  onPreview?: () => void;
  previewCount?: number;
  isLoading?: boolean;
}

const DATE_VARIABLES = [
  { value: "TODAY", label: "Today" },
  { value: "TOMORROW", label: "Tomorrow" },
  { value: "YESTERDAY", label: "Yesterday" },
  { value: "IN_7_DAYS", label: "In 7 Days" },
  { value: "IN_30_DAYS", label: "In 30 Days" },
  { value: "DAYS_AGO_7", label: "7 Days Ago" },
  { value: "DAYS_AGO_30", label: "30 Days Ago" },
];

const ALL_OPERATORS = [
  { value: "=", label: "Equals" },
  { value: "!=", label: "Not Equals" },
  { value: ">", label: "Greater Than" },
  { value: ">=", label: "Greater Than or Equal" },
  { value: "<", label: "Less Than" },
  { value: "<=", label: "Less Than or Equal" },
  { value: "contains", label: "Contains" },
  { value: "not_contains", label: "Does Not Contain" },
  { value: "starts_with", label: "Starts With" },
  { value: "between", label: "Between (Date Range)" },
];

export default function RuleBuilder({ rules, onChange, onPreview, previewCount, isLoading }: RuleBuilderProps) {
  const { data: fieldsResponse, isLoading: fieldsLoading } = useQuery<{ success: boolean; data: FieldDef[] }>({
    queryKey: ["/api/segments/fields"],
    queryFn: async () => {
      const res = await fetch("/api/segments/fields");
      return res.json();
    },
    staleTime: 30_000,
  });

  const fields: FieldDef[] = fieldsResponse?.data || [];

  const addRule = () => {
    const defaultField = fields.length > 0 ? fields[0].field : "email";
    const newRule: SegmentRule = {
      field: defaultField,
      operator: "=",
      value: "",
      logicalOperator: rules.length > 0 ? "AND" : undefined,
    };
    onChange([...rules, newRule]);
  };

  const updateRule = (index: number, updates: Partial<SegmentRule>) => {
    const updatedRules = rules.map((rule, i) => {
      if (i !== index) return rule;
      const updatedRule = { ...rule, ...updates };
      if (updates.operator && updates.operator !== rule.operator) {
        if (updates.operator === 'between') {
          updatedRule.value = { from: '', to: '' };
        } else if (rule.operator === 'between') {
          updatedRule.value = '';
        }
      }
      return updatedRule;
    });
    onChange(updatedRules);
  };

  const removeRule = (index: number) => {
    onChange(rules.filter((_, i) => i !== index));
  };

  const getFieldType = (fieldValue: string) => {
    return fields.find(f => f.field === fieldValue)?.type || 'text';
  };

  const getAvailableOperators = (fieldType: string) => {
    if (fieldType === 'date') {
      return ALL_OPERATORS.filter(op => ['=', '!=', '>', '>=', '<', '<=', 'between'].includes(op.value));
    }
    if (fieldType === 'number') {
      return ALL_OPERATORS.filter(op => ['=', '!=', '>', '>=', '<', '<='].includes(op.value));
    }
    if (fieldType === 'boolean' || fieldType === 'select') {
      return ALL_OPERATORS.filter(op => ['=', '!='].includes(op.value));
    }
    return ALL_OPERATORS.filter(op => !['between'].includes(op.value));
  };

  const groupedFields = fields.reduce<Record<string, FieldDef[]>>((acc, f) => {
    (acc[f.category] = acc[f.category] || []).push(f);
    return acc;
  }, {});

  if (fieldsLoading) {
    return (
      <div className="flex items-center justify-center py-8 text-muted-foreground">
        <Loader2 className="h-4 w-4 animate-spin mr-2" /> Loading fields...
      </div>
    );
  }

  return (
    <div className="space-y-4">
      {rules.map((rule, index) => (
        <Card key={index}>
          <CardContent className="p-4">
            <div className="flex items-center space-x-3">
              {index > 0 && (
                <Select
                  value={rule.logicalOperator || "AND"}
                  onValueChange={(value) => updateRule(index, { logicalOperator: value as "AND" | "OR" })}
                >
                  <SelectTrigger className="w-20">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="AND">AND</SelectItem>
                    <SelectItem value="OR">OR</SelectItem>
                  </SelectContent>
                </Select>
              )}

              <Select
                value={rule.field}
                onValueChange={(value) => updateRule(index, { field: value })}
              >
                <SelectTrigger className="flex-1">
                  <SelectValue placeholder="Select field..." />
                </SelectTrigger>
                <SelectContent>
                  {Object.entries(groupedFields).map(([category, catFields]) => (
                    <div key={category}>
                      <div className="px-2 py-1.5 text-xs font-semibold text-muted-foreground">{category}</div>
                      {catFields.map((field) => (
                        <SelectItem key={field.field} value={field.field}>
                          {field.label}
                        </SelectItem>
                      ))}
                    </div>
                  ))}
                </SelectContent>
              </Select>

              <Select
                value={rule.operator}
                onValueChange={(value) => updateRule(index, { operator: value as any })}
              >
                <SelectTrigger className="w-40">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {getAvailableOperators(getFieldType(rule.field)).map((operator) => (
                    <SelectItem key={operator.value} value={operator.value}>
                      {operator.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>

              {rule.operator === 'between' ? (
                <div className="flex items-center space-x-2">
                  <Input
                    type="date"
                    value={(rule.value as any)?.from || ''}
                    onChange={(e) => updateRule(index, {
                      value: { ...(rule.value as any || {}), from: e.target.value }
                    })}
                    className="w-40"
                  />
                  <span className="text-gray-500">to</span>
                  <Input
                    type="date"
                    value={(rule.value as any)?.to || ''}
                    onChange={(e) => updateRule(index, {
                      value: { ...(rule.value as any || {}), to: e.target.value }
                    })}
                    className="w-40"
                  />
                </div>
              ) : getFieldType(rule.field) === 'boolean' ? (
                <Select
                  value={String(rule.value)}
                  onValueChange={(value) => updateRule(index, { value })}
                >
                  <SelectTrigger className="w-32">
                    <SelectValue placeholder="Select..." />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="true">Yes</SelectItem>
                    <SelectItem value="false">No</SelectItem>
                  </SelectContent>
                </Select>
              ) : getFieldType(rule.field) === 'select' && rule.field === 'userType' ? (
                <Select
                  value={String(rule.value)}
                  onValueChange={(value) => updateRule(index, { value })}
                >
                  <SelectTrigger className="w-40">
                    <SelectValue placeholder="Select..." />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="loyalty">Loyalty</SelectItem>
                    <SelectItem value="newsletter">Newsletter</SelectItem>
                    <SelectItem value="cold">Cold</SelectItem>
                  </SelectContent>
                </Select>
              ) : getFieldType(rule.field) === 'select' && rule.field === 'status' ? (
                <Select
                  value={String(rule.value)}
                  onValueChange={(value) => updateRule(index, { value })}
                >
                  <SelectTrigger className="w-40">
                    <SelectValue placeholder="Select..." />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="active">Active</SelectItem>
                    <SelectItem value="unsubscribed">Unsubscribed</SelectItem>
                    <SelectItem value="bounced">Bounced</SelectItem>
                  </SelectContent>
                </Select>
              ) : getFieldType(rule.field) === 'date' ? (
                <div className="flex items-center gap-2">
                  <Select
                    value={DATE_VARIABLES.some(d => d.value === rule.value) ? String(rule.value) : '_custom'}
                    onValueChange={(value) => {
                      if (value === '_custom') {
                        updateRule(index, { value: '' });
                      } else {
                        updateRule(index, { value });
                      }
                    }}
                  >
                    <SelectTrigger className="w-36">
                      <SelectValue placeholder="Select..." />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="_custom">Custom Date</SelectItem>
                      {DATE_VARIABLES.map((dateVar) => (
                        <SelectItem key={dateVar.value} value={dateVar.value}>
                          {dateVar.label}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                  {(!DATE_VARIABLES.some(d => d.value === rule.value)) && (
                    <Input
                      type="date"
                      value={rule.value as string}
                      onChange={(e) => updateRule(index, { value: e.target.value })}
                      className="w-40"
                    />
                  )}
                </div>
              ) : getFieldType(rule.field) === 'number' ? (
                <Input
                  type="number"
                  placeholder="Value"
                  value={rule.value as string}
                  onChange={(e) => updateRule(index, { value: e.target.value })}
                  className="w-32"
                />
              ) : (
                <Input
                  placeholder="Value"
                  value={rule.value as string}
                  onChange={(e) => updateRule(index, { value: e.target.value })}
                  className="w-32"
                />
              )}

              <Button
                variant="outline"
                size="sm"
                onClick={() => removeRule(index)}
              >
                <Trash2 className="h-4 w-4" />
              </Button>
            </div>
          </CardContent>
        </Card>
      ))}

      <div className="flex space-x-3">
        <Button variant="outline" onClick={addRule}>
          <Plus className="h-4 w-4 mr-2" />
          Add Rule
        </Button>

        {onPreview && (
          <Button
            variant="default"
            onClick={onPreview}
            disabled={rules.length === 0 || isLoading}
          >
            <Eye className="h-4 w-4 mr-2" />
            Preview {previewCount !== undefined ? `(${previewCount} users)` : ''}
          </Button>
        )}
      </div>
    </div>
  );
}
