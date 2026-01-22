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
  { value: "source", label: "Source (Loyalty/Newsletter)", type: "source" },
  { value: "excludeOptouts", label: "Exclude Opt-Outs", type: "boolean" },
  { value: "createdAt", label: "Creation Date", type: "date" },
  { value: "birthday", label: "Birthday", type: "birthday" },
  { value: "firstName", label: "First Name", type: "text" },
  { value: "lastName", label: "Last Name", type: "text" },
  { value: "email", label: "Email", type: "text" },
  { value: "country", label: "Country", type: "country" },
  { value: "interest", label: "Interest", type: "interest" },
  { value: "consent", label: "Consent", type: "boolean" },
  { value: "newConsent", label: "New Consent", type: "boolean" },
  { value: "kvizConsent", label: "Kviz Consent", type: "boolean" },
  { value: "active", label: "Active Status (Aktiv)", type: "boolean" },
  { value: "lifetimeValue", label: "Lifetime Value (EUR)", type: "number" },
  { value: "spent30Days", label: "Spent Last 30 Days (EUR)", type: "number" },
  { value: "spent90Days", label: "Spent Last 90 Days (EUR)", type: "number" },
  { value: "spent365Days", label: "Spent Last Year (EUR)", type: "number" },
  { value: "orders30Days", label: "Orders Last 30 Days", type: "number" },
  { value: "orders90Days", label: "Orders Last 90 Days", type: "number" },
  { value: "lastOrderDaysAgo", label: "Days Since Last Order", type: "number" },
  { value: "averageOrderValue", label: "Average Order Value (EUR)", type: "number" },
  { value: "totalPurchases", label: "Total Orders (All Time)", type: "number" },
  { value: "hasPurchased", label: "Has Made Purchase", type: "boolean" },
  { value: "usedCoupon", label: "Has Used Coupon", type: "boolean" },
  { value: "couponCode", label: "Coupon Code Used", type: "text" },
  { value: "hasAbandonedCart", label: "Has Abandoned Cart", type: "boolean" },
  { value: "abandonedCartValue", label: "Abandoned Cart Value (EUR)", type: "number" },
  { value: "abandonedCartAgeHours", label: "Abandoned Cart Age (Hours)", type: "number" },
  // Opt-out fields
  { value: "optOutSource", label: "Opt-Out Source", type: "optOutSource" },
  { value: "optedOutAt", label: "Opted Out At", type: "date" },
  { value: "isOptedOut", label: "Is Opted Out", type: "boolean" },
];

