/**
 * Agent Action Card Component
 *
 * Displays the result of an agent action with navigation buttons
 */

import { Link } from 'wouter';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { CheckCircle, XCircle, Eye, Edit, ExternalLink } from 'lucide-react';
import type { AgentAction } from './types';

interface AgentActionCardProps {
  success: boolean;
  message: string;
  data?: Record<string, any>;
  actions?: AgentAction[];
}

export function AgentActionCard({ success, message, data, actions }: AgentActionCardProps) {
  return (
    <Card className={`border-l-4 ${success ? 'border-l-green-500' : 'border-l-red-500'}`}>
      <CardContent className="p-4">
        {/* Status header */}
        <div className="flex items-center gap-2 mb-3">
          {success ? (
            <CheckCircle className="h-5 w-5 text-green-500" />
          ) : (
            <XCircle className="h-5 w-5 text-red-500" />
          )}
          <span className={`font-medium ${success ? 'text-green-700' : 'text-red-700'}`}>
            {success ? 'Success' : 'Failed'}
          </span>
        </div>

        {/* Message */}
        <p className="text-sm text-gray-700 mb-3">{message}</p>

        {/* Data preview (if available) */}
        {data && Object.keys(data).length > 0 && (
          <div className="mb-3 p-2 bg-gray-50 rounded text-xs">
            {Object.entries(data).slice(0, 5).map(([key, value]) => (
              <div key={key} className="flex justify-between py-1">
                <span className="text-gray-500">{key}:</span>
                <span className="font-medium text-gray-900 truncate ml-2 max-w-[200px]">
                  {typeof value === 'object' ? JSON.stringify(value) : String(value)}
                </span>
              </div>
            ))}
          </div>
        )}

        {/* Action buttons */}
        {actions && actions.length > 0 && (
          <div className="flex flex-wrap gap-2">
            {actions.map((action, index) => (
              action.url ? (
                <Link key={index} href={action.url}>
                  <Button
                    variant="outline"
                    size="sm"
                    className="text-xs"
                    data-testid={`action-button-${action.type}`}
                  >
                    {action.type === 'view' && <Eye className="h-3 w-3 mr-1" />}
                    {action.type === 'edit' && <Edit className="h-3 w-3 mr-1" />}
                    {action.label}
                    <ExternalLink className="h-3 w-3 ml-1" />
                  </Button>
                </Link>
              ) : (
                <Button
                  key={index}
                  variant="outline"
                  size="sm"
                  className="text-xs"
                  data-testid={`action-button-${action.type}`}
                >
                  {action.label}
                </Button>
              )
            ))}
          </div>
        )}
      </CardContent>
    </Card>
  );
}
