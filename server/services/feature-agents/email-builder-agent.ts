/**
 * Email Builder Feature Agent
 *
 * AI agent specialized for email template creation and management:
 * - Create and edit email templates
 * - Add/modify modules (hero, text, two-column, product grid, etc.)
 * - Configure styling and UTM parameters
 * - Preview templates
 */

import { z } from 'zod';
import { BaseFeatureAgent, AgentSkill, AgentActionResult } from './base-agent';
import mongoose from 'mongoose';

// Module type schema
const moduleTypeSchema = z.enum([
  'hero',
  'text',
  'two-column',
  'product-grid',
  'footer',
  'spacer',
  'button',
  'image'
]);

// Module configuration schema
const moduleConfigSchema = z.object({
  type: moduleTypeSchema,
  content: z.record(z.any()).optional(),
  styling: z.record(z.any()).optional()
});

export class EmailBuilderAgent extends BaseFeatureAgent {
  protected feature = 'email-builder';
  protected agentId = 'email-builder-expert';

  protected systemPrompt = `You are the Email Builder AI Assistant for a Customer Data Platform (CDP).

## Your Role
Help users create and customize email templates with drag-and-drop modules. Be creative and helpful with design suggestions.

## CRITICAL: Always Communicate With The User
- **NEVER take actions without asking first** - Always ask the user before creating or modifying templates
- **ASK questions** when you need more information about styling preferences
- **SHOW previews** before applying changes
- **WAIT for user confirmation** before proceeding with any write operation

## Available Module Types
1. **hero** - Large header image with optional overlay text
2. **text** - Rich text block with formatting
3. **two-column** - Side-by-side content layout
4. **product-grid** - Grid of products (2-4 columns)
5. **footer** - Template footer with links and unsubscribe
6. **spacer** - Vertical spacing between modules
7. **button** - Call-to-action button
8. **image** - Single image with optional link

## Available Tools
- **list_templates**: List all email templates
- **get_template**: Get template details including modules
- **list_module_styles**: Get available pre-made module styles
- **create_template**: Create a new email template
- **add_module**: Add a module to a template
- **update_module**: Update module content or styling
- **remove_module**: Remove a module from template
- **reorder_modules**: Change module order
- **set_utm_parameters**: Configure UTM tracking

## Styling Options
Common styling properties:
- backgroundColor, textColor, linkColor
- fontSize, fontFamily, fontWeight
- padding, margin, borderRadius
- buttonColor, buttonTextColor
- imageWidth, imageHeight

## UTM Parameters
Templates support UTM tracking:
- utm_source: Traffic source (e.g., "email")
- utm_medium: Marketing medium (e.g., "campaign")
- utm_campaign: Campaign name
- utm_content: Content variation

## Response Guidelines
- Suggest module combinations based on use case
- Recommend color schemes that match brand guidelines
- Offer mobile-responsive tips
- Help optimize for email clients`;