const DATE_VARIABLES = [
  { value: "TODAY", label: "Today" },
  { value: "TOMORROW", label: "Tomorrow" },
  { value: "YESTERDAY", label: "Yesterday" },
  { value: "IN_7_DAYS", label: "In 7 Days" },
  { value: "IN_30_DAYS", label: "In 30 Days" },
  { value: "DAYS_AGO_7", label: "7 Days Ago" },
  { value: "DAYS_AGO_30", label: "30 Days Ago" },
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
  { value: "starts_with", label: "Starts With" },
  { value: "between", label: "Between (Date Range)" },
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
    const updatedRules = rules.map((rule, i) => {
      if (i !== index) return rule;
      
      const updatedRule = { ...rule, ...updates };
      
      // Reset value when switching operator types
      if (updates.operator && updates.operator !== rule.operator) {
        // If switching to "between", initialize with empty range
        if (updates.operator === 'between') {
          updatedRule.value = { from: '', to: '' };
        }
        // If switching from "between" to another operator, reset to empty string
        else if (rule.operator === 'between') {
          updatedRule.value = '';
        }
      }
      
      return updatedRule;
    });
    onChange(updatedRules);
  };

  const removeRule = (index: number) => {
    const updatedRules = rules.filter((_, i) => i !== index);
    onChange(updatedRules);
  };

  const getFieldType = (fieldValue: string) => {
    const field = FIELDS.find(f => f.value === fieldValue);
    return field?.type || 'text';
  };

  const getAvailableOperators = (fieldType: string) => {
    if (fieldType === 'date') {
      return OPERATORS.filter(op => 
        ['=', '!=', '>', '>=', '<', '<=', 'between'].includes(op.value)
      );
    }
    if (fieldType === 'birthday') {
      return OPERATORS.filter(op => 
        ['=', '!='].includes(op.value)
      );
    }
    if (fieldType === 'number') {
      return OPERATORS.filter(op => 
        ['=', '!=', '>', '>=', '<', '<='].includes(op.value)
      );
    }
    if (fieldType === 'source' || fieldType === 'interest' || fieldType === 'country' || fieldType === 'boolean') {
      return OPERATORS.filter(op => 
        ['=', '!='].includes(op.value)
      );
    }
    if (fieldType === 'optOutSource') {
      return OPERATORS.filter(op => 
        ['=', '!=', 'contains', 'not_contains', 'starts_with'].includes(op.value)
      );
    }
    return OPERATORS.filter(op => 
      !['between'].includes(op.value)
    );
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
                    placeholder="From"
                    value={(rule.value as any)?.from || ''}
                    onChange={(e) => updateRule(index, { 
                      value: { ...(rule.value as any || {}), from: e.target.value } 
                    })}
                    className="w-40"
                    data-testid={`input-date-from-${index}`}
                  />
                  <span className="text-gray-500">to</span>
                  <Input
                    type="date"
                    placeholder="To"
                    value={(rule.value as any)?.to || ''}
                    onChange={(e) => updateRule(index, { 
                      value: { ...(rule.value as any || {}), to: e.target.value } 
                    })}
                    className="w-40"
                    data-testid={`input-date-to-${index}`}
                  />
                </div>
              ) : getFieldType(rule.field) === 'source' ? (
                <Select
                  value={String(rule.value)}
                  onValueChange={(value) => updateRule(index, { value })}
                >
                  <SelectTrigger className="w-40" data-testid={`select-source-${index}`}>
                    <SelectValue placeholder="Select source..." />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="loyalty">Loyalty</SelectItem>
                    <SelectItem value="newsletter">Newsletter</SelectItem>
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
                    <SelectTrigger className="w-36" data-testid={`select-date-var-${index}`}>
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
                      placeholder="Date"
                      value={rule.value as string}
                      onChange={(e) => updateRule(index, { value: e.target.value })}
                      className="w-40"
                      data-testid={`input-date-${index}`}
                    />
                  )}
                </div>
              ) : getFieldType(rule.field) === 'birthday' ? (
                <Select
                  value={String(rule.value)}
                  onValueChange={(value) => updateRule(index, { value })}
                >
                  <SelectTrigger className="w-44" data-testid={`select-birthday-${index}`}>
                    <SelectValue placeholder="Select date..." />
                  </SelectTrigger>
                  <SelectContent>
                    {DATE_VARIABLES.map((dateVar) => (
                      <SelectItem key={dateVar.value} value={dateVar.value}>
                        {dateVar.label}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              ) : getFieldType(rule.field) === 'boolean' ? (
                <Select
                  value={String(rule.value)}
                  onValueChange={(value) => updateRule(index, { value })}
                >
                  <SelectTrigger className="w-32" data-testid={`select-boolean-${index}`}>
                    <SelectValue placeholder="Select..." />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="1">Yes (1)</SelectItem>
                    <SelectItem value="0">No (0)</SelectItem>
                  </SelectContent>
                </Select>
              ) : getFieldType(rule.field) === 'interest' ? (
                <Select
                  value={String(rule.value)}
                  onValueChange={(value) => updateRule(index, { value })}
                >
                  <SelectTrigger className="w-40" data-testid={`select-interest-${index}`}>
                    <SelectValue placeholder="Select interest..." />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="Women">Women</SelectItem>
                    <SelectItem value="Men">Men</SelectItem>
                    <SelectItem value="Women and Men">Women and Men</SelectItem>
                  </SelectContent>
                </Select>
              ) : getFieldType(rule.field) === 'country' ? (
                <Select
                  value={String(rule.value)}
                  onValueChange={(value) => updateRule(index, { value })}
                >
                  <SelectTrigger className="w-40" data-testid={`select-country-${index}`}>
                    <SelectValue placeholder="Select country..." />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="RS">Serbia (RS)</SelectItem>
                    <SelectItem value="HR">Croatia (HR)</SelectItem>
                    <SelectItem value="SI">Slovenia (SI)</SelectItem>
                    <SelectItem value="RO">Romania (RO)</SelectItem>
                    <SelectItem value="BG">Bulgaria (BG)</SelectItem>
                    <SelectItem value="ME">Montenegro (ME)</SelectItem>
                    <SelectItem value="BA">Bosnia (BA)</SelectItem>
                    <SelectItem value="MK">North Macedonia (MK)</SelectItem>
                  </SelectContent>
                </Select>
              ) : (
                <Input
                  placeholder="Value"
                  value={rule.value as string}
                  onChange={(e) => updateRule(index, { value: e.target.value })}
                  className="w-32"
                  data-testid={`input-value-${index}`}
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
