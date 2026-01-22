import { Router } from 'express';
import { ModuleStyle } from '../models/ModuleStyle.js';
import { heroStyles, textStyles, buttonStyles, imageStyles, productGridStyles } from '../../shared/email-builder-schema.js';

const router = Router();

const defaultStyleTemplates: Record<string, Record<string, { label: string; description: string; htmlTemplate: string }>> = {
  hero: {
    minimal: {
      label: 'Minimal',
      description: 'Clean, minimal hero with text focus',
      htmlTemplate: `<table width="100%" cellpadding="0" cellspacing="0" border="0" style="background-color: {{bgColor}};">
  <tr>
    <td style="padding: {{padding}};">
      {{#if headline}}<h1 style="color: {{textColor}}; font-size: {{headlineSize}}; margin: 0 0 12px; font-weight: 400; letter-spacing: -0.5px;">{{headline}}</h1>{{/if}}
      {{#if subheadline}}<p style="color: {{textColor}}; font-size: 16px; margin: 0 0 24px; line-height: 1.6; opacity: 0.8;">{{subheadline}}</p>{{/if}}
      {{buttonHtml}}
      {{#if imageUrl}}<div style="margin-top: 32px;">{{imageHtml}}</div>{{/if}}
    </td>
  </tr>
</table>`
    },
    classic: {
      label: 'Classic',
      description: 'Traditional centered hero layout',
      htmlTemplate: `<table width="100%" cellpadding="0" cellspacing="0" border="0" style="background-color: {{bgColor}};">
  <tr>
    <td style="padding: {{padding}}; text-align: center;">
      {{#if imageUrl}}<div style="text-align: {{heroImgAlign}}; margin-bottom: 24px;">{{imageHtml}}</div>{{/if}}
      {{#if headline}}<h1 style="color: {{textColor}}; font-size: {{headlineSize}}; margin: 0 0 16px; font-weight: 700;">{{headline}}</h1>{{/if}}
      {{#if subheadline}}<p style="color: {{textColor}}; font-size: 18px; margin: 0 0 24px; line-height: 1.5;">{{subheadline}}</p>{{/if}}
      {{buttonHtml}}
    </td>
  </tr>
</table>`
    },
    overlay: {
      label: 'Overlay',
      description: 'Image background with text overlay',
      htmlTemplate: `<table width="100%" cellpadding="0" cellspacing="0" border="0">
  <tr>
    <td style="background-image: url('{{imageUrl}}'); background-size: cover; background-position: center;">
      <div style="background-color: {{overlayColor}}; padding: 80px {{padding}}; text-align: center;">
        {{#if headline}}<h1 style="color: #ffffff; font-size: {{headlineSize}}; margin: 0 0 16px; font-weight: 700; text-shadow: 0 2px 4px rgba(0,0,0,0.3);">{{headline}}</h1>{{/if}}
        {{#if subheadline}}<p style="color: #ffffff; font-size: 18px; margin: 0 0 32px; line-height: 1.5; text-shadow: 0 1px 2px rgba(0,0,0,0.3);">{{subheadline}}</p>{{/if}}
        {{buttonHtml}}
      </div>
    </td>
  </tr>
</table>`
    },
    split: {
      label: 'Split',
      description: 'Two-column layout with image and text',
      htmlTemplate: `<table width="100%" cellpadding="0" cellspacing="0" border="0" style="background-color: {{bgColor}};">
  <tr>
    <td style="padding: {{padding}};">
      <table width="100%" cellpadding="0" cellspacing="0" border="0">
        <tr>
          {{#if imageUrl}}<td width="50%" style="vertical-align: middle; padding-right: 20px;">{{imageHtml}}</td>{{/if}}
          <td style="vertical-align: middle;">
            {{#if headline}}<h1 style="color: {{textColor}}; font-size: {{headlineSize}}; margin: 0 0 16px; font-weight: 700;">{{headline}}</h1>{{/if}}
            {{#if subheadline}}<p style="color: {{textColor}}; font-size: 16px; margin: 0 0 24px; line-height: 1.5;">{{subheadline}}</p>{{/if}}
            {{buttonHtml}}
          </td>
        </tr>
      </table>
    </td>
  </tr>
</table>`
    },
    centered: {
      label: 'Centered',
      description: 'Centered text with image below',
      htmlTemplate: `<table width="100%" cellpadding="0" cellspacing="0" border="0" style="background-color: {{bgColor}};">
  <tr>
    <td style="padding: 60px {{padding}}; text-align: center;">
      {{#if headline}}<h1 style="color: {{textColor}}; font-size: {{headlineSize}}; margin: 0 0 16px; font-weight: 700; line-height: 1.2;">{{headline}}</h1>{{/if}}
      {{#if subheadline}}<p style="color: {{textColor}}; font-size: 20px; margin: 0 0 32px; line-height: 1.5; max-width: 560px; margin-left: auto; margin-right: auto;">{{subheadline}}</p>{{/if}}
      {{buttonHtml}}
      {{#if imageUrl}}<div style="margin-top: 40px; text-align: {{heroImgAlign}};">{{imageHtml}}</div>{{/if}}
    </td>
  </tr>
</table>`
    }
  },
  text: {
    simple: {
      label: 'Simple',
      description: 'Basic text block',
      htmlTemplate: `<table width="100%" cellpadding="0" cellspacing="0" border="0" style="background-color: {{bgColor}};">
  <tr>
    <td style="padding: {{padding}}; color: {{textColor}}; font-size: {{fontSize}}; line-height: {{lineHeight}}; text-align: {{alignment}};">
      {{content}}
    </td>
  </tr>
</table>`
    },
    featured: {
      label: 'Featured',
      description: 'Highlighted text with accent border',
      htmlTemplate: `<table width="100%" cellpadding="0" cellspacing="0" border="0" style="background-color: {{bgColor}};">
  <tr>
    <td style="padding: {{padding}};">
      <div style="border-left: 4px solid #1E3A5F; padding-left: 20px; color: {{textColor}}; font-size: {{fontSize}}; line-height: {{lineHeight}};">
        {{content}}
      </div>
    </td>
  </tr>
</table>`
    },
    quote: {
      label: 'Quote',
      description: 'Styled quote block',
      htmlTemplate: `<table width="100%" cellpadding="0" cellspacing="0" border="0" style="background-color: {{bgColor}};">
  <tr>
    <td style="padding: {{padding}}; text-align: center;">
      <div style="font-size: 48px; color: #1E3A5F; line-height: 1;">"</div>
      <div style="font-style: italic; color: {{textColor}}; font-size: {{fontSize}}; line-height: {{lineHeight}}; max-width: 600px; margin: 0 auto;">
        {{content}}
      </div>
    </td>
  </tr>
</table>`
    },
    callout: {
      label: 'Callout',
      description: 'Attention-grabbing callout box',
      htmlTemplate: `<table width="100%" cellpadding="0" cellspacing="0" border="0" style="background-color: {{bgColor}};">
  <tr>
    <td style="padding: {{padding}};">
      <div style="background-color: #f8f9fa; border-radius: 8px; padding: 24px; color: {{textColor}}; font-size: {{fontSize}}; line-height: {{lineHeight}};">
        {{content}}
      </div>
    </td>
  </tr>
</table>`
    }
  }
};