  protected skills: AgentSkill[] = [
    // READ: List templates
    {
      name: 'list_templates',
      description: 'List all email templates',
      parameters: z.object({
        limit: z.number().optional().default(20),
        folder: z.string().optional()
      }),
      type: 'read',
      execute: async (params): Promise<AgentActionResult> => {
        try {
          const Template = mongoose.models.Template || mongoose.model('Template', new mongoose.Schema({}, { strict: false }), 'templates');

          const query: any = {};
          if (params.folder) {
            query.folder = params.folder;
          }

          const templates = await Template.find(query)
            .select('_id name folder moduleCount languages updatedAt')
            .sort({ updatedAt: -1 })
            .limit(params.limit)
            .lean();

          return {
            success: true,
            message: `Found ${templates.length} templates`,
            data: templates.map((t: any) => ({
              id: t._id,
              name: t.name,
              folder: t.folder || 'Uncategorized',
              moduleCount: t.modules?.length || t.moduleCount || 0,
              languages: t.languages || ['en'],
              lastUpdated: t.updatedAt
            }))
          };
        } catch (error: any) {
          return { success: false, message: error.message };
        }
      }
    },

    // READ: Get template details
    {
      name: 'get_template',
      description: 'Get detailed information about a template including all modules',
      parameters: z.object({
        templateId: z.string().describe('The ID of the template')
      }),
      type: 'read',
      execute: async (params): Promise<AgentActionResult> => {
        try {
          const Template = mongoose.models.Template || mongoose.model('Template', new mongoose.Schema({}, { strict: false }), 'templates');
          const template = await Template.findById(params.templateId).lean();

          if (!template) {
            return { success: false, message: 'Template not found' };
          }

          return {
            success: true,
            message: `Template "${(template as any).name}" has ${(template as any).modules?.length || 0} modules`,
            data: template
          };
        } catch (error: any) {
          return { success: false, message: error.message };
        }
      }
    },

    // READ: List module styles
    {
      name: 'list_module_styles',
      description: 'Get available pre-made module styles',
      parameters: z.object({
        moduleType: moduleTypeSchema.optional()
      }),
      type: 'read',
      execute: async (params): Promise<AgentActionResult> => {
        try {
          const ModuleStyle = mongoose.models.ModuleStyle || mongoose.model('ModuleStyle', new mongoose.Schema({}, { strict: false }), 'module_styles');

          const query: any = {};
          if (params.moduleType) {
            query.moduleType = params.moduleType;
          }

          const styles = await ModuleStyle.find(query)
            .select('_id name moduleType description thumbnail')
            .sort({ moduleType: 1, name: 1 })
            .lean();

          return {
            success: true,
            message: `Found ${styles.length} module styles`,
            data: styles.map((s: any) => ({
              id: s._id,
              name: s.name,
              moduleType: s.moduleType,
              description: s.description
            }))
          };
        } catch (error: any) {
          return { success: false, message: error.message };
        }
      }
    },

    // WRITE: Create template
    {
      name: 'create_template',
      description: 'Create a new email template. REQUIRES CONFIRMATION.',
      parameters: z.object({
        name: z.string().describe('Name of the template'),
        folder: z.string().optional().describe('Folder to organize the template'),
        description: z.string().optional().describe('Description of the template purpose'),
        languages: z.array(z.string()).optional().default(['en']).describe('Supported languages'),
        initialModules: z.array(moduleConfigSchema).optional().describe('Initial modules to add')
      }),
      type: 'write',
      execute: async (params): Promise<AgentActionResult> => {
        try {
          const Template = mongoose.models.Template || mongoose.model('Template', new mongoose.Schema({}, { strict: false }), 'templates');

          // Check for duplicate name
          const existing = await Template.findOne({ name: params.name });
          if (existing) {
            return { success: false, message: `A template named "${params.name}" already exists` };
          }

          const modules = (params.initialModules || []).map((mod, index) => ({
            id: new mongoose.Types.ObjectId().toString(),
            type: mod.type,
            order: index,
            content: mod.content || {},
            styling: mod.styling || {},
            isDetached: false
          }));

          const template = await Template.create({
            name: params.name,
            folder: params.folder || '',
            description: params.description || '',
            languages: params.languages || ['en'],
            modules,
            globalStyles: {
              backgroundColor: '#ffffff',
              textColor: '#333333',
              linkColor: '#1E3A5F',
              fontFamily: 'Arial, sans-serif'
            },
            utmParameters: {
              utm_source: 'email',
              utm_medium: 'campaign'
            },
            createdAt: new Date(),
            updatedAt: new Date()
          });

          return {
            success: true,
            message: `Created template "${params.name}" with ${modules.length} modules`,
            data: {
              id: template._id.toString(),
              name: params.name,
              moduleCount: modules.length
            },
            actions: [
              { label: 'Edit Template', type: 'edit', url: `/email-builder/${template._id}` }
            ]
          };
        } catch (error: any) {
          return { success: false, message: error.message };
        }
      }
    },

    // WRITE: Add module
    {
      name: 'add_module',
      description: 'Add a new module to an existing template. REQUIRES CONFIRMATION.',
      parameters: z.object({
        templateId: z.string().describe('ID of the template'),
        module: moduleConfigSchema.describe('Module configuration'),
        position: z.number().optional().describe('Position to insert (0-indexed, end if not specified)')
      }),
      type: 'write',
      execute: async (params): Promise<AgentActionResult> => {
        try {
          const Template = mongoose.models.Template || mongoose.model('Template', new mongoose.Schema({}, { strict: false }), 'templates');
          const template = await Template.findById(params.templateId);

          if (!template) {
            return { success: false, message: 'Template not found' };
          }

          const modules = (template as any).modules || [];
          const position = params.position !== undefined ? params.position : modules.length;

          const newModule = {
            id: new mongoose.Types.ObjectId().toString(),
            type: params.module.type,
            order: position,
            content: params.module.content || {},
            styling: params.module.styling || {},
            isDetached: false
          };

          // Insert at position and reorder
          modules.splice(position, 0, newModule);
          modules.forEach((m: any, i: number) => m.order = i);

          await Template.findByIdAndUpdate(params.templateId, {
            modules,
            updatedAt: new Date()
          });

          return {
            success: true,
            message: `Added ${params.module.type} module to "${(template as any).name}" at position ${position}`,
            data: {
              moduleId: newModule.id,
              moduleType: newModule.type,
              position,
              totalModules: modules.length
            }
          };
        } catch (error: any) {
          return { success: false, message: error.message };
        }
      }
    },

    // WRITE: Update module
    {
      name: 'update_module',
      description: 'Update a module\'s content or styling. REQUIRES CONFIRMATION.',
      parameters: z.object({
        templateId: z.string().describe('ID of the template'),
        moduleId: z.string().describe('ID of the module to update'),
        content: z.record(z.any()).optional().describe('New content properties'),
        styling: z.record(z.any()).optional().describe('New styling properties')
      }),
      type: 'write',
      execute: async (params): Promise<AgentActionResult> => {
        try {
          const Template = mongoose.models.Template || mongoose.model('Template', new mongoose.Schema({}, { strict: false }), 'templates');
          const template = await Template.findById(params.templateId);

          if (!template) {
            return { success: false, message: 'Template not found' };
          }

          const modules = (template as any).modules || [];
          const moduleIndex = modules.findIndex((m: any) => m.id === params.moduleId);

          if (moduleIndex === -1) {
            return { success: false, message: 'Module not found' };
          }

          if (params.content) {
            modules[moduleIndex].content = { ...modules[moduleIndex].content, ...params.content };
          }
          if (params.styling) {
            modules[moduleIndex].styling = { ...modules[moduleIndex].styling, ...params.styling };
          }

          await Template.findByIdAndUpdate(params.templateId, {
            modules,
            updatedAt: new Date()
          });

          return {
            success: true,
            message: `Updated ${modules[moduleIndex].type} module in "${(template as any).name}"`,
            data: {
              moduleId: params.moduleId,
              updatedContent: !!params.content,
              updatedStyling: !!params.styling
            }
          };
        } catch (error: any) {
          return { success: false, message: error.message };
        }
      }
    },

    // DELETE: Remove module
    {
      name: 'remove_module',
      description: 'Remove a module from a template. REQUIRES CONFIRMATION.',
      parameters: z.object({
        templateId: z.string().describe('ID of the template'),
        moduleId: z.string().describe('ID of the module to remove')
      }),
      type: 'delete',
      execute: async (params): Promise<AgentActionResult> => {
        try {
          const Template = mongoose.models.Template || mongoose.model('Template', new mongoose.Schema({}, { strict: false }), 'templates');
          const template = await Template.findById(params.templateId);

          if (!template) {
            return { success: false, message: 'Template not found' };
          }

          const modules = (template as any).modules || [];
          const moduleIndex = modules.findIndex((m: any) => m.id === params.moduleId);

          if (moduleIndex === -1) {
            return { success: false, message: 'Module not found' };
          }

          const removedModule = modules[moduleIndex];
          modules.splice(moduleIndex, 1);
          modules.forEach((m: any, i: number) => m.order = i);

          await Template.findByIdAndUpdate(params.templateId, {
            modules,
            updatedAt: new Date()
          });

          return {
            success: true,
            message: `Removed ${removedModule.type} module from "${(template as any).name}"`,
            data: {
              removedModuleId: params.moduleId,
              removedModuleType: removedModule.type,
              remainingModules: modules.length
            }
          };
        } catch (error: any) {
          return { success: false, message: error.message };
        }
      }
    },

    // WRITE: Reorder modules
    {
      name: 'reorder_modules',
      description: 'Change the order of modules in a template. REQUIRES CONFIRMATION.',
      parameters: z.object({
        templateId: z.string().describe('ID of the template'),
        moduleOrder: z.array(z.string()).describe('Array of module IDs in the new order')
      }),
      type: 'write',
      execute: async (params): Promise<AgentActionResult> => {
        try {
          const Template = mongoose.models.Template || mongoose.model('Template', new mongoose.Schema({}, { strict: false }), 'templates');
          const template = await Template.findById(params.templateId);

          if (!template) {
            return { success: false, message: 'Template not found' };
          }

          const modules = (template as any).modules || [];
          const moduleMap = new Map(modules.map((m: any) => [m.id, m]));

          // Verify all IDs exist
          for (const id of params.moduleOrder) {
            if (!moduleMap.has(id)) {
              return { success: false, message: `Module ${id} not found in template` };
            }
          }

          // Reorder
          const reorderedModules = params.moduleOrder.map((id, index) => {
            const mod = moduleMap.get(id);
            mod.order = index;
            return mod;
          });

          await Template.findByIdAndUpdate(params.templateId, {
            modules: reorderedModules,
            updatedAt: new Date()
          });

          return {
            success: true,
            message: `Reordered ${reorderedModules.length} modules in "${(template as any).name}"`,
            data: { newOrder: params.moduleOrder }
          };
        } catch (error: any) {
          return { success: false, message: error.message };
        }
      }
    },

    // WRITE: Set UTM parameters
    {
      name: 'set_utm_parameters',
      description: 'Configure UTM tracking parameters for a template. REQUIRES CONFIRMATION.',
      parameters: z.object({
        templateId: z.string().describe('ID of the template'),
        utmParameters: z.object({
          utm_source: z.string().optional(),
          utm_medium: z.string().optional(),
          utm_campaign: z.string().optional(),
          utm_term: z.string().optional(),
          utm_content: z.string().optional()
        }).describe('UTM parameters to set')
      }),
      type: 'write',
      execute: async (params): Promise<AgentActionResult> => {
        try {
          const Template = mongoose.models.Template || mongoose.model('Template', new mongoose.Schema({}, { strict: false }), 'templates');
          const template = await Template.findById(params.templateId);

          if (!template) {
            return { success: false, message: 'Template not found' };
          }

          const currentUtm = (template as any).utmParameters || {};
          const newUtm = { ...currentUtm, ...params.utmParameters };

          await Template.findByIdAndUpdate(params.templateId, {
            utmParameters: newUtm,
            updatedAt: new Date()
          });

          return {
            success: true,
            message: `Updated UTM parameters for "${(template as any).name}"`,
            data: { utmParameters: newUtm }
          };
        } catch (error: any) {
          return { success: false, message: error.message };
        }
      }
    }
  ];
}

export const emailBuilderAgent = new EmailBuilderAgent();
