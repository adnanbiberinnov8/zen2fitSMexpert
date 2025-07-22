import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Input } from "@/components/ui/input";
import { Card, CardContent } from "@/components/ui/card";
import { Plus, Trash2, Eye } from "lucide-react";
import type { SegmentRule } from "@shared/schema";

interface RuleBuilderProps {
  rules: SegmentRule[];
  onChange: (rules: SegmentRule[]) => void;
  onPreview?: () => void;
  previewCount?: number;
  isLoading?: boolean;
}

const FIELDS = [
  { value: "totalSpent", label: "Total Spent" },
  { value: "purchaseCount", label: "Purchase Count" },
  { value: "lastPurchaseDate", label: "Last Purchase Date" },
  { value: "lifetimeValue", label: "Lifetime Value" },
  { value: "averageOrderValue", label: "Average Order Value" },
  { value: "firstName", label: "First Name" },
  { value: "lastName", label: "Last Name" },
  { value: "email", label: "Email" },
  { value: "city", label: "City" },
  { value: "state", label: "State" },
  { value: "country", label: "Country" },
  { value: "newsletter", label: "Newsletter Subscription" },
  { value: "marketing", label: "Marketing Subscription" },
];

const OPERATORS = [
  { value: "=", label: "Equals" },
  { value: "!=", label: "Not Equals" },
  { value: ">", label: "Greater Than" },
  { value: ">=", label: "Greater Than or Equal" },
  { value: "<", label: "Less Than" },
  { value: "<=", label: "Less Than or Equal" },
  { value: "contains", label: "Contains" },
  { value: "not_contains", label: "Does Not Contain" },
];

export default function RuleBuilder({ rules, onChange, onPreview, previewCount, isLoading }: RuleBuilderProps) {
  const addRule = () => {
    const newRule: SegmentRule = {
      field: "totalSpent",
      operator: ">",
      value: "",
      logicalOperator: rules.length > 0 ? "AND" : undefined,
    };
    onChange([...rules, newRule]);
  };

  const updateRule = (index: number, updates: Partial<SegmentRule>) => {
    const updatedRules = rules.map((rule, i) => 
      i === index ? { ...rule, ...updates } : rule
    );
    onChange(updatedRules);
  };

  const removeRule = (index: number) => {
    const updatedRules = rules.filter((_, i) => i !== index);
    onChange(updatedRules);
  };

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
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {FIELDS.map((field) => (
                    <SelectItem key={field.value} value={field.value}>
                      {field.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>

              <Select 
                value={rule.operator} 
                onValueChange={(value) => updateRule(index, { operator: value as any })}
              >
                <SelectTrigger className="w-32">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {OPERATORS.map((operator) => (
                    <SelectItem key={operator.value} value={operator.value}>
                      {operator.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>

              <Input
                placeholder="Value"
                value={rule.value as string}
                onChange={(e) => updateRule(index, { value: e.target.value })}
                className="w-32"
              />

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