router.get('/', async (req, res) => {
  try {
    const { moduleType } = req.query;
    const filter: any = {};
    if (moduleType) filter.moduleType = moduleType;
    
    const styles = await ModuleStyle.find(filter).sort({ moduleType: 1, name: 1 });
    res.json({ success: true, data: styles });
  } catch (error: any) {
    res.status(500).json({ success: false, error: error.message });
  }
});

router.get('/defaults', async (req, res) => {
  try {
    const defaults = {
      hero: heroStyles.map(s => ({ name: s, label: s.charAt(0).toUpperCase() + s.slice(1) })),
      text: textStyles.map(s => ({ name: s, label: s.charAt(0).toUpperCase() + s.slice(1) })),
      button: buttonStyles.map(s => ({ name: s, label: s.charAt(0).toUpperCase() + s.slice(1) })),
      image: imageStyles.map(s => ({ name: s, label: s.charAt(0).toUpperCase() + s.slice(1).replace(/-/g, ' ') })),
      'product-grid': productGridStyles.map(s => ({ name: s, label: s.charAt(0).toUpperCase() + s.slice(1) })),
    };
    res.json({ success: true, data: defaults });
  } catch (error: any) {
    res.status(500).json({ success: false, error: error.message });
  }
});

router.get('/:id', async (req, res) => {
  try {
    const style = await ModuleStyle.findById(req.params.id);
    if (!style) {
      return res.status(404).json({ success: false, error: 'Style not found' });
    }
    res.json({ success: true, data: style });
  } catch (error: any) {
    res.status(500).json({ success: false, error: error.message });
  }
});

router.post('/', async (req, res) => {
  try {
    const { moduleType, name, label, description, htmlTemplate, isActive } = req.body;
    
    const existing = await ModuleStyle.findOne({ moduleType, name });
    if (existing) {
      return res.status(400).json({ success: false, error: 'Style with this name already exists for this module type' });
    }
    
    const style = new ModuleStyle({
      moduleType,
      name: name.toLowerCase().replace(/\s+/g, '-'),
      label,
      description,
      htmlTemplate,
      isActive: isActive !== false
    });
    
    await style.save();
    res.json({ success: true, data: style });
  } catch (error: any) {
    res.status(500).json({ success: false, error: error.message });
  }
});

router.put('/:id', async (req, res) => {
  try {
    const { label, description, htmlTemplate, isActive } = req.body;
    
    const style = await ModuleStyle.findByIdAndUpdate(
      req.params.id,
      { label, description, htmlTemplate, isActive, updatedAt: new Date() },
      { new: true }
    );
    
    if (!style) {
      return res.status(404).json({ success: false, error: 'Style not found' });
    }
    
    res.json({ success: true, data: style });
  } catch (error: any) {
    res.status(500).json({ success: false, error: error.message });
  }
});

router.delete('/:id', async (req, res) => {
  try {
    const style = await ModuleStyle.findById(req.params.id);
    if (!style) {
      return res.status(404).json({ success: false, error: 'Style not found' });
    }
    if (style.isDefault) {
      return res.status(400).json({ success: false, error: 'Cannot delete default styles' });
    }
    
    await ModuleStyle.findByIdAndDelete(req.params.id);
    res.json({ success: true });
  } catch (error: any) {
    res.status(500).json({ success: false, error: error.message });
  }
});

router.post('/seed-defaults', async (req, res) => {
  try {
    const seeded: any[] = [];
    
    for (const [moduleType, styles] of Object.entries(defaultStyleTemplates)) {
      for (const [styleName, styleData] of Object.entries(styles)) {
        const existing = await ModuleStyle.findOne({ moduleType, name: styleName });
        if (!existing) {
          const style = new ModuleStyle({
            moduleType,
            name: styleName,
            label: styleData.label,
            description: styleData.description,
            htmlTemplate: styleData.htmlTemplate,
            isDefault: true,
            isActive: true
          });
          await style.save();
          seeded.push({ moduleType, name: styleName });
        }
      }
    }
    
    res.json({ success: true, message: `Seeded ${seeded.length} default styles`, data: seeded });
  } catch (error: any) {
    res.status(500).json({ success: false, error: error.message });
  }
});

router.post('/:id/duplicate', async (req, res) => {
  try {
    const original = await ModuleStyle.findById(req.params.id);
    if (!original) {
      return res.status(404).json({ success: false, error: 'Style not found' });
    }
    
    let newName = `${original.name}-copy`;
    let counter = 1;
    while (await ModuleStyle.findOne({ moduleType: original.moduleType, name: newName })) {
      newName = `${original.name}-copy-${counter++}`;
    }
    
    const newStyle = new ModuleStyle({
      moduleType: original.moduleType,
      name: newName,
      label: `${original.label} (Copy)`,
      description: original.description,
      htmlTemplate: original.htmlTemplate,
      isDefault: false,
      isActive: true
    });
    
    await newStyle.save();
    res.json({ success: true, data: newStyle });
  } catch (error: any) {
    res.status(500).json({ success: false, error: error.message });
  }
});

export default router;
